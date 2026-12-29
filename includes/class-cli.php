<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * WP-CLI commands — the surface an AI coding assistant drives when it sets up
 * SyntaxionBlocks blocks in a developer's project. Registered only when WP-CLI is
 * loaded (see syntaxionblocks.php).
 *
 *   wp syntaxionblocks list                       # every registered block + source
 *   wp syntaxionblocks options                    # every registered options page
 *   wp syntaxionblocks import blocks.json         # load a JSON definitions file
 *   wp syntaxionblocks export --format=json       # dump blocks as JSON (or PHP)
 *   wp syntaxionblocks scaffold promo             # print a starter template for promo
 *   wp syntaxionblocks ai-guide                   # print the AGENTS.md path (or --cat)
 *
 * The JSON format is documented by schema/syntaxionblocks-blocks.schema.json and in
 * AGENTS.md. Together these let a developer say "add a testimonials block" and
 * have their AI emit a definitions file, import it, and scaffold the template.
 */
class CLI {

	public static function register(): void {
		\WP_CLI::add_command( 'syntaxionblocks', self::class );
	}

	/**
	 * List every registered block and where it came from.
	 *
	 * ## OPTIONS
	 *
	 * [--format=<format>]
	 * : table (default), json, csv, yaml or count.
	 *
	 * ## EXAMPLES
	 *
	 *     wp syntaxionblocks list
	 *
	 * @when after_wp_load
	 */
	public function list( $args, $assoc ): void {
		$db_slugs = [];
		foreach ( Store::all() as $c ) {
			$db_slugs[ $c['name'] ] = true;
		}

		$rows = [];
		foreach ( Registry::all() as $name => $config ) {
			$rows[] = [
				'name'   => $name,
				'title'  => $config['title'] ?? '',
				'fields' => count( $config['fields'] ?? [] ),
				'source' => isset( $db_slugs[ $name ] ) ? 'db' : 'code',
			];
		}

		if ( ! $rows ) {
			\WP_CLI::log( 'No SyntaxionBlocks blocks are registered.' );
		} else {
			$format = $assoc['format'] ?? 'table';
			\WP_CLI\Utils\format_items( $format, $rows, [ 'name', 'title', 'fields', 'source' ] );
		}

		// Fields the free edition left out of a block. To STDERR, so a
		// --format=json listing stays parseable.
		foreach ( Registry::unsupported() as $name => $fields ) {
			\WP_CLI::warning( sprintf(
				'%s: %s left out, as this plugin has no such field type. %s',
				$name,
				implode( ', ', $fields ),
				Edition::pro_note()
			) );
		}
	}


	/**
	 * Import a JSON block-definitions file into the block store.
	 *
	 * Blocks are matched by slug: an existing stored block is updated, a new slug
	 * is created. Every block is sanitized exactly as the admin builder would be.
	 *
	 * ## OPTIONS
	 *
	 * <file>
	 * : Path to the JSON file (or - to read from STDIN).
	 *
	 * [--dry-run]
	 * : Validate and report what would change without writing.
	 *
	 * ## EXAMPLES
	 *
	 *     wp syntaxionblocks import blocks.json
	 *     cat blocks.json | wp syntaxionblocks import -
	 *
	 * @when after_wp_load
	 */
	public function import( $args, $assoc ): void {
		$path = $args[0] ?? '';
		$json = self::read_input( $path );
		if ( $json === null ) {
			\WP_CLI::error( "Could not read {$path}" );
		}

		$dry    = ! empty( $assoc['dry-run'] );
		$result = Importer::from_json( $json, $dry );

		if ( is_wp_error( $result ) ) {
			\WP_CLI::error( $result->get_error_message() );
		}

		foreach ( $result['created'] as $slug ) {
			\WP_CLI::log( ( $dry ? '[dry-run] would create ' : 'created ' ) . $slug );
		}
		foreach ( $result['updated'] as $slug ) {
			\WP_CLI::log( ( $dry ? '[dry-run] would update ' : 'updated ' ) . $slug );
		}
		foreach ( $result['optionsCreated'] as $slug ) {
			\WP_CLI::log( ( $dry ? '[dry-run] would create options page ' : 'created options page ' ) . $slug );
		}
		foreach ( $result['optionsUpdated'] as $slug ) {
			\WP_CLI::log( ( $dry ? '[dry-run] would update options page ' : 'updated options page ' ) . $slug );
		}
		foreach ( $result['skipped'] as $skip ) {
			\WP_CLI::warning( "skipped {$skip['name']}: {$skip['reason']}" );
		}
		// Fields this edition cannot store. The block still imported; these are
		// what it imported without, and a silent shrink is the one outcome an
		// import must never have.
		foreach ( $result['dropped'] ?? [] as $drop ) {
			\WP_CLI::warning( "left out {$drop['name']}: {$drop['reason']}" );
		}

		$n     = count( $result['created'] ) + count( $result['updated'] );
		$pages = count( $result['optionsCreated'] ) + count( $result['optionsUpdated'] );

		$summary = ( $dry ? 'Validated ' : 'Imported ' ) . $n . ' block(s)';
		$summary .= $pages ? ", {$pages} options page(s)." : '.';
		\WP_CLI::success( $summary );

		if ( ! $dry && $n ) {
			\WP_CLI::log( 'Next: run `wp syntaxionblocks scaffold <slug>` to print a starter template for each block.' );
		}
	}

	/**
	 * Export registered blocks as a JSON definitions file or config-as-code PHP.
	 *
	 * ## OPTIONS
	 *
	 * [<slug>]
	 * : Export only this block. Omit to export them all.
	 *
	 * [--format=<format>]
	 * : json (default) or php.
	 *
	 * ## EXAMPLES
	 *
	 *     wp syntaxionblocks export --format=json > blocks.json
	 *     wp syntaxionblocks export promo --format=php
	 *
	 * @when after_wp_load
	 */
	public function export( $args, $assoc ): void {
		$slug    = $args[0] ?? '';
		$format  = $assoc['format'] ?? 'json';
		$configs = self::resolve_configs( $slug );

		if ( ! $configs ) {
			\WP_CLI::error( $slug ? "No block named '{$slug}'." : 'No blocks are registered.' );
		}

		$pages = [];

		if ( $format === 'php' ) {
			$out = '';
			foreach ( $configs as $c ) {
				$out .= Exporter::to_php( $c ) . "\n";
			}
		} else {
			$out = Exporter::bundle( $configs, $pages );
		}

		// JSON or PHP source for a terminal or a pipe, not HTML: escaping it
		// would corrupt it. WP_CLI::line() writes it to STDOUT verbatim.
		\WP_CLI::line( rtrim( $out, "\n" ) );
	}

	/**
	 * Print a starter render template for a block.
	 *
	 * Generates the PHP for a block's theme template from its fields, so a new
	 * block is never blank. The template is printed to STDOUT and never written
	 * to disk by the plugin: you decide where it goes, typically by redirecting
	 * it into your theme's syntaxionblocks/ folder and editing it from there.
	 *
	 * ## OPTIONS
	 *
	 * <slug>
	 * : The block slug (e.g. promo, or the full syntaxionblocks/promo).
	 *
	 * ## EXAMPLES
	 *
	 *     wp syntaxionblocks scaffold promo
	 *     wp syntaxionblocks scaffold promo > wp-content/themes/mytheme/syntaxionblocks/promo.php
	 *
	 * @when after_wp_load
	 */
	public function scaffold( $args, $assoc ): void {
		$slug    = ltrim( strrchr( '/' . ( $args[0] ?? '' ), '/' ), '/' );
		$configs = self::resolve_configs( $slug );
		if ( ! $configs ) {
			\WP_CLI::error( "No block named '{$slug}'. Run `wp syntaxionblocks list` to see registered blocks." );
		}

		// PHP source for a terminal or a pipe, not HTML: escaping it would
		// corrupt it. WP_CLI::line() writes it to STDOUT verbatim.
		\WP_CLI::line( rtrim( Scaffolder::render( $configs[0] ), "\n" ) );
	}

	/**
	 * Print the AGENTS.md AI guide bundled with the plugin.
	 *
	 * Point your AI assistant at this file, or pipe it in, so it knows the
	 * SyntaxionBlocks API before it writes block definitions or templates.
	 *
	 * ## OPTIONS
	 *
	 * [--cat]
	 * : Print the guide's contents instead of just its path.
	 *
	 * ## EXAMPLES
	 *
	 *     wp syntaxionblocks ai-guide
	 *     wp syntaxionblocks ai-guide --cat
	 *
	 * @subcommand ai-guide
	 * @when after_wp_load
	 */
	public function ai_guide( $args, $assoc ): void {
		$path = SYNTAXIONBLOCKS_DIR . 'docs/AGENTS.md';
		if ( ! file_exists( $path ) ) {
			\WP_CLI::error( 'docs/AGENTS.md was not found in the plugin directory.' );
		}
		if ( ! empty( $assoc['cat'] ) ) {
			// The guide ships in both editions and describes both, so it has to
			// hedge about repeaters, flexible content, galleries and options
			// pages. This line un-hedges it for the site it is being read on:
			// the assistant reading this output is about to write a block
			// definition, and knowing which fields exist here is the difference
			// between one that imports and one that comes back with three
			// fields missing.
			// Markdown for an assistant to read, written verbatim through WP-CLI.
			\WP_CLI::line( '<!-- SyntaxionBlocks edition: ' . Edition::current() . ' — '
				. ( Edition::is_pro()
					? 'repeater, flexible, gallery and options pages are available.'
					: 'repeater, flexible, gallery and options pages are NOT available; do not use them.' )
				. " -->\n" );
			\WP_CLI::line( rtrim( (string) file_get_contents( $path ), "\n" ) );
			return;
		}
		\WP_CLI::log( $path );
		\WP_CLI::log( 'The JSON Schema lives at ' . SYNTAXIONBLOCKS_DIR . 'schema/syntaxionblocks-blocks.schema.json' );
		\WP_CLI::log( 'Edition: ' . Edition::current() );
	}

	/* ---- helpers -------------------------------------------------------- */

	/** All registered configs, or just the one whose slug matches. */
	protected static function resolve_configs( string $slug ): array {
		$all = array_values( Registry::all() );
		if ( $slug === '' ) {
			return $all;
		}
		$want = strpos( $slug, '/' ) === false ? "syntaxionblocks/{$slug}" : $slug;
		foreach ( $all as $config ) {
			if ( ( $config['name'] ?? '' ) === $want ) {
				return [ $config ];
			}
		}
		return [];
	}

	/** Read a file path, or STDIN when the path is "-". Null on failure. */
	protected static function read_input( string $path ): ?string {
		if ( $path === '-' ) {
			$data = file_get_contents( 'php://stdin' );
			return $data === false ? null : $data;
		}
		if ( $path === '' || ! file_exists( $path ) ) {
			return null;
		}
		$data = file_get_contents( $path );
		return $data === false ? null : $data;
	}
}
