import { useBrowser } from "./harness.mjs";

export const pageFor = useBrowser({
  // The CDP WebTouchEvent injector supports explicit partial releases.
  launchOptions: { args: ["--disable-features=SyntheticPointerActions"] },
  ready: (page) => page.locator("#station-log .gt-surface svg > g").waitFor({ state: "attached" }),
});

export async function mountProbe(page) {
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
    const result = createTimeline(stationLog, timelineOptions);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = document.createElement("div");
    host.id = "probe";
    document.querySelector("main").prepend(host);
    window.probe = mountTimeline(host, result.value, { name: "Camera probe", nodeLabel: (record) => record.label });
  });
  const plot = page.locator("#probe .gt-viewport");
  await plot.scrollIntoViewIfNeeded();
  return plot;
}

export const viewOf = (page) => page.evaluate(() => window.probe.getView());
export const geometry = (plot) => plot.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { x: r.x + e.clientLeft + 16, y: r.y + e.clientTop, width: e.clientWidth - 32, height: e.clientHeight };
});
export const nextFrame = (page) => page.evaluate(() => new Promise((resolve) =>
  requestAnimationFrame(() => requestAnimationFrame(resolve))));
// Labels are replaced on every paint, so read focus in one evaluation rather than through a
// locator handle that a queued repaint can detach between resolution and evaluation.
export const focusedMark = (page, scope) => page.evaluate((selector) => {
  const node = document.activeElement;
  return node instanceof HTMLElement && node.closest(`${selector} .gt-labels`) ? node.dataset.gtAction : null;
}, scope);
export const span = ({ start, end }) => end - start;
export const dayAt = ({ start, end }, fraction) => start + (end - start) * fraction;

export const labelOverlaps = (root) => root.evaluate((node) => {
  const rects = [...node.querySelectorAll(".gt-labels :is(.gt-label, .gt-lane-title, .gt-edge-label)")].map((e) => {
    const b = e.getBoundingClientRect();
    return { text: e.textContent, x: b.x, y: b.y, w: b.width, h: b.height };
  });

  const overlaps = [];
  for (const [i, a] of rects.entries()) {
    for (const b of rects.slice(i + 1)) {
      if (a.x < b.x + b.w - .5 && b.x < a.x + a.w - .5 && a.y < b.y + b.h - .5 && b.y < a.y + a.h - .5) {
        overlaps.push([a.text, b.text]);
      }
    }
  }
  return { count: rects.length, overlaps };
});
