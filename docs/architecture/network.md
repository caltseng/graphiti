# Pure radial network model

`graphiti/network` exports `layoutNetwork({ nodes, edges, bands, observation },
{ nodeRadius, gap })`. It returns either a whole layout or diagnostics. A host
should retain its last valid layout when a replacement fails. Empty input
returns a null center; a nonempty network requires exactly one center. A peer
references a band by ID; a thread belongs to a separate outer ring. The host
supplies band IDs, labels and inside-to-outside order, including empty bands.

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

Within a ring, IDs sort by code-unit order; positions are equally spaced clockwise
from the top. Ring radii expand to clear the previous ring and to keep neighboring
node disks at least the requested gap apart. A single radius bounds all node
footprints; a renderer must fit marks inside those disks and handle label fit
separately. There is no fixed ring capacity, pagination, truncation, or claim of
supported scale. The full `nodes` array and `incidentEdges(id)` remain available
independently of a viewport, so a renderer can fit/pan/zoom the growing scene
and expose the same records through a list. Extremely large or numerically
unsupported geometry returns a bounds diagnostic.

Routes give a quadratic control point and the original directed endpoint
placements. Parallel and reciprocal edges fan apart in stable ID order; models
do not guarantee cross-edge or edge-node collision avoidance. Renderers own
endpoint clipping, markers, label treatment, and hit targeting. Layout does
not implement camera/state persistence, accessible list controls or a browser
renderer. See the [coverage breakdown](../spec/network-component-requirements.md#model-coverage).
