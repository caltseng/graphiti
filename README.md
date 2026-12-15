# Graphiti

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/graphiti-wordmark-dark.svg">
  <img src="docs/brand/graphiti-wordmark.svg" alt="" width="256">
</picture>

A reusable, domain-neutral graph/chart component for beautiful, informative
charts: a time-aware relationship timeline first, plus hierarchical pie/donut
and an evidence-backed relationship network. Shared contracts do not require
timeline-only fields or consumer-specific data.

**Status:** the private package includes typed models and framework-neutral
browser mounts for timeline, hierarchical pie/donut, relationship network,
[ordinal lineage](docs/architecture/lineage.md), and a geographic globe.
Independent fixed-scale quantitative bars are available in horizontal and vertical
orientations with explicit unplotted values and a source-aware accessible table.
The local gallery combines a historical timeline, a drillable sample inventory,
two network views for frequency and recency, fixed quantitative bars, and
drillable program lineage. Two WWII timelines use public historical facts;
the other exhibits are fictional.
See [validation and release limits](docs/validation.md) for measured evidence
and what remains unverified.

**Experimental 3D:** both gallery timelines offer a **2D / 3D** switch backed by
`graphiti/timeline-3d`, an orbitable native WebGL2 view with the same records,
selection and list access; 2D stays the default. The sample inventory also offers
`graphiti/pie-3d`: solid or open-hole extruded sectors with the same drill path,
exact values and 2D/list access. Both network exhibits offer `graphiti/network-3d`:
orbit the frequency ledger or dense recency snapshot without changing rings,
directed relationships or evidence. See the [3D requirements](docs/spec/interactive-3d-requirements.md),
[delivery plan](docs/interactive-3d-plan.md) and
[recorded evidence and gaps](docs/validation.md#3d-timeline-evidence).

Graphiti will implement its own model, timeline and network layouts, relationship routing,
semantic zoom, viewport interaction and browser renderer rather than wrapping or
deriving from an existing graph/timeline visualization library. Original custom
ChurchTree pie code may be extracted/adapted with provenance; external chart
libraries and third-party datasets are not included in that authorization. Native
browser APIs and ordinary development tooling are acceptable.

- [Contributor and agent guide](AGENTS.md)
- [Documentation index](docs/README.md)
- [Standalone timeline requirements and acceptance A-J](docs/spec/timeline-library-requirements.md)
- [Standalone hierarchical pie/donut requirements](docs/spec/pie-component-requirements.md)
- [Standalone network requirements](docs/spec/network-component-requirements.md)
- [Staged implementation plan](docs/implementation-plan.md)
- [Architecture and component boundaries](docs/architecture/README.md)
- [Brand assets and usage](docs/brand/README.md)

The timeline must preserve proportional elapsed time, variable actual durations,
ongoing/unknown end distinctions and accessible short items without fake dates.
Zoom expands/collapses semantic groups; background mouse dragging pans the view.
Hosts retain control over content, sourcing, routing and details. No hosted
service or CMS is in scope. ChurchTree and Heartbeat are future consumers;
neither is migrated or modified here.

The implementation plan delivers a polished local demo gallery with synthetic
content alongside the first functioning browser component, then adds pie/donut
and network views.
Reusable exports remain independent of demo UI.
Work lands incrementally through [Phalanx](https://github.com/caltseng/phalanx)
as individual PRs merged into main. No public deployment is in scope.

## Gallery screenshots

These are Chromium captures of the local **Coastal Signal Atlas** gallery.
See the [gallery documentation](docs/README.md#local-gallery)
for component guides and capture instructions.

### Relationship timeline

![The Station Log plots fictional coastal stations as dated bars linked by branches and merges.](docs/gallery/timeline.png)

### Dense timeline

![Eighteen titled lanes of fictional station families from 1054 to 2009 fit one screen in compact density under a century axis.](docs/gallery/timeline-dense.png)

The default [proportional calendar](docs/architecture/README.md#browser-timeline)
supports named groups and typed routes with dated hover, keyboard and touch
previews. On phones the same previews open in a bottom sheet.
Hosts can opt into a switchable relationship view without changing the calendar default.

### Grouped lifespans

![Sixteen titled lanes of fictional guild lifespans fit a 960 by 700 plot: each tradition's houses after 1800 collapse into a dashed group label, while early houses keep their own labels.](docs/gallery/timeline-lifespan.png)

![The same sixteen guild lanes side by side in vertical orientation, with rotated lane headings and labels running along the time axis so every lane fits the 960 by 700 plot.](docs/gallery/timeline-lifespan-vertical.png)

### Timeline in 3D

The gallery opens with a short **Explore in 3D** guide to the shared gestures
and controls.

![The Explore in 3D guide lists orbit, pan, zoom, reset and select gestures, and notes that depth, height and thickness are presentation only.](docs/gallery/explore-3d.png)

![The same Station Log in 3D: raised bars and posts on a tilted floor keep one time scale, with arched relationship routes and grouped labels.](docs/gallery/timeline-3d.png)

![The 3D station log on a 390-pixel phone: wrapped orbit, pan, zoom and Fit controls above a compact stage with grouped entry labels and year ticks.](docs/gallery/timeline-3d-mobile.png)

### Hierarchical pie/donut

After drilling in 2D, tap anywhere in the donut hole to go up one level; use
Back in the toolbar if the hole is too small to touch or the pie is solid.

![The coastal sample inventory shows a donut with labeled sample categories and a list for drilling into the breakdown.](docs/gallery/pie.png)

![The synthetic sample inventory in 3D has a genuinely open donut hole, striped non-category gap, orbit controls and an exact-value category list.](docs/gallery/pie-3d.png)

![The same samples as a rotated solid 3D pie: constant-height sidewalls show depth without encoding another quantity.](docs/gallery/pie-3d-rotated.png)

### Relationship network

![The harbor's frequency network links a central signal desk to fictional stations arranged in observation-frequency rings.](docs/gallery/network.png)

![The same ledger in 3D, with elevated shapes, a gold selected contact and its lower-bound evidence in the adjacent inspector.](docs/gallery/network-frequency-3d.png)

![The rotated 3D recency map shows three bands of fictional relays, with an unknown observation date explained beside the map.](docs/gallery/network-recency-3d.png)

### Geographic globe

![Fictional signal areas with an opening in the Western shelf, relay paths and labeled beacons.](docs/gallery/globe.png)

### Fixed quantitative bars

The **Days on watch** exhibit demonstrates independent grouped station
measurements, including threshold and withheld values, on a fixed zero-to-100% scale.

![Independent fictional station measurements on fixed zero-to-100-percent tracks, grouped by northern and southern stations, with published values and source notes.](docs/gallery/bars.png)

### Ordinal lineage

![Fictional program families appear as ordered cards in branch lanes, joined by solid split routes and a dashed origin-context connection.](docs/gallery/lineage.png)

### World War II readability cases

The 2D calendar offers light and dark themes, visible-span level notifications,
and dated body cards with proportional lifespans in horizontal decades, years and months views.
The months view adds sourced event points and spans alongside shaded historical periods.
Compare [decade stacks](docs/gallery/ww2-decades.png) with [expanded year groups](docs/gallery/ww2-years.png).
Zoom changes the presentation without displacing dates or losing keyboard focus and selection.
See the [calendar level framework](docs/architecture/timeline-levels.md)
for the optional host presentation data and what the current calendar draws.

Use **Focus period** and switch orientation to compare [measured readability](docs/validation.md#calendar-readability-results) at fit and close up. Hover, focus or tap a group to preview dated members.
In a detail view, focus the [June 1945 occupation caption](docs/gallery/ww2-preview-route.png)
to inspect its four original relationships. A named wire tip reveals the other endpoint.

![Ten governing tracks, parallel bodies, shaded world-war periods, named occupation eras and dated landmark connections.](docs/gallery/ww2-states.png)

[Light and dark desktop overview comparisons](docs/validation.md#desktop-overview).
On phones, the overview uses proportional lane strips above dated entries and
landmarks. [Phone overview and matched capture](docs/validation.md#phone-overview).
Phone detail defaults to vertical; choose **Horizontal** to scroll the
[proportional time axis inside the plot](docs/validation.md#explicit-horizontal-phone-detail).

![Five theater lanes with individually dated campaigns and conferences at fit.](docs/gallery/ww2-events.png)

## Local development

Install [Node.js 20.11 or newer](https://nodejs.org/) with its bundled npm.
Typed core CI checks the minimum version; the hosted Chromium jobs use Node 24.
For a clean checkout:

```sh
git clone https://github.com/caltseng/graphiti.git
cd graphiti
npm install --ignore-scripts --no-package-lock
npm run build        # ESM, CommonJS, declarations, and the classic script in dist/
npm run typecheck    # static checks without writing build output
npm test             # build and run the pure model fixtures
npm run test:package # install and verify the built tarball offline
```

The first install fetches pinned development tools from the npm registry.
To open the gallery, run `npm run demo`, then visit `http://127.0.0.1:4173`
in your browser. The command builds and serves the gallery locally; no
account, backend setup, or deployment is needed. Stop it with Ctrl+C.
You do not need Playwright's browser download for this step.

The private package has no runtime dependencies. The ESM entry points `graphiti`
and `graphiti/temporal` expose the [core contracts](docs/architecture/README.md#typed-core).
`graphiti/timeline` exposes the [pure layout and viewport](docs/architecture/README.md#pure-timeline).
`graphiti/timeline-browser` and `graphiti/timeline.css` provide the
[framework-neutral timeline mount and styles](docs/architecture/README.md#browser-timeline).
`graphiti/timeline-3d` adds the optional [3D timeline mount](docs/architecture/interactive-3d.md#timeline-adapter),
styled by the same stylesheet.
`graphiti/network` exposes the pure network model; `graphiti/network-browser`
and `graphiti/network.css` provide its native browser mount and styles.
`graphiti/network-3d` adds the [optional spatial mount and mode switch](docs/architecture/network.md#3d-browser-component)
with the same stylesheet, evidence callbacks and full-cohort picker.
`graphiti/lineage`, `graphiti/lineage-browser` and `graphiti/lineage.css` provide
the [ordinal card/lane model, routed ancestry and SVG mount](docs/architecture/lineage.md),
including explicit collapsed context and host-owned aggregate drilldown.
`graphiti/pie` exposes the [pure pie/donut model](docs/architecture/README.md#pie-model)
for hierarchy validation, truthful slice geometry and host-owned drill state.
`graphiti/pie-browser` and `graphiti/pie.css` provide the
[framework-neutral pie/donut mount and styles](docs/architecture/README.md#browser-pie).
`graphiti/pie-3d` adds `mountPie3D` and pure `buildPieScene`, using the same
stylesheet and model. Its [API, camera limits and fallback](docs/architecture/interactive-3d.md#pie-adapter)
are experimental; no engine dependency is required.
`graphiti/globe`, `graphiti/globe-browser`, and `graphiti/globe.css` expose the
[geographic globe model, mount and styles](docs/architecture/globe.md), including
filled polygons with holes, labeled markers, typed picking and camera controls.
Open `http://127.0.0.1:4173/globe` for its standalone synthetic demo.
For the focused Chromium suite, install the browser with `npm exec -- playwright install chromium`
and run `npm run test:browser` for timeline (2D and 3D) or `npm run test:browser:pie` for pie.
On Linux, install the browser's system dependencies
as documented by Playwright, or use `npm exec -- playwright install --with-deps chromium`.
Run `npm run test:browser:network` for 2D/3D network and static report coverage.
Run `npm run test:browser:lineage` for lineage keyboard, scope, focus and mobile evidence.
`graphiti/bars`, `graphiti/bars-browser` and `graphiti/bars.css` provide the
[fixed-domain bar model, mount and styles](docs/architecture/bars.md).
Run `npm run test:browser:bars` for the 360/768/1280px bar browser suite.
Run `npm run test:browser:spatial` for the private WebGL2 foundation harness.
Run `npm run test:browser:gallery-3d` for the integrated suite across every
3D gallery exhibit.
After a build and Chromium installation, use `npm run benchmark` to reproduce
the [gallery and timeline measurements](docs/validation.md#reproduce-the-benchmark),
and `npm run benchmark:3d` for the matched 2D/3D
[3D gallery measurements and occlusion limits](docs/validation.md#3d-benchmark).

## Private package trial

After `npm run build`, run `npm pack` and install the resulting
`graphiti-0.0.0.tgz` in a separate local host with
`npm install --offline --ignore-scripts <path-to-tarball>`. The tarball contains
the ESM and CommonJS output, classic script, declarations, stylesheets, license, and notices; the
gallery runs from the checkout and is not bundled. Import a browser mount and
load its matching CSS through the host's asset pipeline; see the browser
contracts above for mount, update and teardown. This is a private `0.0.0`
preview, not a published library
or a promise of API compatibility.

### Static reports

Build and pack from a checkout at the **full Graphiti commit SHA** you intend
to adopt. The version is currently `0.0.0` for every revision, so keep the
commit SHA with the tarball, store it at a stable versioned path (for example,
`vendor/graphiti-<commit>.tgz`), and install it by path:

```sh
npm install --save-exact --offline --ignore-scripts ./vendor/graphiti-<commit>.tgz
```

Commit the host's dependency and lockfile; the lockfile records the tarball
integrity. The built tarball requires no install scripts, registry dependencies
or compiler in the host. Raw git checkouts are not installable artifacts.

The [synthetic report example](test/static-report.mjs) is run by `npm run
test:package` from an installed copy. It lays out a network, timeline and
donut with the pure models, then calls `renderNetworkSvg`, `renderTimelineSvg`
and `renderPieSvg` from `graphiti/static`. The functions return SVG markup
directly; no DOM shims, linked CSS or JavaScript are needed to display it.
Use the same timeline orientation/axis length and pie outer radius as the
layout calls. Give each timeline and pie a document-unique `idPrefix` for its
plot clip or hatch pattern.

The [static network options](docs/architecture/network.md#static-svg) add
visible node labels and captions, ring captions, mark styling hooks, clipped
data-URI images and text badges. Add `img-src 'self' data:` to the report CSP
when showing node images.

The network defaults to a noninteractive image. To make each node and edge a
named, keyboard-focusable link, pass `interactive.hrefForMark`:

```js
const svg = renderNetworkSvg(network, "Signal network", {
  interactive: { hrefForMark: ({ kind, id }) => `/details/${kind}/${encodeURIComponent(id)}` },
});
```

See the [interactive links contract](docs/architecture/network.md#interactive-links)
for tab order, link targets and focus styling.

Keep a visible, host-owned text alternative for exact records and provenance.
For optional highlight selection, wrap each SVG and its initially hidden
`select[data-graphiti-select]` in a separate `[data-graphiti-static]` element.
Use an empty option value for "Show all"; use the HTML-escaped result of
`staticMarkKey(kind, id)` for a drawable record. Inline `staticEnhancementScript`
once after all charts and hash the **exact UTF-8 bytes** between the script tags:

```js
import { createHash } from "node:crypto";
import { staticEnhancementScript } from "graphiti/static";

const hash = createHash("sha256").update(staticEnhancementScript, "utf8").digest("base64");
const csp = `default-src 'none'; script-src 'sha256-${hash}'; style-src 'none'; base-uri 'none'`;
const scriptTag = `<script>${staticEnhancementScript}</script>`;
```

Set `csp` as the response's `Content-Security-Policy` header (or add the hash
to the host's existing policy). Do not interpolate data into the script or
rewrite its whitespace after hashing. With scripts blocked or omitted, the
picker stays hidden and the SVG and text remain visible. The script only
highlights existing marks; use the browser mounts for pan, zoom or drill.
Use only data approved for inclusion in the report; SVG labels and mark IDs
are visible to anyone with the HTML. Fixtures use only synthetic records.

#### CommonJS and hash-pinned browser redraws

On Node 20.11 or later, CommonJS consumers can use
`require("graphiti/network").layoutNetwork` and the `require("graphiti/static")`
renderers and helpers. Other JavaScript entry points remain ESM.

For a self-contained HTML page that needs to lay out a network again after a
host action, inline the built `dist/static-classic.iife.js` asset. Resolve it
from an installed tarball as `graphiti/static-classic.js` and read it as text;
do not import or require it as a module. It needs no imports, loader or network
requests and exposes `GraphitiStatic` on the page. That object provides
`layoutNetwork` and the same renderers and helpers as `graphiti/static`. Loading
it does not mount a chart or run the optional selection script.

```js
const { readFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const source = readFileSync(require.resolve("graphiti/static-classic.js"), "utf8");
const hash = createHash("sha256").update(source, "utf8").digest("base64");
const scriptTag = `<script>${source}</script>`;
const scriptDirective = `script-src 'sha256-${hash}'`;
```

In ESM, use `new URL(import.meta.resolve("graphiti/static-classic.js"))` in
place of `require.resolve(...)`. Place the classic script before any host
script that calls `GraphitiStatic.layoutNetwork(data, options)` and then
`GraphitiStatic.renderNetworkSvg(result.value, title)` on success. Hash the host
script separately and include both hashes in `script-src`; keep host data out
of the bundle and preserve the exact script text, including trailing whitespace.

## License

Graphiti-owned material is available under the [MIT license](LICENSE): you may
use, modify, and redistribute it, including commercially, subject to retaining
the copyright and permission notice. See [license scope and third-party
notices](THIRD_PARTY_NOTICES.md) for what is included and what retains its own
terms. This grant does not license ChurchTree. The npm package remains marked
private and is not published to a registry.
