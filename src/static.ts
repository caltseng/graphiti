import { SVG_NAMESPACE } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import type { NetworkEdge, NetworkLayout, NetworkNode, NetworkObservation } from "./network.js";
import { networkEdgeGeometry } from "./network-geometry.js";
import type { PiePanel, PieRecord } from "./pie.js";
import type { TimelineView, layoutTimeline } from "./timeline.js";
import { describeMonthDate, describePlacement, formatDay, timelineTicks } from "./timeline-annotations.js";
import { formatCalendarDay } from "./timeline-calendar.js";
import { isNavigationHref } from "./validation.js";

type MarkKind = "node" | "edge" | "group" | "slice";

function escapeSvg(value: string): string {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\uD800-\uDFFF\uFFFE\uFFFF]/gu, "\uFFFD")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Value for the host's HTML option; escape it as an HTML attribute when embedding it. */
export function staticMarkKey(kind: MarkKind, id: string): string {
  return JSON.stringify([kind, id]).replace(/[\uFFFE\uFFFF]/g, (character) =>
    `\\u${character.charCodeAt(0).toString(16)}`);
}

interface StaticMarkAttributes {
  readonly className?: string;
  readonly dataAttributes?: Readonly<Record<`data-${string}`, string>>;
}

function mark(kind: MarkKind, id: string, title: string, content: string, hooks?: StaticMarkAttributes, href?: string): string {
  let attributes = hooks?.className === undefined ? "" : ` class="${escapeSvg(hooks.className)}"`;
  for (const [name, value] of Object.entries<string>(hooks?.dataAttributes ?? {})) {
    if (!/^data-[a-z][a-z0-9_-]*$/.test(name) || name.startsWith("data-graphiti-")) {
      throw new TypeError(`Invalid static ${kind} ${JSON.stringify(id)} attribute ${JSON.stringify(name)}.`);
    }
    attributes += ` ${name}="${escapeSvg(value)}"`;
  }
  const tag = href === undefined ? "g" : "a";
  if (href !== undefined) attributes += ` href="${escapeSvg(href)}" tabindex="0" aria-label="${escapeSvg(title)}"`;
  return `<${tag} data-graphiti-mark="${escapeSvg(staticMarkKey(kind, id))}"${attributes}><title>${escapeSvg(title)}</title>${content}</${tag}>`;
}

function svg(title: string, viewBox: string, graphics: string, description: string, role: "img" | "group" = "img"): string {
  return `<svg xmlns="${SVG_NAMESPACE}" viewBox="${viewBox}" overflow="hidden" role="${role}" aria-label="${escapeSvg(title)}" font-family="sans-serif">` +
    `<title>${escapeSvg(title)}</title><desc>${escapeSvg(description)}</desc>${graphics}</svg>`;
}

function localId(prefix: string, suffix: string): string {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(prefix)) throw new TypeError("Expected a document-unique SVG ID prefix.");
  return `${prefix}-${suffix}`;
}

const badgeSlots = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;

export interface StaticNetworkNodeOptions extends StaticMarkAttributes {
  readonly label?: string;
  readonly caption?: string;
  /** Base64 raster data URI; requires a document-unique idPrefix. */
  readonly image?: string;
  readonly badges?: Readonly<Partial<Record<(typeof badgeSlots)[number], string>>>;
}

export interface StaticNetworkEdgeOptions extends StaticMarkAttributes {
  /** Set false to draw the edge without an arrowhead. */
  readonly directed?: boolean;
}

export interface StaticNetworkOptions<N extends NetworkNode, E extends NetworkEdge> {
  readonly node?: (node: N) => StaticNetworkNodeOptions | undefined;
  readonly edge?: (edge: E) => StaticNetworkEdgeOptions | undefined;
  readonly ringCaptions?: boolean;
  readonly idPrefix?: string;
  readonly interactive?: {
    readonly hrefForMark: (mark: { readonly kind: "node" | "edge"; readonly id: string }) => string;
  };
}

type SvgBounds = NetworkLayout<NetworkNode, NetworkEdge, NetworkObservation>["bounds"];

// Reserve extra space for fallback fonts and glyph overhang without requiring a DOM.
const textWidth = (value: string, size: number) => (1 + 1.25 * Array.from(value).length) * size;

function networkNodeShape(role: NetworkNode["role"], r: number, attributes = ""): string {
  const box = r / Math.SQRT2;
  if (role === "center") return `<rect x="${-box}" y="${-box}" width="${2 * box}" height="${2 * box}"${attributes}/>`;
  if (role === "thread") return `<path d="M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z"${attributes}/>`;
  return `<circle r="${r}"${attributes}/>`;
}

/** Render a validated network layout; bands retain the host's inner-to-outer order. */
export function renderNetworkSvg<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  layout: NetworkLayout<N, E, O>, title: string, options: StaticNetworkOptions<N, E> = {},
): string {
  const { interactive } = options;
  const hrefFor = (kind: "node" | "edge", id: string): string | undefined => {
    if (!interactive) return undefined;
    const href = interactive.hrefForMark({ kind, id });
    if (isNavigationHref(href)) return href;
    throw new TypeError(`Expected a relative or HTTP(S) URL for network ${kind} ${JSON.stringify(id)}.`);
  };
  let { minX, minY, maxX, maxY } = layout.bounds;
  const r = layout.nodeRadius;
  const occupied: SvgBounds[] = [];
  function include(box: SvgBounds, atX = 0, atY = 0) {
    const bounds = { minX: box.minX + atX, minY: box.minY + atY, maxX: box.maxX + atX, maxY: box.maxY + atY };
    if (options.ringCaptions) occupied.push(bounds);
    minX = Math.min(minX, bounds.minX);
    minY = Math.min(minY, bounds.minY);
    maxX = Math.max(maxX, bounds.maxX);
    maxY = Math.max(maxY, bounds.maxY);
  }
  const rings = layout.bands.map(({ radius, label }) =>
    `<circle r="${radius}"><title>${escapeSvg(label)}</title></circle>`);
  if (layout.threads) rings.push(`<circle r="${layout.threads.radius}" stroke-dasharray="4 3"><title>Threads</title></circle>`);
  const edges = layout.edges.map((route) => {
    const hooks = options.edge?.(route.edge);
    const directed = hooks?.directed !== false;
    const { path, arrow, transform } = networkEdgeGeometry(route, r);
    const { role, id, label } = route.edge;
    const treatment = role === "activity" ? ` stroke-dasharray="${r * 0.625} ${r * 0.5}"`
      : role === "membership" ? ` stroke-dasharray="${r * 0.125} ${r * 0.5}" stroke-linecap="round"` : "";
    const endpoints = `${route.source.node.label}${directed ? " to " : " and "}${route.target.node.label}`;
    return mark("edge", id, `${role}: ${label} (${endpoints})`, `<path d="${path}"${treatment}/>` +
      (directed ? `<path d="${arrow}" transform="${transform}"/>` : ""), hooks, hrefFor("edge", id));
  });
  const clips: string[] = [];
  const nodes = layout.nodes.map(({ x, y, node }, index) => {
    const hooks = options.node?.(node);
    const ink = r * (1 + 1 / 16);
    if (options.ringCaptions) include({ minX: -ink, minY: -ink, maxX: ink, maxY: ink }, x, y);
    let content = networkNodeShape(node.role, r);
    if (hooks?.image !== undefined) {
      if (!/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/]+={0,2}$/i.test(hooks.image)) {
        throw new TypeError(`Expected a base64 raster data URI for static node ${JSON.stringify(node.id)}.`);
      }
      const clip = localId(options.idPrefix ?? "", `network-node-${index}`);
      clips.push(`<clipPath id="${clip}">${networkNodeShape(node.role, r)}</clipPath>`);
      content += `<image href="${escapeSvg(hooks.image)}" x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}"` +
        ` preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>` + networkNodeShape(node.role, r, ' fill="none"');
    }
    for (const slot of badgeSlots) {
      const value = hooks?.badges?.[slot];
      if (!value) continue;
      const size = r * 0.6;
      const width = textWidth(value, size);
      const cy = slot.startsWith("top") ? -r * 0.65 : r * 0.65;
      const left = slot.endsWith("left") ? -r * 0.55 - width : r * 0.55;
      const halfHeight = size * 0.8;
      include({ minX: left, minY: cy - halfHeight, maxX: left + width, maxY: cy + halfHeight }, x, y);
      content += `<g data-graphiti-badge="${slot}" stroke="none">` +
        `<rect x="${left}" y="${cy - halfHeight}" width="${width}" height="${2 * halfHeight}" rx="${halfHeight}" fill="#455a64"/>` +
        `<text x="${left + width / 2}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="${size}" fill="#fff">` +
        `${escapeSvg(value)}</text></g>`;
    }
    function nodeText(value: string | undefined, kind: "label" | "caption", cy: number, size: number) {
      if (!value) return "";
      const halfWidth = textWidth(value, size) / 2;
      include({ minX: -halfWidth, minY: cy - size * 0.8, maxX: halfWidth, maxY: cy + size * 0.8 }, x, y);
      return `<text data-graphiti-node-text="${kind}" y="${cy}" text-anchor="middle" dominant-baseline="central"` +
        ` font-size="${size}" stroke="none" fill="${kind === "label" ? "#172e39" : "#455a64"}">${escapeSvg(value)}</text>`;
    }
    content += nodeText(hooks?.label, "label", 2 * r, r) +
      nodeText(hooks?.caption, "caption", (hooks?.label ? 3.4 : 2) * r, r * 0.8);
    const name = `${node.role}: ${hooks?.label || node.label}${hooks?.caption ? `. ${hooks.caption}` : ""}`;
    return mark("node", node.id, name, `<g transform="translate(${x} ${y})">${content}</g>`, hooks, hrefFor("node", node.id));
  });
  const captions: string[] = [];
  if (options.ringCaptions) {
    occupied.sort((a, b) => a.minX - b.minX);
    const margin = r * 0.25;
    const size = r;
    function caption(radius: number, label: string, ring: "band" | "thread") {
      const width = textWidth(label, size);
      const y = -radius - size * 0.5;
      const top = y - size * 0.8;
      const bottom = y + size * 0.8;
      let left = margin;
      for (const bounds of occupied) {
        if (left + width + margin <= bounds.minX) break;
        if (bounds.maxY + margin <= top || bounds.minY - margin >= bottom) continue;
        left = Math.max(left, bounds.maxX + margin);
      }
      minY = Math.min(minY, top);
      maxX = Math.max(maxX, left + width);
      captions.push(`<text data-graphiti-ring-caption="${ring}" x="${left + size / 2}" y="${y}"` +
        ` dominant-baseline="central" font-size="${size}">${escapeSvg(label)}</text>`);
    }
    for (const { radius, label } of layout.bands) caption(radius, label, "band");
    if (layout.threads) caption(layout.threads.radius, "Threads", "thread");
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (!Number.isFinite(width) || !Number.isFinite(height)) throw new RangeError("Static network content exceeds finite SVG bounds.");
  return svg(title, `${minX} ${minY} ${width} ${height}`,
    (clips.length ? `<defs>${clips.join("")}</defs>` : "") +
    `<g fill="none" stroke="#78909c">${rings.join("")}</g>` +
    `<g fill="none" stroke="#455a64" stroke-width="${r / 8}">${edges.join("")}</g>` +
    (captions.length ? `<g fill="#455a64">${captions.join("")}</g>` : "") +
    `<g fill="#23627b" stroke="#fff" stroke-width="${r / 8}">${nodes.join("")}</g>`,
    layout.nodes.length ? `Bands from center outward: ${layout.bands.map(({ label }) => label).join("; ")}.` : "No nodes.",
    interactive ? "group" : "img");
}

/** Render a fixed timeline view. Size and text measurement come from the same layout call. */
export function renderTimelineSvg<N extends GraphNode, E extends GraphEdge>(
  layout: ReturnType<typeof layoutTimeline<N, E>>, view: TimelineView, axisLength: number,
  title: string, nodeLabel: (node: N) => string, idPrefix: string,
): string {
  if (!Number.isFinite(axisLength) || axisLength <= 0) throw new RangeError("Expected a finite positive timeline axis length.");
  const vertical = view.orientation === "vertical";
  const point = (along: number, cross: number) => vertical ? `${cross},${along}` : `${along},${cross}`;
  const grid = [];
  for (const { along, label } of layout.marks.length ? timelineTicks(view.domain, axisLength) : []) {
    const nearEnd = axisLength - along < 80;
    grid.push(`<polyline points="${point(along, 0)} ${point(along, layout.crossExtent)}" stroke="#cfd8dc"/>` +
      `<text x="${vertical ? 5 : along}" y="${vertical ? Math.max(10, along - 3) : 12}" font-size="10" fill="#455a64"` +
      `${!vertical && nearEnd ? ' text-anchor="end"' : ""}>${escapeSvg(label)}</text>`);
  }
  const band = (start: number, end: number, cross: number, dashed = false) =>
    `<polyline points="${point(start, cross)} ${point(end, cross)}" fill="none" stroke="#23627b" stroke-width="3"` +
    `${dashed ? ' stroke-dasharray="4 3"' : ""}/>`;
  const routes = layout.routes.map((route) => {
    const points = route.points.map(({ x, y }) => `${x},${y}`).join(" ");
    const end = route.points.at(-1);
    const prev = route.points.slice(0, -1).reverse().find((p) => p.x !== end?.x || p.y !== end?.y);
    const arrow = end && prev ? `<path d="M -7,-3 L 0,0 L -7,3" transform="translate(${end.x} ${end.y}) rotate(${
      Math.atan2(end.y - prev.y, end.x - prev.x) * 180 / Math.PI})"/>` : "";
    const path = `<g fill="none" stroke="#546e7a"><polyline points="${points}"` +
      `${route.structural ? "" : ' stroke-dasharray="4 3"'}/>${arrow}</g>`;
    const single = route.edges.length === 1 ? route.edges[0] : undefined;
    return single ? mark("edge", single.record.id, `${route.kind}: ${single.record.source} to ${single.record.target}`, path)
      : `<g><title>${route.edges.length} ${escapeSvg(route.kind)} relationships</title>${path}</g>`;
  });
  const nodes = layout.marks.map(({ entry, glyph, origin, label }) => {
    const group = entry.kind === "group";
    const text = group ? entry.title : nodeLabel(entry.node.record);
    const name = group ? `${text} (${entry.members.length} records)` : `${text}. ${describePlacement(entry.node.placement,
      date => date.precision === "day"
        ? `${date.original.approximate ? "About " : ""}${Number(date.original.value.slice(-2))} ${formatCalendarDay(date.firstDay, "month")}`
        : describeMonthDate(date), true)}`;
    const cross = vertical ? origin.x : origin.y;
    const ranges = [glyph.startPrecision, glyph.endPrecision].flatMap((range) => range ? band(...range, cross, true) : []);
    const duration = glyph.end === null ? "" : band(glyph.start, glyph.end, cross, glyph.kind !== "interval");
    const anchor = glyph.startPrecision || glyph.kind === "uncertain" || group ? "" :
      `<circle cx="${origin.x}" cy="${origin.y}" r="3" fill="#23627b"/>`;
    const x = vertical ? label.x : Math.max(0, Math.min(axisLength - label.width, label.x));
    const y = vertical ? Math.max(0, Math.min(axisLength - label.height, label.y)) : label.y;
    const visible = Math.max(glyph.end ?? glyph.start, glyph.startPrecision?.[1] ?? glyph.start,
      glyph.endPrecision?.[1] ?? glyph.start) >= 0 && glyph.start <= axisLength;
    const caption = visible ? `<text x="${x}" y="${y}" dominant-baseline="hanging" font-size="12" fill="#172e39">${escapeSvg(text)}</text>` : "";
    return mark(entry.kind, group ? entry.id : entry.node.record.id, name, duration + ranges.join("") + anchor + caption);
  });
  const width = vertical ? layout.crossExtent : axisLength;
  const height = vertical ? axisLength : layout.crossExtent;
  const clip = localId(idPrefix, "plot");
  const unplaced = layout.unplaced.map(({ record }) => nodeLabel(record));
  const dates = layout.marks.length
    ? `View from ${formatDay(Math.floor(view.domain.start))} to ${formatDay(Math.ceil(view.domain.end))}.`
    : "No dated entries in the layout.";
  return svg(title, `0 0 ${width} ${height}`,
    `<defs><clipPath id="${clip}"><rect width="${width}" height="${height}"/></clipPath></defs>` +
    grid.join("") + `<g clip-path="url(#${clip})">${routes.join("")}${nodes.join("")}</g>`,
    `${dates}${unplaced.length ? ` Date not supplied: ${unplaced.join("; ")}.` : ""}`);
}

const pieColors = ["#23627b", "#9a4118", "#367049", "#684584", "#826414", "#9b456b"];

/** Render a modeled panel with the same outer radius used to produce its paths. */
export function renderPieSvg<R extends PieRecord>(
  panel: PiePanel<R>, outerRadius: number, title: string, idPrefix: string,
): string {
  const size = 2 * outerRadius;
  if (!Number.isFinite(size) || outerRadius <= 0) throw new RangeError("Expected a finite positive pie diameter.");
  const hatch = localId(idPrefix, "gap");
  const stripe = outerRadius / 12;
  const gap = panel.gap?.path
    ? `<defs><pattern id="${hatch}" patternUnits="userSpaceOnUse" width="${stripe}" height="${stripe}">` +
      `<path d="M 0 ${stripe} L ${stripe} 0" stroke="#546e7a" stroke-width="${stripe / 4}"/></pattern></defs>` +
      `<path d="${escapeSvg(panel.gap.path)}" fill="url(#${hatch})"><title>${panel.gap.kind} gap</title></path>` : "";
  const paths = panel.slices.map(({ path, record }, index) => path ? mark("slice", record.id,
    `${record.label}: ${record.value.display}`, `<path d="${escapeSvg(path)}" fill="${pieColors[index % pieColors.length]}"/>`) : "");
  const rows = panel.rows.map(({ label, value }) => `${label}: ${value.display}${value.kind === "numeric" ? "" : ` (${value.reason})`}`);
  const notes = [panel.status === "all-zero" ? "All numeric values are zero." : panel.status === "no-numeric-values" ? "No numeric values." : "",
    panel.denominator ? `Published denominator: ${panel.denominator.display}.` : "",
    panel.overflow ? "Listed values exceed the published denominator." : "",
    panel.gap ? `Hatched ${panel.gap.kind} gap.` : "", ...rows];
  return svg(title, `${-outerRadius} ${-outerRadius} ${size} ${size}`, paths.join("") + gap, notes.filter(Boolean).join(" "));
}

/** Inline these exact, constant bytes once, after the charts; the host owns the CSP hash. */
export const staticEnhancementScript = `(() => {
  for (const root of document.querySelectorAll("[data-graphiti-static]")) {
    const picker = root.querySelector("select[data-graphiti-select]");
    if (!picker) continue;
    const marks = root.querySelectorAll("svg [data-graphiti-mark]");
    const update = () => {
      const key = picker.value;
      const match = key && Array.from(marks).some(mark => mark.getAttribute("data-graphiti-mark") === key);
      for (const mark of marks) {
        if (match && mark.getAttribute("data-graphiti-mark") !== key) mark.setAttribute("opacity", "0.25");
        else mark.removeAttribute("opacity");
      }
    };
    picker.addEventListener("change", update);
    picker.hidden = false;
    update();
  }
})();`;
