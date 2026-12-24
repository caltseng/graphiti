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
[ordinal lineage](docs/architecture/lineage.md), and a [geographic globe](docs/architecture/globe.md#globe-contract-g1-g8).
Independent fixed-scale quantitative bars are available in horizontal and vertical
orientations with explicit unplotted values and a source-aware accessible table.
The local gallery combines a historical timeline, a drillable sample inventory,
two network views for frequency and recency, fixed quantitative bars, and
drillable program lineage. Two WWII timelines use public historical facts;
the other exhibits are fictional.
See [validation and release limits](docs/validation.md) for measured evidence
and what remains unverified.

**Experimental 3D:** five gallery exhibits offer a **2D / 3D** switch. The station
log and The long view timelines use `graphiti/timeline-3d`, an orbitable native
WebGL2 view with the same records, selection and list access; 2D stays the
default. The dense and World War II timelines are 2D only. The sample inventory also offers
`graphiti/pie-3d`: solid or open-hole extruded sectors with the same drill path,
exact values and 2D/list access. Both network exhibits offer `graphiti/network-3d`:
orbit the frequency ledger or dense recency snapshot without changing rings,
directed relationships or evidence. All three charts share
[camera shortcuts and button steps](docs/architecture/interactive-3d.md#input-ownership-state-and-failure).
See the [3D requirements](docs/spec/interactive-3d-requirements.md)
and [integrated gallery evidence](docs/validation.md#integrated-3d-gallery-acceptance).

**Host-configurable motion:** all browser mounts, including the experimental 3D
mounts, accept a typed `motion` option and expose `setMotion` for live updates.
The 2D charts support opt-out entrances and pointer/keyboard feedback via
`motion.entrance` and `motion.feedback`.
For instance, `{ motion: { transitions: false } }` keeps timeline zoom and pie
drill interactive but skips their animations. Full motion respects the reader's
system preference. Timeline and ordinal lineage trace the selected card's
relationships; hosts can opt out with `setMotion({ trace: false })`.
See the [defaults and diagnostics](docs/architecture/README.md#chart-motion)
and try **Chart motion settings** in the gallery.
The [timeline motion checks](docs/validation.md#filtering-during-a-timeline-level-change)
cover filtering both from rest and during a zoom transition.
Enable **playback** there, then choose **Play history** on a 2D timeline.
See the [timeline playback contract](docs/architecture/README.md#timeline-playback)
for host-driven play, pause, and seek.

![A date cursor sweeps across the Campaigns and conferences timeline, revealing historical events as their dates arrive.](docs/gallery/motion/timeline-playback.gif)

*Play history at 2× speed through the gallery's timeline of public World War II events.*

Hosts can also tell a [scroll story](docs/architecture/README.md#scroll-stories)
with `motion: { stories: true }`; see the gallery's
[Germany, 1918–1949 story](demo/story.html) (`npm run demo`, then `/demo/story.html`).

Graphiti implements its models, layouts and rendering with native browser APIs,
without a separate graph or charting library.

- [Contributor and agent guide](AGENTS.md)
- [Documentation index](docs/README.md)
- [Standalone timeline requirements and scenarios A-N](docs/spec/timeline-library-requirements.md)
- [Standalone hierarchical pie/donut requirements](docs/spec/pie-component-requirements.md)
- [Standalone network requirements](docs/spec/network-component-requirements.md)
- [Architecture and component boundaries](docs/architecture/README.md)
- [Brand assets and usage](docs/brand/README.md)

The [browser timeline](docs/architecture/README.md#browser-timeline) fits a
definite-height host. Only overflowing lanes scroll; pan moves time, and
[calendar zoom also expands the lanes](docs/architecture/timeline-levels.md)
without scaling text.
Activate a lane title to show just that lane; the header chip or Escape restores
the previous lane view. See [lane focus](docs/architecture/timeline-levels.md#lane-focus).
Use `relationshipListHost` for a separate relationship index or keep the compact disclosure.
Selection stays on the chart; press `F2` to enter its details and `Escape` to return.
Use `inspector: false` when rendering host-owned details from `onViewChange`.
Calendar list activation reports the settled range before either chart or host details open.
Group and combined-route previews still let readers select an individual member.
[Split and merger junctions](docs/architecture/timeline-levels.md#split-and-merger-junctions)
name day- and year-precision predecessors beside the route without requiring hover, even when
optional captions have to yield in dense views. In dense phone layouts, overlapping year-precision
sources keep [separate rails](docs/architecture/timeline-levels.md#split-and-merger-junctions)
even when their cards are grouped or only one input is listed as a headline.

The timeline must preserve proportional elapsed time, variable actual durations,
ongoing/unknown end distinctions and accessible short items without fake dates.
Detail cards use [compact date captions](docs/architecture/timeline-levels.md#detail-card-dates).
Narrow filtered years views use the [initial viewport alignment](docs/architecture/timeline-levels.md#initial-viewport)
to expose nearby dated cards without changing lane positions during a pan.
[Continuation names](docs/architecture/timeline-levels.md#calendar-level-framework)
stay clear of sticky lane titles at all plot widths.
Zoom expands/collapses semantic groups. Dragging the plot or its marks pans
the view and closes hover previews; a stationary click still activates the mark.
[Touch gestures](docs/architecture/README.md#calendar-rendering-and-integration) keep the current scale when a
finger joins or leaves a pinch.
[Trace and story dimming](docs/spec/motion-requirements.md#m2-trace-behavior)
stays consistent as lifespans come into view during a drag or glide.
Hosts retain control over content, sourcing, routing and details. No hosted
service or CMS is in scope. Use [typed inline citations](docs/architecture/README.md#inline-citations)
to show keyboard-accessible `[n]` source links without losing existing credits.
ChurchTree has adopted Graphiti in its own repo,
including [Church History](https://github.com/caltseng/churchtree/pull/267) and
[U.S. affiliation pies](https://github.com/caltseng/churchtree/pull/234).
Graphiti does not own consumer integration or hosting; Heartbeat remains a
possible consumer.

## Gallery screenshots

The local **Coastal Signal Atlas** gallery shows the charts in use.
See the [full gallery tour](docs/README.md#local-gallery) for more screenshots,
component guides and [GIF recording instructions](docs/README.md#refresh-the-readme-gifs).

### Timeline

![The Station Log zooms from decade to year ticks and reveals more relationship labels, then Fit restores the full view.](docs/gallery/motion/timeline-zoom.gif)

*Zoom into the fictional Station Log, then use Fit to restore the full timeline.*

Dense vertical Decades and Months views render [nearby timeline marks](docs/architecture/timeline-levels.md) while retaining the full record catalogue.

![The Station Log plots fictional coastal stations as dated bars linked by branches and merges.](docs/gallery/timeline.png)

### Pie and donut

![The survey donut redraws as Shallow shelf opens, then Rocky shore, before the breadcrumb restores the full survey.](docs/gallery/motion/pie-drill.gif)

*Drill into the fictional sample inventory and return to the survey with its breadcrumb.*

![The synthetic sample inventory in 3D has a genuinely open donut hole, striped non-category gap, orbit controls and an exact-value category list.](docs/gallery/pie-3d.png)

### Relationship network

![As the observation date slider moves, relay nodes and routes fade in and out on the 2D recency map.](docs/gallery/motion/network-over-time.gif)

*Enable `networkTime` and scrub the fictional relay ledger by observation date.*

### Globe

![The globe flies from Amber Beacon to Meridian Relay and back, lighting each stop on arrival.](docs/gallery/motion/globe-journey.gif)

*Enable `journeys` and choose stops on the fictional Signal routes itinerary.*

## Local development

Install [Node.js 20.11 or newer](https://nodejs.org/) with its bundled npm.
Typed core CI checks the minimum version; the hosted Chromium jobs use Node 24.
See [the six hosted checks](docs/validation.md#hosted-checks) for their coverage.
For a clean checkout:

```sh
git clone https://github.com/caltseng/graphiti.git
cd graphiti
npm install --ignore-scripts --no-package-lock
npm run build        # ESM, CommonJS, declarations, and the classic script in dist/
npm run typecheck    # static checks without writing build output
npm test             # build and run model and demo server tests
npm run test:package # install and verify the built tarball offline
```

The first install fetches pinned development tools from the npm registry.
To open the gallery, run `npm run demo`, then visit `http://127.0.0.1:4173`
in your browser. The command builds and serves the gallery locally; no
account, backend setup, or deployment is needed. Stop it with Ctrl+C.
You do not need Playwright's browser download for this step.

The local server serves gallery assets from `demo/`, JavaScript modules from
`dist/`, `*-browser.css` styles from `src/`, and SVGs from `docs/brand/`.
New built modules are available under `/dist/` without editing the server.

The private package has no runtime dependencies. The ESM entry points `graphiti`
and `graphiti/temporal` expose the [core contracts](docs/architecture/README.md#typed-core).
`graphiti/timeline` exposes the [pure layout and viewport](docs/architecture/README.md#pure-timeline).
`graphiti/timeline-browser` and `graphiti/timeline.css` provide the
[framework-neutral timeline mount and styles](docs/architecture/README.md#browser-timeline).
`graphiti/timeline-3d` adds the optional [3D timeline mount](docs/architecture/interactive-3d.md#timeline-adapter),
styled by the same stylesheet.
`graphiti/network` exposes the pure network model; `graphiti/network-browser`
and `graphiti/network.css` provide its native browser mount and styles.
The pure model and native and offline 2D mounts support
[opt-in packed rings](docs/architecture/network.md#packed-rings-contract) for dense bands
and [optional band shading](docs/architecture/network.md#band-shading) in both 2D layouts.
Radar remains the default and the only mode for static SVG and 3D.
Hosts can [assign a thread to a named band](docs/architecture/network.md#host-bands)
without changing its role; unassigned threads remain in the outer ring.
For host-owned details, readable names, cover portraits, and group members, see the
[network host hooks](docs/architecture/network.md#host-details-and-presentation).
In dense views, [readable thread and group titles](docs/architecture/network.md#readable-names-cover-portraits-and-compound-members)
can use nearby space with a leader rather than disappear when the usual slots are blocked.
Hosts can also supply [literal cover-portrait fallback initials](docs/architecture/network.md#readable-names-cover-portraits-and-compound-members).
The same presentation hook can hide individual map name captions or add a
[compact group count pill](docs/architecture/network.md#readable-names-cover-portraits-and-compound-members)
that stays visible at Fit when it has room, even if wider than its mark.
For an interactive file HTML dashboard, inline `graphiti/network-browser-classic.js`
and `graphiti/network-inline.css` using the
[offline mount recipe](docs/architecture/network.md#offline-classic-mount).
Use [`centerEdges: "focused"`](docs/architecture/network.md#focused-center-edges)
to show center connections only as a subtle hint for the active node.
2D hosts can opt in to [expanded member captions and resting group counts](docs/architecture/network.md#readable-names-cover-portraits-and-compound-members).
They can also [show a whole roster in rings and supply reader-facing labels](docs/architecture/network.md#whole-roster-rings),
or open a group as a [focus view with a wrapping key for displaced ring labels](docs/architecture/network.md#group-focus-view),
optionally as a stationary preview that never moves the map. A [stable camera](docs/architecture/network.md#browser-component)
keeps the rendered zoom and center when host edits change the layout bounds.
For crowded maps, [show unnumbered band pills and keep each name and count together](docs/architecture/network.md#on-ring-pills-and-anchored-record-labels).
The same contract documents the opt-in priority group names; hosts can also
[limit person focus to straight in-map connectors](docs/architecture/network.md#straight-person-focus-connectors).
The 2D map supports a host-configured [observation date slider](docs/architecture/network.md#network-over-time).
`graphiti/network-3d` adds the [optional spatial mount and mode switch](docs/architecture/network.md#3d-browser-component)
with the same stylesheet, evidence callbacks and full-cohort picker.
`graphiti/lineage`, `graphiti/lineage-browser` and `graphiti/lineage.css` provide
the [ordinal card/lane model, routed ancestry and SVG mount](docs/architecture/lineage.md),
including explicit collapsed context and host-owned aggregate drilldown.
`graphiti/pie` exposes the [pure pie/donut model](docs/architecture/README.md#pie-model)
for hierarchy validation, truthful slice geometry and host-owned drill state.
`graphiti/pie-browser` and `graphiti/pie.css` provide the
[framework-neutral pie/donut mount and styles](docs/architecture/README.md#browser-pie),
with names inside 2D slices where they fit and callouts and a full category list
for names that need more room.
Selecting the same final slice again keeps its detail open.
`graphiti/pie-3d` adds `mountPie3D` and pure `buildPieScene`, using the same
stylesheet and model. Its [API, camera limits and fallback](docs/architecture/interactive-3d.md#pie-adapter)
are experimental; no engine dependency is required.
`graphiti/globe`, `graphiti/globe-browser`, and `graphiti/globe.css` expose the
[geographic globe model, mount and styles](docs/architecture/globe.md), including
filled polygons with holes, labeled markers and typed picking from the canvas or
keyboard-accessible feature list. Drag or use the arrow keys to rotate; pinch,
scroll or use `+`/`-` to zoom; use the view buttons to rotate, zoom or reset.
The [standalone synthetic demo](demo/globe.html) at `http://127.0.0.1:4173/globe` includes an
**Auto-rotate** toggle (off initially) and a demo-owned **Fly to atlas view**
button. Enable `journeys` in the demo's motion settings to follow the
[keyboard-operable itinerary](docs/architecture/globe.md#journeys-m6).
See the [focused globe browser check](#globe-browser-check).

For the focused Chromium suite, install the browser with `npm exec -- playwright install chromium`
and run `npm run test:browser` for timeline (2D and 3D) or `npm run test:browser:pie` for pie.
The [hosted timeline pan continuity gate](docs/validation.md#timeline-pan-continuity)
also checks every card’s true start, rigid motion and continuity at settle.
Run `node --test test/browser/timeline-phone-zoom.mjs` after building to exercise
the [phone and desktop calendar click and Ctrl+wheel zoom long-task gate](docs/validation.md#phone-calendar-click-zoom).
On Linux, install the browser's system dependencies
as documented by Playwright, or use `npm exec -- playwright install --with-deps chromium`.
Run `npm run test:browser:network` for 2D/3D network, installed offline mount, and static report coverage.
Run `npm run test:browser:lineage` for lineage keyboard, scope, focus and mobile evidence.
`graphiti/bars`, `graphiti/bars-browser` and `graphiti/bars.css` provide the
[fixed-domain bar model, mount and styles](docs/architecture/bars.md).
See [ordered-series inspection](docs/architecture/bars.md#inspect-an-ordered-series)
for opt-in selection and offline package integration.
Run `npm run test:browser:bars` for the 360/768/1280px bar browser suite.
To save screenshots from the bar or lineage browser suite, set
`GRAPHITI_BAR_SCREENSHOTS` or `GRAPHITI_LINEAGE_SCREENSHOTS`, respectively, to
an output directory before running the suite. Neither suite saves screenshots by default.
Run `npm run test:browser:spatial` for the private WebGL2 foundation harness.
Run `npm run test:browser:gallery-3d` for the integrated suite across every
3D gallery exhibit.
Browser suites use `test/browser/harness.mjs` for server and Chromium lifecycle,
isolated pages, and failure on uncaught page errors.
The [Observatory network](docs/validation.md#production-scale-timeline) reproduces
the production timeline workload with fictional data. Choose 1,000 or 10,000
records in the gallery to try denser timelines. After building and installing
Chromium, run `node --test test/browser/timeline-production.mjs` for the production
gates and `npm run benchmark:timeline` for the [full scale matrix](docs/validation.md#timeline-scale-benchmark).
Name collision clusters with exact `presentationData.curatedGroups` or [lane eras](docs/architecture/timeline-levels.md) in `presentationData.eras`. A cluster outside any single era uses `groupTitle(members)` or member names. Zoom separates cards only when they fit at their true dates; panning never changes membership. To keep chosen records at their true dates where they would otherwise join an earlier card, list them in `presentationData.milestones` or mark an era `milestone: true` (see [milestones](docs/architecture/timeline-levels.md)).

Vertical layouts compact overflowing lanes before scrolling. The initial fit can reveal a designated milestone without moving its date. An explicit time window keeps visible card and annotation labels at the scroll origin; see [initial viewport behavior](docs/architecture/timeline-levels.md#initial-viewport).
The [compact vertical phone comparison](docs/validation.md#compact-vertical-phone-layout)
reports matched mount and button-zoom geometry costs.
After a build and Chromium installation, use `npm run benchmark` to reproduce
the [gallery and timeline measurements](docs/validation.md#reproduce-the-benchmark),
and `npm run benchmark:3d` for the matched 2D/3D
[3D gallery measurements and occlusion limits](docs/validation.md#3d-benchmark).

### Globe browser check

From the repository root, install the development dependencies and Playwright's
Chromium on a clean checkout, then build and run the globe fixture directly:

```sh
npm install --ignore-scripts --no-package-lock
npm exec -- playwright install chromium
npm run build
node --test test/browser/globe.mjs
```

On Linux, use the `--with-deps` install variant above if system dependencies
are missing. The fixture starts its own local server; no demo server or hosting
is needed. The required [Graphiti globe Chromium check](docs/validation.md#m6-globe-journey-motion)
runs the same fixture in hosted CI.

## Private package trial

The **Network browser** workflow uploads `graphiti-npm-pack` for pushes to
`main`, with 30-day retention. For an older commit, run the workflow from
`main` with that commit's full SHA. The artifact contains the unmodified tarball
and `provenance.json`; the manifest records the source commit, run, tool versions,
size, and SHA-512 (hex and npm integrity format). Verify the downloaded tarball
against that manifest before installing it. Nothing is published to npm.

The [network person-selection fast path](docs/architecture/network.md#person-selection)
needs no host option. A large dashboard with its own accessible node and
relationship picker can set `showPicker: false` to avoid laying out the native
picker on selection. To adopt offline, upgrade to the pack for the intended
commit, regenerate the HTML with the packed classic script and CSS, and
recompute the CSP hashes from the exact emitted script and style text.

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

First-party material in this repository, including code and documentation from
ChurchTree, is available under the [MIT license](LICENSE). You may use, modify,
and redistribute it, including commercially, subject to retaining the copyright
and permission notice. See the [third-party notices](THIRD_PARTY_NOTICES.md).
The npm package remains marked private and is not published to a registry.
