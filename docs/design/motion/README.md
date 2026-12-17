# Approved motion references

The [M0–M10 requirements](../../spec/motion-requirements.md) govern implementation,
including timing and accessibility where the prototypes differ. These are design references
only: neither the recordings nor the prototype sources under `prototype/` are gallery or
package runtime dependencies. The [recording index](gallery.html) can be opened locally.

On Windows, the [chart recorder](prototype/charts/record.mjs) uses the project's
pinned Playwright Chromium and its bundled FFmpeg. From the repository root,
run `node docs/design/motion/prototype/charts/record.mjs pie-entrance-and-update`
to write a new clip and still to `prototype/charts/out/` without replacing the
approved media. Set `PW_CHROME` only to use a custom Chromium executable.

The shipped 2D pie drill is separate from the entrance and data-update prototype:
the selected wedge opens into the next ring and collapses back under `transitions`.
See the [motion contract](../../spec/motion-requirements.md) and
[drill evidence](../../validation.md#pie-drill-motion).

| Reference | Still | Video |
| --- | --- | --- |
| Timeline entrance | [PNG](clips/timeline-entrance.png) | [WebM](clips/timeline-entrance.webm) |
| Timeline feedback | [PNG](clips/timeline-feedback.png) | [WebM](clips/timeline-feedback.webm) |
| Timeline data change | [PNG](clips/timeline-data-change.png) | [WebM](clips/timeline-data-change.webm) |
| Timeline trace | [PNG](clips/timeline-trace.png) | [WebM](clips/timeline-trace.webm) |
| Timeline playback | [PNG](clips/timeline-playback.png) | [WebM](clips/timeline-playback.webm) |
| Timeline glide | [PNG](clips/timeline-glide.png) | [WebM](clips/timeline-glide.webm) |
| Timeline still-going cue | [PNG](clips/timeline-still-going.png) | [WebM](clips/timeline-still-going.webm) |
| Scroll story | [PNG](clips/story-scroll.png) | [WebM](clips/story-scroll.webm) |
| Pie entrance and update | [PNG](clips/pie-entrance-and-update.png) | [WebM](clips/pie-entrance-and-update.webm) |
| Bars race | [PNG](clips/bars-race.png) | [WebM](clips/bars-race.webm) |
| Lineage trace | [PNG](clips/lineage-trace.png) | [WebM](clips/lineage-trace.webm) |
| Globe journey | [PNG](clips/globe-journey.png) | [WebM](clips/globe-journey.webm) |
| Network over time | [PNG](clips/network-over-time.png) | [WebM](clips/network-over-time.webm) |

Compact playback (`compactPlayback`) has no recording: it changes control layout, not motion.
These Chromium stills of the World War II gallery are its layout reference: a
[390 x 844 phone](compact-playback/phone-390x844.png) and a
[1024 x 480 short layout](compact-playback/short-1024x480.png). Those stills predate
the header Play button: playback now starts from the chart header, and a strip at
most 40 px tall overlays the bottom of the frame with pause, Stop, speed, the
scrubber and a precision-aware date (`1054` for year data). Compact controls are
at least 44 px wide and 38 px tall with 44 px hit areas, and Playback steps live
in the Key and lists panel.

Made with **Natural Earth**: the globe reference uses simplified
[Admin 0 Countries, 1:110m, v5.1.2](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_110m_admin_0_countries.geojson)
outlines under its [public-domain terms](https://www.naturalearthdata.com/about/terms-of-use/).
The software gallery still uses independent synthetic geography.
