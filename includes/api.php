<?php
/**
 * Public API.
 *
 * @example
 * syntaxionblocks_register_block( [
 *   'name'     => 'card',                 // becomes syntaxionblocks/card
 *   'title'    => 'Card',
 *   'icon'     => 'index-card',
 *   'category' => 'widgets',
 *   'template' => get_stylesheet_directory() . '/syntaxionblocks/card.php', // optional
 *   'supports' => [ 'align' => [ 'wide', 'full' ] ],
 *   'fields'   => [
 *     [ 'name' => 'heading', 'label' => 'Heading', 'type' => 'text', 'default' => '' ],
 *     [ 'name' => 'layout',  'label' => 'Layout',  'type' => 'select',
 *       'options' => [ [ 'value' => 'a', 'label' => 'A' ], [ 'value' => 'b', 'label' => 'B' ] ] ],
 *   ],
 * ] );
 *
 * Field types: text, textarea, rich, number, toggle, select, image, gallery, link.
 *
 * On the free edition, `repeater`, `flexible` and `gallery` fields are left out
 * of the block (see Registry::add()); the rest of the block registers as usual.
 */

defined( 'ABSPATH' ) || exit;

function syntaxionblocks_register_block( array $config ): void {
	\SyntaxionBlocks\Registry::add( $config );
}

/**
 * Register an options page — a field group for the site rather than for a block.
 *
 * Values are edited on a wp-admin screen and read anywhere in the theme with
 * syntaxionblocks_option( 'site-settings', 'phone' ). Register on `init` at priority 5, the
 * same slot as blocks.
 *
 * Options pages are Pro: on the free edition this registers nothing, and
 * syntaxionblocks_option() returns its default.
 *
 * @example
 * syntaxionblocks_register_options_page( [
 *   'slug'       => 'site-settings',        // → admin.php?page=syntaxionblocks-options-site-settings
 *   'title'      => 'Site settings',
 *   'menuTitle'  => 'Settings',             // optional, defaults to the title
 *   'parent'     => 'syntaxionblocks',          // parent menu slug; '' gives it its own
 *   'icon'       => 'dashicons-admin-site', // top-level menus only
 *   'capability' => 'manage_options',
 *   'fields'     => [
 *     [ 'name' => 'phone', 'label' => 'Phone', 'type' => 'text' ],
 *   ],
 * ] );
 */
function syntaxionblocks_register_options_page( array $config ): void {
}
