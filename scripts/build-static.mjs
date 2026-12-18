import { writeFile } from "node:fs/promises";
import { build } from "esbuild";

await Promise.all([
  ...[["static-classic", "GraphitiStatic"], ["network-browser", "GraphitiNetwork"]].map(([name, globalName]) => build({
    entryPoints: [`dist/${name}.js`],
    outfile: `dist/${name}.iife.js`,
    bundle: true,
    format: "iife",
    globalName,
    target: "es2022",
    supported: { "inline-script": false },
    minify: true,
  })),
  build({
    entryPoints: ["src/network-browser.css"],
    outfile: "dist/network-inline.css",
    bundle: true,
    minify: true,
  }),
]);

const commonJS = ["network", "static"];
await build({
  entryPoints: commonJS.map((name) => `dist/${name}.js`),
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node20.11",
});

for (const name of commonJS) {
  await writeFile(`dist/${name}.d.cts`,
    `declare const api: typeof import("./${name}.js", { with: { "resolution-mode": "import" } });\nexport = api;\n`);
}
