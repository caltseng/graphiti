# Third-party notices

## Design references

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
