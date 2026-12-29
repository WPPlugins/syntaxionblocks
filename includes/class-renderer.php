<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * Single render_callback for every SyntaxionBlocks block. Resolves a PHP template
 * (theme override first) and exposes the current block's values to the
 * syntaxionblocks_field()/syntaxionblocks_image()/syntaxionblocks_link() helpers while it renders.
 */
class Renderer {

	/** @var array context for the block currently rendering */
	protected static $current = [];

	/** @var array<int,array{row:array,index:int}> stack of active repeater rows */
	protected static $row_stack = [];

	public static function render( array $attributes, string $content, \WP_Block $block ): string {
		$config = Registry::get( $block->name );
		if ( ! $config ) {
			return '';
		}

		// A field the free edition left out of the block (Registry::add()) can
		// still have a value in post content, saved while the site ran Pro.
		// WordPress passes attributes it has no schema for straight through, so
		// without this a template's syntaxionblocks_repeater() would go on rendering a field
		// the block no longer has. Removing the value makes the helpers answer
		// as they do for an empty field. The post content itself is untouched.
		foreach ( Registry::unsupported()[ $block->name ] ?? [] as $dropped ) {
			unset( $attributes[ $dropped ] );
		}

		self::$current   = [
			'attributes' => $attributes,
			'fields'     => $config['fields'],
			'block'      => $block,
		];
		self::$row_stack = [];

		$template = self::locate_template( $block->name, $config );

		ob_start();
		if ( $template ) {
			// Scope made available to the template.
			$sb_attributes = $attributes; // phpcs:ignore
			$sb_content    = $content;    // phpcs:ignore
			$sb_block      = $block;      // phpcs:ignore
			include $template;
		} else {
			// No theme/config template — render the fields generically so
			// admin-defined blocks display out of the box. Still overridable
			// by dropping yourtheme/syntaxionblocks/{slug}.php.
			self::auto_render( $config );
		}
		$html = ob_get_clean();

		self::$current = [];
		return $html;
	}

	/**
	 * Resolution order:
	 *   1. child theme  yourtheme/syntaxionblocks/{slug}.php
	 *   2. parent theme yourtheme/syntaxionblocks/{slug}.php
	 *   3. explicit 'template' path from the block config
	 */
	protected static function locate_template( string $name, array $config ): ?string {
		$slug       = ltrim( strrchr( $name, '/' ), '/' );
		$candidates = [
			get_stylesheet_directory() . "/syntaxionblocks/{$slug}.php",
			get_template_directory() . "/syntaxionblocks/{$slug}.php",
		];

		if ( ! empty( $config['template'] ) ) {
			$candidates[] = $config['template'];
		}

		foreach ( $candidates as $file ) {
			if ( $file && file_exists( $file ) ) {
				return $file;
			}
		}
		return null;
	}

	/**
	 * Default markup for a block that has no template. Walks the field list and
	 * emits a generic, BEM-classed wrapper per field. Echoes (called inside an
	 * output buffer).
	 */
	protected static function auto_render( array $config ): void {
		$slug    = ltrim( strrchr( $config['name'], '/' ), '/' );
		$base    = 'sb-' . sanitize_html_class( $slug );
		$wrapper = function_exists( 'get_block_wrapper_attributes' )
			? get_block_wrapper_attributes( [ 'class' => $base ] )
			: 'class="' . esc_attr( $base ) . '"';

		echo '<div ' . $wrapper . '>'; // phpcs:ignore WordPress.Security.EscapeOutput

		foreach ( $config['fields'] as $field ) {
			self::auto_render_field( $field, $base, false );
		}

		echo '</div>';
	}

	/**
	 * @param bool $in_row When true, values come from the active syntaxionblocks_repeater()
	 *                      row (syntaxionblocks_sub_*) rather than the top-level attributes.
	 */
	protected static function auto_render_field( array $field, string $base, bool $in_row ): void {
		$name  = $field['name'];
		$type  = $field['type'] ?? 'text';
		$cls   = $base . '__' . sanitize_html_class( $name );

		$value = $in_row ? syntaxionblocks_sub_field( $name ) : syntaxionblocks_field( $name );

		switch ( $type ) {
			case 'image':
				$img = $in_row ? syntaxionblocks_sub_image( $name ) : syntaxionblocks_image( $name );
				if ( $img ) {
					printf(
						'<img class="%s" src="%s" alt="%s" />',
						esc_attr( $cls ),
						esc_url( $img['url'] ),
						esc_attr( $img['alt'] ?? '' )
					);
				}
				break;

			case 'link':
				if ( is_array( $value ) && ! empty( $value['url'] ) ) {
					// Two literal formats rather than splicing the target/rel pair in
					// as a string, so every byte that varies goes through an escaper.
					printf(
						! empty( $value['opensInNewTab'] )
							? '<a class="%s" href="%s" target="_blank" rel="noopener noreferrer">%s</a>'
							: '<a class="%s" href="%s">%s</a>',
						esc_attr( $cls ),
						esc_url( $value['url'] ),
						esc_html( $value['label'] ?: $value['url'] )
					);
				}
				break;

			case 'file':
				if ( is_array( $value ) && ! empty( $value['url'] ) ) {
					printf(
						'<a class="%s" href="%s">%s</a>',
						esc_attr( $cls ),
						esc_url( $value['url'] ),
						esc_html( $value['filename'] ?? $value['url'] )
					);
				}
				break;

			case 'url':
				if ( is_scalar( $value ) && $value !== '' ) {
					printf(
						'<a class="%s" href="%s">%s</a>',
						esc_attr( $cls ),
						esc_url( (string) $value ),
						esc_html( (string) $value )
					);
				}
				break;

			case 'email':
				if ( is_scalar( $value ) && $value !== '' ) {
					printf(
						'<a class="%s" href="%s">%s</a>',
						esc_attr( $cls ),
						esc_attr( 'mailto:' . $value ),
						esc_html( (string) $value )
					);
				}
				break;

			case 'color':
				if ( is_scalar( $value ) && $value !== '' ) {
					printf(
						'<span class="%s" style="display:inline-block;width:1em;height:1em;border-radius:2px;background:%s"></span>',
						esc_attr( $cls ),
						esc_attr( (string) $value )
					);
				}
				break;

			case 'checkbox':
				$vals = is_array( $value ) ? $value : [];
				if ( $vals ) {
					echo '<ul class="' . esc_attr( $cls ) . '">';
					foreach ( $vals as $v ) {
						echo '<li>' . esc_html( (string) $v ) . '</li>';
					}
					echo '</ul>';
				}
				break;

			case 'post':
			case 'taxonomy':
			case 'user':
				// Relational fields hold IDs; resolve them for the fallback markup.
				// Row context is already active, so the syntaxionblocks_* helpers read the right value.
				$items = [];
				if ( $type === 'post' ) {
					foreach ( ( $in_row ? syntaxionblocks_sub_posts( $name ) : syntaxionblocks_posts( $name ) ) as $p ) {
						$items[] = [ get_the_title( $p ), get_permalink( $p ) ];
					}
				} elseif ( $type === 'taxonomy' ) {
					foreach ( ( $in_row ? syntaxionblocks_sub_terms( $name ) : syntaxionblocks_terms( $name ) ) as $t ) {
						$items[] = [ $t->name, get_term_link( $t ) ];
					}
				} else {
					foreach ( ( $in_row ? syntaxionblocks_sub_users( $name ) : syntaxionblocks_users( $name ) ) as $u ) {
						$items[] = [ $u->display_name, '' ];
					}
				}
				if ( ! $items ) {
					break;
				}
				echo '<ul class="' . esc_attr( $cls ) . '">';
				foreach ( $items as $item ) {
					list( $text, $url ) = $item;
					echo '<li>';
					if ( $url && ! is_wp_error( $url ) ) {
						printf( '<a href="%s">%s</a>', esc_url( $url ), esc_html( $text ) );
					} else {
						echo esc_html( $text );
					}
					echo '</li>';
				}
				echo '</ul>';
				break;

			case 'rich':
				if ( $value ) {
					printf( '<div class="%s">%s</div>', esc_attr( $cls ), wp_kses_post( (string) $value ) );
				}
				break;

			case 'toggle':
				// Booleans aren't meaningful to print on their own; skip.
				break;

			default: // text, textarea, number, range, date, select, radio
				if ( is_scalar( $value ) && $value !== '' ) {
					printf( '<div class="%s">%s</div>', esc_attr( $cls ), esc_html( (string) $value ) );
				}
				break;
		}
	}

	/** Internal: used by the template helper functions. */
	public static function current(): array {
		return self::$current;
	}

	/** Push a repeater row onto the active stack. Called by syntaxionblocks_repeater(). */
	public static function push_row( array $row, int $index ): void {
		self::$row_stack[] = [ 'row' => $row, 'index' => $index ];
	}

	public static function pop_row(): void {
		array_pop( self::$row_stack );
	}

	/** The current repeater row (or null when not iterating one). */
	public static function current_row(): ?array {
		return self::$row_stack ? end( self::$row_stack ) : null;
	}
}
