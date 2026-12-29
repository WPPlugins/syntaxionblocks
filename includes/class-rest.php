<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * REST CRUD for admin-defined blocks under syntaxionblocks/v1/blocks.
 * Everything is gated on `manage_options` and every config is sanitized
 * server-side before it touches the database.
 */
class Rest {

	const NS = 'syntaxionblocks/v1';

	/**
	 * Field types the builder understands. Keep in sync with controls.js.
	 *
	 * Every type is listed in both editions, because the free build still needs
	 * to know a `repeater` when it sees one — to leave a Pro site's saved fields
	 * alone rather than mistaking them for junk. What differs is which types
	 * may be *saved*: see Edition::has_field_type(), applied in
	 * sanitize_fields(). The free build contains no code for the Pro types; it
	 * only knows their names, so it can decline them.
	 */
	const FIELD_TYPES = [
		'text', 'textarea', 'rich', 'number', 'range', 'email', 'url', 'date', 'color',
		'toggle', 'select', 'radio', 'checkbox', 'image', 'gallery', 'file', 'link', 'repeater',
		'post', 'taxonomy', 'user', 'flexible',
	];

	/** Types that hold nested fields. */
	const CONTAINER_TYPES = [ 'repeater', 'flexible' ];

	/**
	 * How deep containers may nest. A block's own fields are depth 0, so 5 allows
	 * a repeater inside a flexible layout inside a repeater, and then some. The
	 * cap exists to bound recursion on hostile or accidentally cyclic input, not
	 * because a real field setup ought to reach it; a container deeper than this
	 * collapses to a plain text field rather than being dropped silently.
	 */
	const MAX_NESTING = 5;

	/** How deep conditional-logic groups may nest, for the same reason. */
	const MAX_CONDITION_DEPTH = 5;

	/** Types that store a list of chosen option values. */
	const OPTION_TYPES = [ 'select', 'radio', 'checkbox' ];

	/** Relational types — store entity IDs and are resolved at render time. */
	const RELATION_TYPES = [ 'post', 'taxonomy', 'user' ];

	/** Comparison operators available to conditional logic. */
	const CONDITION_OPS = [ '==', '!=', 'contains', '>', '<', 'empty', 'notEmpty' ];

	/** Canonical field-type → dashicon map. Single source of truth, localized to JS. */
	const TYPE_ICONS = [
		'text'     => 'editor-textcolor',
		'textarea' => 'text',
		'rich'     => 'editor-paragraph',
		'number'   => 'calculator',
		'range'    => 'leftright',
		'email'    => 'email-alt',
		'url'      => 'admin-site',
		'date'     => 'calendar-alt',
		'color'    => 'art',
		'toggle'   => 'yes-alt',
		'select'   => 'list-view',
		'radio'    => 'marker',
		'checkbox' => 'yes',
		'image'    => 'format-image',
		'gallery'  => 'format-gallery',
		'file'     => 'media-default',
		'link'     => 'admin-links',
		'repeater' => 'screenoptions',
		'post'     => 'admin-post',
		'taxonomy' => 'category',
		'user'     => 'admin-users',
		'flexible' => 'layout',
	];

	/** Derive a block's icon from its fields — the icon of the first field's type. */
	public static function derive_icon( array $fields ): string {
		if ( empty( $fields ) ) {
			return 'block-default';
		}
		$type = $fields[0]['type'] ?? 'text';
		return self::TYPE_ICONS[ $type ] ?? 'block-default';
	}

	public static function register_routes(): void {
		register_rest_route( self::NS, '/blocks', [
			[
				'methods'             => \WP_REST_Server::READABLE,
				'callback'            => [ self::class, 'list_blocks' ],
				'permission_callback' => [ self::class, 'can_manage' ],
			],
			[
				'methods'             => \WP_REST_Server::CREATABLE,
				'callback'            => [ self::class, 'create_block' ],
				'permission_callback' => [ self::class, 'can_manage' ],
			],
		] );

		register_rest_route( self::NS, '/blocks/(?P<id>\d+)', [
			[
				'methods'             => \WP_REST_Server::READABLE,
				'callback'            => [ self::class, 'get_block' ],
				'permission_callback' => [ self::class, 'can_manage' ],
			],
			[
				'methods'             => \WP_REST_Server::EDITABLE,
				'callback'            => [ self::class, 'update_block' ],
				'permission_callback' => [ self::class, 'can_manage' ],
			],
			[
				'methods'             => \WP_REST_Server::DELETABLE,
				'callback'            => [ self::class, 'delete_block' ],
				'permission_callback' => [ self::class, 'can_manage' ],
			],
		] );

		register_rest_route( self::NS, '/blocks/(?P<id>\d+)/duplicate', [
			'methods'             => \WP_REST_Server::CREATABLE,
			'callback'            => [ self::class, 'duplicate_block' ],
			'permission_callback' => [ self::class, 'can_manage' ],
		] );

		register_rest_route( self::NS, '/blocks/(?P<id>\d+)/export', [
			'methods'             => \WP_REST_Server::READABLE,
			'callback'            => [ self::class, 'export_block' ],
			'permission_callback' => [ self::class, 'can_manage' ],
		] );

		// Bundle export: every registered block as a JSON definitions document.
		register_rest_route( self::NS, '/export', [
			'methods'             => \WP_REST_Server::READABLE,
			'callback'            => [ self::class, 'export_all' ],
			'permission_callback' => [ self::class, 'can_manage' ],
		] );

		// Import a JSON definitions document (the AI-authored file) into the store.
		register_rest_route( self::NS, '/import', [
			'methods'             => \WP_REST_Server::CREATABLE,
			'callback'            => [ self::class, 'import' ],
			'permission_callback' => [ self::class, 'can_manage' ],
		] );

	}

	public static function can_manage(): bool {
		return current_user_can( 'manage_options' );
	}


	/* ---- handlers ------------------------------------------------------- */

	public static function list_blocks(): \WP_REST_Response {
		$blocks = array_map( [ self::class, 'decorate' ], Store::all() );
		return new \WP_REST_Response( $blocks, 200 );
	}

	public static function get_block( \WP_REST_Request $req ) {
		$config = Store::get( (int) $req['id'] );
		if ( ! $config ) {
			return new \WP_Error( 'sb_not_found', __( 'Block not found.', 'syntaxionblocks' ), [ 'status' => 404 ] );
		}
		return new \WP_REST_Response( self::decorate( $config ), 200 );
	}

	public static function create_block( \WP_REST_Request $req ) {
		return self::write( $req, null );
	}

	public static function update_block( \WP_REST_Request $req ) {
		$id = (int) $req['id'];
		if ( ! Store::get( $id ) ) {
			return new \WP_Error( 'sb_not_found', __( 'Block not found.', 'syntaxionblocks' ), [ 'status' => 404 ] );
		}
		return self::write( $req, $id );
	}

	public static function delete_block( \WP_REST_Request $req ) {
		$id = (int) $req['id'];
		if ( ! Store::delete( $id ) ) {
			return new \WP_Error( 'sb_not_found', __( 'Block not found.', 'syntaxionblocks' ), [ 'status' => 404 ] );
		}
		return new \WP_REST_Response( [ 'deleted' => true, 'id' => $id ], 200 );
	}

	public static function duplicate_block( \WP_REST_Request $req ) {
		$config = Store::get( (int) $req['id'] );
		if ( ! $config ) {
			return new \WP_Error( 'sb_not_found', __( 'Block not found.', 'syntaxionblocks' ), [ 'status' => 404 ] );
		}

		$config['slug']  = self::unique_slug( $config['slug'] . '-copy' );
		$config['name']  = 'syntaxionblocks/' . $config['slug'];
		$config['title'] = trim( ( $config['title'] ?? '' ) . ' (copy)' );
		unset( $config['_id'], $config['_status'], $config['_source'], $config['_conflict'] );

		$result = Store::save( $config, null );
		if ( is_wp_error( $result ) ) {
			return $result;
		}
		return new \WP_REST_Response( self::decorate( Store::get( (int) $result ) ), 201 );
	}

	public static function export_block( \WP_REST_Request $req ) {
		$config = Store::get( (int) $req['id'] );
		if ( ! $config ) {
			return new \WP_Error( 'sb_not_found', __( 'Block not found.', 'syntaxionblocks' ), [ 'status' => 404 ] );
		}
		return new \WP_REST_Response( [
			'php'  => Exporter::to_php( $config ),
			'json' => Exporter::to_json( $config ),
		], 200 );
	}

	/**
	 * Blocks as a JSON definitions document. `source=db` (the default, used by
	 * the admin's Export button) exports the admin-managed DB blocks — the field
	 * setup you move between environments. `source=all` also includes
	 * code-registered blocks.
	 */
	public static function export_all( \WP_REST_Request $req ): \WP_REST_Response {
		$source  = $req->get_param( 'source' ) === 'all' ? 'all' : 'db';
		$configs = $source === 'all' ? array_values( Registry::all() ) : Store::all();
		$pages   = [];

		return new \WP_REST_Response( [
			'json'         => Exporter::bundle( $configs, $pages ),
			'count'        => count( $configs ),
			'optionsCount' => count( $pages ),
		], 200 );
	}

	/**
	 * Import a JSON definitions document. Accepts the parsed body directly (a
	 * `blocks` array or the full envelope), so callers can POST JSON straight in.
	 */
	public static function import( \WP_REST_Request $req ) {
		$dry    = (bool) $req->get_param( 'dry_run' );
		$body   = $req->get_json_params();
		$result = is_array( $body )
			? Importer::from_array( $body, $dry )
			: Importer::from_json( (string) $req->get_body(), $dry );

		if ( is_wp_error( $result ) ) {
			return $result;
		}
		return new \WP_REST_Response( $result, 200 );
	}


	/** Append -2, -3, … until the slug is free. */
	protected static function unique_slug( string $base ): string {
		$base = sanitize_title( $base );
		$slug = $base;
		$n    = 2;
		while ( Store::slug_exists( $slug, null ) ) {
			$slug = $base . '-' . $n;
			$n++;
		}
		return $slug;
	}

	protected static function write( \WP_REST_Request $req, ?int $id ) {
		$config = self::sanitize_config( (array) $req->get_json_params() );

		if ( $config['slug'] === '' ) {
			return new \WP_Error( 'sb_invalid', __( 'A slug is required.', 'syntaxionblocks' ), [ 'status' => 400 ] );
		}
		if ( Store::slug_exists( $config['slug'], $id ) ) {
			return new \WP_Error( 'sb_dupe_slug', __( 'That slug is already in use.', 'syntaxionblocks' ), [ 'status' => 409 ] );
		}

		$result = Store::save( $config, $id );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return new \WP_REST_Response( self::decorate( Store::get( (int) $result ) ), $id ? 200 : 201 );
	}

	/** Add UI-only flags to a stored config on the way out. */
	protected static function decorate( array $config ): array {
		$config['_conflict'] = Store::is_conflicted( $config['name'] ?? '' );
		return $config;
	}

	/* ---- sanitization --------------------------------------------------- */

	public static function sanitize_config( array $in ): array {
		$slug   = sanitize_title( $in['slug'] ?? ( $in['name'] ?? '' ) );
		$fields = self::sanitize_fields( $in['fields'] ?? [], 0 );

		$out = [
			'name'        => 'syntaxionblocks/' . $slug,
			'slug'        => $slug,
			'title'       => sanitize_text_field( $in['title'] ?? '' ),
			'description' => sanitize_text_field( $in['description'] ?? '' ),
			// Icon is derived from the fields, never user-selected.
			'icon'        => self::derive_icon( $fields ),
			'category'    => sanitize_key( $in['category'] ?? 'widgets' ),
			'supports'    => self::sanitize_supports( $in['supports'] ?? [] ),
			'fields'      => $fields,
		];

		return $out;
	}

	protected static function sanitize_supports( $in ): array {
		$in       = is_array( $in ) ? $in : [];
		$supports = [];

		if ( ! empty( $in['align'] ) ) {
			// Accept `true` or an array of alignments.
			if ( is_array( $in['align'] ) ) {
				$allowed           = [ 'left', 'center', 'right', 'wide', 'full' ];
				$supports['align'] = array_values( array_intersect( $allowed, array_map( 'sanitize_key', $in['align'] ) ) );
			} else {
				$supports['align'] = true;
			}
		}
		if ( ! empty( $in['anchor'] ) ) {
			$supports['anchor'] = true;
		}

		return $supports;
	}

	/**
	 * @param int $depth Nesting level of this field list — 0 for a block's own
	 *                   fields, +1 for each repeater row or flexible layout
	 *                   entered. Containers are allowed until MAX_NESTING.
	 */
	protected static function sanitize_fields( $in, int $depth = 0 ): array {
		if ( ! is_array( $in ) ) {
			return [];
		}

		$fields = [];
		foreach ( $in as $raw ) {
			if ( ! is_array( $raw ) ) {
				continue;
			}

			$name = sanitize_key( $raw['name'] ?? '' );
			$type = $raw['type'] ?? 'text';
			if ( $name === '' || ! in_array( $type, self::FIELD_TYPES, true ) ) {
				continue;
			}
			// A Pro-only type reaching the free edition — an import of a JSON file
			// exported from Pro, most likely. Drop the field rather than
			// collapsing it to text: a repeater flattened into a single string is
			// silent data loss, and an absent field is at least visibly absent.
			// The importer's review step is what tells the user this happened.
			if ( ! Edition::has_field_type( $type ) ) {
				continue;
			}
			if ( $depth >= self::MAX_NESTING && in_array( $type, self::CONTAINER_TYPES, true ) ) {
				$type = 'text'; // collapse a container past the nesting cap to a plain field
			}

			$field = [
				'name'  => $name,
				'label' => sanitize_text_field( $raw['label'] ?? $name ),
				'type'  => $type,
			];

			switch ( $type ) {
				case 'toggle':
					$field['default'] = ! empty( $raw['default'] );
					break;
				case 'number':
					if ( isset( $raw['default'] ) && $raw['default'] !== '' ) {
						$field['default'] = is_numeric( $raw['default'] ) ? $raw['default'] + 0 : 0;
					}
					break;
				case 'range':
					foreach ( [ 'min', 'max', 'step' ] as $k ) {
						if ( isset( $raw[ $k ] ) && $raw[ $k ] !== '' && is_numeric( $raw[ $k ] ) ) {
							$field[ $k ] = $raw[ $k ] + 0;
						}
					}
					if ( isset( $raw['default'] ) && $raw['default'] !== '' && is_numeric( $raw['default'] ) ) {
						$field['default'] = $raw['default'] + 0;
					}
					break;
				case 'email':
				case 'url':
				case 'date':
				case 'color':
					if ( isset( $raw['default'] ) && $raw['default'] !== '' ) {
						$field['default'] = sanitize_text_field( $raw['default'] );
					}
					break;
				case 'select':
				case 'radio':
					$field['options'] = self::sanitize_options( $raw['options'] ?? [] );
					if ( isset( $raw['default'] ) && $raw['default'] !== '' ) {
						$field['default'] = sanitize_text_field( $raw['default'] );
					}
					break;
				case 'checkbox':
					$field['options'] = self::sanitize_options( $raw['options'] ?? [] );
					break;
				case 'post':
					$types = is_array( $raw['postTypes'] ?? null ) ? $raw['postTypes'] : [];
					$types = array_values( array_filter( array_map( 'sanitize_key', $types ) ) );
					$field['postTypes'] = $types ?: [ 'post' ];
					$field['multiple']  = ! empty( $raw['multiple'] );
					break;
				case 'taxonomy':
					$tax                = sanitize_key( $raw['taxonomy'] ?? '' );
					$field['taxonomy']  = $tax ?: 'category';
					$field['multiple']  = ! empty( $raw['multiple'] );
					break;
				case 'user':
					$field['multiple'] = ! empty( $raw['multiple'] );
					break;
				case 'image':
				case 'file':
				case 'link':
					// object value, no scalar default
					break;
				default: // text, textarea, rich
					if ( isset( $raw['default'] ) && $raw['default'] !== '' ) {
						$field['default'] = sanitize_textarea_field( $raw['default'] );
					}
					break;
			}

			// Conditional logic is available on every field type.
			$conditions = self::sanitize_conditions( $raw['conditions'] ?? [] );
			if ( $conditions ) {
				$field['conditions'] = $conditions;
				$logic                     = $raw['conditionsLogic'] ?? 'all';
				$field['conditionsLogic']  = in_array( $logic, [ 'all', 'any' ], true ) ? $logic : 'all';
			}

			$fields[] = $field;
		}

		return $fields;
	}


	/**
	 * Show/hide rules for one field.
	 *
	 * The list holds two shapes, and which one an entry is is decided by its
	 * keys, not by a discriminator field:
	 *
	 *   rule  — { field, operator, value }, pointing at a *sibling* field by
	 *           name (block fields for a top-level field, same-row subfields
	 *           inside a repeater).
	 *   group — { logic, conditions[] }, combining its own nested entries with
	 *           `all` or `any` independently of the level above it. This is what
	 *           makes `[A AND B] OR [C]` expressible.
	 *
	 * A flat list of rules — every setup saved before groups existed — is still
	 * exactly what it was, so nothing needs migrating.
	 *
	 * @param int $depth Nesting level, +1 per group entered. Groups past
	 *                   MAX_CONDITION_DEPTH are dropped.
	 */
	protected static function sanitize_conditions( $in, int $depth = 0 ): array {
		if ( ! is_array( $in ) ) {
			return [];
		}
		$out = [];
		foreach ( $in as $entry ) {
			if ( ! is_array( $entry ) ) {
				continue;
			}

			// A group carries its own nested list; a rule names a field.
			if ( isset( $entry['conditions'] ) && is_array( $entry['conditions'] ) ) {
				if ( $depth >= self::MAX_CONDITION_DEPTH ) {
					continue;
				}
				$nested = self::sanitize_conditions( $entry['conditions'], $depth + 1 );
				if ( ! $nested ) {
					continue; // an empty group would always pass — drop it
				}
				$logic = $entry['logic'] ?? 'all';
				$out[] = [
					'logic'      => in_array( $logic, [ 'all', 'any' ], true ) ? $logic : 'all',
					'conditions' => $nested,
				];
				continue;
			}

			$name = sanitize_key( $entry['field'] ?? '' );
			$op   = $entry['operator'] ?? '==';
			if ( $name === '' || ! in_array( $op, self::CONDITION_OPS, true ) ) {
				continue;
			}
			$out[] = [
				'field'    => $name,
				'operator' => $op,
				'value'    => sanitize_text_field( (string) ( $entry['value'] ?? '' ) ),
			];
		}
		return $out;
	}

	protected static function sanitize_options( $in ): array {
		if ( ! is_array( $in ) ) {
			return [];
		}
		$options = [];
		foreach ( $in as $opt ) {
			if ( ! is_array( $opt ) ) {
				continue;
			}
			$value = sanitize_text_field( $opt['value'] ?? '' );
			if ( $value === '' ) {
				continue;
			}
			$options[] = [
				'value' => $value,
				'label' => sanitize_text_field( $opt['label'] ?? $value ),
			];
		}
		return $options;
	}
}
