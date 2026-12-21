import { svgEl } from "./dom.js";
import { isNetworkPaint, type NetworkRingPresentation } from "./network-presentation.js";

type Rgb = readonly [number, number, number];
type Fill = NonNullable<NetworkRingPresentation["fill"]>;

export function networkBandAnnuli(
  rings: readonly { readonly radius: number; readonly lanes?: readonly { readonly radius: number }[] }[],
  nodeRadius: number,
  extent: number,
) {
  const midpoint = (inner: number, outer: number) => inner + (outer - inner) / 2;
  const first = ({ radius, lanes }: typeof rings[number]) => lanes?.[0]?.radius ?? radius;
  return rings.map((ring, i) => ({
    inner: midpoint(rings[i - 1]?.radius ?? 0, first(ring)),
    outer: rings[i + 1] ? midpoint(ring.radius, first(rings[i + 1]!))
      : Math.min(extent, ring.radius + 1.25 * nodeRadius),
  }));
}

const hexRgb = (color: string): Rgb => {
  const hex = color.length === 4 ? color.slice(1).replace(/./g, "$&$&") : color.slice(1);
  const byte = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16);
  return [byte(0), byte(2), byte(4)];
};

function opaqueRgb(color: string): Rgb | undefined {
  if (isNetworkPaint(color)) return hexRgb(color);
  const match = /^rgb\(([\d.]+), ([\d.]+), ([\d.]+)\)$/.exec(color);
  if (match) return [Number(match[1]), Number(match[2]), Number(match[3])];
}

const luminance = (rgb: Rgb) => rgb.reduce((sum, byte, i) => {
  const channel = byte / 255;
  return sum + [0.2126, 0.7152, 0.0722][i]! *
    (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
}, 0);

export function accessibleBandOpacity(panel: Rgb, tint: Rgb, requested: number,
  foregrounds: readonly { readonly rgb: Rgb; readonly minimum: number }[]) {
  const background = luminance(panel);
  const colors = foregrounds.map(({ rgb, minimum }) => ({ light: luminance(rgb), minimum }));
  for (let opacity = requested, i = 0; i < 8; opacity /= 2, i++) {
    const blend = (channel: number, index: 0 | 1 | 2) => channel + (tint[index] - channel) * opacity;
    const mixed = [blend(panel[0], 0), blend(panel[1], 1), blend(panel[2], 2)] as const;
    // Allow for either direction of rounding when Chromium composites the tint into sRGB.
    const dark = luminance([Math.floor(mixed[0]), Math.floor(mixed[1]), Math.floor(mixed[2])]);
    const light = luminance([Math.ceil(mixed[0]), Math.ceil(mixed[1]), Math.ceil(mixed[2])]);
    if (colors.every(({ light: fg, minimum }) =>
      fg <= background ? (dark + 0.05) / (fg + 0.05) >= minimum : (fg + 0.05) / (light + 0.05) >= minimum)) {
      return opacity;
    }
  }
  return 0;
}

export function networkBandShading(host: HTMLElement, map: HTMLElement, scene: SVGGElement, signal: AbortSignal) {
  const doc = map.ownerDocument;
  const win = doc.defaultView!;
  let layer: SVGGElement | undefined;
  let paths: { path: SVGPathElement; tint: Rgb; opacity: number }[] = [];
  let observer: MutationObserver | undefined;

  function refresh() {
    if (!layer || !map.isConnected) return;
    if (!observer) {
      observer = new win.MutationObserver(refresh);
      observer.observe(scene, { attributeFilter: ["data-network-fading"] });
      for (let ancestor: Element | null = host; ancestor;) {
        observer.observe(ancestor, { attributes: true });
        const tree = ancestor.getRootNode();
        ancestor = ancestor.parentElement ?? (tree instanceof win.ShadowRoot ? tree.host : null);
      }
      win.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", refresh, { signal });
      win.matchMedia("(prefers-contrast: more)").addEventListener("change", refresh, { signal });
      win.matchMedia("(forced-colors: active)").addEventListener("change", refresh, { signal });
      signal.addEventListener("abort", () => observer?.disconnect(), { once: true });
    }
    if (scene.hasAttribute("data-network-fading")) return;
    const panel = opaqueRgb(win.getComputedStyle(map).backgroundColor);
    const palette = win.getComputedStyle(layer);
    const ink = opaqueRgb(palette.fill), muted = opaqueRgb(palette.stroke), accent = opaqueRgb(palette.color);
    const strokes = new Set([...scene.querySelectorAll(".gn-node-shape[stroke]")]
      .map((node) => node.getAttribute("stroke")).filter(isNetworkPaint));
    const guards = ink && muted && accent && [
      { rgb: ink, minimum: 4.5 }, { rgb: muted, minimum: 4.5 }, { rgb: accent, minimum: 3 },
      ...[...strokes].map((stroke) => ({ rgb: hexRgb(stroke), minimum: 3 })),
    ];
    let shaded = false;
    for (const { path, tint, opacity } of paths) {
      const safe = panel && guards ? accessibleBandOpacity(panel, tint, opacity, guards) : 0;
      path.setAttribute("fill-opacity", String(safe));
      shaded ||= safe > 0;
    }
    map.classList.toggle("gn-shaded", shaded);
  }

  function replace(annuli: ReturnType<typeof networkBandAnnuli>, fills: readonly (Fill | undefined)[]) {
    layer?.remove();
    layer = undefined;
    paths = [];
    const circle = (r: number) => `M${r} 0 A${r} ${r} 0 1 0 ${-r} 0 A${r} ${r} 0 1 0 ${r} 0 Z`;
    for (const [i, fill] of fills.entries()) {
      if (!fill || !isNetworkPaint(fill.color) || !Number.isFinite(fill.opacity) || fill.opacity <= 0 || fill.opacity > 1) continue;
      const { inner, outer } = annuli[i]!;
      if (!(outer > inner && inner > 0)) continue;
      const path = svgEl(doc, "path", {
        d: `${circle(outer)} ${circle(inner)}`, fill: fill.color, "fill-opacity": 0, "fill-rule": "evenodd", stroke: "none",
      });
      paths.push({ path, tint: hexRgb(fill.color), opacity: fill.opacity });
    }
    if (paths.length) {
      layer = svgEl(doc, "g", { class: "gn-band-shading", "aria-hidden": "true", "pointer-events": "none" });
      layer.append(...paths.map(({ path }) => path));
      scene.prepend(layer);
      refresh();
    } else if (map.classList.contains("gn-shaded")) {
      map.classList.remove("gn-shaded");
    }
  }

  return { replace, refresh, get layer() { return layer; } };
}
