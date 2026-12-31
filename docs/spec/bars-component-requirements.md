# Fixed quantitative bars

Source: [Graphiti issue 19](https://github.com/caltseng/graphiti/issues/19).
ChurchTree's independently-denominated attendance and demographic rows motivate
this contract.

| Requirement | Contract | Focused scenarios |
| --- | --- | --- |
| BAR-01 | Typed independent measurements on a caller-supplied fixed domain, default [0, 100]. Require a zero minimum and positive finite maximum; never auto-scale, stack or sum. | BAR-A: proportional values including zero, full scale and custom maximum; removing another row does not rescale. |
| BAR-02 | Preserve IDs, labels, exact published display strings and optional typed metadata. Explicit unplotted values require a reason and have no numeric mark. | BAR-B: thresholds and withheld values remain distinct from zero. |
| BAR-03 | Atomic construction with field/ID/index diagnostics for invalid domain, nonfinite/out-of-domain values, duplicate IDs and invalid group references. | BAR-C/D: rejection, empty input and deterministic group/row ordering. |
| BAR-04 | Table caption, column/row/group headers, source notes, decorative aria-hidden marks and visible scale endpoints. | BAR-E/F: Chromium accessibility snapshot, readable 360/768/1280px layouts, horizontal/vertical fixed geometry and screenshots. |
| BAR-05 | Native browser mount with independent update/destroy, DOM-safe host text, forced-colors support and no motion. Text-only mode; hosts own server/no-JS fallback markup. | BAR-G/H: lifecycle, safe text, custom domain, text-only and gallery no-JS fallback. |
| BAR-06 | Opt-in pointer, touch and keyboard inspection of plotted values in input order; report the original record, allow host-controlled highlighting, keep focus within the chart when the focused record changes or disappears, and allow host-written empty text. A singleton uses the same fixed scale. | BAR-I: desktop pointer and phone touch, native keyboard activation, retained and fallback focus, optional highlight, narrow layout and empty/singleton updates. |

These are quantitative bars, not part-whole hierarchies. Group headings do not
imply totals. Stacking and composition modes are out of scope.
See the [integration contract](../architecture/bars.md) and
[recorded evidence and limitations](../validation.md#fixed-bars-evidence).
Linked sources follow the published value as [named inline markers](../architecture/README.md#inline-citations)
in graphical and text-only tables, including when selection is enabled.
Markers are independent links, not part of the selection button.
