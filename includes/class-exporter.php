<?php
namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

/**
 * Turns a stored block config into copy-paste-ready config-as-code PHP — the
 * "graduate a DB block to version control" path. Output mirrors the README
 * example: a syntaxionblocks_register_block() call wrapped in an init hook.
 */
class Exporter {

	public static function to_php( array $config ): string {
		$arr = self::register_array( $config );
		// Depth 2 so array items nest under the (1-tab-indented) register call.
		$body = self::export_value( $arr, 2 );

		return "add_action( 'init', function () {\n"
			. "\tsyntaxionblocks_register_block( {$body} );\n"
			. "}, 5 );\n";
	}

	/**
	 * One block as the clean array a JSON definitions file carries. Same shape
	 * as the PHP export, minus the register-call wrapper.
	 */
	public static function to_array( array $config ): array {
		return self::register_array( $config );
	}

	/** One block as a pretty-printed JSON block-definitions file. */
	public static function to_json( array $config ): string {
		return self::bundle( [ $config ] );
	}

	/**
	 * A set of blocks as a JSON block-definitions file (the format the importer
	 * and `wp syntaxionblocks import` consume, and the JSON Schema in
	 * schema/syntaxionblocks-blocks.schema.json describes).
	 */
	public static function bundle( array $configs, array $options_pages = [] ): string {
		$doc = [
			'$schema'     => 'https://syntaxionblocks.com/schema/syntaxionblocks-blocks.schema.json',
			'syntaxionblocks' => '1.0',
			'blocks'      => array_values( array_map( [ self::class, 'register_array' ], $configs ) ),
		];


		return wp_json_encode( $doc, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) . "\n";
	}

	/** Build the clean array passed to syntaxionblocks_register_block(), key-ordered, empties dropped. */
	protected static function register_array( array $config ): array {
		$out = [
			'name'  => $config['slug'] ?? ltrim( strrchr( $config['name'] ?? '', '/' ), '/' ),
			'title' => $config['title'] ?? '',
		];

		if ( ! empty( $config['description'] ) ) {
			$out['description'] = $config['description'];
		}
		if ( ! empty( $config['icon'] ) && $config['icon'] !== 'block-default' ) {
			$out['icon'] = $config['icon'];
		}
		if ( ! empty( $config['category'] ) ) {
			$out['category'] = $config['category'];
		}
		if ( ! empty( $config['supports'] ) ) {
			$out['supports'] = $config['supports'];
		}

		$out['fields'] = array_map( [ self::class, 'field_array' ], $config['fields'] ?? [] );

		return $out;
	}

	protected static function field_array( array $field ): array {
		$out = [
			'name'  => $field['name'] ?? '',
			'label' => $field['label'] ?? '',
			'type'  => $field['type'] ?? 'text',
		];

		if ( array_key_exists( 'default', $field ) && $field['default'] !== '' && $field['default'] !== null ) {
			$out['default'] = $field['default'];
		}
		if ( ! empty( $field['options'] ) ) {
			$out['options'] = array_map( function ( $o ) {
				return [ 'value' => $o['value'], 'label' => $o['label'] ];
			}, $field['options'] );
		}
		foreach ( [ 'postTypes', 'taxonomy', 'multiple' ] as $k ) {
			if ( isset( $field[ $k ] ) ) {
				$out[ $k ] = $field[ $k ];
			}
		}
		if ( ! empty( $field['conditions'] ) ) {
			$out['conditions']      = $field['conditions'];
			$out['conditionsLogic'] = $field['conditionsLogic'] ?? 'all';
		}

		return $out;
	}


	/* ---- pretty printer (short-array syntax) ---------------------------- */

	protected static function export_value( $value, int $depth ): string {
		if ( is_bool( $value ) ) {
			return $value ? 'true' : 'false';
		}
		if ( is_int( $value ) || is_float( $value ) ) {
			return (string) $value;
		}
		if ( is_null( $value ) ) {
			return 'null';
		}
		if ( ! is_array( $value ) ) {
			return "'" . self::esc( (string) $value ) . "'";
		}

		if ( $value === [] ) {
			return '[]';
		}

		$is_list = array_keys( $value ) === range( 0, count( $value ) - 1 );
		$indent  = str_repeat( "\t", $depth );
		$close   = str_repeat( "\t", $depth - 1 );
		$lines   = [];

		foreach ( $value as $k => $v ) {
			$rendered = self::export_value( $v, $depth + 1 );
			if ( $is_list ) {
				$lines[] = $indent . $rendered;
			} else {
				$lines[] = $indent . "'" . self::esc( (string) $k ) . "' => " . $rendered;
			}
		}

		return "[\n" . implode( ",\n", $lines ) . ",\n" . $close . ']';
	}

	protected static function esc( string $s ): string {
		return str_replace( [ '\\', "'" ], [ '\\\\', "\\'" ], $s );
	}
}
