<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * Generates a starter render template for a block from its field config — the
 * file a developer would otherwise hand-write at theme/syntaxionblocks/{slug}.php.
 *
 * Every field becomes a small, escaped, editable snippet using the same
 * syntaxionblocks_*() helpers documented in AGENTS.md, so a freshly scaffolded block renders
 * out of the box and is meant to be edited afterwards, not treated as final.
 * Used by `wp syntaxionblocks scaffold` and safe to call from anywhere (it only
 * builds a string; it does not touch the filesystem).
 */
class Scaffolder {

	/** Full PHP template file for a normalized block config. */
	public static function render( array $config ): string {
		$slug = self::slug( $config );
		$base = 'sb-' . $slug;

		$parts = [];
		foreach ( $config['fields'] ?? [] as $field ) {
			$parts[] = self::indent( self::field( $field, $base, 0 ), 1 );
		}
		$body = $parts
			? implode( "\n", $parts ) . "\n"
			: "\t<?php // Add markup for this block's fields here. ?>\n";

		return "<?php\n"
			. self::header( $config )
			. "\ndefined( 'ABSPATH' ) || exit;\n"
			. "?>\n"
			. '<div <?php echo wp_kses_data( get_block_wrapper_attributes( [ \'class\' => \'' . $base . '\' ] ) ); ?>>' . "\n"
			. $body
			. "</div>\n";
	}

	/** Doc header mirroring the hand-written templates. */
	protected static function header( array $config ): string {
		$name   = $config['name'] ?? '';
		$fields = array_map(
			function ( $f ) {
				return sprintf( '%s (%s)', $f['name'] ?? '?', $f['type'] ?? 'text' );
			},
			$config['fields'] ?? []
		);
		$list = $fields ? implode( ', ', $fields ) : 'none';

		return "/**\n"
			. " * Template for {$name}.\n"
			. " *\n"
			. " * Fields: {$list}.\n"
			. " * In scope: \$sb_attributes (array), \$sb_content (string), \$sb_block (WP_Block).\n"
			. " * Helpers: syntaxionblocks_field(), syntaxionblocks_the_field(), syntaxionblocks_image(), syntaxionblocks_link_html(). See the plugin's AGENTS.md.\n"
			. " */\n";
	}

	protected static function slug( array $config ): string {
		if ( ! empty( $config['slug'] ) ) {
			return $config['slug'];
		}
		$name = $config['name'] ?? '';
		return ltrim( strrchr( '/' . $name, '/' ), '/' );
	}

	/**
	 * One field's snippet, produced at zero indentation and newline-terminated.
	 * The caller indents it into place.
	 *
	 * @param int $depth How many container rows deep this field sits. Anything
	 *                   above 0 is inside a row, so the row-scoped syntaxionblocks_sub_*()
	 *                   helpers are emitted instead of the top-level ones.
	 */
	protected static function field( array $field, string $base, int $depth = 0 ): string {
		$name = $field['name'] ?? '';
		$type = $field['type'] ?? 'text';
		$cls  = $base . '__' . str_replace( '_', '-', $name );
		$sub  = $depth > 0;

		// Row-scoped helper names differ only by a `_sub` infix.
		$get     = $sub ? 'syntaxionblocks_sub_field' : 'syntaxionblocks_field';
		$the     = $sub ? 'syntaxionblocks_the_sub_field' : 'syntaxionblocks_the_field';
		$image   = $sub ? 'syntaxionblocks_sub_image' : 'syntaxionblocks_image';
		$posts   = $sub ? 'syntaxionblocks_sub_posts' : 'syntaxionblocks_posts';
		$terms   = $sub ? 'syntaxionblocks_sub_terms' : 'syntaxionblocks_terms';
		$users   = $sub ? 'syntaxionblocks_sub_users' : 'syntaxionblocks_users';

		switch ( $type ) {
			case 'image':
				return "<?php if ( \$image = {$image}( '{$name}' ) ) : ?>\n"
					. "\t<img class=\"{$cls}\" src=\"<?php echo esc_url( \$image['url'] ); ?>\" alt=\"<?php echo esc_attr( \$image['alt'] ); ?>\" />\n"
					. "<?php endif; ?>\n";

			case 'link':
				if ( $sub ) {
					return "<?php if ( \$link = syntaxionblocks_sub_link( '{$name}' ) ) : ?>\n"
						. "\t<a class=\"{$cls}\" href=\"<?php echo esc_url( \$link['url'] ); ?>\"><?php echo esc_html( \$link['label'] ?: \$link['url'] ); ?></a>\n"
						. "<?php endif; ?>\n";
				}
				return "<?php echo wp_kses_post( syntaxionblocks_link_html( '{$name}', [ 'class' => '{$cls}' ] ) ); ?>\n";

			case 'file':
				$file_get = $sub ? 'syntaxionblocks_sub_file' : 'syntaxionblocks_file';
				return "<?php if ( \$file = {$file_get}( '{$name}' ) ) : ?>\n"
					. "\t<a class=\"{$cls}\" href=\"<?php echo esc_url( \$file['url'] ); ?>\"><?php echo esc_html( \$file['filename'] ?? \$file['url'] ); ?></a>\n"
					. "<?php endif; ?>\n";

			case 'rich':
				return "<?php if ( \$html = {$get}( '{$name}' ) ) : ?>\n"
					. "\t<div class=\"{$cls}\"><?php echo wp_kses_post( \$html ); ?></div>\n"
					. "<?php endif; ?>\n";

			case 'toggle':
				return "<?php if ( {$get}( '{$name}' ) ) : ?>\n"
					. "\t<!-- {$name} is on -->\n"
					. "<?php endif; ?>\n";

			case 'url':
				return "<?php if ( \$url = {$get}( '{$name}' ) ) : ?>\n"
					. "\t<a class=\"{$cls}\" href=\"<?php echo esc_url( \$url ); ?>\"><?php echo esc_html( \$url ); ?></a>\n"
					. "<?php endif; ?>\n";

			case 'email':
				return "<?php if ( \$email = {$get}( '{$name}' ) ) : ?>\n"
					. "\t<a class=\"{$cls}\" href=\"<?php echo esc_attr( 'mailto:' . \$email ); ?>\"><?php echo esc_html( \$email ); ?></a>\n"
					. "<?php endif; ?>\n";

			case 'checkbox':
				return "<?php foreach ( (array) {$get}( '{$name}', [] ) as \$value ) : ?>\n"
					. "\t<span class=\"{$cls}\"><?php echo esc_html( \$value ); ?></span>\n"
					. "<?php endforeach; ?>\n";

			case 'post':
				return "<?php foreach ( {$posts}( '{$name}' ) as \$post ) : ?>\n"
					. "\t<a class=\"{$cls}\" href=\"<?php echo esc_url( get_permalink( \$post ) ); ?>\"><?php echo esc_html( get_the_title( \$post ) ); ?></a>\n"
					. "<?php endforeach; ?>\n";

			case 'taxonomy':
				return "<?php foreach ( {$terms}( '{$name}' ) as \$term ) : ?>\n"
					. "\t<a class=\"{$cls}\" href=\"<?php echo esc_url( get_term_link( \$term ) ); ?>\"><?php echo esc_html( \$term->name ); ?></a>\n"
					. "<?php endforeach; ?>\n";

			case 'user':
				return "<?php foreach ( {$users}( '{$name}' ) as \$user ) : ?>\n"
					. "\t<span class=\"{$cls}\"><?php echo esc_html( \$user->display_name ); ?></span>\n"
					. "<?php endforeach; ?>\n";

			default: // text, textarea, number, range, date, select, radio, color
				return "<?php if ( '' !== (string) {$get}( '{$name}', '' ) ) : ?>\n"
					. "\t<div class=\"{$cls}\"><?php {$the}( '{$name}' ); ?></div>\n"
					. "<?php endif; ?>\n";
		}
	}

	/** Prefix every non-empty line of a snippet with $tabs tabs. */
	protected static function indent( string $block, int $tabs ): string {
		$pad   = str_repeat( "\t", $tabs );
		$lines = explode( "\n", rtrim( $block, "\n" ) );
		foreach ( $lines as &$line ) {
			if ( $line !== '' ) {
				$line = $pad . $line;
			}
		}
		return implode( "\n", $lines ) . "\n";
	}
}
