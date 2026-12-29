# SyntaxionBlocks

A Syntaxion product.

Define custom Gutenberg blocks as **config-as-code field groups** in PHP, or build them in
an admin field builder. Each group becomes a real dynamic block, edited through one
auto-generated editor UI and rendered by a **theme-overridable PHP template** — the ACF
Blocks ethos, block-first, with no `block.json` per block and no per-block React.

## Documentation

**The manual is at [syntaxionblocks.com/docs.html](https://syntaxionblocks.com/docs.html)** —
every field type and its configuration, conditional logic,
the template helpers and the WP-CLI commands.

Jump straight to:

- [Getting started](https://syntaxionblocks.com/docs.html#start) — install, and your first block
- [Field types](https://syntaxionblocks.com/docs.html#fields) — all 22, with their stored value shapes
- [Options pages](https://syntaxionblocks.com/docs.html#options) — field groups for the site, not a block
- [Templates &amp; helpers](https://syntaxionblocks.com/docs.html#templates) — where the file goes, and what's in scope
- [AI developer kit](https://syntaxionblocks.com/docs.html#ai) — the JSON Schema and the assistant workflow
- [WP-CLI &amp; REST](https://syntaxionblocks.com/docs.html#cli) — `import`, `export`, `scaffold`

[`docs/AGENTS.md`](docs/AGENTS.md) is the same API written for an LLM — point your
coding assistant at it, or run `wp syntaxionblocks ai-guide --cat`.

## Install

**Quick (no toolchain):** the zip already ships a prebuilt editor bundle in `build/`. Upload
it under *Plugins → Add New → Upload Plugin*, activate, and the example "SB Card" block
appears in the inserter immediately.

**With the modern toolchain (optional):** the `build/` bundle is a hand-written,
no-transpile version of the JSX in `src/`. To rebuild from source:

```bash
cd syntaxionblocks
npm install
npm run build        # wp-scripts overwrites build/ from src/index.js
npm start            # watch mode while developing
```

## Extending

- **New field type:** add a `case` in `src/controls.js`, a matching attribute
  type in `Registry::attribute_schema()` and `attrSchema()` in `src/index.js`,
  and a helper in `template-functions.php` if needed.
- **Relationship / post-object:** needs `useSelect` from `@wordpress/core-data`
  for entity queries. Not in this version yet.
- **True theme-rendered preview:** swap the in-canvas form for
  `@wordpress/server-side-render` once you want previews to run the PHP template.

A modified copy is yours to maintain — it will not survive an update.

## License

[GPL-2.0-or-later](../LICENSE), the same license as WordPress itself.
