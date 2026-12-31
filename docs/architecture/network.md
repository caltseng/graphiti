# Pure radial network model

`graphiti/network` exports `layoutNetwork({ nodes, edges, bands, observation },
{ nodeRadius, gap })`. It returns either a whole layout or diagnostics. A host
should retain its last valid layout when a replacement fails. Empty input
returns a null center; a nonempty network requires exactly one center.

### Host bands

The host supplies band IDs, labels and inside-to-outside order, including empty
bands. Every peer requires a `bandId`. A thread may opt in with the same field,
for example `{ id: "relay", kind: "group", role: "thread", bandId: "today", label: "Relay" }`.
In radar it shares exactly the same ring radius as peers in `today`. Named bands may also
contain only threads. To place an older or unknown-date group differently, supply
its exact band ID; Graphiti does not infer dates or classification. An omitted
thread `bandId` keeps the existing outer ring. `layout.bands[].members` contains
both roles, and `layout.threads` contains only unbanded threads (or is `null`
if none). An unknown or invalid `bandId` is rejected rather than falling back
to the outer ring. The center cannot specify a band.

`kind` and `metadata` retain host vocabulary and typing; `role` governs model
constraints. Direct edges join distinct center/peer nodes. Activity and
membership edges each join a center/peer and a thread, in either direction.
Directed cycles and parallel edges are allowed, but self-edges are not. The
model never inserts a relationship. `observation` is a host record with a stable
ID and any application fields (such as period, zone, as-of, sources and revision).
An explicit mismatching record `observationId` is rejected; untagged records
are accepted as part of the supplied batch. The host owns evidence keys, data
coverage, dates, precision and band classification. Frequency and recency are
different configurations; neither distance nor band order implies closeness or
importance. Original observation, node and edge records are shared read-only
references, not deep copies; replace records instead of mutating them.

In the default radar layout, IDs within a ring sort by code-unit order; positions are equally spaced clockwise
from the top or from the band's optional finite `rotationOffset` in radians.
For two adjacent bands with the same count `n`, a relative offset of `Math.PI / n`
staggers straight center spokes halfway between inner marks. This is a placement
control, not general edge-obstacle routing. Ring radii expand to clear the
previous ring and to keep neighboring node disks at least the requested gap
apart. A single radius bounds all base node footprints; renderers account for
decorations and label fit separately. There is no fixed ring capacity, pagination, truncation, or claim of
supported scale. The full `nodes` array and `incidentEdges(id)` remain available
independently of a viewport, so a renderer can fit/pan/zoom the growing scene
and expose the same records through a list. Extremely large or numerically
unsupported geometry returns a bounds diagnostic.

Routes give a quadratic control point and the original directed endpoint
placements. Parallel and reciprocal edges fan apart in stable ID order; models
do not guarantee cross-edge or edge-node collision avoidance. Renderers own
endpoint clipping, markers, label treatment, and hit targeting. Layout does
not implement camera/state persistence or accessible controls. See the
[coverage breakdown](../spec/network-component-requirements.md#model-coverage).

## Packed-rings contract

See [NET-PR-01 through NET-PR-07](../spec/network-component-requirements.md#packed-rings-requirements).
Pass `{ nodeRadius: 28, gap: 40, mode: "packed-rings" }` to the pure model,
or use the same object as `layout` when mounting the native or offline classic
2D network. The mode is fixed for the lifetime of a mount.
The packed result adds a
`mode: "packed-rings"` discriminator and `lanes` on each band and on `threads`
when present. A lane exposes its `radius`, `slotCount` (allocated IDs including
reservations), and `members` in occupied slot order. Band and thread aggregate
`members` flatten those lanes, and their `radius` is the outermost lane for the
boundary guide. Omitting the mode or passing `"radar"` returns the original
shape. Static SVG and the spatial mount do not render packed layouts in this
rollout; reject a packed layout or option at those boundaries rather than
drawing a misleading single circle. (`NET-PR-01`, `NET-PR-A`)

**Geometry.** Define `spacing = 2 * nodeRadius + gap` and
`pitch = spacing * (1 + 1e-9)`. Start the first lane at `pitch` from the center.
For lane radius `r`, capacity is `floor(Math.PI / Math.asin(spacing / (2 * r)))`:
the maximum slot count whose adjacent chord is at least `spacing`. Check
the chord at the integer boundary to guard against rounding. Take up to
that many IDs, then advance by `pitch - gap / 4` if more IDs remain. This
preserves the full requested gap along each lane and at least three quarters
of it between disks on different lanes of the same band, independent of phase.
Let `m` be the number of allocated IDs in this lane, not its capacity; for
zero-based slot `i`, use angle `rotationOffset % (2 * Math.PI) + 2 * Math.PI *
(i + (laneIndex % 2) / 2) / m`, measured clockwise from top. The lane index
starts at zero in each band and rotation defaults to zero. Use `x = r * sin(angle)`
and `y = -r * cos(angle)`. A partial lane spreads its slots around the full
circle; an empty lane has no angles. Sort IDs by code unit, mixing peers and
assigned threads. Period scrubbing partitions the sorted per-band union of
snapshot and period IDs once; layout each occupied ID in its reserved slot
without packing away holes. Moves between bands use the destination's reserved
slot; existing period transitions and undated-edge semantics remain.
(`NET-PR-02`, `NET-PR-B`)

**Boundaries and Fit.** Start each subsequent band `pitch + gap / 4` beyond
the preceding band's final lane. Keep one empty lane for an empty named band.
If there are unbanded threads, append one logical outer thread band using the
same wrapping rule, code-unit order and zero offset; otherwise `threads` is
`null`. Let `outerRadius` be the final lane radius, or zero when there are no
lanes. The square bounds run from `-extent` to `extent` on both axes with
`extent = outerRadius + nodeRadius + gap / 4`. Decorations are screen-space
concerns, not model bounds. Reject non-finite dimensions or precision that
cannot support distinct, separated lanes and slots with `invalid-bounds`;
do not truncate or retry in radar. Keep the existing route calculation from
the actual endpoint positions, with unchanged direction, control-point policy
and incident-edge lookup. (`NET-PR-03`, `NET-PR-C`)

**Guides and captions.** Draw each lane as a quiet guide, emphasize the last
as its band's boundary, and keep a distinct dashed boundary for unbanded
threads. Invoke `presentRing(ring, observation)` once per logical band at
decoration time, not per lane. In packed mode its typed `ring` argument is
one of `{ kind: "band", band: NetworkBand, packed: { radius, members } }` or
`{ kind: "threads", packed: { radius, members } }`. In both variants
`packed.radius` is the outermost lane's radius and `packed.members` is a
read-only array of that band's `NetworkPlacement<N>` records in lane/slot
order. Existing `kind` and `band` access and the observation argument keep
their meanings; radar callback payloads stay unchanged and omit `packed`.
Standard band text (or `Threads`)
remains in the key/legend when no map label is requested. Place a requested
map label on the outer lane using the existing shared-angle and collision
rules. Packed mode uses band pills unless the host uses a focus fan without
requesting pills; that combination uses the focus gutter. If it cannot fit whole, use the wrapping
key outside the drawing area. Number only logical bands where numbering is
already used. Preserve verbatim text and band ID, and keep guides out of hit
testing and the accessibility tree. (`NET-PR-04`, `NET-PR-D`)
Optional [band shading](#band-shading) spans the whole logical band rather
than treating each lane as a separate band.

**Interaction.** A compact lane neither changes the current selection nor
creates new edges. Focus-only center lines and fan connectors start from
actual marks; transient focus and selection precedence, roster modes, counts,
and label collision/fallback behavior follow the existing mount options.
Fit targets the packed base bounds; an existing fit-style fan may adjust only
the temporary display camera, while stationary preview never moves it.
Preserve `stableCamera` across updates as documented below. Keep the existing
keyboard map and named picker; in packed mode give the picker the model's
center/band/lane/slot order and then the ID-ordered eligible directed edges.
Group member controls retain host order and focus restoration. Do not expose
individual lane guides as tab stops or duplicate reading stops.
(`NET-PR-05`, `NET-PR-E`; `NET-PR-06`, `NET-PR-F`)

## Static SVG

`renderNetworkSvg(layout, title, options?)` from `graphiti/static` uses the
same placements without needing a DOM, CSS or scripts. The two-argument form
keeps tooltip-only labels, no images or badges, and directed edges. Direct,
activity and membership paths are solid, dashed and dotted, respectively.

```js
import { renderNetworkSvg } from "graphiti/static";

const svg = renderNetworkSvg(layout, "Signal routes", {
  ringCaptions: true,
  node: (node) => ({
    label: node.label,
    className: `station-${node.role}`,
    dataAttributes: { "data-station": node.id },
  }),
  edge: (edge) => ({ directed: edge.role !== "membership" }),
});
```

Both callbacks receive the original typed record and can return `undefined`
to keep defaults. Node `caption` adds a smaller second line; `badges` maps
`top-left`, `top-right`, `bottom-left` and `bottom-right` to short text.
`className` and `dataAttributes` go on the node or edge mark.
Attribute names must start with `data-` followed by a lowercase ASCII letter
and can then contain lowercase ASCII letters, digits, underscores or hyphens.
The `data-graphiti-` namespace is reserved. Text and attribute values are
escaped, not interpreted as HTML. Setting `directed: false` omits the arrow
path without changing the original edge, endpoints, role or evidence.

For node `image`, pass a base64 `data:image/` URI (PNG, JPEG, GIF, WebP or AVIF)
and set a document-unique `idPrefix` in the options. The image covers and is
clipped to the node's role shape, with its border and badges above the photo.
No external image URL or script is needed; use `img-src 'self' data:` when
embedding images under CSP. `ringCaptions: true` uses each band label and
labels the outer ring of unbanded threads **Threads**, when present. Captions move right of obstructing
node content near the ring's top, and the SVG viewBox expands for text and
badges. Bounds reserve room for glyphs without font measurement; dense node
labels are not individually deconflicted. Keep a host-owned text alternative
for exact records and provenance.

### Interactive links

The default SVG is an image (`role="img"`) with no tab stops. When embedded
inline in HTML, the optional `interactive: { hrefForMark }` changes the root
to a named group and each edge and node mark to a named SVG link. The callback
receives the mark's `kind` and original `id`, and must return a nonempty
relative, fragment, or HTTP(S) URL for every mark. Invalid URLs or other
schemes throw `TypeError` with the mark's identity. Graphiti escapes URLs for
SVG markup; hosts own destination selection and should encode IDs used in
URL components.

Tab follows drawing order: the layout's edges first, then its nodes. Links
keep the marks' styling hooks and tooltip names, including both endpoints
in source-to-target order for directed edges. The browser supplies the visible
focus outline and normal link activation with Enter. Links need no script,
stylesheet or extra CSP allowance; host styles must not suppress the focus
indicator. The optional [report highlight picker](../library-guide.md#static-reports)
still recognizes the same mark keys. Use the browser mounts for camera or
selection state.

## Browser component

Load `graphiti/network.css` through your stylesheet tooling (or serve the
stylesheet separately). The browser mount owns a child of the host element,
not the host or its other children:

```ts
import { mountNetwork } from "graphiti/network-browser";

const mounted = mountNetwork(host, snapshot, {
  name: "Signal routes",
  layout: { nodeRadius: 9, gap: 18 },
  describeObservation: (observation) => `Observation: ${observation.id}`,
  renderDetails(container, selection, observation) {
    container.textContent = `${selection.record.label} in ${observation.id}`;
  },
});
if (mounted.ok) {
  const view = mounted.value;
  const saved = view.getState(); // Pass as `state` when mounting a saved view.
  const replacement = view.update(nextSnapshot);
  if (!replacement.ok) reportDiagnostics(replacement.diagnostics);
  // Persist `saved` if appropriate, and call view.destroy() when unmounting.
} else {
  reportDiagnostics(mounted.diagnostics);
}
```

The snapshot contains `nodes`, `edges`, `bands` and `observation`; invalid
graphs return model diagnostics without replacing a valid view or mutating the
host on failed initial mount. Successful updates retain selection by typed ID
and re-render evidence against the replacement observation. A missing selection
is announced and focus leaves the now-hidden inspector. Clear restores focus to
the picker or map, whichever opened the inspector. Use unique mount names when
several maps share a page. Details callbacks should render synchronously into
their supplied container, using safe text or explicitly trusted DOM; the
container is replaced when the details change. Callers own side effects and
cleanup outside that container.

Version 1 state stores the logical layout center, zoom relative to the fit scale
(0.5–32), and an optional node or edge ID. Resize and successful update preserve
the logical center and relative zoom, not the exact screen projection. Reordered
or reclassified nodes may move. Reveal centers the selected node or edge,
scrolling only when the map center is offscreen or clipped by its host. Fit resets the camera against
the actual layout bounds, independent of the chosen layout units.

Set `stableCamera: true` to keep the exact rendered scale and world center
across successful updates and period changes whose layout bounds differ, for
example after a host edit such as reclassifying a person. The zoom is then
measured against the bounds at mount or at the last explicit fit: Fit map,
`Home` and `fit()` rescale against the current bounds. `getState().zoom` and
a restored `state` use that reference, so a remount with different bounds
renders the same relative zoom, not the same pixels. Resizing the map still
rescales the view. Omitting the option keeps the default behavior above. The SVG has
no tab stops: a labeled map region accepts arrow
keys, `+`, `-` and `Home`, and the separately labeled picker exposes every node
and original directed edge with its role and ID. This is the overflow strategy:
marks are not dropped, but dense labels are kept in the picker and inspector
rather than painted on top of each other. By default the visible map label is
the center or selected node; opt-in screen-space labels are described below.
Every mark has a tooltip. The legend stays outside the camera.
Background drag, anchored wheel and pinch use no animation. Modified browser
zoom gestures are left to the page; touch movement over the map controls the map.

`npm run test:browser:network` covers gallery inputs and responsive layouts in
Chromium, including injected touch and cancel events. It does not establish
physical touch, assistive-technology, cross-browser, scale or WCAG claims.

### Host details and presentation

Set `showDetails: false` to replace the built-in inspector with a host-owned
panel. The picker, mark selection, keyboard map, and live announcements remain
available. `onSelectionChange` supplies the typed record (or `null`), the
current observation, and a reason. It runs synchronously once when mounting,
after a changed selection or clear, and after a valid update or change of
active period (even if the ID is unchanged). An invalid update emits no
notification. The mount notification runs before `mountNetwork` returns; do
not depend on the returned handle in that call.
If the initial notification throws, the mount is torn down and the error
is rethrown.

Use `select({ kind: "node" | "edge", id })`, `clearSelection()`,
`revealSelection()` and `fit()` from host controls. `select` returns false for
an unavailable typed ID; `revealSelection` returns false without a selection
to reveal. These methods do not move focus or scroll the host page; the
built-in controls still manage their own focus. `getState()` reads immediately.
`onViewChange` delivers the initial and changed `{ state, date }` snapshots,
at most once per animation frame. An inactive date is `null`. The callback
reports logical camera or selection changes, not viewport pixel sizes; it
includes live gesture and motion results and stops at `destroy()`. Store any
state, evidence, or business actions in the host, not the chart.

`presentNode`, `presentEdge` and `presentRing` are optional synchronous 2D
decorations. A node can supply a map `label` (replacing its default map
label), a short text `badge`, ordered icon `badges` (see
[icon badges](#icon-badges)), and an embedded raster `avatar`; an edge can
supply a map `label`. Labels and badges are plain text, scale with the map,
and do not intercept input. The record labels in the picker and inspector
stay unchanged; put essential information there rather than only on a mark.
Use mark labels selectively at high density. Node outlines, edges, and band
or thread rings accept `stroke` (`#rgb` or `#rrggbb`) and `strokeWidth` (0.5–6
CSS px). Roles retain their visual patterns and interaction highlights take
precedence. Unsupported strokes, widths and avatars are ignored, not
interpreted as CSS or URLs. Avatars accept only base64 `data:image/`
PNG, JPEG, WebP, or GIF sources; remote, file, blob, and SVG references are
not set on the DOM. Supply compact, locally authorized images. Hooks should
be deterministic for the record and observation; updates refresh decoration
and period scrubbing may reuse marks. No host HTML or event handlers are used
as decoration.

#### Band shading

Return `fill: { color: "#5d8b5f", opacity: 0.45 }` from `presentRing` for each
logical band to tint. This works in the radar and packed 2D browser layouts
and their offline mounts, including for unbanded threads. The annulus starts
halfway from the preceding band's last lane (or the center) to its first lane
and extends halfway to the next band. The last annulus extends just beyond
its outer marks, within Fit bounds. Paths never intercept input, replace guide
strokes or add semantic information; missing fills leave the map unchanged.
Colors accept only `#rgb` or `#rrggbb`; opacity is a finite maximum between 0
and 1, where 0 is off. Invalid input is ignored like other decoration.

The mount resolves the opaque sRGB map palette and reduces or suppresses
the tint to protect text, theme accent and host node outline colors. On a
shaded map the passive center line uses the existing muted color at full
opacity to stay readable. Host themes and custom CSS must still make
unshaded content readable. If the palette cannot be verified, the tint does
not paint. The mount rechecks the palette on ancestor attribute changes,
system theme changes and map resize. Forced colors, group views that dim
context, and dated transitions hide the tint. Once a transition ends, the
mount rechecks the tint against the remaining marks. The style can change
with the observation without affecting the camera.
See [NET-12 and NET-S](../spec/network-component-requirements.md).

#### Focused center edges

Set `centerEdges: "focused"` on `mountNetwork` (including the offline classic
mount) to hide center-incident relationships at rest. They have no relationship
picker entry, inspector relationship shortcut, arrow, or hit target, and cannot
be selected by ID. The default keeps all relationships available. The option
does not affect the spatial mount, static SVG, or layout model.

The map draws at most one muted, non-interactive line along the first existing
center route for the active non-center node. A selection takes precedence over
keyboard focus in the group navigator or preview, which takes precedence over
pointer hover. Leaving or blurring ends that transient state; clearing a
selection removes the hint until fresh input. Camera movement clears transient
hover, and keyboard focus follows the group currently named by the navigator.
Nodes without a center route get no line. At Fit and at other zoom levels,
on desktop and phone, the node positions, camera, group fans, and non-center
relationships are unchanged.

#### Straight person focus connectors

Set `personFocusConnectors: "straight"` on the 2D-only mount. A hovered,
keyboard-focused or selected person (a peer without group presentation) gets
solid, non-interactive segments to visible endpoints only: the center if a
direct edge connects it to the person, and related groups. A group is related
if it shares a graph edge with the person, includes their node ID as a roster
member, or lists it in `group.relatedNodeIds`. A group gets just one line even
when several sources describe the relationship. Omitting the direct edge
removes only the muted center segment.

Pointing or focusing takes precedence over a previously selected person.
While a person is active, their ordinary routes and the map-to-key leaders
are hidden; unrelated ordinary routes and roster controls remain. The
`centerEdges` option still controls ordinary center routes and group hints.
The segments are SVG `line` elements exposing `data-network-focus-source`
and `data-network-focus-target` with exact node IDs, including in the classic
mount. No camera or model changes are needed.

#### Readable names, cover portraits, and compound members

```ts
const mounted = mountNetwork(host, snapshot, {
  name: "Signal routes",
  layout: { nodeRadius: 9, gap: 18 },
  readableLabels: true,
  nodeShape: "circle", // Optional. Keep role shapes by default.
  presentNode(node, observation) {
    const presentation = hostPresentation(node.id, observation);
    return {
      label: presentation.shortCaption, avatar: presentation.avatar, avatarFit: "cover",
      group: presentation.roster, // NetworkGroupPresentation | undefined
    };
  },
  onMemberActivate({ group, member, observation }) {
    openHostRecord(group.id, member.id, observation.id);
  },
});
```

`readableLabels: true` keeps captions at 12 CSS px at every zoom, whether
supplied through `presentNode.label` or taken from the canonical node label.
It tries each caption below, above, beside, then diagonally from its visible
mark, in center, thread, then peer order. After those placements are reserved,
a thread or group caption with no primary slot tries the same nearby positions
as count and member captions and uses a leader when displaced. Captions wrap to
two lines and are omitted if no position avoids marks, badges, accepted captions
and map bounds. There is
no record-count cutoff. Hover or commit a node to show its **canonical**
label in a wrapping in-map preview, even if the painted caption is different.
The preview uses free space clear of the fan when it fits. Short previews
do not intercept the pointer. For an unusually long name, move the pointer
from the mark into the preview, Tab from the group navigator, or Shift+Tab
from a member to scroll without moving the camera. The picker still exposes
every exact node name. `avatarFit: "cover"` fills and
clips an authorized portrait to the existing role shape; unavailable images
fall back to initials derived from the canonical node label. Set `initials` on the
presentation returned by `presentNode` to override that fallback with literal SVG text (for
example, `B+N` or `?`). It does not replace the node's full accessible label.
`"inset"` (the default) keeps the original scalar style.
Set `nodeShape: "circle"` for a 2D map whose center, peers, and groups all use
circular marks, cover crops, and initial fallbacks without changing their roles.
Member marks are always circular.

A `group` declares a list of `NetworkMemberPresentation` records (`id`,
canonical `label`, optional short `caption`, raster `avatar`, plain-text `badge`
and icon `badges`). IDs must
be stable and unique within that group, even when labels match; they need not
be graph node IDs. `countText` is optional exact host text, including an
explicit unknown; it is never inferred from the rendered roster. Set
`group.showCountCaption: true` to also show that text near the resting group,
without changing the active preview or pager. Leaving `countText` absent does
not display a count, even when the flag is set.

Use `group.countPill: { text: "11", accessibleLabel: "11 listed members" }`
for a compact, single-line count on the bottom rim of the group mark. Keep
`text` short; the pill stays the same screen size as the camera zooms and may
be wider than its mark. It is hidden if the rim radius is below 12 CSS px, the
pill would clip at the map edge, or it would overlap another pill or a scalar
SVG caption. It reserves space before platform badges and readable
captions and is briefly hidden while the focus
view glides, so it never appears detached from its group. The keyboard group navigator reads
`accessibleLabel` even when the pill is hidden and `showCountCaption` is off.
This does not replace `countText` in previews. Set `showLabel: false` on the
node presentation to hide just its map and focus name captions; the full
name remains available in previews, keyboard navigation and selection.

Supply `member.caption` to name portraits together as soon as their page opens.
Use short names that distinguish members; `label` remains the complete name
for the active preview, keyboard and assistive technology. Both caption options
are independent of `readableLabels`, are off by default, and use plain text
only. At fit and detail, the screen-space layout prioritizes member captions,
then counts, then ordinary node captions where they fit. Short leaders tie
displaced text to its own mark; the captions do not intercept pointer input.
Member captions may wrap to two lines and elide long tails. Group counts wrap
without abbreviating qualifiers. In extremely tight views, individual captions
without collision-free space are omitted, not suppressed by a record-count rule.

`relatedNodeIds` is an optional explicit visual context for existing graph
nodes: related outlines are emphasized and other nodes muted while the group
is active. No logical nodes or relationships are created or moved.

Hover or focus an on-map group to preview its roster without host selection
events; it remains open when the pointer or focus enters its members. Click
or tap the group, choose it in the picker, or use `select` to commit it.
Only explicit reveal (map `R` or `revealSelection()`) centers a selection that
is offscreen. Tab from the map to the group navigator, use left/right to
choose a visible group, and Enter/Space to commit; Tab reaches a roving member
button, and arrows navigate members/pages. Larger rosters use pages of up to
three local marks. Call `onMemberActivate` to handle off-graph members; without
it, activation selects the graph node of the same ID if one exists. Member
activation never runs on hover/focus. Escape, cancellation and pan/pinch
dismiss the presentation without clearing host selection; Escape again clears
the graph selection. Leave or blur clears the corresponding transient input.
A valid replacement refreshes captions and roster from the new observation,
clears transient input and retains committed selection by typed ID. This is a
2D presentation and adds no animation or persistent state fields.

#### Whole roster rings

Set `memberFan: "rings"` on the 2D mount. Hover or keyboard focus opens the
whole roster without selecting it; click or tap pins it. Tab enters the
member buttons and arrows move through the roster in host order. Fit retains
a pinned fan. The display can temporarily shift or scale around the group to
keep the fan inside the map without changing its saved camera. Escape closes
the fan, and pointer leave closes a hover-only fan.

The first 16 members fit on one ring; larger rosters use concentric rings
with fixed 44 CSS px member buttons and smaller circular portraits. On narrow
maps the rings can become oval; maps with more than 16 members in a roster
reserve at least 27rem of height. At most **40** are painted, in the order
supplied; only larger rosters expose a “+N more members” status. A caption
uses `member.caption` or `member.label`, with a compact elided caption when
no roomier collision-free slot is available. Use short, distinguishable names
for dense rosters. The full name remains available to assistive technology
and as a native pointer tooltip.

In ring mode, a group (or a thread with an image) defaults to a circular
cover crop without changing its role or relationship semantics. The image
uses the same embedded raster format as peer portraits; absent, invalid and
broken group images leave the initials fallback. Set `avatarFit: "circle-cover"`
to use the same crop independently of ring mode. Explicit `"cover"` keeps
role clipping, and `"inset"` keeps the original inset image.

Return a `label` from `presentRing` to paint host text next to that band or
unbanded thread ring. The label is plain text and moves to a collision-free
slot on the ring. If none is visible, only [focus-mode maps](#group-focus-view)
show that label in the fallback key. Return a
nonblank string from `selectionLabel(selection, observation)` to replace the
generated node or relationship name, including in the picker, without
changing its value. A member may similarly provide `accessibleLabel`.
Omitting these options preserves the original paged fan and generated names.

#### On-ring pills and anchored record labels

Set `bandLabels: "on-ring"` to paint `presentRing(ring, observation).label`
as a small unnumbered pill. Pills share one upper-right angle per view, with
a preference for 60 degrees above horizontal. Only pills whose full text
fits without covering marks or other labels stay on the ring; the rest
appear verbatim in the wrapping map key. No label is inferred from a ring number.

Independently, set `nodeLabels: "anchored"` to show each visible node's name
(`presentNode.label` or its canonical label) in one block with optional
`presentNode.caption` or `group.countText`. The group count takes precedence
unless `group.showCountCaption` is explicitly `false`; the count is not inferred
from the roster. If neither line is supplied, `group.countPill` provides the
second line and its accessible label supplies the expanded description. An
anchored block replaces the separate name, count caption and rim pill;
`showLabel: false` suppresses the block and leaves independent counts as
configured. The canonical-name preview and full-cohort picker remain.

The block prefers the space below its own mark, then flips or moves beside it.
Every part of an in-map block must be closer to its own mark center than
to any other. Otherwise the whole block moves to the wrapping map key with
a dashed connector. Connectors are quieter as the key fills; pointing at
the entry or mark or selecting the record emphasizes its connector.
Both positions expose `data-network-label-node` with
the exact node ID; a visible connector uses `data-network-label-for` with
that same ID. Pills and their key entries expose `data-network-band-label`
with the band ID (empty for the implicit threads ring). The key takes no space
when empty and does not resize the map or change the camera. Labels are plain
text, and neither option changes targets, roster controls, or selection.
During a full-motion group focus glide, in-map blocks and pills and keyed
connectors are hidden until their marks and rings settle.
See the [Fit, detail and phone mock](../design/mocks/network/anchored-labels.svg).

Use `nodeLabels: "anchored-priority-groups"` instead of `"anchored"` to keep
visible thread and group names on the map ahead of band and person captions.
The option respects `showLabel: false`. When a group's usual space is taken,
move its name/count block nearby with a short leader; if necessary, shorten
the name visually with an ellipsis and search farther for space. The second
line is unchanged, and the full name is still available from the preview and
picker. In a saturated plot, the last compact names may sit over passive peer
marks, but keep clear of group marks, the active record, and roster controls.
Any names that still do not fit remain in a wrapping extension of the map
surface, separate from the external label key. It uses the page's scrollbar,
does not cover marks or controls, and does not resize or reframe the camera.
See the [person focus and priority labels mock](../design/mocks/network/person-focus.svg).

#### Group focus view

Without `bandLabels: "on-ring"`, at rest and with a roster open, focus-mode
maps first try the shared gutter
angle, then nearby angles on each ring. A label that cannot fit in full appears
once in a wrapping key immediately below the map, outside its drawing area.
The key uses actual ring numbers from the center outward, including gaps for
unlabeled rings, and names the separate unbanded threads ring explicitly.
Entries preserve host whitespace and wrap it within the key rather than letting
spaces hang past its edge. The key takes no space when all labels fit and does
not move or shrink the map.

Set `memberFan: "focus"` to open the same whole-roster rings as a
[focus view](../design/mocks/network/focus.svg). Opening a group keeps the
group, its edges and badges at full emphasis, mutes the owner and members'
own map marks, and fades every other mark, caption, band and ring. Each member
portrait has a connector from the group, and the ring leaves a gap around the
owner and members' own map marks so portraits never sit on them. Member names
sit on the outer side of their portrait, or as a compact name under it when
that is the only collision-free slot. Resting group, count and node captions
stay beside their marks without leaders, and optional band names share one
gutter angle (top first) across their rings; a name that misses it takes the
nearest free angle on its own ring and is omitted only when none is free. Closing the group, Escape or hiding the map removes every focus
class and attribute and restores the display camera. At full motion the
display glides for 240 ms; reduced motion (the host setting or
`prefers-reduced-motion`) jumps directly. The interaction, caps and labels are
otherwise those of `"rings"`.

Add `focusPreview: "stationary"` to keep the scene still instead. Hover,
keyboard focus and click never move or scale the map; only the explicit
camera controls and reveal do. The group, its relationships and badges keep
the same emphasis and fades, and up to 40 members sit on rings centered on the
group, moved inward only as far as needed to stay inside the map, with a
connector from the group to each portrait. A pointer must rest on a group for
about 200 ms before its roster opens, so sweeping across the map opens
nothing; leaving the group or moving to another one closes it at once. Keyboard focus
and click open the roster immediately. At full motion the roster fades in
over 160 ms; reduced motion (the host setting or `prefers-reduced-motion`)
shows it at once. The default, `"fit"`, keeps the fitted display above.

#### Person selection

An ordinary 2D pointer click from no selection or another non-group person
updates the selected mark and preview without rewriting the scene transform
or moving placed captions. The preview can overlay a resting caption instead
of repositioning labels across the map. Group interactions, keyboard/picker
selection, transitions that finish in-flight geometry changes and explicit
camera changes keep the full layout path. Host selection and view callbacks
keep their existing order and state.

`showPicker: false` omits the built-in native picker in both browser bundles.
It is independent of `showDetails`. Use it only when the host provides an
accessible way to find and select both nodes and relationships; call the
mount's typed `select` method for those choices. Without a picker, clearing
through the built-in details or map keyboard controls focuses the active map.
The public `clearSelection()` method still leaves focus with the caller.

#### Icon badges

```ts
const email: NetworkIconBadge = { label: "Email", icon: emailPng, text: "E" };
presentNode: (node) => ({ badges: hostSources(node.id) }), // e.g. [email, chat]
// Members accept the same field: { id, label, avatar, badges: [email] }
```

`badges` is an optional, host-ordered list of `NetworkIconBadge` records on a
node or a group member. Each needs a non-empty `label`, its accessible full
name; entries without one are dropped. `icon` follows the avatar rule: only a
base64 `data:` PNG, JPEG, WebP or GIF is loaded, and nothing is inferred
from the label or record. A missing, rejected or undecodable icon shows
`text` (its first two characters, as given) or the uppercased first letter of `label` instead. Chips
are circles placed clockwise from the top-right around the mark, in the
given order. They stay 14–20 CSS px on nodes at every zoom and 16 CSS px on
members. Chips fill at most one turn: at least five on a node and eight on a
member. Any further badges are not painted but stay in the accessible names.
Chips don't intercept input, and readable captions avoid them. Node
chips live in an `aria-hidden` overlay layer, so the badge names are appended
to the node's picker entry (`…; Email, Chat`). They're also appended to the
member button's accessible name. When a node or member has icon badges, its
scalar `badge` text is no longer painted. A member's `badge` text still
appears in its name and preview. Without `badges`, scalar badges, circle and
portrait modes, the fan, selection and camera behave as before. See the
[icon-badge mock](../design/mocks/network/icon-badges.svg) for fit, detail,
phone and member placement.

### Offline classic mount

From a CommonJS host on Node 20.11 or later, read the installed tarball's
`graphiti/network-browser-classic.js` and `graphiti/network-inline.css` as
text with `require.resolve` and `readFileSync`. Inline the CSS (which includes
the citation rules) in a `<style>` element and the classic bundle in a
`<script>` element. The bundle exposes `GraphitiNetwork.mountNetwork` and
`GraphitiNetwork.layoutNetwork`. Add a separate host script that calls the
mount after the host element and bundle are present. This is a file-HTML
workflow: no module imports, CDN, server, runtime code generation, or install
scripts are needed. For a restrictive CSP, use `default-src 'none'`, hash the
exact bundle and host script separately in `script-src`, hash the exact style
text in `style-src`, and add `img-src data:` if using embedded avatars. Do not
interpolate untrusted data as raw HTML or script. Keep host code and data
separate from the library bundle.

```js
const { readFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const asset = (name) => readFileSync(require.resolve(name), "utf8");
const script = asset("graphiti/network-browser-classic.js");
const style = asset("graphiti/network-inline.css");
const hostScript = 'GraphitiNetwork.mountNetwork(document.querySelector("#map"), '
  + '{ observation: { id: "sample" }, bands: [], nodes: [], edges: [] }, '
  + '{ name: "Sample map", layout: { nodeRadius: 9, gap: 18 } });';
const hash = (text) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
const csp = `default-src 'none'; script-src ${hash(script)} ${hash(hostScript)}; style-src ${hash(style)}`;
const html = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>Sample map</title><style>${style}</style><div id="map"></div>
<script>${script}</script><script>${hostScript}</script>`;
```

### Network over time

Supply `snapshot.periods` (typed as `readonly NetworkPeriod[]`) and opt into
`motion: { networkTime: true }`. Each period has a real, strictly increasing
`YYYY-MM-DD` date, an optional visible `label` (for example a window and time
zone), `observedEdgeIds`, and optional `peerBands` mapping peer IDs to band IDs.
The host computes period boundaries, evidence inclusion and activity bands;
Graphiti does not derive observations from labels, dates or missing evidence.
An edge listed in any period is dated and only appears in the periods listing
it. An edge listed in none is undated, stays available and is labeled as such.
An omitted peer override uses its snapshot band, not the preceding period's band.
The picker and inspector reflect the displayed band. Presentation, selection
and details callbacks receive the original records and snapshot observation:
the peer's `bandId` remains its snapshot value, even when its placement changes.

The native slider steps through the supplied periods; `view.setDate(isoDate)`
selects an exact period and returns `false` without changing the view when that
date is unavailable or the feature is inactive. The first period is shown on
enable unless the view's last chosen date still exists. `setMotion` toggles the
capability without remounting. Disabling restores the unsliced observation.
In `mountNetwork3D`, the slider is available in 2D only; 3D always shows the
unsliced snapshot. Version 1 saved camera/selection state is unchanged.

The chart reserves fixed slots across periods for peers and explicitly banded
threads. `peerBands` overrides peers only; threads keep their snapshot band.
Only opacity changes:
relationships and band placements fade for 220 ms, retargeting on rapid input;
reduced motion is instant. No visual treatment encodes relationship strength.

## 3D browser component

Load the same `graphiti/network.css` with the experimental `mountNetwork3D`.
It accepts the same snapshot and options as the 2D mount, plus optional
`initialMode` (defaults to `"3d"`) and `onFallback(error)`.

```ts
import { mountNetwork3D } from "graphiti/network-3d";

const mounted = mountNetwork3D(host, snapshot, {
  name: "Signal routes",
  layout: { nodeRadius: 9, gap: 18 },
  initialMode: "2d",
  describeObservation: (observation) => `Observation: ${observation.id}`,
  renderDetails(container, { record }, observation) {
    container.textContent = `${record.label} in ${observation.id}`;
  },
});
if (!mounted.ok) reportDiagnostics(mounted.diagnostics);
else mounted.value.setMode("3d"); // The built-in 2D / 3D buttons do the same.
```

- **Mapping:** layout X/Y become world X/Z at a single scale; the center and
  supplied band radii (including empty bands) and outer dashed thread ring
  are unchanged. World Y raises a cube (center), faceted sphere (peer) or
  diamond (thread) in a deterministic stagger. Heights, arched routes and
  perspective do not encode frequency, time, certainty, contact or closeness.
  Direct, activity and membership tubes use solid, dashed and dotted strokes
  and a directed arrowhead. Every face of a record has the same typed ID;
  rings have none. Depth picks the visible foreground geometry, not the
  nearest projected anchor. All original evidence remains in the picker,
  including missing dates, covered zeros, lower bounds and same-name IDs.
- **Navigation:** orbit by dragging, Shift+drag to pan and wheel to zoom
  against the surface under the pointer. One finger orbits; two pan and pinch.
  Use named buttons or arrows (Shift pans), plus/minus and Home to reset.
  **Fit 3D** frames all marks at the current angle. **Reset 3D** restores
  yaw -0.32 and pitch 0.91 radians. **Reveal selection** centers the node or
  relationship at that pose without changing selection. A fixed label and the
  shared inspector avoid overlapping projected text. Camera moves do not
  change facts, steal focus or animate.
- **Lifecycle:** `mode`, `setMode`, `locate({ kind, id })` and `resize()` are
  added to the usual `getState`, `update` and `destroy`. `locate` returns
  canvas-relative CSS pixels for an on-screen anchor (not a visibility
  guarantee). State version 1 stores the 2D camera and shared selection,
  not the 3D pose. The 3D camera is instance-local; switching retains both
  cameras, and resizing preserves pose. Changes to fitting bounds refit
  the 3D scene while retaining orbit. All input validation and spatial
  budget failures leave the previous observation and selection intact.
- **Fallback:** entering 3D allocates WebGL2 lazily. GPU failure switches to
  the same 2D view and picker with a single reason and moves focus only if
  the 3D controls or stage owned it. Context restoration enables an explicit
  **3D** retry; it never switches automatically. A scene beyond the shared
  300,000 submitted-vertex budget or an unrepresentable node-to-scene ratio
  returns an `invalid-bounds` diagnostic instead of dropping records.
  Use `mountNetwork` for those snapshots. The geometry budget is not a
  supported mark count or latency guarantee.
