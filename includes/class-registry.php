<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * Holds every block definition, registers them with WordPress, and exposes
 * their field schemas to the block editor.
 */
class Registry {

	/** @var array<string,array> name => normalized config */
	protected static $blocks = [];

	/**
	 * Fields left out of a block because this edition doesn't have their type.
	 *
	 * @var array<string,string[]> block name => field names
	 */
	protected static $dropped = [];

	/** Queue a block definition (called by syntaxionblocks_register_block()). */
	public static function add( array $config ): void {
		$config = self::normalize( $config );

		$dropped = self::drop_unsupported_fields( $config['fields'] );
		if ( $dropped ) {
			self::$dropped[ $config['name'] ] = $dropped;
		} else {
			unset( self::$dropped[ $config['name'] ] );
		}

		self::$blocks[ $config['name'] ] = $config;
	}

	/**
	 * Take the field types this edition doesn't have out of a field list, and
	 * return the names of the fields that went.
	 *
	 * This is the code-registered twin of Rest::sanitize_fields(), and it makes
	 * the same choice for the same reason: the field is dropped, not collapsed to
	 * text — a repeater flattened into one string is silent data loss, and an
	 * absent field is at least visibly absent. Dropped quietly at runtime, too,
	 * since a theme written for Pro running on the free build is a legitimate
	 * state (a downgrade, a theme sold to both) rather than a mistake to nag
	 * about on every request; `wp syntaxionblocks list` is where it is reported.
	 *
	 * Only the top level needs walking: subfields can only live inside a
	 * repeater or flexible field, and those are Pro types themselves, so their
	 * contents leave with them.
	 *
	 * @param array $fields Mutated in place.
	 * @return string[]
	 */
	protected static function drop_unsupported_fields( array &$fields ): array {
		$dropped = [];
		$kept   = [];
		foreach ( $fields as $field ) {
			$type = is_array( $field ) ? (string) ( $field['type'] ?? 'text' ) : 'text';
			if ( ! Edition::has_field_type( $type ) ) {
				$dropped[] = (string) ( $field['name'] ?? '' );
				continue;
			}
			$kept[] = $field;
		}
		$fields = $kept;
		return $dropped;
	}

	/**
	 * Fields left out of each block because this plugin has no such field type, by block name. Empty
	 * on Pro, and on a free site whose blocks use only free types.
	 *
	 * @return array<string,string[]>
	 */
	public static function unsupported(): array {
		return self::$dropped;
	}

	protected static function normalize( array $config ): array {
		$name = $config['name'] ?? '';
		if ( strpos( $name, '/' ) === false ) {
			$name = 'syntaxionblocks/' . sanitize_title( $name );
		}

		$config['name']     = $name;
		$config['title']    = $config['title'] ?? ucfirst( ltrim( strrchr( $name, '/' ), '/' ) );
		$config['category'] = $config['category'] ?? 'widgets';
		$config['icon']     = $config['icon'] ?? 'block-default';
		$config['fields']   = array_values( $config['fields'] ?? [] );
		$config['supports'] = $config['supports'] ?? [];

		return $config;
	}

	/** Register every queued block with the core block type registry. */
	public static function boot(): void {
		foreach ( self::$blocks as $config ) {
			register_block_type( $config['name'], [
				'api_version'     => 3,
				'title'           => $config['title'],
				'category'        => $config['category'],
				'icon'            => $config['icon'],
				'description'     => $config['description'] ?? '',
				'attributes'      => self::attributes_for( $config ),
				'supports'        => $config['supports'],
				'render_callback' => [ Renderer::class, 'render' ],
			] );
		}
	}

	/** Build the WP attribute schema from a block's field list. */
	public static function attributes_for( array $config ): array {
		$attrs = [];
		foreach ( $config['fields'] as $field ) {
			$attrs[ $field['name'] ] = self::attribute_schema( $field );
		}
		return $attrs;
	}

	protected static function attribute_schema( array $field ): array {
		switch ( $field['type'] ?? 'text' ) {
			case 'toggle':
				return [ 'type' => 'boolean', 'default' => $field['default'] ?? false ];
			case 'number':
			case 'range':
				return [ 'type' => 'number', 'default' => $field['default'] ?? 0 ];
			case 'post':
			case 'taxonomy':
			case 'user':
				// Entity IDs: a list when multiple, otherwise a single id (0 = none).
				return ! empty( $field['multiple'] )
					? [ 'type' => 'array', 'default' => [] ]
					: [ 'type' => 'number', 'default' => 0 ];
			case 'image':
			case 'file':
			case 'link':
				return [ 'type' => 'object', 'default' => $field['default'] ?? null ];
			case 'repeater':
			case 'flexible':
			case 'checkbox':
			case 'gallery':
				return [ 'type' => 'array', 'default' => $field['default'] ?? [] ];
			default: // text, textarea, rich, select, radio, email, url, date, color
				return [ 'type' => 'string', 'default' => $field['default'] ?? '' ];
		}
	}

	public static function get( string $name ): ?array {
		return self::$blocks[ $name ] ?? null;
	}

	public static function all(): array {
		return self::$blocks;
	}

	/** Load the editor bundle and hand the field schema to JS. */
	public static function enqueue_editor_assets(): void {
		$asset_file = SYNTAXIONBLOCKS_DIR . 'build/index.asset.php';
		$asset      = file_exists( $asset_file )
			? require $asset_file
			: [
				'dependencies' => [
					'wp-blocks', 'wp-element', 'wp-block-editor', 'wp-components',
					'wp-i18n', 'wp-data', 'wp-core-data',
				],
				'version'      => SYNTAXIONBLOCKS_VERSION,
			];

		wp_enqueue_script(
			'syntaxionblocks-editor',
			SYNTAXIONBLOCKS_URL . 'build/index.js',
			$asset['dependencies'],
			$asset['version'],
			true
		);

		// Expose only what the editor needs to build its UI.
		$payload = [];
		foreach ( self::$blocks as $config ) {
			$payload[] = [
				'name'     => $config['name'],
				'title'    => $config['title'],
				'category' => $config['category'],
				'icon'     => $config['icon'],
				'fields'   => $config['fields'],
			];
		}

		wp_add_inline_script(
			'syntaxionblocks-editor',
			'window.SyntaxionBlocks = ' . wp_json_encode( [ 'blocks' => $payload ] ) . ';',
			'before'
		);
	}

	/**
	 * Editor field styles.
	 *
	 * The block canvas is an iframe; styles enqueued on enqueue_block_editor_assets
	 * load in the outer document and never reach it. enqueue_block_assets *is*
	 * injected into the iframe, so we hook there and guard to the admin so the
	 * editor-only chrome never loads on the front end.
	 */
	public static function enqueue_editor_styles(): void {
		if ( ! is_admin() ) {
			return; // front end is styled by the theme, not this bundle
		}
		if ( ! file_exists( SYNTAXIONBLOCKS_DIR . 'build/index.css' ) ) {
			return;
		}

		wp_enqueue_style(
			'syntaxionblocks-editor',
			SYNTAXIONBLOCKS_URL . 'build/index.css',
			[ 'dashicons' ], // ensure the icon font is present inside the canvas
			SYNTAXIONBLOCKS_VERSION
		);
	}
}
