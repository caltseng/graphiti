// Evidence-only trace wrapper for Graphiti #136 (Phalanx item 8f6943e0). Not a release gate.
//
// As an entry point it runs two existing probes from test/browser/timeline-motion-budget.mjs,
// unchanged, against exact checkouts of the baseline and candidate in the requested order: first
// untraced (budget samples as CI measures them), then traced. It records runner, browser and ref
// metadata and never fails on a budget miss; it exits non-zero only when the inputs are not the
// pinned refs or not equivalent.
//
// Loaded with `node --import` inside a checkout (GRAPHITI_TRACE_DIR set), it records one
// browser-wide Chromium trace per launched browser and adds user-timing marks around timeline
// control clicks so each selection action can be bracketed. The checkout is never edited.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const self = fileURLToPath(import.meta.url);
const entry = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (!entry && process.env.GRAPHITI_TRACE_DIR) instrument(process.env.GRAPHITI_TRACE_DIR);
else if (entry) run();

function instrument(directory) {
  const { chromium } = createRequire(`${process.cwd()}/`)("playwright");
  const categories = [
    "devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.frame",
    "disabled-by-default-devtools.timeline.stack", "blink.user_timing", "toplevel", "v8.execute",
    "disabled-by-default-v8.cpu_profiler", "blink", "cc", "viz", "gpu", "input", "latencyInfo", "benchmark",
    "scheduler", "loading",
  ];
  const marks = () => {
    const click = HTMLElement.prototype.click;
    HTMLElement.prototype.click = function () {
      const action = this.getAttribute("data-gt-action");
      if (action === null) return click.call(this);
      performance.mark(`phx-click-start ${action}`);
      try { return click.call(this); } finally { performance.mark(`phx-click-end ${action}`); }
    };
  };
  const launch = chromium.launch.bind(chromium);
  let count = 0;
  chromium.launch = async (options) => {
    const browser = await launch(options);
    const path = join(directory, `browser${count++}.json`);
    try {
      await browser.startTracing(undefined, { path, categories });
    } catch (error) {
      await browser.close();
      throw error;
    }
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async (...args) => {
      const page = await newPage(...args);
      await page.addInitScript(marks);
      return page;
    };
    const close = browser.close.bind(browser);
    browser.close = async (...args) => {
      try {
        await browser.stopTracing();
      } catch (error) {
        console.error(`# trace stop failed for ${path}: ${error.message}`);
      }
      return close(...args);
    };
    return browser;
  };
}

function run() {
  const option = (name) => {
    const index = process.argv.indexOf(`--${name}`);
    if (index < 0 || !process.argv[index + 1]) throw new Error(`missing --${name}`);
    return process.argv[index + 1];
  };
  const out = resolve(option("out"));
  const refs = option("refs").split(",").map((pair) => {
    const [label, directory, sha] = pair.split("=");
    return { label, directory: resolve(directory), sha };
  });
  const probes = [
    { name: "vertical-selection", pattern: "^P0-11: production timeline selection budget \\(vertical\\)$" },
    { name: "network-recency", pattern: "^M8: largest network demo glide budget$" },
  ];
  const file = "test/browser/timeline-motion-budget.mjs";
  mkdirSync(out, { recursive: true });

  const git = (directory, ...args) =>
    spawnSync("git", ["-C", directory, ...args], { encoding: "utf8" }).stdout.trim();
  const devDependencies = (directory) =>
    JSON.stringify(JSON.parse(readFileSync(join(directory, "package.json"), "utf8")).devDependencies);
  const installed = (directory, name) =>
    JSON.parse(readFileSync(join(directory, "node_modules", name, "package.json"), "utf8")).version;
  const cpuinfo = (() => {
    try { return readFileSync("/proc/cpuinfo", "utf8").match(/^model name\s*:\s*(.+)$/m)?.[1]; } catch { return undefined; }
  })();

  const problems = [];
  for (const ref of refs) {
    ref.head = git(ref.directory, "rev-parse", "HEAD");
    ref.testBlob = git(ref.directory, "rev-parse", `HEAD:${file}`);
    ref.harnessBlob = git(ref.directory, "rev-parse", "HEAD:test/browser/harness.mjs");
    ref.helpersBlob = git(ref.directory, "rev-parse", "HEAD:test/browser/timeline-helpers.mjs");
    ref.devDependencies = devDependencies(ref.directory);
    ref.playwright = installed(ref.directory, "playwright");
    if (ref.head !== ref.sha) problems.push(`${ref.label}: HEAD ${ref.head} is not pinned ${ref.sha}`);
  }
  for (const key of ["devDependencies", "playwright", "harnessBlob", "helpersBlob"]) {
    if (new Set(refs.map((ref) => ref[key])).size !== 1) problems.push(`refs differ in ${key}`);
  }

  const metadata = {
    purpose: "Graphiti #136 matched hosted trace diagnostic; evidence only, not release evidence",
    wrapper: { path: "scripts/graphiti-136-trace.mjs", sha: process.env.GITHUB_SHA ?? null },
    order: refs.map(({ label }) => label),
    refs: refs.map(({ directory, ...ref }) => ref),
    runner: {
      name: process.env.RUNNER_NAME ?? null, os: process.env.ImageOS ?? null,
      imageVersion: process.env.ImageVersion ?? null, arch: process.env.RUNNER_ARCH ?? null,
      cpu: cpuinfo ?? cpus()[0]?.model, cpuCount: cpus().length, memoryBytes: totalmem(),
      node: process.version,
      run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}/attempts/${process.env.GITHUB_RUN_ATTEMPT}` : null,
      job: process.env.GITHUB_JOB ?? null,
    },
    problems, passes: [],
  };
  const save = () => writeFileSync(join(out, "metadata.json"), `${JSON.stringify(metadata, null, 2)}\n`);
  save();
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }

  for (const traced of [false, true]) {
    for (const ref of refs) {
      for (const probe of probes) {
        const name = `${traced ? "traced" : "untraced"}-${ref.label}-${probe.name}`;
        const directory = join(out, name);
        mkdirSync(directory, { recursive: true });
        const args = [...(traced ? ["--import", pathToFileURL(self).href] : []),
          "--test", "--test-reporter=tap", `--test-name-pattern=${probe.pattern}`, file];
        const started = new Date();
        const result = spawnSync(process.execPath, args, {
          cwd: ref.directory, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 5 * 60_000, killSignal: "SIGKILL",
          env: { ...process.env, GITHUB_STEP_SUMMARY: "", ...(traced ? { GRAPHITI_TRACE_DIR: directory } : {}) },
        });
        const elapsedMs = Date.now() - started.getTime();
        writeFileSync(join(directory, "tap.txt"), `${result.stdout ?? ""}\n# stderr\n${result.stderr ?? ""}`);
        const diagnostics = (result.stdout ?? "").split("\n")
          .map((line) => line.match(/^\s*# (\{.*\})\s*$/)?.[1]).filter(Boolean)
          .flatMap((text) => { try { return [JSON.parse(text)]; } catch { return []; } });
        const failure = (result.stdout ?? "").match(/^\s*error: '?(.*?)'?$/m)?.[1] ?? null;
        metadata.passes.push({ name, ref: ref.label, sha: ref.head, probe: probe.name, traced,
          startedAt: started.toISOString(), elapsedMs, exitCode: result.status, signal: result.signal,
          failure, diagnostics });
        save();
        console.log(`${name}: exit ${result.status} in ${elapsedMs} ms${failure ? ` (${failure})` : ""}`);
      }
    }
  }
}
