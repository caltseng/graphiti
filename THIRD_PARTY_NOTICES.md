# License scope and third-party notices

The [MIT license](LICENSE) covers Graphiti-owned material in this repository:
source, tests, tooling, documentation, the original Graphiti SVG artwork, and
the synthetic gallery fixtures and screenshots. This includes the authorized,
owner-authored adaptations as distributed in Graphiti. It does not license
ChurchTree or Heartbeat, their source repositories, or any material merely
referenced by Graphiti.

## Adaptations and references

- The Graphiti timeline requirements adapt the owner-authored ChurchTree
  timeline RFC at revision `5befa67adf1a3b43a6ffad97dea3eed372a644d2`
  (source blob `51701716f678189364f105023983cf7eb269e26b`). The
  [timeline spec](https://github.com/caltseng/graphiti/blob/main/docs/spec/timeline-library-requirements.md)
  records the original reference and the separate case-study sources. No
  ChurchTree timeline renderer or layout code is included.
- The Graphiti pie model adapts angle allocation and the denominator option
  from the owner's original ChurchTree `app/us-denominations/view.js` at
  revision `f08690e4528d294c433d93a48ef11771dfd806aa`. The
  [pie spec](https://github.com/caltseng/graphiti/blob/main/docs/spec/pie-component-requirements.md#provenance-and-extraction-boundary)
  records the adaptation boundary. No separate license or copyright notice
  was found in the pinned source files or at their repository or component
  roots. The original controller, survey data, and Pew report text and images
  are not included.
- The globe projection, interaction, and synthetic geography were independently
  implemented in Graphiti. No ChurchTree renderer, assets or datasets were used.
- The gallery uses original SVGs, fictional records, and Chromium captures of
  the rendered gallery. Its fonts come from the viewer's system or browser;
  no font files, stock images, or third-party datasets are bundled in the package
  or the software gallery. References
  to external material are citations, not grants to redistribute it.
- The ordinal lineage model, side-channel routes, browser interaction and
  synthetic program-family fixtures are original Graphiti code. ChurchTree's
  compact lineage behavior is requirements evidence in
  [issue #18](https://github.com/caltseng/graphiti/issues/18), not an extraction
  source. No ChurchTree lineage renderer, D3 code or third-party dataset is
  copied or bundled.
- The [archived globe motion design reference](docs/design/motion/README.md)
  includes simplified Natural Earth v5.1.2 country outlines and captures under
  [Natural Earth's public-domain terms](https://www.naturalearthdata.com/about/terms-of-use/).
  This is design evidence only, not an import or dependency of the chart or gallery.

## Tooling

The local package has no runtime dependencies. The development tools
[TypeScript](https://github.com/microsoft/TypeScript/blob/v5.9.3/LICENSE.txt)
and [Playwright](https://github.com/microsoft/playwright/blob/v1.58.2/LICENSE)
are fetched separately under Apache-2.0 and are not bundled in the tarball.
[esbuild](https://github.com/evanw/esbuild/blob/v0.25.12/LICENSE.md) is a
separately fetched MIT-licensed build tool; the shipped bundles contain
Graphiti code, not the build tool.
Chromium is installed separately for browser validation and carries its own
licenses and notices. GitHub Actions used by CI are also fetched separately
and retain their own terms.
