<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * The "SyntaxionBlocks" admin screen: a single React field-builder app that talks
 * to the REST routes in class-rest.php. Hand-written with wp.element so it runs
 * with no build step, matching the editor bundle.
 */
class Admin {

	const SLUG = 'syntaxionblocks';

	public static function menu(): void {
		$hook = add_menu_page(
			__( 'SyntaxionBlocks', 'syntaxionblocks' ),
			__( 'SyntaxionBlocks', 'syntaxionblocks' ),
			'manage_options',
			self::SLUG,
			[ self::class, 'render_page' ],
			'dashicons-screenoptions',
			58
		);

		add_action( "admin_print_scripts-{$hook}", [ self::class, 'enqueue' ] );
		add_action( "load-{$hook}", [ self::class, 'full_bleed' ] );
	}

	/**
	 * The builder fills the window rather than sitting in the usual content
	 * column, so the stylesheet cancels the wp-admin padding. It keys off a body
	 * class instead of guessing at ancestors from inside the app.
	 */
	public static function full_bleed(): void {
		add_filter( 'admin_body_class', static function ( $classes ) {
			return $classes . ' sb-fullbleed';
		} );
	}

	/**
	 * The mount point. Its contents are what the screen says before the app
	 * mounts, and all it says if JS never runs at all.
	 */
	public static function render_page(): void {
		echo '<div class="wrap">';
		echo '<div id="syntaxionblocks-admin-root">';
		echo '<h1 class="sb-vals__fallback">' . esc_html__( 'SyntaxionBlocks', 'syntaxionblocks' ) . '</h1>';
		echo '<noscript><p class="sb-vals__fallback">'
			. esc_html__( 'The field builder needs JavaScript.', 'syntaxionblocks' )
			. '</p></noscript>';
		echo '</div>';
		echo '</div>';
	}

	public static function enqueue(): void {
		wp_enqueue_script(
			'syntaxionblocks-admin',
			SYNTAXIONBLOCKS_URL . 'admin/app.js',
			[ 'wp-element', 'wp-components', 'wp-api-fetch', 'wp-i18n' ],
			SYNTAXIONBLOCKS_VERSION,
			true
		);

		wp_enqueue_style(
			'syntaxionblocks-admin',
			SYNTAXIONBLOCKS_URL . 'admin/admin.css',
			[ 'wp-components' ],
			SYNTAXIONBLOCKS_VERSION
		);

		// wp-components pulls in the default WP component styles.
		wp_enqueue_style( 'wp-components' );

		wp_localize_script( 'syntaxionblocks-admin', 'SyntaxionBlocksAdmin', [
			'restUrl'      => esc_url_raw( rest_url( Rest::NS . '/blocks' ) ),
			'exportUrl'    => esc_url_raw( rest_url( Rest::NS . '/export' ) ),
			'importUrl'    => esc_url_raw( rest_url( Rest::NS . '/import' ) ),
			'nonce'        => wp_create_nonce( 'wp_rest' ),
			'fieldTypes'   => self::field_type_choices(),
			'categories'   => self::category_choices(),
			'typeIcons'    => Rest::TYPE_ICONS,
			'postTypes'    => self::post_type_choices(),
			'taxonomies'   => self::taxonomy_choices(),
			'conditionOps' => self::condition_op_choices(),
			'maxNesting'   => Rest::MAX_NESTING,
			'version'      => SYNTAXIONBLOCKS_VERSION,
			'edition'      => Edition::current(),
			'optionsPages' => Edition::has_options_pages(),
			'proNote'      => Edition::pro_note(),
			'proUrl'       => Edition::PRO_URL,
		] );
	}

	/** Operator choices for the conditional-logic rule builder. */
	protected static function condition_op_choices(): array {
		$labels = [
			'=='       => __( 'is equal to', 'syntaxionblocks' ),
			'!='       => __( 'is not equal to', 'syntaxionblocks' ),
			'contains' => __( 'contains', 'syntaxionblocks' ),
			'>'        => __( 'is greater than', 'syntaxionblocks' ),
			'<'        => __( 'is less than', 'syntaxionblocks' ),
			'empty'    => __( 'has no value', 'syntaxionblocks' ),
			'notEmpty' => __( 'has any value', 'syntaxionblocks' ),
		];
		$out = [];
		foreach ( Rest::CONDITION_OPS as $op ) {
			$out[] = [ 'value' => $op, 'label' => $labels[ $op ] ?? $op ];
		}
		return $out;
	}

	/** Post types a `post` relation field can point at (REST-visible only). */
	protected static function post_type_choices(): array {
		$out = [];
		foreach ( get_post_types( [ 'show_in_rest' => true ], 'objects' ) as $pt ) {
			if ( in_array( $pt->name, [ 'attachment', 'wp_block', 'wp_template', 'wp_template_part', 'wp_navigation' ], true ) ) {
				continue;
			}
			$out[] = [ 'value' => $pt->name, 'label' => $pt->labels->singular_name ?: $pt->name ];
		}
		return $out;
	}

	/** Taxonomies a `taxonomy` field can point at (REST-visible only). */
	protected static function taxonomy_choices(): array {
		$out = [];
		foreach ( get_taxonomies( [ 'show_in_rest' => true ], 'objects' ) as $tax ) {
			$out[] = [ 'value' => $tax->name, 'label' => $tax->labels->singular_name ?: $tax->name ];
		}
		return $out;
	}

	protected static function field_type_choices(): array {
		$labels = [
			'text'     => __( 'Text', 'syntaxionblocks' ),
			'textarea' => __( 'Textarea', 'syntaxionblocks' ),
			'rich'     => __( 'Rich text', 'syntaxionblocks' ),
			'number'   => __( 'Number', 'syntaxionblocks' ),
			'range'    => __( 'Range', 'syntaxionblocks' ),
			'email'    => __( 'Email', 'syntaxionblocks' ),
			'url'      => __( 'URL', 'syntaxionblocks' ),
			'date'     => __( 'Date', 'syntaxionblocks' ),
			'color'    => __( 'Color', 'syntaxionblocks' ),
			'toggle'   => __( 'Toggle', 'syntaxionblocks' ),
			'select'   => __( 'Select', 'syntaxionblocks' ),
			'radio'    => __( 'Radio', 'syntaxionblocks' ),
			'checkbox' => __( 'Checkbox', 'syntaxionblocks' ),
			'image'    => __( 'Image', 'syntaxionblocks' ),
			'file'     => __( 'File', 'syntaxionblocks' ),
			'link'     => __( 'Link', 'syntaxionblocks' ),
			'post'     => __( 'Post relation', 'syntaxionblocks' ),
			'taxonomy' => __( 'Taxonomy', 'syntaxionblocks' ),
			'user'     => __( 'User', 'syntaxionblocks' ),
		];
		$out = [];
		foreach ( Rest::FIELD_TYPES as $type ) {
			// A type this plugin has no code for isn't offered at all: the
			// builder lists only what it can do, and says in one plain line
			// under the type picker that the separate Pro plugin has the rest.
			if ( ! Edition::has_field_type( $type ) ) {
				continue;
			}
			$out[] = [
				'value' => $type,
				'label' => $labels[ $type ] ?? $type,
			];
		}
		return $out;
	}

	protected static function category_choices(): array {
		$out = [];
		foreach ( get_block_categories( get_post() ) ?: [] as $cat ) {
			$out[] = [ 'value' => $cat['slug'], 'label' => $cat['title'] ];
		}
		if ( ! $out ) {
			$out = [
				[ 'value' => 'text', 'label' => 'Text' ],
				[ 'value' => 'media', 'label' => 'Media' ],
				[ 'value' => 'design', 'label' => 'Design' ],
				[ 'value' => 'widgets', 'label' => 'Widgets' ],
			];
		}
		return $out;
	}
}
