# Graphiti brand

The Graphiti handstyle is a fluid graffiti signature with a drip and a mint
underline punctuated by graph nodes. The compact **G** carries the same stroke,
drip, and node into tight spaces.

| Asset | Preview | Use |
|---|---|---|
| Wordmark: [light surfaces](graphiti-wordmark.svg), [dark surfaces](graphiti-wordmark-dark.svg) | <picture><source media="(prefers-color-scheme: dark)" srcset="graphiti-wordmark-dark.svg"><img src="graphiti-wordmark.svg" alt="Graphiti" width="153"></picture> | README, gallery header, or any placement with room for the name. Start at about 120 CSS px wide; aspect ratio 306:120. |
| Compact mark: [light surfaces](graphiti-mark.svg), [dark surfaces](graphiti-mark-dark.svg) | <picture><source media="(prefers-color-scheme: dark)" srcset="graphiti-mark-dark.svg"><img src="graphiti-mark.svg" alt="Graphiti G" width="27" height="32"></picture> | Tight headers, navigation, or app icons. Start at 24 CSS px wide; aspect ratio 54:64. |
| [Favicon](graphiti-favicon.svg) | <img src="graphiti-favicon.svg" alt="Graphiti G favicon" width="16" height="16"> | A heavier, simplified G without the accent, node, or drip for 16 px square placement. It follows the browser color scheme. |

The SVGs have transparent backgrounds. Match the variant to the actual surface:
the gallery header follows its theme toggle, and the README follows the viewer's
color preference. Leave at least 8 CSS px of clear space around the wordmark and
compact mark at their suggested minimum sizes, increasing it as they scale.
Preserve the aspect ratio and use a solid backdrop. Below the suggested
wordmark width, prefer the compact mark with visible **Graphiti** text where
space allows.

| Color | Hex | Role |
|---|---|---|
| Navy | `#15182B` | Lettering and node rings on light surfaces; node centers on dark surfaces |
| Warm white | `#F4F1E8` | Lettering and node rings on dark surfaces |
| Cream | `#FFF5DE` | Node centers on light surfaces |
| Mint | `#76F2CC` | Accents and underline |

Use `alt="Graphiti"` when the logo supplies the name, or `alt=""` when adjacent
text already supplies it. If the logo is the only content of a home link, give
the link the accessible name `Graphiti home`. Prefer an external `<img>` for
repeated instances so internal SVG IDs stay isolated.

The owner selected the handstyle direction from concepts generated for Graphiti
with Copilot's image tool. The source images (`source-wordmark.png` and
`source-mark.png`) were vector-traced in a browser using a dependency-free
tracer (`tracer.html` and `trace-run.mjs`) and hand-reviewed. The favicon is a
simplified redraw of that compact mark. No third-party artwork, images, or
fonts were used. The SVG assets are distributed under the
[Graphiti MIT license](../../LICENSE).
