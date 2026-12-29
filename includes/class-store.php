<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * Persistence for admin-defined blocks.
 *
 * Each block is one `syntaxion_block` post; its full field config lives in the
 * `_syntaxionblocks_config` post meta as JSON. On `init` the saved configs are fed
 * into the same Registry pipeline as code-registered blocks, so a DB block and a
 * syntaxionblocks_register_block() block are indistinguishable once registered.
 *
 * Conflict rule: code-registered blocks win. A DB block whose name is already
 * queued is skipped (and flagged so the admin UI can warn).
 */
class Store {

	const POST_TYPE = 'syntaxion_block'; // register_post_type() caps keys at 20 characters.
	const META_KEY  = '_syntaxionblocks_config';

	/** @var array<string,true> block names skipped because code already owns them */
	protected static $conflicts = [];

	/** Register the (private) storage post type. */
	public static function register_post_type(): void {
		register_post_type( self::POST_TYPE, [
			'labels'          => [
				'name'          => __( 'SyntaxionBlocks blocks', 'syntaxionblocks' ),
				'singular_name' => __( 'Block', 'syntaxionblocks' ),
			],
			'public'          => false,
			'show_ui'         => false, // we drive everything through our own admin screen
			'show_in_rest'    => false, // custom REST routes handle CRUD
			'hierarchical'    => false,
			'supports'        => [ 'title' ],
			'capability_type' => 'post',
			'map_meta_cap'    => true,
		] );
	}

	/** Pull every saved block into the Registry (called on init, before boot). */
	public static function load_into_registry(): void {
		foreach ( self::all() as $config ) {
			// Code-registered blocks take precedence — don't clobber them.
			if ( Registry::get( $config['name'] ) ) {
				self::$conflicts[ $config['name'] ] = true;
				continue;
			}
			Registry::add( $config );
		}
	}

	/** True if this DB block's name was overridden by a code-registered block. */
	public static function is_conflicted( string $name ): bool {
		return isset( self::$conflicts[ $name ] );
	}

	/** All stored configs, each tagged with its post id under `_id`. */
	public static function all(): array {
		$posts = get_posts( [
			'post_type'        => self::POST_TYPE,
			'post_status'      => [ 'publish', 'draft' ],
			'numberposts'      => -1,
			'orderby'          => 'title',
			'order'            => 'ASC',
			'suppress_filters' => false,
		] );

		$out = [];
		foreach ( $posts as $post ) {
			$config = self::config_from_post( $post );
			if ( $config ) {
				$out[] = $config;
			}
		}
		return $out;
	}

	/** Single stored config by post id, or null. */
	public static function get( int $id ): ?array {
		$post = get_post( $id );
		if ( ! $post || $post->post_type !== self::POST_TYPE ) {
			return null;
		}
		return self::config_from_post( $post );
	}

	protected static function config_from_post( \WP_Post $post ): ?array {
		$raw = get_post_meta( $post->ID, self::META_KEY, true );
		if ( ! is_array( $raw ) ) {
			$raw = json_decode( (string) $raw, true );
		}
		if ( ! is_array( $raw ) ) {
			return null;
		}
		$raw['_id']     = $post->ID;
		$raw['_status'] = $post->post_status;
		$raw['_source'] = 'db';
		return $raw;
	}

	/**
	 * Create or update a stored block from a (already-sanitized) config array.
	 * Returns the post id, or a WP_Error.
	 *
	 * @param int|null $id Existing post id to update, or null to create.
	 */
	public static function save( array $config, ?int $id = null ) {
		$slug  = $config['slug'];
		$title = $config['title'] !== '' ? $config['title'] : $slug;

		$postarr = [
			'post_type'   => self::POST_TYPE,
			'post_title'  => $title,
			'post_name'   => $slug,
			'post_status' => 'publish',
		];

		if ( $id ) {
			$postarr['ID'] = $id;
			$result        = wp_update_post( $postarr, true );
		} else {
			$result = wp_insert_post( $postarr, true );
		}

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		$post_id = (int) $result;

		// Persist the config without the transient `_*` flags.
		$store = $config;
		unset( $store['_id'], $store['_status'], $store['_source'], $store['_conflict'] );
		update_post_meta( $post_id, self::META_KEY, wp_slash( $store ) );

		return $post_id;
	}

	/** Delete a stored block. */
	public static function delete( int $id ): bool {
		$post = get_post( $id );
		if ( ! $post || $post->post_type !== self::POST_TYPE ) {
			return false;
		}
		return (bool) wp_delete_post( $id, true );
	}

	/** True if a slug is already used by another stored block. */
	public static function slug_exists( string $slug, ?int $ignore_id = null ): bool {
		$existing = get_page_by_path( $slug, OBJECT, self::POST_TYPE );
		return $existing && (int) $existing->ID !== (int) $ignore_id;
	}

	/** Post id of the stored block with this slug, or null. */
	public static function find_by_slug( string $slug ): ?int {
		$existing = get_page_by_path( $slug, OBJECT, self::POST_TYPE );
		return $existing ? (int) $existing->ID : null;
	}
}
