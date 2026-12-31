# Graphiti

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/graphiti-wordmark-dark.svg">
  <img src="docs/brand/graphiti-wordmark.svg" alt="" width="256">
</picture>

Graphiti is a framework-neutral JavaScript chart library for showing how
records change over time, relate to each other, or break down into categories.
It ships typed models and browser mounts with no runtime dependencies.
Shared contracts do not require timeline-only fields or consumer-specific data.

- Explore time-aware [timelines](docs/architecture/README.md#browser-timeline)
  with [exact saved-range restoration](docs/architecture/README.md#restoring-a-saved-timeline-range),
  [viewport rendering for dense vertical views](docs/architecture/timeline-levels.md)
  and [named calendar tracks with compact vertical church headers, qualified merger labels, density-aware relationship captions, trunk drill and an on-screen list filter](docs/architecture/timeline-levels.md#named-lineage).
  See the [timeline architecture](docs/architecture/README.md#browser-timeline) for the calendar tick input contract.
  Show evidence-backed [relationship networks](docs/architecture/network.md)
  with [dated layouts that preserve source records](docs/architecture/network.md#network-over-time).
- Show hierarchical [pie and donut charts](docs/architecture/README.md#browser-pie)
  with [scroll stories](docs/architecture/README.md#scroll-stories),
  fixed-scale [bars with inline sources](docs/architecture/bars.md), [geographic globes](docs/architecture/globe.md),
  and ordinal [lineage charts](docs/architecture/lineage.md).

See the [documentation index](docs/README.md) for component contracts,
experimental 3D, and host-configurable motion. Graphiti is a
[private package preview](docs/library-guide.md#private-package-trial);
see [validation and release limits](docs/validation.md) for measured evidence.
Keyboard focus stays with the surviving or equivalent control during
[globe updates](docs/architecture/globe.md),
[timeline playback Stop](docs/architecture/README.md#timeline-playback), and
[pie mode switches](docs/architecture/interactive-3d.md), including in shadow roots.

## Gallery

![The Station Log zooms from decade to year ticks and reveals more relationship labels, then Fit restores the full view.](docs/gallery/motion/timeline-zoom.gif)

*Zoom into the fictional Station Log, then use Fit to restore the full timeline.*

See the [full gallery tour](docs/README.md#local-gallery) and
[more recordings](docs/library-guide.md#gallery-screenshots).

## Local development

Install [Node.js 20.11 or newer](https://nodejs.org/) with its bundled npm.
Typed core CI checks the minimum version; the hosted Chromium jobs use Node 24.
See [the hosted checks](docs/validation.md#hosted-checks) for their coverage.
For a clean checkout:

```sh
git clone https://github.com/caltseng/graphiti.git
cd graphiti
npm install --ignore-scripts --no-package-lock
npm run build        # ESM, CommonJS, declarations, and the classic script in dist/
npm run typecheck    # static checks without writing build output
npm test             # build and run model and demo server tests
npm run test:package # install and verify the built tarball offline
```

The first install fetches pinned development tools from the npm registry.
`npm test` runs the top-level `test/*.test.mjs` files on Windows and Linux;
browser suites run separately.
To open the gallery, run `npm run demo`, then visit `http://127.0.0.1:4173`
in your browser. The command builds and serves the gallery locally; no
account, backend setup, or deployment is needed. Stop it with Ctrl+C.
You do not need Playwright's browser download for this step.
See [timeline 3D fallback and retry](docs/architecture/interactive-3d.md#timeline-adapter)
for what happens when WebGL2 is interrupted or unavailable.

See the [development reference](docs/library-guide.md#development-reference)
for browser checks and benchmarks, or [AGENTS.md](AGENTS.md) for contributor guidance.

## License

First-party material in this repository, including code and documentation from
ChurchTree, is available under the [MIT license](LICENSE). You may use, modify,
and redistribute it, including commercially, subject to retaining the copyright
and permission notice. See the [third-party notices](THIRD_PARTY_NOTICES.md).
The npm package remains marked private and is not published to a registry.
