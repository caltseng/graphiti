import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { finished } from "node:stream/promises";
import { run } from "node:test";
import { spec } from "node:test/reporters";

const registry = JSON.parse(readFileSync(new URL("../.github/quarantine.json", import.meta.url), "utf8"));
const [mode, ...args] = process.argv.slice(2);
const suites = new Map([["timeline", "Timeline"], ["network", "Network"], ["pie", "Pie"]]);
const report = mode === "report";
const suite = report ? suites.get(args[0]) : undefined;
if (report ? args.length !== 1 || !suite : mode !== "gate" || !args.length) {
  throw new Error(`Usage: browser-quarantine.mjs gate <test files...> | report <${[...suites.keys()].join("|")}>`);
}

const files = report ? [] : args;
const paths = new Set(files.map((file) => resolve(file)));
const registered = registry.quarantined.map(({ test: id, item, suite }) => {
  const [entrypoint, test, ...rest] = id.split("::");
  if (!entrypoint || !test || rest.length) throw new Error(`Invalid quarantine test ID: ${id}`);
  if (!suites.has(suite)) throw new Error(`Invalid quarantine suite for ${id}: ${suite}`);
  return { entrypoint, test, item, suite };
});
const entries = registered.filter(({ entrypoint, suite }) =>
  report ? suite === args[0] : paths.has(resolve(entrypoint)));
const patterns = entries.map(({ test }) => `^${test.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

if (!report) {
  for (const { test, item } of entries) console.log(`Skipping: ${test} (quarantined: phalanx item ${item})`);
  const result = spawnSync(process.execPath, [
    "--test",
    ...(patterns.length ? [`--test-skip-pattern=${patterns.join("|")}`] : []),
    ...files,
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status === null) throw new Error(`Chromium test runner terminated by ${result.signal}`);
  process.exitCode = result.status;
} else if (!entries.length) {
  console.log(`No ${suite} browser tests are quarantined.`);
} else {
  const outcomes = new Map(entries.map(({ test }) => [test, "Not run"]));
  const tests = run({
    files: [...new Set(entries.map(({ entrypoint }) => entrypoint))],
    testNamePatterns: patterns,
    concurrency: 1,
  });
  tests.on("test:pass", ({ name, skip, todo }) => {
    if (outcomes.has(name) && !skip && !todo) outcomes.set(name, "Passed");
  });
  tests.on("test:fail", ({ name }) => {
    if (outcomes.has(name)) outcomes.set(name, "Failed");
    process.exitCode = 1;
  });
  const output = tests.compose(spec);
  output.pipe(process.stdout, { end: false });
  await finished(output);

  const summary = [
    `### ${suite} browser quarantine (non-blocking)`, "",
    `Runner: ${cpus()[0]?.model.trim() ?? "unknown"}.`, "",
    ...entries.map(({ test, item }) => `- **${outcomes.get(test)}:** ${test} (${item})`), "",
  ].join("\n");
  if ([...outcomes.values()].includes("Not run")) {
    console.error("At least one quarantine entry did not run; check the registry titles and entry points.");
    process.exitCode = 1;
  }
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
}
