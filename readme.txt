=== SyntaxionBlocks ===
Contributors: syntaxion
Tags: custom fields, blocks, block editor, field builder, developer
Requires at least: 6.5
Tested up to: 7.1
Requires PHP: 8.0
Stable tag: 1.6.1
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Build Gutenberg blocks in PHP or a visual builder. Includes an AI guide, JSON schema and WP-CLI tools for Codex and Claude Code.

== Description ==

SyntaxionBlocks turns a group of fields into a real Gutenberg block. You define the
fields, it generates the editing interface, and your theme renders the front end
with an ordinary PHP template. No `block.json` per block, no React component per
block, and no build step.

Everything in this plugin works as soon as you activate it: the field builder,
19 field types, conditional logic, theme templates, the helper functions and the
WP-CLI toolkit. There is no key to enter, no trial period, no usage limit, and
the plugin contacts no external server.

There are two ways to define a block, and they use the same pipeline:

1. **In code.** Call `syntaxionblocks_register_block()` from a theme or mu-plugin.
   Your field definitions live in version control — no database rows.
2. **In the admin.** Build the block visually under the SyntaxionBlocks menu. Export
   it to PHP later if you want to graduate it into code.

If a block is defined both ways, the code version wins and the saved one is
flagged as inactive.

= The template is yours =

Templates resolve from your theme first, so a block's markup is a normal PHP
file you fully control:

`yourtheme/syntaxionblocks/callout.php`

    <div <?php echo get_block_wrapper_attributes(); ?>>
        <h2><?php syntaxionblocks_the_field( 'heading' ); ?></h2>
        <?php echo wp_kses_post( syntaxionblocks_field( 'body' ) ); ?>
        <?php echo syntaxionblocks_link_html( 'cta', [ 'class' => 'btn' ] ); ?>
    </div>

If no template exists yet, the block falls back to generic markup so it still
renders while you build.

= Field types =

Text, textarea, rich text, number, range, email, URL, date, colour, toggle,
select, radio, checkbox, image, file, link, post relation, taxonomy and user.

= Conditional logic =

Every field can be shown or hidden based on another field's value, using
`==`, `!=`, `contains`, `>`, `<`, `has no value` or `has any value`, combined
with all/any. Rules can be gathered into nested groups, so `[A and B] or C` is
one set of rules rather than two fields.

= Template helpers =

`syntaxionblocks_field()`, `syntaxionblocks_the_field()`, `syntaxionblocks_image()`,
`syntaxionblocks_file()`, `syntaxionblocks_link()`, `syntaxionblocks_link_html()`,
`syntaxionblocks_posts()`, `syntaxionblocks_terms()`, `syntaxionblocks_users()` and friends.

= AI Developer Kit =

Try the [interactive testimonial demo](https://syntaxionblocks.com/#ai) and copy the prompt into Codex or Claude Code in a local WordPress project. The [walkthrough](https://syntaxionblocks.com/docs.html#ai) covers registration, theme templates and testing in Gutenberg. All three sample fields work in Free. Your coding assistant runs separately and may charge for usage.

The plugin bundles an
`AGENTS.md` API guide written for LLMs, a JSON Schema for a portable
block-definitions file, and WP-CLI commands to import that file, export existing
blocks, and print a starter theme template for a block:

`wp syntaxionblocks import blocks.json` · `wp syntaxionblocks scaffold promo` ·
`wp syntaxionblocks export --format=json` · `wp syntaxionblocks ai-guide --cat`

`export` and `scaffold` print to the terminal and never write files; redirect the
output wherever you want it, for example
`wp syntaxionblocks scaffold promo > wp-content/themes/mytheme/syntaxionblocks/promo.php`.

= SyntaxionBlocks Pro =

SyntaxionBlocks Pro is a separate plugin, sold at https://syntaxionblocks.com/,
which adds repeater, flexible content and gallery fields and options pages. None
of its code is in this plugin, and nothing in this plugin depends on it.

= Documentation =

The manual is at https://syntaxionblocks.com/docs.html — every field type and its
configuration, conditional logic, the template helpers and the WP-CLI commands.

= Source =

The full, unminified source ships in the plugin: PHP in `includes/`, the
admin screens in `admin/`, and the block editor's source in `src/`, which
`npm install && npm run build` compiles into `build/`.

== Installation ==

1. Install it through Plugins → Add New, or upload it to
   `/wp-content/plugins/syntaxionblocks`.
2. Activate it. There is no build step and nothing to configure.
3. Create a block under the **SyntaxionBlocks** menu, or register one in code with
   `syntaxionblocks_register_block()`.
4. Add `yourtheme/syntaxionblocks/{slug}.php` to control the front-end markup.

Full instructions, with every field type and template helper, are at
https://syntaxionblocks.com/docs.html

== Frequently Asked Questions ==

= Where is the documentation? =

At https://syntaxionblocks.com/docs.html — the whole manual on one page. Inside the
plugin, `docs/AGENTS.md` is the same API written for an AI coding assistant; print it
with `wp syntaxionblocks ai-guide --cat`.

= Do I need to know React? =

No. That is the point of the plugin. The editing interface is generated from
your field definitions, and the front end is a PHP template.

= Do I need a build step? =

No. The plugin ships ready to run. The JSX source is included if you would
rather build it yourself with `@wordpress/scripts`.

= Where is my block's data stored? =

In the block's attributes, in post content — not in post meta. Each field group
is a real dynamic block, so the data travels with the block. Blocks built in the
admin are stored as private posts of the `syntaxion_block` post type.

= Can I move a block I built in the admin into code? =

Yes. Open it under the SyntaxionBlocks menu and choose **Export PHP**. It generates
the `syntaxionblocks_register_block()` call, ready to paste into your theme.

= Does the plugin write files? =

No. `wp syntaxionblocks scaffold` and `wp syntaxionblocks export` print their
output to the terminal; where it goes is up to you.

= What happens if I deactivate the plugin? =

Blocks stop rendering, because the plugin owns the render callback. Your content
is not deleted — it stays in post content as block markup and returns when the
plugin is reactivated.

= Does this send any data anywhere? =

No. The plugin makes no external requests: not for fonts, not for telemetry,
not for update checks (WordPress.org handles updates). Your content never leaves
your site.

= I imported a definitions file and some fields were left out. Why? =

Definitions files exported from SyntaxionBlocks Pro can contain repeater,
flexible content or gallery fields, or options pages. This plugin has no code
for those, so it imports everything else and lists exactly which fields it left
out rather than shrinking the file quietly.

== Screenshots ==

1. The field builder — define a block's fields, types and conditional logic.
2. Editing a block in the post editor, with fields generated from the group.

== Changelog ==

= 1.6.1 =
* First release on WordPress.org.
* `wp syntaxionblocks scaffold` and `wp syntaxionblocks export` print to the
  terminal instead of writing files.
* Blocks built in the admin are stored as the `syntaxion_block` post type, whose
  name fits WordPress's 20-character limit.

== Upgrade Notice ==

= 1.6.1 =
First release on WordPress.org.
