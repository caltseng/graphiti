import { createServer } from "node:http";
import { readFile, rename, mkdir, copyFile } from "node:fs/promises";
import { extname } from "node:path";
import { chromium } from "playwright";

const out = process.argv[2];
const only = process.argv[3]?.split(",");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const pages = new Map([
  ...["motion.html", "story.html", "motion-module.mjs"].map((name) => [`/${name}`, name]),
  ["/demo/ww2-fixtures.mjs", "../../../../demo/ww2-fixtures.mjs"],
  ["/demo/ww2-presentation.mjs", "../../mocks/timeline/ww2-presentation.mjs"],
]);
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const path = pages.get(url.pathname);
  if (!path) { res.writeHead(404); res.end(); return; }
  try { const body = await readFile(new URL(path, import.meta.url)); res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PW_CHROME });
await mkdir(`${out}/tmp`, { recursive: true });
const size = { width: 1280, height: 720 };
const lanesExcept = (id) => ["germany", "austria", "france", "italy", "poland", "czechoslovakia", "yugoslavia", "japan", "korea", "international"].filter((l) => l !== id).join(",");

async function clip(name, url, run, { hidePlot = false } = {}) {
  if (only && !only.includes(name)) return;
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, recordVideo: { dir: `${out}/tmp`, size } });
  if (hidePlot) await context.addInitScript(() => { const s = document.createElement("style"); s.id = "pre"; s.textContent = "#plot{opacity:0}"; document.documentElement.append(s); });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error(name, "pageerror", e.message));
  await page.goto(`${base}/${url}`);
  await page.waitForFunction(() => (window.ready && window.motionReady) || window.storyReady);
  await run(page);
  const video = page.video();
  await page.close();
  await context.close();
  await rename(await video.path(), `${out}/${name}.webm`);
  console.log("recorded", name);
}
const badge = (page, text) => page.evaluate((t) => window.motion.badge(t), text);
const still = (page, name) => page.screenshot({ path: `${out}/${name}.png` });

await clip("timeline-entrance", "motion.html?level=decades&pre=1", async (page) => {
  await badge(page, "M5 \u00b7 entrance \u2014 first appearance");
  await page.waitForTimeout(300);
  const done = page.evaluate(() => window.motion.entrance());
  await page.waitForTimeout(520); await still(page, "timeline-entrance");
  await done; await page.waitForTimeout(1500);
});

await clip("timeline-playback", "motion.html?level=decades", async (page) => {
  await badge(page, "M1 \u00b7 playback \u2014 play history");
  const done = page.evaluate(() => window.motion.playback(9));
  await page.waitForTimeout(6200); await still(page, "timeline-playback");
  await done; await page.waitForTimeout(800);
});

await clip("timeline-trace", "motion.html?level=decades", async (page) => {
  await badge(page, "M2 \u00b7 trace \u2014 trace a lineage");
  await page.waitForTimeout(700);
  const done = page.evaluate(() => window.motion.trace("weimar"));
  await page.waitForTimeout(2300); await still(page, "timeline-trace");
  await done; await page.waitForTimeout(1200);
});

await clip("timeline-feedback", "motion.html?level=decades&motion=feedback", async (page) => {
  await badge(page, "M7 \u00b7 feedback \u2014 hover and press");
  await page.waitForTimeout(500);
  const targets = await page.evaluate(() => ["nazi", "g-de-occupation", "cs-second", "it-kingdom"].map((id) => {
    const el = [...document.querySelectorAll(".card[data-unit]")].find((e) => e.dataset.unit === id);
    if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }).filter(Boolean));
  await page.mouse.move(640, 690);
  for (const [i, t] of targets.entries()) {
    await page.mouse.move(t.x, t.y, { steps: 18 });
    await page.waitForTimeout(900);
    if (i === 1) await still(page, "timeline-feedback");
  }
  await page.mouse.move(640, 700, { steps: 12 }); await page.waitForTimeout(700);
});

await clip("timeline-glide", "motion.html?level=decades&range=1860,1993&canvas=3000&motion=glide", async (page) => {
  await badge(page, "M8 \u00b7 glide \u2014 inertia, bounce and decade snap");
  await page.waitForTimeout(600);
  const flick = async (x0, dx, steps) => { await page.mouse.move(x0, 420); await page.mouse.down(); for (let i = 1; i <= steps; i++) await page.mouse.move(x0 + (dx * i) / steps, 420); await page.mouse.up(); };
  await flick(900, -420, 6); await page.waitForTimeout(1800);
  await still(page, "timeline-glide");
  await flick(500, 600, 5); await page.waitForTimeout(2200);
  await flick(900, -260, 10); await page.waitForTimeout(1600);
});

await clip("timeline-still-going", "motion.html?level=years", async (page) => {
  await badge(page, "M9 \u00b7 stillGoing \u2014 ongoing cue (3 s, then stops)");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  const done = page.evaluate(() => window.motion.stillGoing());
  await page.waitForTimeout(1300); await still(page, "timeline-still-going");
  await done; await page.waitForTimeout(900);
});

await clip("timeline-data-change", "motion.html?level=decades", async (page) => {
  await badge(page, "M4 \u00b7 dataChanges \u2014 filter out Austria");
  await page.waitForTimeout(900);
  const next = `motion.html?level=decades&lanes=${lanesExcept("austria")}&flip=1`;
  await page.evaluate((u) => window.motion.flipOut(u, "austria"), next);
  await page.waitForFunction(() => window.ready && window.motionReady && !document.documentElement.classList.contains("flip-pending"));
  await badge(page, "M4 \u00b7 dataChanges \u2014 filter out Austria");
  await page.waitForTimeout(160); await still(page, "timeline-data-change");
  await page.waitForTimeout(1400);
});

await clip("story-scroll", "story.html", async (page) => {
  await page.evaluate(() => window.storyReady);
  await page.evaluate(() => { const b = document.createElement("div"); b.textContent = "M3 \u00b7 stories \u2014 scroll-driven story"; Object.assign(b.style, { position: "fixed", right: "18px", bottom: "16px", padding: "6px 12px", borderRadius: "999px", background: "#1d2a2e", color: "#fbfaf6", font: "600 13px 'Segoe UI'", zIndex: 50 }); document.body.append(b); });
  await page.waitForTimeout(800);
  await page.mouse.move(170, 400);
  for (let step = 0; step < 4; step++) {
    for (let i = 0; i < 9; i++) { await page.mouse.wheel(0, 50); await page.waitForTimeout(40); }
    await page.waitForTimeout(1500);
    if (step === 2) await still(page, "story-scroll");
  }
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -60); await page.waitForTimeout(30); }
  await page.waitForTimeout(1500);
});

await browser.close();
server.close();
