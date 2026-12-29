<?php
/**
 * Template helpers. Only valid inside a SyntaxionBlocks block template while it is
 * rendering (they read the Renderer's current context).
 *
 * The helpers for Pro field types and options pages exist in both editions, so
 * a theme written for Pro never fatals on the free build. Their bodies sit in
 * @pro blocks, which the free build deletes, leaving the line after each block:
 * the empty answer (no rows, no images, the default) that the free edition
 * gives because it never stores those fields. In Pro that line is unreachable.
 */

defined( 'ABSPATH' ) || exit;

/** Raw field value for the block currently rendering. */
function syntaxionblocks_field( string $name, $default = null ) {
	$attrs = \SyntaxionBlocks\Renderer::current()['attributes'] ?? [];
	return array_key_exists( $name, $attrs ) ? $attrs[ $name ] : $default;
}

/** Echo a scalar field, escaped. */
function syntaxionblocks_the_field( string $name, string $default = '' ): void {
	$value = syntaxionblocks_field( $name, $default );
	echo is_scalar( $value ) ? esc_html( (string) $value ) : '';
}

/** Image field => array{id:int,url:string,alt:string} | null */
function syntaxionblocks_image( string $name ): ?array {
	$value = syntaxionblocks_field( $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}


/** Gallery field => list of array{id:int,url:string,alt:string} */
function syntaxionblocks_gallery( string $name ): array {
	return [];
}

/** Number of images in a gallery field. */
function syntaxionblocks_gallery_count( string $name ): int {
	return 0;
}

/** File field => array{id:int,url:string,filename:string,mime:string} | null */
function syntaxionblocks_file( string $name ): ?array {
	$value = syntaxionblocks_field( $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}

/** Link field => array{url:string,label:string,opensInNewTab:bool} | null */
function syntaxionblocks_link( string $name ): ?array {
	$value = syntaxionblocks_field( $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}

/**
 * Iterate a repeater field. Yields `$index => $row` and manages the row
 * context so syntaxionblocks_sub_field() can read the active row. Safe to `break` out of —
 * the try/finally pops the row even on early exit.
 *
 * @example
 *   foreach ( syntaxionblocks_repeater( 'features' ) as $row ) {
 *       syntaxionblocks_the_sub_field( 'title' );
 *   }
 */
function syntaxionblocks_repeater( string $name ): Generator {
	yield from [];
}

/** Number of rows in a repeater field (without iterating). */
function syntaxionblocks_repeater_count( string $name ): int {
	return 0;
}

/**
 * Iterate a flexible-content field. Yields `$layoutName => $row` and manages
 * the row context, so syntaxionblocks_sub_field() reads the active row exactly as it does
 * inside syntaxionblocks_repeater(). Safe to `break` out of.
 *
 * @example
 *   foreach ( syntaxionblocks_flexible( 'sections' ) as $layout => $row ) {
 *       if ( $layout === 'hero' ) {
 *           syntaxionblocks_the_sub_field( 'heading' );
 *       }
 *   }
 */
function syntaxionblocks_flexible( string $name ): Generator {
	yield from [];
}

/** The layout name of the row currently being iterated by syntaxionblocks_flexible(). */
function syntaxionblocks_layout(): string {
	return '';
}

/** Number of rows in a flexible field, optionally of one layout only. */
function syntaxionblocks_flexible_count( string $name, string $layout = '' ): int {
	return 0;
}

/** Raw subfield value from the current syntaxionblocks_repeater() row. */
function syntaxionblocks_sub_field( string $name, $default = null ) {
	$row = \SyntaxionBlocks\Renderer::current_row();
	if ( ! $row ) {
		return $default;
	}
	return array_key_exists( $name, $row['row'] ) ? $row['row'][ $name ] : $default;
}

/** Echo a scalar subfield, escaped. */
function syntaxionblocks_the_sub_field( string $name, string $default = '' ): void {
	$value = syntaxionblocks_sub_field( $name, $default );
	echo is_scalar( $value ) ? esc_html( (string) $value ) : '';
}

/** Image subfield from the current row. */
function syntaxionblocks_sub_image( string $name ): ?array {
	$value = syntaxionblocks_sub_field( $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}

/** File subfield from the current row. */
function syntaxionblocks_sub_file( string $name ): ?array {
	$value = syntaxionblocks_sub_field( $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}

/** Link subfield from the current row. */
function syntaxionblocks_sub_link( string $name ): ?array {
	$value = syntaxionblocks_sub_field( $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}

/** Gallery subfield from the current row. */
function syntaxionblocks_sub_gallery( string $name ): array {
	return [];
}

/** Number of images in a gallery subfield. */
function syntaxionblocks_sub_gallery_count( string $name ): int {
	return 0;
}

/* ---- nested containers ------------------------------------------------
 * A repeater or flexible field inside a row reads its rows from the row above
 * it, not from the block's attributes, so it needs its own iterator. The row
 * context is a stack, so these nest to any depth: each level pushes its own row
 * and pops it again, and syntaxionblocks_sub_field() always reads the innermost one.
 */

/**
 * Iterate a repeater *subfield* of the current row. Yields `$index => $row`.
 *
 * @example
 *   foreach ( syntaxionblocks_repeater( 'sections' ) as $section ) {
 *       foreach ( syntaxionblocks_sub_repeater( 'links' ) as $link ) {
 *           syntaxionblocks_the_sub_field( 'label' );
 *       }
 *   }
 */
function syntaxionblocks_sub_repeater( string $name ): Generator {
	yield from [];
}

/** Number of rows in a repeater subfield of the current row. */
function syntaxionblocks_sub_repeater_count( string $name ): int {
	return 0;
}

/** Iterate a flexible-content subfield of the current row. Yields `$layout => $row`. */
function syntaxionblocks_sub_flexible( string $name ): Generator {
	yield from [];
}

/** Number of rows in a flexible subfield of the current row, optionally of one layout. */
function syntaxionblocks_sub_flexible_count( string $name, string $layout = '' ): int {
	return 0;
}

/* ---- relational fields ------------------------------------------------
 * post/taxonomy/user fields store entity IDs (a single int, or an array when
 * the field is set to allow multiple). These helpers normalise that and
 * resolve the IDs into real WordPress objects.
 */

/** Normalise a relational field's value to a list of positive ints. */
function syntaxionblocks_ids( string $name ): array {
	$value = syntaxionblocks_field( $name );
	$ids   = is_array( $value ) ? $value : ( $value ? [ $value ] : [] );
	$ids   = array_map( 'intval', $ids );
	return array_values( array_filter( $ids, function ( $id ) {
		return $id > 0;
	} ) );
}

/** Same, for a subfield inside the current syntaxionblocks_repeater() row. */
function syntaxionblocks_sub_ids( string $name ): array {
	$value = syntaxionblocks_sub_field( $name );
	$ids   = is_array( $value ) ? $value : ( $value ? [ $value ] : [] );
	$ids   = array_map( 'intval', $ids );
	return array_values( array_filter( $ids, function ( $id ) {
		return $id > 0;
	} ) );
}

/** Resolve ids => WP_Post[] preserving the chosen order. */
function syntaxionblocks_ids_to_posts( array $ids ): array {
	if ( ! $ids ) {
		return [];
	}
	return get_posts( [
		'post__in'            => $ids,
		'orderby'             => 'post__in',
		'post_type'           => 'any',
		'post_status'         => 'any',
		'posts_per_page'      => count( $ids ),
		'ignore_sticky_posts' => true,
	] );
}

/** Resolve ids => WP_Term[]. */
function syntaxionblocks_ids_to_terms( array $ids ): array {
	if ( ! $ids ) {
		return [];
	}
	$terms = get_terms( [
		'term_taxonomy_id' => $ids,
		'hide_empty'       => false,
	] );
	return is_wp_error( $terms ) ? [] : $terms;
}

/** Resolve ids => WP_User[]. */
function syntaxionblocks_ids_to_users( array $ids ): array {
	if ( ! $ids ) {
		return [];
	}
	return get_users( [ 'include' => $ids, 'orderby' => 'include' ] );
}

/** Post field => WP_Post[] (in the order they were chosen). */
function syntaxionblocks_posts( string $name ): array {
	return syntaxionblocks_ids_to_posts( syntaxionblocks_ids( $name ) );
}

/** Post field => the first WP_Post, or null. */
function syntaxionblocks_post( string $name ): ?WP_Post {
	$posts = syntaxionblocks_posts( $name );
	return $posts ? $posts[0] : null;
}

/** Taxonomy field => WP_Term[]. */
function syntaxionblocks_terms( string $name ): array {
	return syntaxionblocks_ids_to_terms( syntaxionblocks_ids( $name ) );
}

/** Taxonomy field => the first WP_Term, or null. */
function syntaxionblocks_term( string $name ): ?WP_Term {
	$terms = syntaxionblocks_terms( $name );
	return $terms ? $terms[0] : null;
}

/** User field => WP_User[]. */
function syntaxionblocks_users( string $name ): array {
	return syntaxionblocks_ids_to_users( syntaxionblocks_ids( $name ) );
}

/** User field => the first WP_User, or null. */
function syntaxionblocks_user( string $name ): ?WP_User {
	$users = syntaxionblocks_users( $name );
	return $users ? $users[0] : null;
}

/* Row-scoped variants, for relational subfields inside syntaxionblocks_repeater(). */

function syntaxionblocks_sub_posts( string $name ): array {
	return syntaxionblocks_ids_to_posts( syntaxionblocks_sub_ids( $name ) );
}

function syntaxionblocks_sub_terms( string $name ): array {
	return syntaxionblocks_ids_to_terms( syntaxionblocks_sub_ids( $name ) );
}

function syntaxionblocks_sub_users( string $name ): array {
	return syntaxionblocks_ids_to_users( syntaxionblocks_sub_ids( $name ) );
}

/* ---- options pages ----------------------------------------------------
 * An options page is a field group that belongs to the site rather than to one
 * block, so its values are read by page slug instead of from the block being
 * rendered. That also means these helpers work anywhere a theme runs — a
 * header, a footer, a widget — and not only inside a block template.
 */

/** Every value on an options page, keyed by field name. */
function syntaxionblocks_options( string $page ): array {
	return [];
}

/** One raw value from an options page. */
function syntaxionblocks_option( string $page, string $name, $default = null ) {
	return $default;
}

/** Echo a scalar options value, escaped. */
function syntaxionblocks_the_option( string $page, string $name, string $default = '' ): void {
	$value = syntaxionblocks_option( $page, $name, $default );
	echo is_scalar( $value ) ? esc_html( (string) $value ) : '';
}

/** Image field on an options page => array{id,url,alt} | null */
function syntaxionblocks_option_image( string $page, string $name ): ?array {
	$value = syntaxionblocks_option( $page, $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}

/** File field on an options page => array{id,url,filename,mime} | null */
function syntaxionblocks_option_file( string $page, string $name ): ?array {
	$value = syntaxionblocks_option( $page, $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}

/** Link field on an options page => array{url,label,opensInNewTab} | null */
function syntaxionblocks_option_link( string $page, string $name ): ?array {
	$value = syntaxionblocks_option( $page, $name );
	return ( is_array( $value ) && ! empty( $value['url'] ) ) ? $value : null;
}

/** Gallery field on an options page => list of image arrays. */
function syntaxionblocks_option_gallery( string $page, string $name ): array {
	return [];
}

/**
 * Iterate a repeater on an options page. Sets the same row context the block
 * helpers use, so syntaxionblocks_sub_field() and syntaxionblocks_sub_repeater() work inside the loop.
 *
 * @example
 *   foreach ( syntaxionblocks_option_repeater( 'site-settings', 'socials' ) as $row ) {
 *       syntaxionblocks_the_sub_field( 'label' );
 *   }
 */
function syntaxionblocks_option_repeater( string $page, string $name ): Generator {
	yield from [];
}

/** Number of rows in an options-page repeater. */
function syntaxionblocks_option_repeater_count( string $page, string $name ): int {
	return 0;
}

/** Iterate a flexible-content field on an options page. Yields `$layout => $row`. */
function syntaxionblocks_option_flexible( string $page, string $name ): Generator {
	yield from [];
}

/** Number of rows in an options-page flexible field, optionally of one layout. */
function syntaxionblocks_option_flexible_count( string $page, string $name, string $layout = '' ): int {
	return 0;
}

/** Render a link field as a safe <a> element. */
function syntaxionblocks_link_html( string $name, array $attr = [] ): string {
	$link = syntaxionblocks_link( $name );
	if ( ! $link ) {
		return '';
	}

	$attr['href'] = $link['url'];
	if ( ! empty( $link['opensInNewTab'] ) ) {
		$attr['target'] = '_blank';
		$attr['rel']    = 'noopener noreferrer';
	}

	$pairs = '';
	foreach ( $attr as $k => $v ) {
		$pairs .= sprintf( ' %s="%s"', esc_attr( $k ), esc_attr( $v ) );
	}

	$text = $link['label'] ?: $link['url'];
	return sprintf( '<a%s>%s</a>', $pairs, esc_html( $text ) );
}
