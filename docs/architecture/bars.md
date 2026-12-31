# Fixed quantitative bars

`graphiti/bars` exports `createBarModel(input)`, returning the shared `Result`
union: `{ ok: true, value }` or `{ ok: false, diagnostics }`. Invalid inputs
never produce a partial model. Decode external data before using this typed API.

```ts
import { createBarModel } from "graphiti/bars";
import { mountBars } from "graphiti/bars-browser";
// Load graphiti/bars.css with the host's stylesheet pipeline.

const result = createBarModel({
  domain: [0, 100], // optional; never inferred from records
  orientation: "horizontal", // or "vertical"
  groups: [{ id: "north", label: "Northern stations" }],
  records: [
    { id: "a", groupId: "north", label: "Station A", value: 45,
      display: "45%", metadata: { source: "Synthetic log A" } },
    { id: "b", groupId: "north", label: "Station B",
      value: { kind: "unplotted", reason: "Below reporting threshold." },
      display: "<1%", metadata: { source: "Synthetic log B" } },
  ],
});
if (!result.ok) {
  console.error(result.diagnostics);
} else {
  const view = mountBars(document.querySelector<HTMLElement>("#chart")!, result.value, {
    caption: "Independent station measurements",
    axisLabel: (value) => `${value}%`,
    describeMetadata: (record) => record.metadata.source,
  });
  // view.update(nextValidatedModel); view.destroy();
}
```

The pure model records a fraction of the fixed maximum, never a sum or an
observed maximum. `fraction: null` means explicitly unplotted; zero remains zero.
Group definitions are copied; original record/metadata references are preserved.
Treat records and nested metadata as immutable throughout the model's lifetime.
Ungrouped rows render first; declared groups follow in declaration order, retaining
input order within each group. Empty groups are not rendered. Groups and records
have separate ID namespaces.

`mountBars` appends an instance-owned table without replacing host siblings.
`caption` is required. Optional `categoryHeader`, `valueHeader` and `detailsHeader`
localize its three columns. `axisLabel` formats both endpoints (default `String`,
so units are caller-owned). Horizontal tracks share a full-column scale;
vertical tracks each show their fixed endpoints, without changing row/table
semantics. The table remains the accessible representation in both orientations.
All marks are decorative; published display text, reasons and source descriptions
remain readable text. Inspection controls are opt-in.

`describeMetadata(record)` returns plain text for host-owned source details;
no HTML is injected. Formatters may throw host errors; a failed preparation
leaves the previous table intact. `update(validatedModel)` replaces only this
instance's contents; `destroy()` is idempotent and later updates are ignored.
Pass `{ textOnly: true }` to omit graphics and axes, preserving the complete table.
Text-only rendering never calls `axisLabel`; long horizontal endpoint labels
wrap inside their scale column instead of widening the chart.
The DOM mount itself requires JavaScript: server/static hosts supply their own
table or text fallback. The gallery demonstrates a `noscript` text fallback.

The stylesheet uses currentColor borders and system colors in forced-colors
mode, wraps long text, and never animates, including under reduced motion.
Override the `--gb-ink`, `--gb-paper`, `--gb-mark`, and `--gb-track` variables for
host themes; `[data-theme="dark"]` has built-in colors.
No runtime dependency or relationship to pie/timeline arithmetic is introduced.

## Inspect an ordered series

Use ungrouped records in the order they should appear. On a fixed zero-based
scale, an empty series and a singleton use the same model as longer histories.
Supply `emptyMessage` to replace the empty scale and headings with a short
host-written message; the caption remains.

```ts
import { createBarModel } from "graphiti/bars";
import { mountBars } from "graphiti/bars-browser";
import "graphiti/bars.css"; // With a CSS-aware bundler; otherwise load via the host's stylesheet pipeline.

const records = [
  { id: "sample-41", label: "First sample", value: 32, display: "32 points" },
  { id: "sample-42", label: "Second sample", value: 76, display: "76 points" },
];
const result = createBarModel({ domain: [0, 100], records });
if (!result.ok) {
  console.error(result.diagnostics);
} else {
  const chart = mountBars(host, result.value, {
    caption: "Recent measurements",
    categoryHeader: "Sample",
    valueHeader: "Score",
    emptyMessage: "No measurements yet.",
    onSelect(record) {
      chart.setSelected(record.id);
      showDetails(record.id); // Host-owned; don't move focus away from the chart.
    },
  });
}
```

When `onSelect` is present, each plotted value (including zero) becomes a
native button: activate it with a click, tap, Enter or Space. The button's
accessible name includes the record label and exact display value. Unplotted
rows remain readable but cannot be selected. Citation links follow the value
inline and are independently focusable, outside the inspection button.
Activating a link navigates to its source without selecting the bar.
`textOnly` keeps the inspection buttons but
omits the graphics.

The callback receives the original record, so the host can look up its own
entity by `id` or use typed `metadata`. The mount does not change selection
automatically. Use `selectedId` for the initial highlight and `setSelected(id)`
to change it without redrawing; call `setSelected()` to clear. Updates match
focus and highlight by ID for records still present. When an update removes
the focused button, focus moves to the button at the nearest remaining position
or to the chart itself when none remain. Unknown or unplotted IDs do not
highlight anything. The host owns labels, filtering, data normalization, and
any details shown on selection.

### Offline build-time integration

Use [`graphiti-npm-pack` from the Network browser workflow](../library-guide.md#private-package-trial).
Choose a run for the **full landed Graphiti SHA**, verify `provenance.json` and
its SHA-512 against the tarball, then vendor that exact tarball in the host
alongside its dependency lockfile. Keep the verified tarball: workflow artifacts
expire, and rebuilding from source is not guaranteed to reproduce the same
bytes. Since every Graphiti pack is version `0.0.0`, include the commit SHA
in the vendored filename. For example, install
`npm install --save-exact --offline --ignore-scripts ./vendor/graphiti-<commit>.tgz`
and commit the resulting lockfile. Bundle the imports above with the host and
serve the built JS and CSS locally. The bars model, mount, and stylesheet make
no service or CDN requests.
