import { button, svgEl } from "./dom.js";
import { resolveCitations, type ChartCitation } from "./chart-citations.js";
import { calendarTicks } from "./timeline-calendar.js";
import { actionKey } from "./timeline-action.js";
import type { CalendarTicks } from "./timeline-calendar.js";
import type { TimeDomain } from "./timeline-viewport.js";
import type { TimelineLevel } from "./timeline-level.js";
import type { TimelineContextPeriod } from "./timeline-presentation.js";
import type { TimelineEvent } from "./timeline-presentation.js";
import { normalizeTemporal } from "./temporal.js";
import type { NormalizedPlacement, TemporalRecord } from "./temporal.js";
import { describeMonthDate, describePlacement } from "./timeline-annotations.js";
import type { LabelSize } from "./timeline.js";
import { timeScale } from "./timeline-viewport.js";
import { packVerticalLabels } from "./timeline-vertical.js";
import type { PlotMarks } from "./timeline-plot-contract.js";
import { isNavigationHref } from "./validation.js";

type PeriodRecord = TimelineContextPeriod & { readonly id: string };
export interface TimeAnnotations {
  readonly periods: readonly TemporalRecord<PeriodRecord>[];
  readonly events: readonly TemporalRecord<TimelineEvent>[];
  readonly eventCitations: ReadonlyMap<string, readonly ChartCitation[]>;
  readonly eventHeading: string;
}

/** Validate host metadata once; it is not part of graph membership or extent. */
export function timeAnnotations(
  periods: readonly TimelineContextPeriod[] = [], events: readonly TimelineEvent[] = [], eventHeading = "Events",
): TimeAnnotations {
  if (!eventHeading.trim()) throw new TypeError("Timeline event heading must not be blank.");
  const named = periods.map((period, index) => ({ ...period, id: `period-${index}` }));
  const ids = new Set<string>();
  const eventCitations = new Map<string, readonly ChartCitation[]>();
  for (const event of events) {
    if (!event.id.trim() || !event.label.trim() || ids.has(event.id)) {
      throw new TypeError(`Timeline events require unique nonempty IDs and labels: ${JSON.stringify(event.id)}.`);
    }
    ids.add(event.id);
    if (event.placement.kind !== "point" &&
        (event.placement.kind !== "interval" || event.placement.end.kind !== "known")) {
      throw new TypeError(`Timeline event ${JSON.stringify(event.id)} needs a point or a bounded interval.`);
    }
    const { sourceLink, citations } = event;
    const field = `Timeline event ${JSON.stringify(event.id)}`;
    const links: ChartCitation[] = [];
    if (sourceLink !== undefined) {
      const label = sourceLink?.label;
      const href = sourceLink?.href;
      if (typeof label !== "string" || !label.trim()) {
        throw new TypeError(`${field} sourceLink.label must not be blank.`);
      }
      if (!isNavigationHref(href)) {
        throw new TypeError(`${field} sourceLink.href must be a relative or HTTP(S) URL.`);
      }
      const legacyMarker = /^\[([^\[\]]+)\]$/.exec(label.trim())?.[1];
      links.push(legacyMarker === undefined ? { name: label, href } : {
        marker: legacyMarker, href, name: event.source?.trim() || href,
      });
    }
    if (citations) links.push(...citations);
    if (links.length) eventCitations.set(event.id, resolveCitations(links, `${field} citations`));
  }
  if (named.some((period) => !period.label.trim())) throw new TypeError("Timeline context periods require labels.");
  for (const { lane } of [...periods, ...events]) {
    if (lane !== undefined && (typeof lane !== "string" || !lane.trim())) {
      throw new TypeError("Timeline annotation lanes must be nonblank lane IDs.");
    }
  }
  const normalizedPeriods = normalizeTemporal(named, (period) => ({
    kind: "interval", start: period.start, end: { kind: "known", date: period.end },
  }));
  const normalizedEvents = normalizeTemporal(events, (event) => event.placement);
  if (!normalizedPeriods.ok || !normalizedEvents.ok) {
    const diagnostics = [
      ...(!normalizedPeriods.ok ? normalizedPeriods.diagnostics : []),
      ...(!normalizedEvents.ok ? normalizedEvents.diagnostics : []),
    ];
    throw new TypeError(`Invalid timeline annotation: ${diagnostics.map((issue) =>
      `${issue.id} ${issue.field}: ${issue.message}`).join(" ")}`);
  }
  return { periods: normalizedPeriods.value, events: normalizedEvents.value, eventCitations,
    eventHeading: eventHeading.trim() };
}

export function annotationBounds(placement: NormalizedPlacement): [number, number] | undefined {
  if (placement.kind === "point") return [placement.date.firstDay,
    placement.date.anchorDay ?? placement.date.afterLastDay];
  if (placement.kind === "interval" && placement.end.kind === "known") {
    return [placement.start.firstDay, placement.end.date.anchorDay ?? placement.end.date.afterLastDay];
  }
  return undefined;
}

function eventDate(placement: NormalizedPlacement): string {
  if (placement.kind === "interval" && placement.end.kind === "known") {
    const start = describeMonthDate(placement.start);
    if (start === describeMonthDate(placement.end.date)) return start;
  }
  return describePlacement(placement, describeMonthDate);
}

export function decorateEventLabel(control: HTMLButtonElement, name: string, date: string): void {
  const label = control.ownerDocument.createElement("span");
  label.className = "gt-event-name";
  label.textContent = name;
  const when = control.ownerDocument.createElement("span");
  when.className = "gt-event-date";
  when.textContent = ` · ${date}`;
  control.replaceChildren(label, when);
}

interface PositionedEvent {
  readonly event: TemporalRecord<TimelineEvent>;
  readonly start: number;
  readonly end: number;
  readonly labelAlong: number;
  readonly row: number;
  readonly size: LabelSize;
}

interface PositionedPeriod {
  readonly period: TemporalRecord<PeriodRecord>;
  readonly cross: number;
  readonly size: LabelSize;
}

export interface AnnotationLayout {
  readonly periods: readonly PositionedPeriod[];
  readonly events: readonly PositionedEvent[];
  readonly crossStart: number;
  readonly periodCross: number;
  readonly eventHeadingCross: number;
  readonly eventRowCross: number;
  readonly eventHeading: string;
  readonly eventHeadingSize: LabelSize;
  readonly sharedHeading: boolean;
  /** Vertical columns: displaced labels have leaders back to their dates. */
  readonly stacked: boolean;
}

/** Reserve independent tracks using both the measured label and the entire event span. */
export function layoutTimeAnnotations(
  annotations: TimeAnnotations, domain: TimeDomain, length: number, axisCross: number,
  level: TimelineLevel, vertical: boolean, measure: (text: string, kind: "period" | "event" | "heading", date?: string) => LabelSize,
  sharedHeading = false, stacked = false, inset = 0,
): AnnotationLayout {
  const scale = timeScale(domain, length);
  let periodCross = 0;
  const periods = annotations.periods.filter(({ placement }) => {
    const range = annotationBounds(placement);
    return range !== undefined && range[0] <= domain.end && range[1] >= domain.start;
  }).map((period) => {
    const size = measure(period.record.label, "period");
    const cross = periodCross;
    if (!vertical) periodCross += size.height + 4;
    return { period, size, cross };
  });
  const candidates = level === "months" ? annotations.events.flatMap((event) => {
    const range = annotationBounds(event.placement);
    if (!range || range[0] > domain.end || range[1] < domain.start) return [];
    const start = Math.max(0, scale.project(range[0]));
    const end = Math.min(length, scale.project(range[1]));
    const size = measure(event.record.label, "event", eventDate(event.placement));
    const labelLength = vertical ? size.height : size.width;
    const labelAlong = Math.max(0, Math.min(start + (vertical ? 0 : 10), Math.max(0, length - labelLength)));
    return [{ event, start, end, size, labelAlong }];
  }).sort((a, b) => a.start - b.start || a.event.record.id.localeCompare(b.event.record.id)) : [];
  if (stacked && vertical) {
    const heading = candidates.length ? measure(annotations.eventHeading, "heading") : { width: 0, height: 0 };
    const eventHeadingSize = { width: heading.width, height: Math.min(heading.height, length + inset) };
    const positions = packVerticalLabels(candidates.map(({ start, size }) => ({ start, height: size.height })),
      length, eventHeadingSize.height + 8, 6, inset);
    const events = candidates.map((candidate, i) =>
      ({ ...candidate, size: { ...candidate.size, height: positions[i]!.height },
        labelAlong: positions[i]!.y, row: positions[i]!.column }));
    const eventRowCross = events.length
      ? Math.max(64, eventHeadingSize.width + 20, ...events.map(({ size }) => size.width + 20)) : 0;
    return { periods, events, periodCross, eventHeadingCross: 0, eventRowCross,
      eventHeading: annotations.eventHeading, eventHeadingSize, sharedHeading: false, stacked: true,
      crossStart: axisCross + periodCross + eventRowCross * ((positions.at(-1)?.column ?? 0) + 1) };
  }
  const occupied: number[] = [];
  const events = candidates.map((candidate) => {
    const labelLength = vertical ? candidate.size.height : candidate.size.width;
    const from = Math.min(candidate.start, candidate.labelAlong);
    const to = Math.max(candidate.end, candidate.labelAlong + labelLength);
    let row = occupied.findIndex((end) => end + 8 <= from);
    if (row < 0) row = occupied.length;
    occupied[row] = to;
    return { ...candidate, row };
  });
  const eventRowCross = vertical
    ? Math.max(64, ...events.map(({ size }) => size.width + 20))
    : Math.max(30, ...events.map(({ size }) => size.height + 12));
  const eventHeadingSize = events.length ? measure(annotations.eventHeading, "heading") : { width: 0, height: 0 };
  const eventHeadingCross = events.length && !sharedHeading ? (vertical ? Math.max(65, eventHeadingSize.width + 4)
    : Math.max(18, eventHeadingSize.height + 4)) : 0;
  return { periods, events, periodCross, eventHeadingCross, eventRowCross,
    eventHeading: annotations.eventHeading, eventHeadingSize, sharedHeading, stacked: false,
    crossStart: axisCross + periodCross + eventHeadingCross + Math.max(
      sharedHeading ? eventHeadingSize.height : 0, occupied.length * eventRowCross) };
}

export function renderTimeAnnotations(
  frame: PlotMarks, domain: TimeDomain, crossExtent: number, axisCross: number, inset: number,
  layout: AnnotationLayout, labels: DocumentFragment,
): { x: number; y: number; width: number; height: number }[] {
  // Event controls and their heading, in plot coordinates, so captions can avoid them.
  const placed: { x: number; y: number; width: number; height: number }[] = [];
  const { group, element, point, line, vertical, length } = frame;
  const doc = group.ownerDocument;
  const scale = timeScale(domain, length);
  for (const { period } of layout.periods) {
    const range = annotationBounds(period.placement);
    if (!range) continue;
    const start = Math.max(0, scale.project(range[0]));
    const end = Math.min(length, scale.project(range[1]));
    const rect = vertical
      ? { x: 0, y: start, width: crossExtent, height: end - start }
      : { x: start, y: 0, width: end - start, height: crossExtent };
    const background = element("rect", { ...rect, class: "gt-period-band" }, group);
    for (const [a, b] of frame.outside(scale.project(range[0]), scale.project(range[1]))) {
      element("rect", { ...(vertical ? { x: 0, y: a, width: crossExtent, height: b - a }
        : { x: a, y: 0, width: b - a, height: crossExtent }), class: "gt-period-band" }, frame.overscan);
    }
    const title = svgEl(doc, "title");
    title.textContent = [period.record.label, describePlacement(period.placement), period.record.source]
      .filter(Boolean).join(" · ");
    background.append(title);
  }
  if (layout.periods.length) {
    const label = vertical ? `Shaded: ${layout.periods.map(({ period }) =>
      [period.record.label, describePlacement(period.placement), period.record.source].filter(Boolean).join(" · ")).join("; ")}` :
      "Shaded period";
    frame.noteEncoding({ id: "period", label });
  }
  for (const { period, size, cross } of vertical ? [] : layout.periods) {
    const range = annotationBounds(period.placement);
    if (!range) continue;
    const labelLength = vertical ? size.height : size.width;
    const along = Math.max(0, Math.min(scale.project(range[0]), length - labelLength));
    const label = doc.createElement("span");
    label.className = "gt-period-label";
    label.textContent = period.record.label;
    label.title = [describePlacement(period.placement), period.record.source].filter(Boolean).join(" · ");
    label.setAttribute("role", "note");
    label.setAttribute("aria-label", [period.record.label, label.title].filter(Boolean).join(". "));
    label.style.left = `${vertical ? axisCross + cross : along + inset}px`;
    label.style.top = `${vertical ? along + inset : axisCross + cross}px`;
    label.style.width = `${size.width}px`;
    label.style.height = `${size.height}px`;
    labels.append(label);
  }
  if (layout.events.length) {
    const heading = doc.createElement("span");
    heading.className = "gt-event-heading";
    heading.textContent = layout.eventHeading;
    heading.title = layout.eventHeading;
    const headingCross = axisCross + layout.periodCross + (layout.stacked ? 14 : 0);
    heading.style.left = `${vertical ? headingCross : layout.sharedHeading ? 0 : inset + 4}px`;
    heading.style.top = `${vertical ? inset : axisCross + layout.periodCross}px`;
    heading.style.width = `${layout.eventHeadingSize.width}px`;
    heading.style.height = `${layout.eventHeadingSize.height}px`;
    labels.append(heading);
    placed.push({ x: vertical ? headingCross : layout.sharedHeading ? -inset : 4,
      y: vertical ? 0 : axisCross + layout.periodCross, ...layout.eventHeadingSize });
  }
  for (const { event, start, end, row, labelAlong, size } of layout.events) {
    const cross = axisCross + layout.periodCross + layout.eventHeadingCross + row * layout.eventRowCross;
    const placement = event.placement;
    const date = placement.kind === "point" ? placement.date :
      placement.kind === "interval" ? placement.start : undefined;
    // The 10px diamond below a clamped label must clear its bottom edge.
    const markCross = cross + (vertical ? 6 : layout.eventRowCross - 6);
    if (placement.kind === "interval" || (date && date.anchorDay === null)) {
      const uncertain = date?.anchorDay === null ||
        (placement.kind === "interval" && placement.end.kind === "known" && placement.end.date.anchorDay === null);
      const span = line(point(start, markCross), point(end, markCross),
        `gt-event-span${uncertain ? " gt-event-uncertain" : ""}`, group);
      span.dataset.eventId = event.record.id;
    }
    if (date?.anchorDay !== null && date?.anchorDay !== undefined && frame.visible(scale.project(date.anchorDay))) {
      const anchor = scale.project(date.anchorDay);
      const pointCross = !vertical && (labelAlong >= anchor + 5 || labelAlong + size.width <= anchor - 5)
        ? cross + size.height / 2 : markCross;
      const p = point(anchor, pointCross);
      element("path", { d: `M${p.x} ${p.y - 5}l5 5-5 5-5-5Z`, class: "gt-event-point",
        "data-event-id": event.record.id }, group);
    }
    if (layout.stacked && Math.abs(labelAlong + 8 - start) > 1) {
      line(point(start, markCross), point(labelAlong + Math.min(8, size.height / 2), cross + 14),
        "gt-leader gt-event-leader", group).dataset.eventId = event.record.id;
    }
    const control = button(doc);
    control.className = "gt-event-label";
    if (layout.periods.length <= 1) control.dataset.unbacked = "";
    decorateEventLabel(control, event.record.label, eventDate(placement));
    control.setAttribute("aria-label", `${event.record.label}. ${describePlacement(placement)}`);
    control.title = [event.record.label, describePlacement(placement), event.record.source].filter(Boolean).join(" · ");
    control.dataset.gtAction = actionKey("event", event.record.id);
    control.style.left = `${vertical ? cross + 14 : labelAlong + inset}px`;
    control.style.top = `${vertical ? labelAlong + inset : cross}px`;
    control.style.width = `${size.width}px`;
    control.style.height = `${size.height}px`;
    labels.append(control);
    placed.push({ x: vertical ? cross + 14 : labelAlong, y: vertical ? labelAlong : cross, ...size });
    frame.noteEncoding({ id: "event", label: "Diamond: event · line: event duration or date window" });
  }
  return placed;
}

export function timelineAxis(
  domain: TimeDomain, length: number, _level: TimelineLevel, _periods?: readonly TimelineContextPeriod[],
): CalendarTicks {
  return calendarTicks(domain, Math.max(1, length));
}

export function renderTimeAxis(
  frame: PlotMarks, axisInset: number, domain: TimeDomain, ticks: CalendarTicks | null, crossExtent: number,
): DocumentFragment {
  const { group, length, vertical, point, line } = frame;
  const doc = group.ownerDocument;
  const scale = timeScale(domain, length);
  const labels = doc.createDocumentFragment();
  for (const { day, label } of ticks?.ticks ?? []) {
    const along = scale.project(day);
    if (along >= length) continue;
    line(point(along, 0), point(along, crossExtent), "gt-grid", group);
    const tick = doc.createElement("span");
    tick.className = "gt-date";
    tick.textContent = label;
    if (vertical) tick.style.top = `${axisInset + along}px`;
    else {
      tick.style.left = `${axisInset + along}px`;
      if (along > length - 88) tick.dataset.end = "";
    }
    labels.append(tick);
  }
  if (ticks?.ticks.length) {
    const span = domain.end - domain.start;
    for (const side of [{ start: domain.start - span, end: domain.start }, { start: domain.end, end: domain.end + span }]) {
      for (const { day, label } of calendarTicks(side, Math.max(1, length)).ticks) {
        const along = scale.project(day);
        if (along >= 0 && along < length) continue;
        line(point(along, 0), point(along, crossExtent), "gt-grid", frame.overscan);
        const tick = doc.createElement("span");
        tick.className = "gt-overscan-date";
        tick.setAttribute("aria-hidden", "true");
        tick.textContent = label;
        if (vertical) tick.style.top = `${axisInset + along}px`;
        else tick.style.left = `${axisInset + along}px`;
        labels.append(tick);
      }
    }
  }
  return labels;
}

export function mountAxisLabels(axis: HTMLElement, labels: DocumentFragment, trim = true): void {
  axis.replaceChildren(labels);
  if (trim) trimAxisEnd(axis);
}

/** An end-aligned final tick reads leftward and can collide with its neighbor. Reads layout. */
export function trimAxisEnd(axis: HTMLElement): void {
  const endTick = axis.querySelector(".gt-date[data-end]");
  const beforeEnd = endTick?.previousElementSibling;
  if (endTick && beforeEnd && beforeEnd.getBoundingClientRect().right + 8 > endTick.getBoundingClientRect().left) {
    endTick.remove();
  }
}
