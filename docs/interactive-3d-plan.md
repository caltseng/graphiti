# Interactive 3D delivery plan

This is a dependency order, not a date commitment. Land the plan before code.
Each numbered row is one focused PR to `main` through Phalanx, with the
repository's required checks and independent exact-head review. Implement a
row only after its prerequisites merge. Keep the existing five hosted check
names/provenance; when new files require a footprint allowlist change,
review the smallest explicit addition in the owning slice. No screenshots
change in this plan-only PR.

| Order | Depends on | Boundary and evidence before merge |
| --- | --- | --- |
| 0. Contract | Existing 2D baseline | Land the [requirements](spec/interactive-3d-requirements.md), [architecture](architecture/interactive-3d.md), sequence and links. Review scope and acceptance; no runtime changes. |
| 1. Camera and picking foundation | 0 | Land only private camera, GPU/picking, input and resource lifecycle primitives needed for timeline. Use a minimal synthetic harness with overlapping marks for projection, anchored zoom, frontmost picks, gesture cancellation, context loss and isolated teardown. No chart adapters, public exports or gallery modes. Record harness timings separately from later chart measurements. |
| 2. Timeline | 1 | Adopt the spatial foundation in an optional 3D timeline mount and both timeline exhibits; keep 2D default and unchanged. Cover 3D-01 through 3D-06 and 3D-T with focused elapsed-placement, grouping, mode/fallback focus and browser interaction cases. Update synthetic gallery evidence and start matched chart measurements. |
| 3. Pie/donut | 2 | Reuse the spatial foundation, with sector geometry and drill integration only. Cover 3D-P including hole, overlap, tiny/missing values and drill/back/mode continuity; add focused pure and Chromium cases, updated images and pie measurements. |
| 4. Network | 3 | Reuse the spatial foundation; adapt existing roles, bands and routes and integrate **both** frequency and recency 3D examples. Cover 3D-N with overlap/direction/overflow and exact evidence access, isolated mounts, updated images and network measurements. The Pie/donut prerequisite governs delivery order, not a runtime dependency. |
| 5. Integrated acceptance | 4 | Verify all fixture/mode combinations, physical touch, keyboard/screen reader, reduced motion and cross-engine targets, coherent visuals and comparative timings. Land integrated checks, evidence and explicit supported limits or experimental status; fix substantive chart regressions in focused owning PRs rather than waiving them or hiding them in this row. No public release or deployment. |

Stages 0 and 1 are described in the [private foundation architecture](architecture/interactive-3d.md).
Stage 2 (timeline) is implemented as the experimental
[`graphiti/timeline-3d` mount](architecture/interactive-3d.md#timeline-adapter)
with a 2D/3D switch on both timeline exhibits; the synthetic harness remains
separate from the gallery. Its [evidence and gaps](validation.md#3d-timeline-evidence)
are recorded. Stage 3 adds experimental
[`graphiti/pie-3d`](architecture/interactive-3d.md#pie-adapter), with a shared
2D/3D drill controller, native sector meshes and both solid/donut variants in
the sample register. Its [evidence and limits](validation.md#3d-pie-evidence)
do not establish device acceptance. Stage 4 adds
[`graphiti/network-3d`](architecture/network.md#3d-browser-component) to the
frequency and dense recency exhibits, sharing 2D selection and evidence. Its
[focused evidence and limits](validation.md#3d-network-evidence) do not replace
Stage 5 integrated acceptance. Stage 5 adds an in-gallery 3D guide, the
[integrated gallery suite and 3D benchmark](validation.md#integrated-3d-gallery-acceptance)
covering all five 3D exhibits, and measured occlusion limits. Every gallery
workload met the release targets in hosted SwiftShader Chromium. Physical
touch, screen-reader and cross-engine walkthroughs were not performed, so 3D
remains experimental rather than supported.

Each behavioral slice updates its requirements, architecture, plan status,
README and [validation](validation.md), including exact revision/environment,
scenario IDs, measured bounds and gaps. Capture the affected real gallery
views with the [existing capture procedure](README.md#refresh-the-screenshots)
and extend it where needed for canonical/rotated 3D views. Use comparable
desktop/mobile views to assess label and control placement, and attach
interaction evidence for the 3D-06 walkthrough. Do not treat screenshots,
emulation or green CI as substitutes for device or assistive-technology evidence.
