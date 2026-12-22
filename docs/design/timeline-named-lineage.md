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
to fit wrapped names, dates, and optional notes above the plot. Short full-name
era views keep the name and dates stacked when they cannot fit side by side
in a fully visible column. At the shortest heights,
names, dates, and notes sit side by side when they fit. Otherwise the header
wraps the full name across up to two lines; the complete information remains
available through the header's accessible label and the chart lists. If a
church name cannot fit even across two lines, its header offers Details. When
the host disables the inspector, Details clears the on-screen filter and opens
the church's dated index entry.
The time-axis
gutter borders the scrollport rather than covering its leading edge. Partially
visible tracks keep their text in the visible portion if it fits; otherwise the
header tooltip and accessible name preserve the text without showing half a word.
The renderer mounts nearby tracks as readers scroll; membership and time positions do not
depend on which tracks are mounted.
Track sizes follow the viewport's cross size. When a host restyles its container
after a named paint in the same task, such as right after mounting, the stage
repaints before that task ends, so a scroll extent measured afterwards already includes the last track.
Focused readers may zoom back out or use the existing exit chip.

The full-chart fit never expands into records. Outside focus, the default
layout considers eras at twice the fit magnification and individual tracks at
four times fit; focused traditions show eras first and consider records when the
time span is at most 58% of the focused extent. Record reveal also requires
that cross-axis space, scaled by the square root of the fit magnification,
covers the configured minimum track sizes. The grouped option considers records
at focus or twice fit and puts them under era headings. Larger names or more
tracks can still require the cross-axis scrollbar, and dense groups can
reveal through the zoom controls. Activating an era instead opens churches
directly, brings its tradition into view across the lanes, and fits the era's
own range with 4.5% margin on each end. Earlier
lifespans that still intersect the range enter at the plot edge, without a
false start marker. Their original dates remain in their headers. The Zoom out
button from the opened era restores the previous time window.

Connect the date on the source track to the same date on the destination.
Join a predecessor's end to its merger and a successor's start when needed;
use a dashed stroke for influence. Place full era captions that fit in their
bands first. For short bands, wrap the whole name between words in clear space
on the same track and use a thin leader to show which band it belongs to.
Keep caption text clear of relationship connectors. Prefer a continuous leader;
if a dated connector blocks its route, leave a gap in the leader so the connector
stays intact. If a wire covers a short band, start the visible part of the leader
immediately beyond the wire, aligned with the band. Full-name mode reserves
space on the cross axis so phone readers can scroll to additional tracks without
shrinking the type. In a narrow horizontal plot, keep the dated span unless
connectors occupy both halves of a caption's row. When neither side of a
centered wire would fit the whole word, allow trailing room for that word if
enough space remains for the dated axis. Only shorten after both placement
attempts fail and the host allows shortening. With no safe placement in the
visible part of its track, the full title remains in its band tooltip and in the
keyboard-accessible Eras list behind Key and lists. Dates read `1831–now` for
ongoing traditions and churches. A merger successor's note names all recorded
predecessors together. Dashed merger links use cautious wording and mark
custom phrases as unconfirmed rather than asserting them as fact. A
predecessor still names its successor.
Hover and keyboard focus emphasize the member and its displayed neighbors.
Activation from a header, bar, or list reports the selected member to the
existing details consumer. A selection hidden at a coarser level stays in
host details without dimming the whole plot.

This mode supersedes the legacy LN in-plot name labels, relationship glyphs
and floating relationship captions. The original calendar remains available
without the host opt-in. See the [host options](../architecture/timeline-levels.md#named-lineage).
