import { writeFile } from "node:fs/promises";
import { build } from "esbuild";

await build({
  entryPoints: ["dist/static-classic.js"],
  outfile: "dist/static-classic.iife.js",
  bundle: true,
  format: "iife",
  globalName: "GraphitiStatic",
  target: "es2022",
  supported: { "inline-script": false },
  minify: true,
});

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
