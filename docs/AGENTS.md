# SyntaxionBlocks — guide for AI coding assistants

You are helping a developer add **SyntaxionBlocks** blocks to their WordPress theme.
This file is the complete API. Read it before writing any block definition or
template — don't guess helper names, field types, or file paths; they're all
here.

SyntaxionBlocks turns a **field group** into a real Gutenberg block — or, when the
group belongs to the site rather than to a block, into an **options page** (see
that section below). There is no `block.json`, no per-block React, and no build
step. For a block you work in two places:

1. **A field definition** — the fields the block has (PHP or JSON).
2. **A render template** — a PHP file in the theme that outputs those fields.

That's the whole model. A block is a definition plus a template.

Everything is named after the product: the helpers are `syntaxionblocks_*`, blocks are
`syntaxionblocks/<name>`, templates live in the theme's `syntaxionblocks/` folder and the CLI
is `wp syntaxionblocks`. Use those names exactly.

This file is the offline copy, shipped inside the plugin so it works with no network.
The same API written for a human reader is the manual at
<https://syntaxionblocks.com/docs.html> — if the two ever disagree, the manual is the one
that gets corrected first.

---

## Editions — read this before you use a container field

SyntaxionBlocks ships in two editions, and **four things exist in only one of them**:

| | Free | Pro |
|---|---|---|
| `repeater` field | ✗ | ✓ |
| `flexible` field | ✗ | ✓ |
| `gallery` field | ✗ | ✓ |
| Options pages | ✗ | ✓ |

Everything else in this guide — the other 19 field types, conditional logic,
templates, every non-container helper, the CLI — is in both.

**Check before you write one.** `wp syntaxionblocks ai-guide` prints the edition, and
`wp syntaxionblocks ai-guide --cat` puts it in an HTML comment on the first line of
this file's output. In PHP it is `SyntaxionBlocks\Edition::is_pro()`.

If this is the **free** edition, do not emit `repeater`, `flexible` or `gallery`
fields, and do not call `syntaxionblocks_register_options_page()`. The free edition
leaves them out wherever they come from. A definitions file containing them still
imports — the blocks arrive, minus those fields, and the import tells you which
ones it left out. The same goes for code: `syntaxionblocks_register_block()` registers
the block without them, `syntaxionblocks_register_options_page()` registers nothing,
and `wp syntaxionblocks list` / `wp syntaxionblocks options` warn about what was left out.
A template written against them does not error, but renders nothing:
`syntaxionblocks_repeater()` and `syntaxionblocks_flexible()` yield no rows, `syntaxionblocks_gallery()` returns `[]`, and
`syntaxionblocks_option()` returns its default — even if a value was saved while the site ran
Pro. Model the same content with a fixed set of numbered fields
(`item_1_title`, `item_2_title`, …) if you need a small, bounded list, and say
plainly that a repeater is the right shape and is in SyntaxionBlocks Pro, a separate plugin.

If you cannot tell which edition you are on, ask. Guessing Pro produces a block
that silently loses fields; guessing Free produces a clumsy definition when a
clean one was available.

---

## The workflow

When the developer asks for a block (e.g. *"add a testimonials block with a
repeater of quotes"*), do this:

1. **Define the fields.** Prefer **config-as-code** (`syntaxionblocks_register_block()`
   in the theme) for a shipped theme, because it's version-controlled. Use
   **JSON import** when the developer wants blocks created without editing PHP.
2. **Create the template** at `theme/syntaxionblocks/{slug}.php`. Either write it by
   hand using the helpers below, or run `wp syntaxionblocks scaffold {slug}` to
   print a starter and save it there yourself
   (`wp syntaxionblocks scaffold {slug} > path/to/theme/syntaxionblocks/{slug}.php`),
   then refine it.
3. **Verify** with `wp syntaxionblocks list` — the block should appear.

The developer edits blocks in the WordPress editor; the template renders them on
the front end. You never write a React component.

---

## Defining blocks

### Option A — config-as-code (recommended for themes)

Put this in the theme's `functions.php`, `inc/blocks.php`, or an mu-plugin. Two
rules: **register on `init` at priority 5** (the plugin boots blocks at 10), and
**guard on `function_exists()`** so the theme degrades gracefully if the plugin
is off.

```php
add_action( 'init', function () {
    if ( ! function_exists( 'syntaxionblocks_register_block' ) ) {
        return;
    }

    syntaxionblocks_register_block( [
        'name'        => 'callout',            // → block syntaxionblocks/callout
        'title'       => 'Callout',
        'category'    => 'widgets',            // inserter category
        'description' => 'A heading with a button.',
        'icon'        => 'megaphone',          // any dashicon slug (code blocks only)
        'supports'    => [ 'align' => [ 'wide', 'full' ] ],
        'fields'      => [
            [ 'name' => 'heading', 'label' => 'Heading', 'type' => 'text' ],
            [ 'name' => 'body',    'label' => 'Body',    'type' => 'rich' ],
            [ 'name' => 'cta',     'label' => 'Button',  'type' => 'link' ],
        ],
    ] );
}, 5 );
```

### Option B — JSON import (a file the plugin loads)

Write a JSON file matching `schema/syntaxionblocks-blocks.schema.json`, then import
it. Imported blocks are stored in the database (equivalent to building them in
the admin field builder). Two caveats vs. code: the **icon is auto-derived**
from the first field's type (a provided `icon` is ignored), and **`supports`**
is limited to `align` and `anchor`.

```json
{
  "$schema": "https://syntaxionblocks.com/schema/syntaxionblocks-blocks.schema.json",
  "syntaxionblocks": "1.0",
  "blocks": [
    {
      "name": "callout",
      "title": "Callout",
      "category": "widgets",
      "description": "A heading with a button.",
      "fields": [
        { "name": "heading", "label": "Heading", "type": "text" },
        { "name": "body",    "label": "Body",    "type": "rich" },
        { "name": "cta",     "label": "Button",  "type": "link" }
      ]
    }
  ]
}
```

```bash
wp syntaxionblocks import blocks.json        # add --dry-run to preview
```

Both paths feed the same pipeline, so a code block and an imported block are
indistinguishable once registered. **Code wins on name conflicts:** if a code
block and an imported block share a slug, the code block is used.

---

## Field types

`name` (snake_case key) and `type` are required on every field; `label` is
recommended. The **stored value shape** column is what the template helper hands
you.

| type | extra config keys | stored value | read in template with |
|---|---|---|---|
| `text` | `default` | string | `syntaxionblocks_the_field('x')` |
| `textarea` | `default` | string | `syntaxionblocks_the_field('x')` |
| `rich` | `default` | HTML string | `echo wp_kses_post( syntaxionblocks_field('x') )` |
| `number` | `default` | number | `syntaxionblocks_the_field('x')` |
| `range` | `min`,`max`,`step`,`default` | number | `syntaxionblocks_the_field('x')` |
| `email` | `default` | string | `syntaxionblocks_field('x')` |
| `url` | `default` | string | `syntaxionblocks_field('x')` |
| `date` | `default` | string `YYYY-MM-DD` | `syntaxionblocks_field('x')` |
| `color` | `default` | string (hex) | `syntaxionblocks_field('x')` |
| `toggle` | `default` (bool) | boolean | `if ( syntaxionblocks_field('x') )` |
| `select` | `options`,`default` | string | `syntaxionblocks_the_field('x')` |
| `radio` | `options`,`default` | string | `syntaxionblocks_the_field('x')` |
| `checkbox` | `options` | array of strings | `foreach ( syntaxionblocks_field('x', []) ...)` |
| `image` | — | `{id,url,alt}` \| null | `syntaxionblocks_image('x')` |
| `gallery` **(Pro)** | `min`,`max` | array of `{id,url,alt}` | `syntaxionblocks_gallery('x')` |
| `file` | — | `{id,url,filename,mime}` \| null | `syntaxionblocks_file('x')` |
| `link` | — | `{url,label,opensInNewTab}` \| null | `syntaxionblocks_link('x')` / `syntaxionblocks_link_html('x')` |
| `repeater` **(Pro)** | `subfields`,`rowLabel`,`min`,`max`,`layout` | array of rows | `syntaxionblocks_repeater('x')` |
| `flexible` **(Pro)** | `layouts`,`min`,`max` | array of rows | `syntaxionblocks_flexible('x')` |
| `post` | `postTypes`,`multiple` | int, or int[] if `multiple` | `syntaxionblocks_posts('x')` / `syntaxionblocks_post('x')` |
| `taxonomy` | `taxonomy`,`multiple` | int, or int[] if `multiple` | `syntaxionblocks_terms('x')` / `syntaxionblocks_term('x')` |
| `user` | `multiple` | int, or int[] if `multiple` | `syntaxionblocks_users('x')` / `syntaxionblocks_user('x')` |

**`options`** (select/radio/checkbox): `[ { "value": "a", "label": "A" }, … ]`.

**`repeater`** *(Pro)* repeats a set of `subfields` per row. Iterate with
`syntaxionblocks_repeater()` and read each row's subfields with the `syntaxionblocks_sub_*` helpers:

```php
[
    'name'      => 'bullets',
    'label'     => 'Bullets',
    'type'      => 'repeater',
    'rowLabel'  => 'Bullet',      // "Add Bullet" button
    'subfields' => [
        [ 'name' => 'icon', 'label' => 'Icon', 'type' => 'image' ],
        [ 'name' => 'text', 'label' => 'Text', 'type' => 'text' ],
    ],
]
```

**`flexible`** *(Pro)* lets an editor stack rows of different `layouts`. Each row records
its layout name; branch on it while iterating:

```php
[
    'name'    => 'sections',
    'label'   => 'Sections',
    'type'    => 'flexible',
    'layouts' => [
        [ 'name' => 'hero', 'label' => 'Hero', 'subfields' => [
            [ 'name' => 'title', 'label' => 'Title', 'type' => 'text' ],
        ] ],
        [ 'name' => 'quote', 'label' => 'Quote', 'subfields' => [
            [ 'name' => 'text', 'label' => 'Text', 'type' => 'textarea' ],
        ] ],
    ],
]
```

**Containers nest.** A `repeater` or `flexible` may contain another, up to **5
levels** deep. Inside a row, read a nested container with the row-scoped
iterators — `syntaxionblocks_sub_repeater()` and `syntaxionblocks_sub_flexible()` — because a nested
container's rows live in the row above it, not in the block's attributes:

```php
<?php foreach ( syntaxionblocks_repeater( 'sections' ) as $row ) : ?>
    <h3><?php syntaxionblocks_the_sub_field( 'title' ); ?></h3>
    <?php foreach ( syntaxionblocks_sub_repeater( 'links' ) as $row2 ) : ?>
        <?php if ( $link = syntaxionblocks_sub_link( 'url' ) ) : ?>
            <a href="<?php echo esc_url( $link['url'] ); ?>"><?php echo esc_html( $link['label'] ); ?></a>
        <?php endif; ?>
    <?php endforeach; ?>
<?php endforeach; ?>
```

A container nested past the cap is imported as a plain `text` field, so keep
setups shallow — two or three levels is already a lot for an editor to work in.

**Conditional logic** (any field): show/hide it based on a **sibling** field.

```php
[ 'name' => 'url', 'label' => 'URL', 'type' => 'link',
  'conditions'      => [ [ 'field' => 'has_button', 'operator' => '==', 'value' => '1' ] ],
  'conditionsLogic' => 'all' ], // 'all' | 'any'
```

Operators: `==`, `!=`, `contains`, `>`, `<`, `empty`, `notEmpty`.

**Rule groups.** An entry in `conditions` is either a rule (it has `field`) or a
group (it has `conditions` of its own, plus its own `logic`). Groups nest up to 5
levels, which is how `[A AND B] OR [C]` is written:

```php
[ 'name' => 'cta', 'label' => 'Button', 'type' => 'link',
  'conditionsLogic' => 'any',           // OR between the entries below
  'conditions'      => [
      [ 'logic' => 'all', 'conditions' => [           // [ A AND B ]
          [ 'field' => 'style', 'operator' => '==', 'value' => 'hero' ],
          [ 'field' => 'heading', 'operator' => 'notEmpty' ],
      ] ],
      [ 'field' => 'force_cta', 'operator' => '==', 'value' => '1' ],  // OR [ C ]
  ] ],
```

Rules are an editor affordance: they hide the input, they do not strip stored
values, and they never gate anything on the front end.

---

## Templates

### Where the file goes

The plugin renders a block by looking for a PHP template, in this order:

1. `wp-content/themes/{child}/syntaxionblocks/{slug}.php`
2. `wp-content/themes/{parent}/syntaxionblocks/{slug}.php`
3. the `template` path in the block config (code blocks only)
4. otherwise a generic auto-render (so the block still shows something)

So for `syntaxionblocks/callout`, write `theme/syntaxionblocks/callout.php`.

### What's in scope

Inside a template you have these variables and helpers.

**Always use the `syntaxionblocks_*` helper names.** There are no short aliases.

Variables: `$sb_attributes` (all field values), `$sb_content`, `$sb_block` (the
`WP_Block`).

Top-level helpers:

| helper | returns |
|---|---|
| `syntaxionblocks_field($name, $default = null)` | raw value |
| `syntaxionblocks_the_field($name)` | echoes it, HTML-escaped |
| `syntaxionblocks_image($name)` | `{id,url,alt}` or null |
| `syntaxionblocks_gallery($name)` | list of `{id,url,alt}` (images with no URL dropped) |
| `syntaxionblocks_gallery_count($name)` | int |
| `syntaxionblocks_file($name)` | `{id,url,filename,mime}` or null |
| `syntaxionblocks_link($name)` | `{url,label,opensInNewTab}` or null |
| `syntaxionblocks_link_html($name, $attr = [])` | a safe `<a>` element string |
| `syntaxionblocks_repeater($name)` | iterable of rows (sets row context) |
| `syntaxionblocks_repeater_count($name)` | int |
| `syntaxionblocks_flexible($name)` | iterable of `layoutName => row` |
| `syntaxionblocks_flexible_count($name, $layout = '')` | int |
| `syntaxionblocks_posts/syntaxionblocks_post/syntaxionblocks_terms/syntaxionblocks_term/syntaxionblocks_users/syntaxionblocks_user($name)` | resolved WP objects |

Row-scoped helpers (valid **inside** a `syntaxionblocks_repeater()` / `syntaxionblocks_flexible()` loop):
`syntaxionblocks_sub_field`, `syntaxionblocks_the_sub_field`, `syntaxionblocks_sub_image`, `syntaxionblocks_sub_gallery`,
`syntaxionblocks_sub_gallery_count`, `syntaxionblocks_sub_file`, `syntaxionblocks_sub_link`, `syntaxionblocks_sub_posts`,
`syntaxionblocks_sub_terms`, `syntaxionblocks_sub_users`, `syntaxionblocks_layout`.

For a container **inside** a row, use `syntaxionblocks_sub_repeater`, `syntaxionblocks_sub_repeater_count`,
`syntaxionblocks_sub_flexible`, `syntaxionblocks_sub_flexible_count`. `syntaxionblocks_layout()` reports the layout of
the innermost flexible row, at any depth.

### Example template

`theme/syntaxionblocks/callout.php`:

```php
<?php
defined( 'ABSPATH' ) || exit;
?>
<div <?php echo get_block_wrapper_attributes( [ 'class' => 'sb-callout' ] ); ?>>
    <h2 class="sb-callout__heading"><?php syntaxionblocks_the_field( 'heading' ); ?></h2>

    <?php if ( $body = syntaxionblocks_field( 'body' ) ) : ?>
        <div class="sb-callout__body"><?php echo wp_kses_post( $body ); ?></div>
    <?php endif; ?>

    <?php echo syntaxionblocks_link_html( 'cta', [ 'class' => 'sb-callout__cta' ] ); ?>
</div>
```

### Example with a repeater

```php
<?php if ( syntaxionblocks_repeater_count( 'bullets' ) ) : ?>
    <ul class="sb-callout__bullets">
        <?php foreach ( syntaxionblocks_repeater( 'bullets' ) as $bullet ) : ?>
            <li>
                <?php if ( $icon = syntaxionblocks_sub_image( 'icon' ) ) : ?>
                    <img src="<?php echo esc_url( $icon['url'] ); ?>" alt="<?php echo esc_attr( $icon['alt'] ); ?>" />
                <?php endif; ?>
                <span><?php syntaxionblocks_the_sub_field( 'text' ); ?></span>
            </li>
        <?php endforeach; ?>
    </ul>
<?php endif; ?>
```

### Escaping — always

You are writing front-end HTML. Escape every value.

- Text: `syntaxionblocks_the_field()` / `syntaxionblocks_the_sub_field()` already escape. Raw
  `syntaxionblocks_field()` output must be wrapped: `esc_html()`, `esc_attr()`,
  `esc_url()`.
- Rich text: `wp_kses_post( syntaxionblocks_field('body') )` — never echo it raw.
- URLs: `esc_url()`. Attributes: `esc_attr()`.

---

## Options pages

A field group that belongs to the **site** rather than to a block. Same field
types, same builder; the difference is that the values are edited on a wp-admin
screen and read from anywhere in the theme — a header, a footer, a sidebar — not
only inside a block template. Use one for the things a site has exactly one of.

Register it on `init` **priority 5**, like a block:

```php
add_action( 'init', function () {
    if ( ! function_exists( 'syntaxionblocks_register_options_page' ) ) {
        return;
    }

    syntaxionblocks_register_options_page( [
        'slug'       => 'site-settings',   // → syntaxionblocks_option( 'site-settings', … )
        'title'      => 'Site settings',
        'menuTitle'  => 'Settings',        // optional, defaults to the title
        'parent'     => 'syntaxionblocks',     // parent menu; '' gives it its own
        'capability' => 'manage_options',  // who may edit it
        'fields'     => [
            [ 'name' => 'phone', 'label' => 'Phone', 'type' => 'text' ],
            [ 'name' => 'socials', 'label' => 'Social links', 'type' => 'repeater',
              'subfields' => [
                  [ 'name' => 'label', 'label' => 'Label', 'type' => 'text' ],
                  [ 'name' => 'url',   'label' => 'URL',   'type' => 'link' ],
              ] ],
        ],
    ] );
}, 5 );
```

Options pages can also be built in the admin (the **Options pages** tab on the
SyntaxionBlocks screen) or shipped in a JSON definitions file under an
`optionsPages` key alongside `blocks`.

### Reading the values

Values are keyed by page slug, so these helpers take the page first and work
outside a block template as well as inside one:

| helper | returns |
|---|---|
| `syntaxionblocks_option($page, $name, $default = null)` | raw value |
| `syntaxionblocks_the_option($page, $name)` | echoes it, HTML-escaped |
| `syntaxionblocks_options($page)` | every value on the page |
| `syntaxionblocks_option_image/syntaxionblocks_option_file/syntaxionblocks_option_link($page, $name)` | the usual shapes, or null |
| `syntaxionblocks_option_gallery($page, $name)` | list of `{id,url,alt}` |
| `syntaxionblocks_option_repeater($page, $name)` | iterable of rows (sets row context) |
| `syntaxionblocks_option_repeater_count($page, $name)` | int |
| `syntaxionblocks_option_flexible($page, $name)` | iterable of `layoutName => row` |
| `syntaxionblocks_option_flexible_count($page, $name, $layout = '')` | int |

Inside `syntaxionblocks_option_repeater()` the normal row helpers apply, so a repeater on an
options page reads exactly like one in a block:

```php
<?php if ( $phone = syntaxionblocks_option( 'site-settings', 'phone' ) ) : ?>
    <a href="<?php echo esc_attr( 'tel:' . $phone ); ?>"><?php echo esc_html( $phone ); ?></a>
<?php endif; ?>

<?php foreach ( syntaxionblocks_option_repeater( 'site-settings', 'socials' ) as $row ) : ?>
    <?php if ( $link = syntaxionblocks_sub_link( 'url' ) ) : ?>
        <a href="<?php echo esc_url( $link['url'] ); ?>"><?php syntaxionblocks_the_sub_field( 'label' ); ?></a>
    <?php endif; ?>
<?php endforeach; ?>
```

Values live in one option per page (`syntaxionblocks_options_{slug}`), so reading a
whole page costs a single autoloaded option, not one per field.

---

## Commands (WP-CLI)

```bash
wp syntaxionblocks list                              # every block + source (code/db)
wp syntaxionblocks options                           # every options page + its admin URL
wp syntaxionblocks import blocks.json                # load a JSON definitions file
wp syntaxionblocks import blocks.json --dry-run      # validate without writing
wp syntaxionblocks export --format=json > x.json    # dump all blocks as JSON
wp syntaxionblocks export callout --format=php       # one block as config-as-code PHP
wp syntaxionblocks scaffold callout                  # print a starter template for callout
wp syntaxionblocks ai-guide --cat                    # print this guide
```

`scaffold` prints a starter template built from the block's fields, and `export`
prints its definitions; neither writes files. Redirect the output to where it
belongs (the template goes in `theme/syntaxionblocks/{slug}.php`), then refine
the markup.

There are also REST routes under `syntaxionblocks/v1/` (`import`, `export`,
`blocks` CRUD), gated on the `manage_options` capability, if you need to drive
the plugin over HTTP instead of WP-CLI.

---

## Rules of thumb

- **Slugs** are lowercase, hyphenated (`hero-banner`). **Field keys** are
  lowercase snake_case (`hero_heading`).
- Register code blocks on `init` **priority 5**, guarded by
  `function_exists( 'syntaxionblocks_register_block' )`.
- One template per block at `theme/syntaxionblocks/{slug}.php`. Match the file name
  to the slug exactly.
- Class names in templates: BEM off a `sb-{slug}` base is the house style.
- Don't invent field types or helper names — only the ones in this file exist.
- After defining a block, `wp syntaxionblocks scaffold {slug} > theme/syntaxionblocks/{slug}.php` is the fastest way to
  a working template; hand-write only when you need custom markup.
