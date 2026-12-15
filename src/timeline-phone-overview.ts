import type { GraphEdge, GraphNode } from "./index.js";
import { describePlacement, formatDay } from "./timeline-annotations.js";
import { calendarTicks } from "./timeline-calendar.js";
import type { TimelineKeyContribution } from "./timeline-key.js";
import type { TimelineLevel } from "./timeline-level.js";
import { annotationBounds, mountAxisLabels } from "./timeline-months.js";
import type { AnnotationLayout } from "./timeline-months.js";
import { drawOverviewBand } from "./timeline-overview.js";
import type { layoutOverview, OverviewBands } from "./timeline-overview.js";
import type { PlotAction, PlotElement } from "./timeline-plot-contract.js";
import type { TimelinePresentationData } from "./timeline-presentation.js";
import { timeScale } from "./timeline-viewport.js";
import type { TimeDomain, Timeline } from "./timeline.js";

export function isPhoneOverview(level: TimelineLevel, width: number): boolean {
  return level === "overview" && width < 600;
}

export function allowsCalendarPageFlow(vertical: boolean, zoomed: boolean, width: number): boolean {
  return !vertical && (zoomed || width < 600);
}

type Band = OverviewBands["bands"][number];
type Row = {
  kind: "node" | "group" | "edge";
  id: string;
  day: number;
  dates: string;
  title: string;
  exact: string;
  context?: string;
  parallel?: boolean;
};

export function renderPhoneOverview<N extends GraphNode, E extends GraphEdge>(
  labels: HTMLElement, axis: HTMLElement, axisInset: number, width: number,
  model: Timeline<N, E>, domain: TimeDomain,
  layout: NonNullable<ReturnType<typeof layoutOverview<N, E>>>,
  data: TimelinePresentationData<N, E> | undefined,
  action: PlotAction, nodeLabel: (node: N) => string, laneTitle: (lane: string) => string | undefined,
  edgeName: (edge: E) => string, annotations: AnnotationLayout,
) {
  const doc = labels.ownerDocument;
  const { project } = timeScale(domain, width);
  const lanes = new Map(model.lanes.map((id) => [id, { bands: [] as Band[], rows: [] as Row[], landmarks: [] as Row[] }]));
  const key: TimelineKeyContribution[] = [];
  if (annotations.periods.length) key.push({ id: "period", label: `Shaded: ${annotations.periods.map(({ period }) =>
    [period.record.label, describePlacement(period.placement), period.record.source].filter(Boolean).join(" · ")).join("; ")}` });
  const drawn = new Set<string>();
  const lowerBodies = new Set<string>();
  const year = (value: string) => value.slice(0, 4);
  const span = (start: string, end: string) => start === end ? start :
    `${start}\u2013${start.slice(0, 2) === end.slice(0, 2) ? end.slice(2) : end}`;
  const times = calendarTicks(domain, width, 64).ticks.filter(({ day }) => project(day) < width);
  for (const [index, { entry }] of layout.marks.entries()) {
    if ((entry.kind === "node" ? entry.node.bounds : entry.bounds).start >= domain.end) continue;
    const lane = lanes.get(entry.kind === "node" ? entry.node.lane : entry.lane)!;
    const band = layout.overviewBands.bands[index]!;
    if (band.kind === "node" && band.lower) {
      lowerBodies.add(band.id);
      lane.bands.push({ ...band, style: "secondary" });
    } else lane.bands.push(band);
    if (entry.kind !== "group") continue;
    const { start, end } = entry.bounds;
    const first = formatDay(start), last = formatDay(end - 1);
    lane.rows.push({ kind: "group", id: entry.id, day: start, title: entry.title,
      dates: span(year(first), year(last)), exact: `${first} to ${last}`, context: `${entry.members.length} members` });
  }
  for (const { record, lane, placement, bounds } of model.nodes) {
    if (!bounds || placement.kind !== "interval" || bounds.start >= domain.end ||
        (bounds.end <= domain.start && placement.end.kind !== "ongoing")) continue;
    const start = year(placement.start.original.value);
    const end = placement.end.kind === "known" ? year(placement.end.date.original.value) :
      placement.end.kind === "unknown" ? "?" : "";
    const role = data?.role?.(record)?.trim();
    const parallel = Boolean(role) || lowerBodies.has(record.id);
    const context = role || (parallel ? "Parallel body" : undefined);
    lanes.get(lane)!.rows.push({ kind: "node", id: record.id, day: bounds.start, title: nodeLabel(record),
      dates: span(start, end), exact: describePlacement(placement), parallel, ...(context ? { context } : {}) });
  }
  const nodeLanes = new Map(model.nodes.map(({ record, lane }) => [record.id, lane]));
  const headlines = new Map(data?.headlineRelationships?.map(({ edgeId, name }) => [edgeId, name.trim()]));
  for (const { record, placement } of model.edges) {
    const title = headlines.get(record.id);
    const lane = lanes.get(nodeLanes.get(record.source) ?? "");
    if (!title || !lane || placement.kind !== "point" || placement.date.anchorDay === null ||
        placement.date.original.approximate || placement.date.anchorDay >= domain.end ||
        placement.date.anchorDay < domain.start) continue;
    const date = describePlacement(placement);
    lane.landmarks.push({ kind: "edge", id: record.id, day: placement.date.firstDay,
      title: `${title} \u00b7 ${edgeName(record)}`, dates: date, exact: date });
    drawn.add(record.id);
  }

  const element: PlotElement = (tag, attrs, parent) => {
    const el = doc.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
    parent?.appendChild(el);
    return el;
  };
  const content = doc.createDocumentFragment();
  for (const [id, { bands, rows, landmarks }] of lanes) {
    if (!rows.length && !landmarks.length) continue;
    const section = doc.createElement("section");
    section.className = "gt-phone-lane";
    const heading = doc.createElement("h3");
    heading.className = "gt-phone-title";
    heading.textContent = laneTitle(id) ?? id;
    section.append(heading);
    if (bands.length) {
      const top = Math.min(...bands.map(({ bar }) => bar.y)) - 1;
      const height = Math.max(...bands.map(({ bar }) => bar.y + bar.height)) - top + 1;
      const strip = doc.createElement("div");
      strip.className = "gt-phone-strip";
      strip.setAttribute("aria-hidden", "true");
      const svg = element("svg", { width, height }, strip);
      for (const { period } of annotations.periods) {
        const range = annotationBounds(period.placement);
        if (!range) continue;
        const start = Math.max(0, project(range[0])), end = Math.min(width, project(range[1]));
        element("rect", { x: start, y: 0, width: Math.max(0, end - start), height, class: "gt-period-band" }, svg);
      }
      for (const { day } of times) {
        const x = project(day);
        element("line", { x1: x, x2: x, y1: 0, y2: height, class: "gt-grid" }, svg);
      }
      const bars = element("g", { transform: `translate(0 ${-top})` }, svg);
      for (const band of bands) {
        key.push(drawOverviewBand(element, bars, band));
        if (!band.inside) continue;
        const text = doc.createElement("span");
        text.className = "gt-phone-band-label gt-overview-label";
        text.dataset.inside = band.style;
        text.style.left = `${band.label.x}px`;
        text.style.top = `${band.label.y - top}px`;
        text.textContent = band.title;
        const date = doc.createElement("span");
        date.textContent = band.dates;
        text.append(date);
        strip.append(text);
      }
      section.append(strip);
    }
    const list = doc.createElement("ul");
    list.setAttribute("role", "list");
    for (const row of [...rows.sort((a, b) => a.day - b.day), ...landmarks.sort((a, b) => a.day - b.day)]) {
      const item = doc.createElement("li");
      const name = [row.kind === "group" ? `Named era: ${row.title}` : row.title, row.exact, row.context]
        .filter(Boolean).join(". ");
      const control = action(row.kind, row.id, name, "");
      control.className = "gt-phone-row";
      control.dataset.kind = row.kind;
      if (row.kind === "group") control.setAttribute("aria-keyshortcuts", "ArrowDown");
      control.toggleAttribute("data-parallel", Boolean(row.parallel));
      control.title = name;
      const date = doc.createElement("span");
      date.className = "gt-phone-date";
      date.textContent = row.dates;
      const label = doc.createElement("span");
      label.textContent = row.title;
      if (row.context) {
        const context = doc.createElement("span");
        context.className = "gt-phone-context";
        context.textContent = ` \u00b7 ${row.context}`;
        label.append(context);
      }
      control.append(date, label);
      item.append(control);
      list.append(item);
    }
    section.append(list);
    content.append(section);
  }
  if (!content.hasChildNodes()) {
    const empty = doc.createElement("p");
    empty.className = "gt-phone-lane";
    empty.textContent = "No dated entries in this range.";
    content.append(empty);
  }
  if (drawn.size) key.push({ id: "landmark", label: "Dated landmark" });
  const axisLabels = doc.createDocumentFragment();
  for (const { day, label } of times) {
    const tick = doc.createElement("span");
    tick.className = "gt-date";
    tick.textContent = label;
    tick.style.left = `${axisInset + project(day)}px`;
    if (project(day) > width - 48) tick.dataset.end = "";
    axisLabels.append(tick);
  }
  labels.replaceChildren(content);
  mountAxisLabels(axis, axisLabels);
  return { key, drawn };
}
