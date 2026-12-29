<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * Imports a JSON block-definitions file into the DB-backed block store — the
 * "AI writes a file, the plugin loads it" path. The file format is described by
 * schema/syntaxionblocks-blocks.schema.json and produced by Exporter::bundle().
 *
 * A document may carry `blocks`, `optionsPages`, or both.
 *
 * Every incoming block is run through Rest::sanitize_config() before it touches
 * the database, so an imported file is held to exactly the same rules as a block
 * built by hand in the admin field builder — unknown field types are dropped,
 * containers may not nest past the depth cap, icons are re-derived, and so on.
 *
 * Blocks are matched to existing stored blocks by slug: a matching slug is
 * updated in place, a new slug is created. Code-registered blocks are never
 * touched (they live in theme files, not the database); importing a slug that a
 * code block already owns still creates the DB row, but the code block keeps
 * winning at render time, exactly as it does for admin-built blocks.
 */
class Importer {

	/**
	 * Parse and import a JSON string. Returns a summary array on success or a
	 * WP_Error on a malformed document.
	 *
	 * @param bool $dry_run When true, validate and report without writing.
	 * @return array{created:string[],updated:string[],skipped:array<int,array{name:string,reason:string}>,dropped:array<int,array{name:string,reason:string}>,optionsCreated:string[],optionsUpdated:string[]}|\WP_Error
	 */
	public static function from_json( string $json, bool $dry_run = false ) {
		$data = json_decode( $json, true );
		if ( ! is_array( $data ) ) {
			return new \WP_Error(
				'sb_import_json',
				__( 'The file is not valid JSON.', 'syntaxionblocks' ),
				[ 'status' => 400 ]
			);
		}
		return self::from_array( $data, $dry_run );
	}

	/**
	 * Import an already-decoded definitions document.
	 *
	 * Accepts either the full envelope ( { "blocks": [ … ] } ) or a bare array of
	 * block definitions, so a hand-written or AI-emitted file that skips the
	 * wrapper still imports.
	 *
	 * @return array{created:string[],updated:string[],skipped:array<int,array{name:string,reason:string}>,dropped:array<int,array{name:string,reason:string}>,optionsCreated:string[],optionsUpdated:string[]}|\WP_Error
	 */
	public static function from_array( array $data, bool $dry_run = false ) {
		$blocks = self::extract_blocks( $data );
		$pages  = ( isset( $data['optionsPages'] ) && is_array( $data['optionsPages'] ) )
			? $data['optionsPages']
			: null;

		// A file may carry blocks, options pages, or both — but something.
		if ( $blocks === null && $pages === null ) {
			return new \WP_Error(
				'sb_import_shape',
				__( 'No "blocks" or "optionsPages" array found in the definitions file.', 'syntaxionblocks' ),
				[ 'status' => 400 ]
			);
		}

		$result = [
			'created'        => [],
			'updated'        => [],
			'skipped'        => [],
			'dropped'        => [],
			'optionsCreated' => [],
			'optionsUpdated' => [],
		];

		if ( $pages !== null ) {
				// A file exported from Pro, imported into the free edition. Say so
				// rather than importing pages the site has no screen for.
				foreach ( $pages as $raw ) {
					$result['skipped'][] = [
						'name'   => is_array( $raw ) ? (string) ( $raw['slug'] ?? $raw['title'] ?? '?' ) : '?',
						'reason' => __( 'this plugin has no options pages (they are part of SyntaxionBlocks Pro, a separate plugin)', 'syntaxionblocks' ),
					];
				}
		}

		foreach ( (array) $blocks as $raw ) {
			if ( ! is_array( $raw ) ) {
				$result['skipped'][] = [ 'name' => '?', 'reason' => 'not an object' ];
				continue;
			}

			// Sanitizing drops field types this edition can't save. That is the
			// right outcome — a repeater flattened into a text field would be
			// silent data loss — but it must not be a *silent* outcome, so note
			// what is about to go before it goes.
			self::note_dropped_fields( $raw, $result );

			$config = Rest::sanitize_config( $raw );

			if ( $config['slug'] === '' ) {
				$result['skipped'][] = [
					'name'   => (string) ( $raw['name'] ?? $raw['title'] ?? '?' ),
					'reason' => 'missing or invalid name',
				];
				continue;
			}
			if ( empty( $config['fields'] ) ) {
				$result['skipped'][] = [ 'name' => $config['slug'], 'reason' => 'no valid fields' ];
				continue;
			}

			$existing_id = Store::find_by_slug( $config['slug'] );

			if ( $dry_run ) {
				$result[ $existing_id ? 'updated' : 'created' ][] = $config['slug'];
				continue;
			}

			$saved = Store::save( $config, $existing_id );
			if ( is_wp_error( $saved ) ) {
				$result['skipped'][] = [ 'name' => $config['slug'], 'reason' => $saved->get_error_message() ];
				continue;
			}

			$result[ $existing_id ? 'updated' : 'created' ][] = $config['slug'];
		}

		return $result;
	}

	/**
	 * Record any fields this edition cannot save, so the review step can show them.
	 *
	 * Recursive, because a repeater's subfields and a flexible layout's fields are
	 * where a Pro-only type most often hides — a document whose top level looks
	 * entirely ordinary can still lose half its structure two levels down.
	 *
	 * @param array $result Mutated in place; entries are added to `dropped`.
	 */
	protected static function note_dropped_fields( array $raw, array &$result, string $prefix = '' ): void {
		$owner  = $prefix !== '' ? $prefix : (string) ( $raw['name'] ?? $raw['slug'] ?? $raw['title'] ?? '?' );
		$fields = $raw['fields'] ?? $raw['subfields'] ?? [];
		if ( ! is_array( $fields ) ) {
			return;
		}

		foreach ( $fields as $field ) {
			if ( ! is_array( $field ) ) {
				continue;
			}
			$type = (string) ( $field['type'] ?? '' );
			$name = (string) ( $field['name'] ?? '?' );

			if ( $type !== '' && ! Edition::has_field_type( $type ) ) {
				$result['dropped'][] = [
					'name'   => $owner . '.' . $name,
					/* translators: %s: a field type, e.g. "repeater". */
					'reason' => sprintf( __( 'this plugin has no %s field type (it is part of SyntaxionBlocks Pro, a separate plugin)', 'syntaxionblocks' ), $type ),
				];
				// Its subfields go with it; no point listing each one separately.
				continue;
			}

			self::note_dropped_fields( $field, $result, $owner . '.' . $name );

			// A flexible field's fields live one level further in, under each layout.
			foreach ( (array) ( $field['layouts'] ?? [] ) as $layout ) {
				if ( is_array( $layout ) ) {
					$label = (string) ( $layout['name'] ?? '?' );
					self::note_dropped_fields( $layout, $result, $owner . '.' . $name . '.' . $label );
				}
			}
		}
	}


	/** Pull the block list out of either the envelope or a bare array. */
	protected static function extract_blocks( array $data ): ?array {
		if ( isset( $data['blocks'] ) && is_array( $data['blocks'] ) ) {
			return $data['blocks'];
		}
		// A bare list of block objects (no envelope).
		if ( $data === [] || array_keys( $data ) === range( 0, count( $data ) - 1 ) ) {
			return $data;
		}
		return null;
	}
}
