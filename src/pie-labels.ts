import { svgEl } from "./dom.js";

const turn = 2 * Math.PI;
const angles = [.5, .25, .75, .125, .375, .625, .875, .0625, .1875, .3125, .4375, .5625, .6875, .8125, .9375];
const radii = [.5, .375, .625, .25, .75];
const clearance = 4;

export function pieLabel(doc: Document, text: string) {
  const label = svgEl(doc, "text", { "text-anchor": "middle", "dominant-baseline": "central" });
  label.textContent = text;
  return label;
}

export function wrapPieLabel(label: SVGTextElement) {
  const words = (label.textContent ?? "").trim().split(/\s+/);
  if (words.length < 2) return false;
  const length = words.join(" ").length;
  let split = 1, prefixLength = words[0]!.length;
  while (split < words.length - 1) {
    const next = prefixLength + 1 + words[split]!.length;
    if (Math.abs(length - next * 2) >= Math.abs(length - prefixLength * 2)) break;
    prefixLength = next;
    split++;
  }
  const first = svgEl(label.ownerDocument, "tspan", { x: 0, y: "-.56em" });
  const second = svgEl(label.ownerDocument, "tspan", { x: 0, y: ".56em" });
  first.textContent = `${words.slice(0, split).join(" ")} `;
  second.textContent = words.slice(split).join(" ");
  label.replaceChildren(first, second);
  return true;
}

export function fitPieLabel(label: SVGTextElement, start: number, end: number, inner: number, scale: number) {
  const bounds = label.getBBox();
  if (!bounds.width || !bounds.height) return undefined;
  const left = (bounds.x - clearance) * scale, right = (bounds.x + bounds.width + clearance) * scale;
  const top = (bounds.y - clearance) * scale, bottom = (bounds.y + bounds.height + clearance) * scale;
  const sweep = end - start;
  function fits(x: number, y: number, angle: number) {
    const minX = Math.max(0, x + left, -x - right), minY = Math.max(0, y + top, -y - bottom);
    if (Math.hypot(minX, minY) < inner || (sweep < turn && !minX && !minY)) return false;
    for (const dx of [left, right]) {
      for (const dy of [top, bottom]) {
        const px = x + dx, py = y + dy;
        if (Math.hypot(px, py) > 1) return false;
        if (sweep >= turn) continue;
        // A rectangle clear of the center reaches its angular extremes at its corners.
        const delta = Math.atan2(py, px) + Math.PI / 2 - angle;
        const offset = delta - Math.round(delta / turn) * turn;
        if (offset < start - angle || offset > end - angle) return false;
      }
    }
    return true;
  }
  if (!inner && sweep >= turn && fits(0, 0, 0)) return `scale(${scale})`;
  for (const portion of angles) {
    const angle = start + sweep * portion;
    for (const band of radii) {
      const radius = inner + (1 - inner) * band;
      const x = Math.sin(angle) * radius, y = -Math.cos(angle) * radius;
      if (fits(x, y, angle)) return `translate(${x} ${y}) scale(${scale})`;
    }
  }
  return undefined;
}
