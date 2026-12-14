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
| 1. Timeline and spatial foundation | 0 | Build only the shared camera, GPU/picking, DOM/fallback and lifecycle primitives needed by the first real adapter. Add optional 3D to both timeline exhibits; keep 2D default and unchanged. Cover 3D-01 through 3D-06 and 3D-T: pure projection/anchoring and elapsed placement tests, targeted Chromium picking/cancel/context-loss/focus tests, both exhibits and updated synthetic gallery evidence. Start measured workload records here. |
| 2. Pie/donut | 1 | Reuse the spatial foundation, with sector geometry and drill integration only. Cover 3D-P including hole, overlap, tiny/missing values and drill/back/mode continuity; add focused pure and Chromium cases, updated images and pie measurements. |
| 3. Network | 1 | Reuse the spatial foundation; adapt existing roles, bands and routes and integrate **both** frequency and recency 3D examples. Cover 3D-N with overlap/direction/overflow and exact evidence access, isolated mounts, updated images and network measurements. No dependency on pie behavior; coordinate shared files before landing. |
| 4. Integrated acceptance | 2 and 3 | Verify all fixture/mode combinations, physical touch, keyboard/screen reader, reduced motion and cross-engine targets, coherent visuals and comparative timings. Land integrated checks, evidence and explicit supported limits or experimental status; fix substantive chart regressions in focused owning PRs rather than waiving them or hiding them in this row. No public release or deployment. |

Each behavioral slice updates its requirements, architecture, plan status,
README and [validation](validation.md), including exact revision/environment,
scenario IDs, measured bounds and gaps. Capture the affected real gallery
views with the [existing capture procedure](README.md#refresh-the-screenshots)
and extend it where needed for canonical/rotated 3D views. Use comparable
desktop/mobile views to assess label and control placement, and attach
interaction evidence for the 3D-06 walkthrough. Do not treat screenshots,
emulation or green CI as substitutes for device or assistive-technology evidence.
