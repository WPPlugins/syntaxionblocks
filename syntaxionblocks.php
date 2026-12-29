<?php
/**
 * Plugin Name: SyntaxionBlocks
 * Description: Turn field groups into real blocks for the block editor. Define them in PHP or the admin field builder; render them with a theme-overridable PHP template. No per-block React, no build step.
 * Version:     1.6.1
 * Author:      Syntaxion
 * License:     GPL-2.0-or-later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Requires at least: 6.5
 * Requires PHP: 8.0
 * Text Domain: syntaxionblocks
 */

defined( 'ABSPATH' ) || exit;

/*
 * One SyntaxionBlocks at a time.
 *
 * The free plugin (folder `syntaxionblocks`) and Pro (folder `syntaxionblocks-pro`)
 * are two builds of the same code, so they declare the same constants, classes
 * and functions, and the second to load would die with "cannot redeclare".
 * Instead, whichever copy loads second stands aside: it defines nothing, shows
 * an admin notice, and returns before a single require. Pro is built to
 * *replace* free — it has everything free has, on the same post types and
 * options — so nothing is lost while one is idle.
 *
 * In practice Pro is the one that runs: WordPress loads active plugins in the
 * sorted order of their paths, and `syntaxionblocks-pro/` sorts before
 * `syntaxionblocks/`. The only time Pro loads second is the request that activates
 * it, which therefore succeeds rather than fatals. Pro then deactivates the free
 * plugin on the next admin page load (see the @pro block further down).
 */
if ( defined( 'SYNTAXIONBLOCKS_VERSION' ) ) {
	$syntaxionblocks_standing_aside = plugin_basename( __FILE__ );
	add_action( 'admin_notices', function () use ( $syntaxionblocks_standing_aside ) {
		if ( ! current_user_can( 'activate_plugins' ) ) {
			return;
		}
		// Pro may already have switched this copy off earlier in the request,
		// in which case its own notice says so and this one would be stale.
		if ( function_exists( 'is_plugin_active' ) && ! is_plugin_active( $syntaxionblocks_standing_aside ) ) {
			return;
		}
		$running = plugin_basename( SYNTAXIONBLOCKS_FILE );
		if ( strpos( $syntaxionblocks_standing_aside, 'syntaxionblocks-pro/' ) === 0 ) {
			// Pro, on the request that activates it: the free copy loaded first.
			$message = __( 'SyntaxionBlocks Pro is active and takes over from the free SyntaxionBlocks plugin on the next page load.', 'syntaxionblocks' );
		} elseif ( defined( 'SYNTAXIONBLOCKS_EDITION' ) && SYNTAXIONBLOCKS_EDITION === 'pro' ) {
			/* translators: %s: the idle plugin's file, e.g. "syntaxionblocks/syntaxionblocks.php". */
			$message = sprintf( __( 'SyntaxionBlocks Pro is active and includes everything in the free SyntaxionBlocks plugin, so %s is not running. You can deactivate and delete it; your blocks, fields and templates are unaffected.', 'syntaxionblocks' ), $syntaxionblocks_standing_aside );
		} else {
			/* translators: 1: the running plugin's file. 2: the idle plugin's file. */
			$message = sprintf( __( 'Two copies of SyntaxionBlocks are active. %1$s is running, so %2$s is not. Deactivate one of them.', 'syntaxionblocks' ), $running, $syntaxionblocks_standing_aside );
		}
		printf( '<div class="notice notice-warning"><p>%s</p></div>', esc_html( $message ) );
	} );
	return;
}

define( 'SYNTAXIONBLOCKS_VERSION', '1.6.1' );
define( 'SYNTAXIONBLOCKS_FILE', __FILE__ );
define( 'SYNTAXIONBLOCKS_DIR', plugin_dir_path( __FILE__ ) );
define( 'SYNTAXIONBLOCKS_URL', plugin_dir_url( __FILE__ ) );

/*
 * Which edition this build is: 'pro' (sold on syntaxionblocks.com) or 'free' (the
 * WordPress.org listing). bin/build-plugin.sh rewrites the string on this one
 * line for the free build and leaves it alone for Pro, so a source checkout is
 * always the full plugin. See includes/class-edition.php. The WordPress.org
 * build contains no Pro code, so there is nothing for this value to switch on.
 *
 * The plugin's own directory is the other half of the split. Free installs as
 * `syntaxionblocks`, which is the WordPress.org slug; Pro installs as
 * `syntaxionblocks-pro` so the directory can never serve the free version to a
 * paying customer as an "update". SYNTAXIONBLOCKS_SLUG is derived rather than
 * written down, so the two can't disagree.
 */
define( 'SYNTAXIONBLOCKS_EDITION', 'free' );
define( 'SYNTAXIONBLOCKS_SLUG', basename( SYNTAXIONBLOCKS_DIR ) );


require_once SYNTAXIONBLOCKS_DIR . 'includes/class-edition.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/class-registry.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/class-renderer.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/class-store.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/class-exporter.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/class-importer.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/class-scaffolder.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/class-rest.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/class-admin.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/template-functions.php';
require_once SYNTAXIONBLOCKS_DIR . 'includes/api.php';

// WP-CLI commands — the AI Developer Kit surface (import/export/scaffold).
if ( defined( 'WP_CLI' ) && WP_CLI ) {
	require_once SYNTAXIONBLOCKS_DIR . 'includes/class-cli.php';
	\SyntaxionBlocks\CLI::register();
}


// Storage post types for admin-defined blocks (and, in Pro, options pages).
add_action( 'init', [ \SyntaxionBlocks\Store::class, 'register_post_type' ], 1 );

// Pull admin-defined blocks into the Registry, then register everything.
add_action( 'init', [ \SyntaxionBlocks\Store::class, 'load_into_registry' ], 9 );
add_action( 'init', [ \SyntaxionBlocks\Registry::class, 'boot' ], 10 );


// REST CRUD for the admin field builder.
add_action( 'rest_api_init', [ \SyntaxionBlocks\Rest::class, 'register_routes' ] );

// Admin menu + field-builder app.
add_action( 'admin_menu', [ \SyntaxionBlocks\Admin::class, 'menu' ] );

// Editor: the bundle + localized schema load in the editor frame…
add_action( 'enqueue_block_editor_assets', [ \SyntaxionBlocks\Registry::class, 'enqueue_editor_assets' ] );
// …while the field styles must load via enqueue_block_assets to reach the canvas iframe.
add_action( 'enqueue_block_assets', [ \SyntaxionBlocks\Registry::class, 'enqueue_editor_styles' ] );

/*
 * Example blocks — reference code, off by default. A plugin has no business
 * registering demo blocks into somebody's site, so opt in from a theme or
 * mu-plugin if you want to poke at them:
 *
 *     add_filter( 'syntaxionblocks_load_examples', '__return_true' );
 *
 * Loaded on init so a theme's functions.php has had a chance to add the filter,
 * and early enough to land before Registry::boot() at priority 10.
 */
add_action( 'init', function () {
	if ( apply_filters( 'syntaxionblocks_load_examples', false ) ) {
		require_once SYNTAXIONBLOCKS_DIR . 'examples/register-example-blocks.php';
	}
}, 4 );
