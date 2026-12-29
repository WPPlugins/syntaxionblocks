# Bundled admin fonts

The field builder and the options-page screens set their own type rather than
using the wp-admin system stack. They use the Syntaxion design system's two
faces: **Geist** for anything a person wrote, and **Geist Mono** for anything
machine-shaped (field names, slugs, keys, code).

The files are served from the plugin, never from a CDN: the only network calls
SyntaxionBlocks makes are the licence ones in `class-license.php`, and that is a
promise in `readme.txt` and on the site. A Google Fonts `<link>` would quietly
break it, and would send every admin's IP to a third party on a screen they
cannot opt out of.

| Family | File | Weights |
|---|---|---|
| Geist | `geist-variable.woff2` | 100–900 (variable) |
| Geist Mono | `geist-mono-400.woff2`, `geist-mono-500.woff2` | 400, 500 |

Geist ships as one variable file, so there is no reason to carry a file per
weight. Geist Mono is only used at two weights, so two static files are smaller
than its variable build. Characters outside the fonts' coverage fall back per
character to the system stack named in `admin.css`.

Both families are under the SIL Open Font License 1.1, which is GPL-compatible;
the licence text as published by the project is in `OFL-Geist.txt` (it covers
Geist and Geist Mono). The OFL requires it to travel with the fonts, so it is
part of the shipped plugin rather than a developer-only file.

## Refreshing them

The files come from the `geist` package on npm (version 1.9.2 at the time of
writing):

```
npm pack geist && tar xzf geist-*.tgz
cp package/dist/fonts/geist-sans/Geist-Variable.woff2      geist-variable.woff2
cp package/dist/fonts/geist-mono/GeistMono-Regular.woff2   geist-mono-400.woff2
cp package/dist/fonts/geist-mono/GeistMono-Medium.woff2    geist-mono-500.woff2
cp package/LICENSE.txt                                     OFL-Geist.txt
```
