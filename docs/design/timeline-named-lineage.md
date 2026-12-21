# Named timeline lineage

The [approved interactive mock](timeline-named-lineage-mock.html) shows the
three reading states in both orientations:

| Reading state | Horizontal | Vertical |
| --- | --- | --- |
| Fitted overview | A row per tradition, era bands read left to right | A column per tradition, era bands read top to bottom |
| Focused tradition | Era rows fill the cross axis and time fits the tradition | Era columns fill the cross axis and time fits the tradition |
| Individual members | Names, dates and notes at left, life spans to the right | Names, dates and notes at top, life spans below |

On a narrow display the plot keeps its time axis and exposes additional
tracks through one cross-axis scrollbar. Header text wraps instead of
colliding with adjacent tracks. Vertical headers share a height that grows
to fit wrapped names, dates, and optional notes above the plot. In short
embeds, columns widen to reserve time-axis space. At the shortest heights,
names, dates, and notes sit side by side in the fixed header instead. The renderer
mounts nearby tracks as readers scroll; membership and time positions do not
depend on which tracks are mounted.
Focused readers may zoom back out or use the existing exit chip.

The full-chart fit never expands into records. Outside focus, the default
layout considers eras at twice the fit magnification and individual tracks at
four times fit; focused traditions show eras first and consider records when the
time span is at most 58% of the focused extent. Record reveal also requires
that cross-axis space, scaled by the square root of the fit magnification,
covers the configured minimum track sizes. The grouped option considers records
at focus or twice fit and puts them under era headings. Larger names or more
tracks can still require the cross-axis scrollbar, and dense groups can
reveal at the one-day zoom limit. Activating an era uses the
same thresholds to open churches and keeps keyboard focus in the chart.

Connect the date on the source track to the same date on the destination.
Join a predecessor's end to its merger and a successor's start when needed;
use a dashed stroke for influence. Lay out era captions in the gaps between
dated connections. Keep headers and connectors out of each other's geometry.
Hover and keyboard focus emphasize the member and its displayed neighbors.
Activation from a header, bar, or list reports the selected member to the
existing details consumer. A selection hidden at a coarser level stays in
host details without dimming the whole plot.

This mode supersedes the legacy LN in-plot name labels, relationship glyphs
and floating relationship captions. The original calendar remains available
without the host opt-in. See the [host options](../architecture/timeline-levels.md#named-lineage).
