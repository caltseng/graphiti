// Capture each prototype frame by frame from its virtual clock (30 fps), encode
// VP8 WebM with Playwright's bundled ffmpeg, and save one mid-motion PNG still.
// Usage: node docs/design/motion/prototype/charts/record.mjs [clip-name ...] [--perf]
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "out");
fs.mkdirSync(outDir, { recursive: true });
// Windows Chromium lives at <cache>/chromium-<revision>/chrome-win64/chrome.exe.
const pw = path.resolve(path.dirname(chromium.executablePath()), "..", "..");
const findExe = (dir, name) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = findExe(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
};
const STILLS = {
  "pie-entrance-and-update": 4230,
  "bars-race": 4040,
  "lineage-trace": 2700,
  "globe-journey": 3980,
  "network-over-time": 2870,
};
const args = process.argv.slice(2);
const perf = args.includes("--perf");
const peekArg = args.find((a) => a.startsWith("--peek="));
const names = args.filter((a) => !a.startsWith("--"));
const clips = Object.keys(STILLS).filter((n) => !names.length || names.includes(n));
const FPS = 30;
const ffmpeg = !peekArg && !perf ? findExe(pw, "ffmpeg-win64.exe") : null;
if (!peekArg && !perf && !ffmpeg) throw new Error(`Playwright ffmpeg-win64.exe not found in ${pw}`);

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROME || undefined,
  args: ["--force-color-profile=srgb"],
});

async function capture(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error(name, "pageerror", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.error(name, "console", m.text()); });
  await page.goto(pathToFileURL(path.join(here, name + ".html")).href + "?capture=1");
  await page.waitForFunction(() => window.__ready === true);
  await page.evaluate(() => document.fonts.ready);
  const end = await page.evaluate(() => window.GM.engine.end);
  const frames = Math.round((end / 1000) * FPS);
  const webm = path.join(outDir, name + ".webm");
  const ff = spawn(ffmpeg, [
    "-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "pipe:0",
    "-c:v", "libvpx", "-b:v", "2M", "-crf", "22", "-pix_fmt", "yuv420p", "-deadline", "good", "-cpu-used", "2",
    "-g", "60", webm,
  ], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((res, rej) => ff.on("exit", (c) => (c === 0 ? res() : rej(new Error("ffmpeg " + c)))));
  const stillAt = STILLS[name];
  let stillSaved = false;
  for (let i = 0; i < frames; i++) {
    const t = (i * 1000) / FPS;
    await page.evaluate((ms) => window.__renderAt(ms), t);
    if (!stillSaved && t >= stillAt) {
      await page.screenshot({ path: path.join(outDir, name + ".png"), type: "png" });
      stillSaved = true;
    }
    const jpg = await page.screenshot({ type: "jpeg", quality: 95 });
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await done;
  await ctx.close();
  let info = "";
  try { execFileSync(ffmpeg, ["-hide_banner", "-i", webm], { stdio: "pipe" }); }
  catch (e) { info = String(e.stderr); }
  const dur = /Duration: ([\d:.]+)/.exec(info);
  console.log(`${name}: ${frames} frames, ${(frames / FPS).toFixed(2)} s, container duration ${dur ? dur[1] : "?"}, ${(fs.statSync(webm).size / 1024).toFixed(0)} KB`);
}

// Real-time playback check: rAF frame intervals and long tasks while the clip autoplays.
async function measure(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__frames = [];
    window.__long = [];
    let start = 0, last = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (start && e.startTime >= start) window.__long.push(e.duration);
    }).observe({ type: "longtask", buffered: true });
    const tick = (ts) => {
      const playing = window.GM && window.GM.engine.now > 0 && !window.__done;
      if (playing) {
        if (!start) start = ts;
        else { window.__frames.push(ts - last); if (ts - last > 40) (window.__gaps = window.__gaps || []).push([Math.round(window.GM.engine.now), Math.round(ts - last)]); }
        last = ts;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto(pathToFileURL(path.join(here, name + ".html")).href + "?capture=1");
  await page.waitForFunction(() => window.__ready === true);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.GM.engine.play());
  await page.waitForFunction(() => window.__done === true, null, { timeout: 30000 });
  await page.waitForTimeout(100);
  const r = await page.evaluate(() => {
    const f = window.__frames.slice().sort((a, b) => a - b);
    return { n: f.length, p95: f[Math.floor(f.length * 0.95)], max: f[f.length - 1], long: window.__long, gaps: window.__gaps || [] };
  });
  console.log(`${name}: realtime ${r.n} frames, p95 frame ${r.p95.toFixed(1)} ms, max ${r.max.toFixed(1)} ms, long tasks during play ${r.long.length ? r.long.map((d) => d.toFixed(0)).join(",") : "none"}, gaps>40ms ${JSON.stringify(r.gaps)}`);
  await ctx.close();
}

// Quick layout check: --peek=500,2300 saves out/peek-<clip>-<ms>.png
async function peek(name, times) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: args.includes("--reduced") ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error(name, "pageerror", e.message));
  await page.goto(pathToFileURL(path.join(here, name + ".html")).href + "?capture=1");
  await page.waitForFunction(() => window.__ready === true);
  for (const t of times) {
    await page.evaluate((ms) => window.__renderAt(ms), t);
    await page.screenshot({ path: path.join(outDir, `peek-${name}-${t}${args.includes("--reduced") ? "-reduced" : ""}.png`) });
  }
  await ctx.close();
}

for (const name of clips) {
  if (peekArg) await peek(name, peekArg.slice(7).split(",").map(Number));
  else if (perf) await measure(name);
  else await capture(name);
}
await browser.close();
