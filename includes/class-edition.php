<?php
/**
 * Which field types and features this build of SyntaxionBlocks contains.
 *
 * Two plugins are built from this one source tree: SyntaxionBlocks, listed on
 * WordPress.org, and SyntaxionBlocks Pro, a separate plugin sold on
 * syntaxionblocks.com. Pro contains four things this plugin does not — the
 * `repeater`, `flexible` and `gallery` fields and options pages — and nothing
 * else differs.
 *
 * The code for those four features is not in the WordPress.org build at all:
 * bin/build-plugin.sh deletes every `@pro` block and the Pro-only files. Both
 * plugins are complete the moment they activate, with no key entered and no
 * server reachable, and nothing here may ever depend on one.
 *
 * What the WordPress.org build keeps is the *names* of the Pro field types, so
 * it can recognise a field it has no code for — in an import, or from a theme
 * written for Pro — and leave it out with a clear message rather than mistake
 * it for junk.
 *
 * @package SyntaxionBlocks
 */

namespace SyntaxionBlocks;

defined( 'ABSPATH' ) || exit;

final class Edition {

	const FREE = 'free';
	const PRO  = 'pro';

	/** Field types that only the separate SyntaxionBlocks Pro plugin contains. */
	const PRO_FIELD_TYPES = [ 'repeater', 'flexible', 'gallery' ];

	/** Where to read about SyntaxionBlocks Pro. */
	const PRO_URL = 'https://syntaxionblocks.com/';

	/**
	 * 'pro' in the Pro plugin, 'free' in the WordPress.org plugin. Fixed when the
	 * zip is built: the WordPress.org build contains only the last line.
	 */
	public static function current(): string {
		return self::FREE;
	}

	public static function is_pro(): bool {
		return self::current() === self::PRO;
	}

	public static function is_free(): bool {
		return ! self::is_pro();
	}

	/** 'SyntaxionBlocks' or 'SyntaxionBlocks Pro', for anywhere a screen names the plugin. */
	public static function label(): string {
		return self::is_pro() ? 'SyntaxionBlocks Pro' : 'SyntaxionBlocks';
	}

	/** Does this plugin contain code for this field type? */
	public static function has_field_type( string $type ): bool {
		return self::is_pro() || ! in_array( $type, self::PRO_FIELD_TYPES, true );
	}

	/** Does this plugin contain options pages? */
	public static function has_options_pages(): bool {
		return self::is_pro();
	}

	/**
	 * The one plain line that says what the separate Pro plugin contains, shown
	 * where someone would otherwise wonder where a repeater went.
	 */
	public static function pro_note(): string {
		return __( 'Repeater, flexible content and gallery fields, and options pages, are in SyntaxionBlocks Pro, a separate plugin.', 'syntaxionblocks' );
	}
}
