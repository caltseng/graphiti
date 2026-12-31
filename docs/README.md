# Graphiti documentation

- **Requirements:** [timeline](spec/timeline-library-requirements.md),
  [pie/donut](spec/pie-component-requirements.md), and
  [relationship network](spec/network-component-requirements.md). Each spec owns
  its requirement IDs, scenarios and source provenance. The
  [UI guidance](design/ui-guidance.md) applies to every chart and overrides
  conflicting requirement text.
- **Chart motion:** [M0–M10 requirements](spec/motion-requirements.md),
  [host contract](architecture/README.md#chart-motion) and
  [approved recordings, stills and prototypes](design/motion/README.md).
- **Ordinal lineage:** [model/browser contract, LIN requirements and evidence map](architecture/lineage.md).
- **Fixed bars:** [requirements](spec/bars-component-requirements.md) and
  [model/browser integration](architecture/bars.md).
- **Component integration:** [browser timeline](architecture/README.md#browser-timeline),
  [browser pie/donut](architecture/README.md#browser-pie),
  [browser network](architecture/network.md#browser-component), and
  [geographic globe](architecture/globe.md).
- **Design:** [UI guidance](design/ui-guidance.md) (density, chrome, controls,
  charts and reader-level verification for every UI change, with a review
  checklist) and [timeline zoom design and mocks](design/timeline-zoom-design.md) (the
  target for P0-12 at every zoom level, orientation, preview and phone width).
- **Validation:** [integrated evidence, benchmark and release limits](validation.md),
  and the [Timeline browser quarantine](validation.md#timeline-browser-quarantine).
- **Library guide:** [feature details](library-guide.md#feature-details),
  [development reference](library-guide.md#development-reference), and
  [private package trial](library-guide.md#private-package-trial).
- **Static reports:** [pinning the tarball, CSP-safe selection and classic-script redraws](library-guide.md#static-reports).
- **Interactive 3D (experimental timeline, pie/donut and network):**
  [requirements](spec/interactive-3d-requirements.md),
  [architecture and mounts](architecture/interactive-3d.md), and
  [integrated gallery evidence](validation.md#integrated-3d-gallery-acceptance).
- **Architecture:** [shared contracts and layout boundaries](architecture/README.md).
- **Contributing:** [scope, invariants and maintenance](../AGENTS.md).
- **Brand:** [logo assets, palette and usage](brand/README.md).
- **Project status and setup:** [project README](../README.md).

The [typed core contract](architecture/README.md#typed-core) describes implemented
behavior. Other requirements are targets. Update each affected page with its
slice and evidence; do not record future commands as runnable.

## Local gallery

The local **Coastal Signal Atlas** gallery demonstrates the browser mounts with
fictional records except for the two historical timelines. Painted accents mark the exhibit headings without changing
the charts or their controls. Follow the [local development instructions](../README.md#local-development)
to explore the interactive versions.
Open **Motion settings** in the Atlas masthead (or **Chart motion settings** on
the standalone globe page) to change the level and capabilities without
remounting any chart. Open **Explore in 3D** for mouse, touch and keyboard gestures
and for caveats on reading depth and perspective. Both Atlas disclosures start closed.
Use **Alternate observation** in the pie and bars exhibits or **Show alternate
districts** in the Observatory network to compare data changes with M4 on and off.
The **Named timeline lineage** exhibit uses a 1,500-record fictional church-history
fixture. Its controls demonstrate the [runtime host options](architecture/timeline-levels.md#named-lineage).
The [historical Chromium fixture](validation.md#dense-split-and-merger-names-a)
shows the same interaction with full Church History names, including adjacent
captions in a narrow horizontal overview:

![Horizontal Lutheran rows with visible relationship captions naming the three predecessors merging into ELCA.](gallery/named-lineage-churches.png)
![Vertical Church History tradition columns with full era captions and visible labels beside dated landmark connectors.](gallery/named-lineage-overview.png)

![Expanded gallery motion settings with the Full level and capability checkboxes.](gallery/motion-settings.png)

**[Timeline](architecture/README.md#browser-timeline):** The Station Log shows
dated station histories and how projects split or converge.

![The Station Log plots fictional coastal stations as dated bars linked by branches and merges.](gallery/timeline.png)

Exhibit G uses compact density, a pinned calendar axis and host-supplied lane
titles to fit eighteen station families on one desktop screen.

![Eighteen uppercase lane headings with short labeled entries and grouped spans against century ticks from 1100 to 1900.](gallery/timeline-dense.png)

Exhibit H fits sixteen lanes of overlapping fictional guild lifespans in a
960x700 plot: compact density collapses each tradition's overlapping houses
into a named group that zooming in expands.

![Horizontal guild lanes with individual house names attached to their lifespan lines and named bands for grouped houses.](gallery/timeline-lifespan.png)

This exhibit opts into `rotateLabels` to run vertical labels and titles along the time axis,
so the same sixteen lanes fit side by side in the 960x700 plot without
horizontal scrolling.

![Vertical guild lifespan lines with names on the tracks and grouped eras shown as thick bands beside century ticks.](gallery/timeline-lifespan-vertical.png)

The synthetic **Observatory network** scales the same calendar to 18 lanes,
109 records, 90 relationships and 40 events. Lanes scroll inside one shared plot
without duplicating its time axis. Choose 1,000 or 10,000 records, select
Overview, Decades, Years or Months, and use **Jump to level** to center on the
1970 cluster. Use the chart's **Fit timeline** control to return to the full span.

![The Observatory network in Overview, showing the record and zoom-level selectors and one horizontal time axis.](gallery/timeline-production.png)

![The 1,000-record Observatory fixture in Months, with clustered records and dated relationship routes beneath the single time axis.](gallery/timeline-scale-months.png)

The **3D** switch shows the same records on an orbitable stage: time stays on
one horizontal scale while lanes and overlap rows recede into depth. The
gallery's **Explore in 3D** guide summarizes the gestures shared by every 3D
exhibit. If a timeline cannot be plotted in 3D, its catalogue still opens
record details; switch to 2D for the plotted view.

![The Explore in 3D guide names the five exhibits with an experimental 2D / 3D switch, notes the dense and World War II timelines are 2D only, lists orbit, pan, zoom, reset and select gestures, and notes that depth, height and thickness are presentation only.](gallery/explore-3d.png)

![The same station histories as raised bars and posts on a tilted floor with year ticks, dashed uncertain windows, arched relationship routes and grouped labels.](gallery/timeline-3d.png)

At phone width, the controls wrap above a compact stage; read exact dates in the
list below it.

![The 3D station log on a 390-pixel phone: wrapped orbit, pan, zoom and Fit controls above a compact stage with grouped entry labels and year ticks.](gallery/timeline-3d-mobile.png)

**[Pie/donut](architecture/README.md#browser-pie):** The sample inventory starts
at the full survey and lets readers drill into individual categories.

![A survey sample donut with a name inside one slice, leader-connected callouts, and a selectable category list.](gallery/pie.png)

The **2D / 3D** and **Solid pie** controls preserve the current drill path and
leaf selection. In 3D, orbit/zoom/pan the constant-thickness sectors, then read
the exact labels and missing-value explanations in the shared list.
The final choice stays highlighted with details beside the pie. See the
[pie interaction contract](spec/pie-component-requirements.md#pie-04-drill-navigation-and-host-owned-state)
for dismissal and parent navigation.

![The synthetic sample inventory in 3D has a genuinely open donut hole, striped non-category gap, orbit controls and an exact-value category list.](gallery/pie-3d.png)

![The same inventory as a rotated solid pie with constant-height sidewalls; perspective changes appearance, not its values.](gallery/pie-3d-rotated.png)

**[Network](architecture/network.md#browser-component):** The frequency map
groups stations by evidence from a ten-date ledger, not relationship strength.
Switch either exhibit to **3D** to orbit the same network. Use the picker and
**Reveal selection** to inspect an obscured relay or relationship without
changing its observation or band.

![The signal desk and its linked stations drawn inside concentric frequency bands, with a legend for interpreting the rings.](gallery/network.png)

![The frequency ledger's raised 3D marks and directed routes, with the selected contact's lower-bound evidence beside the map.](gallery/network-frequency-3d.png)

![Sixty relays on a rotated 3D recency map; the selected relay has an unknown last-observed date, not zero activity.](gallery/network-recency-3d.png)

Enable `networkTime` in **Motion settings** to scrub the recency example in 2D.

![The 2D recency network with an observation date slider and only the recorded relationships for the displayed period.](gallery/network-time.png)

The **packed relay registry** shows the same chart with dense bands wrapped
into lanes, using 813 synthetic records. Compare the
[matched radar view](gallery/network-packed-radar.png), [Detail with a crew
roster](gallery/network-packed-detail.png), [scaled desktop Fit](gallery/network-packed-midscale.png),
and [phone Fit](gallery/network-packed-mobile.png).

![Six packed evidence bands fill the relay registry map, with group name and count captions and a conditional band key.](gallery/network-packed-fit.png)

Select **Shade bands** to explore the same registry with green, tan and grey
annuli behind the lanes. Compare [shaded Detail](gallery/network-packed-shaded-detail.png),
[scaled desktop Fit](gallery/network-packed-shaded-midscale.png) and
[shaded phone Fit](gallery/network-packed-shaded-mobile.png).

![The relay registry at Fit, with green inner bands, a broad tan band and a grey outer band behind outlined marks.](gallery/network-packed-shaded-fit.png)

**[Globe](architecture/globe.md):** Signal routes is a standalone exhibit at
`http://127.0.0.1:4173/globe` with fictional areas, relay paths and beacons.

![Fictional signal areas with an opening in the Western shelf, relay paths and labeled beacons.](gallery/globe.png)

**[Lineage](architecture/lineage.md):** Program families use equal ordinal card
spacing, branch lanes and explicitly dashed origin context. Activate a family
to drill into synthetic members; All families replaces scope without remounting.

![Ordered fictional program-family cards in three branch lanes with side-channel split routes and a dashed origin-context connector.](gallery/lineage.png)

The fixed-scale **Days on watch** exhibit uses only fictional station measurements.
It preserves separate denominators, threshold/withheld notes and a zero-to-100%
scale in horizontal and vertical orientations.

![Independent fictional station measurements on fixed zero-to-100-percent tracks, grouped by northern and southern stations, with published values and source notes.](gallery/bars.png)

**WWII timelines:** Exhibits I and J use [public dates and transitions](../demo/ww2-fixtures.mjs).
Use **Focus period** and the orientation switch to reproduce the
[calendar readability results](validation.md#calendar-readability-results).
The horizontal [decades](gallery/ww2-decades.png), [years](gallery/ww2-years.png)
and [months](gallery/ww2-months.png) captures show source-dated cards and groups;
months adds sourced event points and spans.
The [light](gallery/ww2-preview-route.png) and [dark](gallery/ww2-dark-preview-route.png)
detail views show the four June 1945 occupation relationships behind one plotted sentence.

![States and governments at fit with shaded world-war periods, dated bands, parallel bodies and named era summaries.](gallery/ww2-states.png)

![Timeline playback paused in June 1944. The cursor ends the visible lifespan lines, and the scrubber shows the current date.](gallery/ww2-playback.png)

[Matched light and dark overview comparisons](validation.md#desktop-overview).

[Phone overview](validation.md#phone-overview): proportional lane strips above
dated entries and landmarks, with no horizontal or nested plot scrolling.
At detail levels, choose **Horizontal** to pan dates and scroll lanes vertically:
[months](gallery/ww2-phone-horizontal-months.png),
[years](gallery/ww2-phone-horizontal-years.png), and
[decades](gallery/ww2-phone-horizontal-decades.png).

![Campaigns and conferences with separate dates for the surrender events.](gallery/ww2-events.png)

### Refresh the screenshots

From the repository root, use Node.js 24 and the existing Playwright Chromium
tooling in an approved local environment or the hosted timeline Chromium job
(`ubuntu-24.04`). After its normal npm and Chromium setup, run:

```sh
npm run build
node demo/capture-gallery.mjs
```

Local captures default to `docs/gallery/`. Set `GRAPHITI_CAPTURE_DIR` to write
them to a different directory.

To refresh only the bar exhibit, set `GRAPHITI_CAPTURE=bars` before the capture
command (`$env:GRAPHITI_CAPTURE = 'bars'` in PowerShell).

For the default views of the historical exhibits, run
`node demo/capture-gallery.mjs ww2-states ww2-events`.
For the horizontal phone detail views, pass `ww2-phone-horizontal-months`,
`ww2-phone-horizontal-years` and `ww2-phone-horizontal-decades`.
The script serves the gallery on loopback and captures its timeline
(2D and 3D with SwiftShader WebGL2), donut, frequency network, fixed bars,
lineage and globe, including their exhibit headings, in a 1280 by 900 light-mode
Chromium viewport. It also captures the canonical 3D donut and rotated solid pie,
the **Explore in 3D** guide (`explore-3d`) and the 3D station log at a 390 by
844 phone viewport (`timeline-3d-mobile`).
Pass a capture name to refresh only that exhibit: for example,
`node demo/capture-gallery.mjs lineage`, `node demo/capture-gallery.mjs globe`,
or `node demo/capture-gallery.mjs pie-3d` for the two 3D pie images.
If any requested name is unknown, the command lists the available names and
exits without capturing anything.
Use `node demo/capture-gallery.mjs timeline-production timeline-scale-months`
for both Observatory views.
Use `node demo/capture-gallery.mjs named-lineage-churches named-lineage-overview`
for the historical Church History fixture's horizontal Lutheran merger detail
and vertical tradition overview.
For the network exhibits run
`node demo/capture-gallery.mjs network network-frequency-3d network-recency-3d network-time`
to capture the default SVG view, resting 3D frequency and rotated 3D recency.
Use `network-packed-shaded-fit`, `network-packed-shaded-detail`,
`network-packed-shaded-midscale` and `network-packed-shaded-mobile` for the
shaded relay registry variant.
When using hosted CI, download only the affected PNGs from the capture run and remove
any temporary capture/upload steps before final review. The network job retains
a lineage-only capture artifact. The timeline job retains the PNGs produced by
that run alongside the 3D benchmark JSON (`gallery-3d-evidence`). If capture
fails partway through, the artifact may contain only a partial set of PNGs.
Inspect all affected images,
update the alt text if what they depict changed, and commit the shared files in
`docs/gallery/` without copying them into another directory.

### Refresh the README GIFs

Use the same Node.js and Playwright Chromium setup as for screenshots, plus
FFmpeg on `PATH`. If FFmpeg is installed elsewhere, set `FFMPEG` to the
executable's path.

```sh
npm run build
node scripts/capture-readme-gifs.mjs
```

The script runs the shipped gallery on loopback and uses its controls, with only
the fictional gallery fixtures and the public WWII timeline. It records
`timeline-zoom`, `timeline-playback`, `pie-drill`, `network-over-time`, and
`globe-journey` into `docs/gallery/motion/`. This folder is not served by the
gallery or included in the package. Once all clips exist, pass one or more names
to refresh just those recordings.

The `timeline-playback` clip starts from the header's Play button, then sets
Speed in the revealed controls. The capture checks that the date advances and
Stop restores the starting date and hides the controls.

Review the 800-pixel-wide, 12 fps loops in the rendered [project README](../README.md#gallery)
and [library guide](library-guide.md). Each runs for seven seconds and returns
to its starting view. The script checks the 5 MB per-file and 15 MB total GIF
budgets before replacing recordings.
