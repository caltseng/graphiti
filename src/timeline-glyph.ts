import type { DayBounds } from "./temporal.js";
import type { TimelineEntry, TimelineGlyph } from "./timeline.js";

export { glyphFor };

function glyphFor<N>(entry: TimelineEntry<N>, project: (day: number) => number): TimelineGlyph {
  const base = { startPrecision: null, endPrecision: null, ending: null };
  if (entry.kind === "group") {
    return { ...base, kind: "group", start: project(entry.bounds.start), end: project(entry.bounds.end) };
  }
  const { placement, bounds } = entry.node;
  if (placement.kind === "unplaced") throw new TypeError("Unplaced nodes do not have timeline glyphs.");
  const dateRange = (date: DayBounds) => [project(date.firstDay), project(date.afterLastDay)] as const;
  if (placement.kind === "point") {
    const { date } = placement;
    const start = project(date.anchorDay ?? date.firstDay);
    return { ...base, kind: "point", start, end: date.anchorDay === null ? null : start,
      startPrecision: date.anchorDay === null ? dateRange(date) : null };
  }
  if (placement.kind === "uncertain") {
    return { ...base, kind: "uncertain", start: project(bounds.start), end: project(bounds.end) };
  }
  const { start, end } = placement;
  const endDate = end.kind === "known" ? end.date : null;
  return {
    kind: "interval", start: project(start.anchorDay ?? start.firstDay),
    end: endDate?.anchorDay != null && start.anchorDay !== null ? project(endDate.anchorDay) : null,
    startPrecision: start.anchorDay === null ? dateRange(start) : null,
    endPrecision: endDate === null ? null : endDate.anchorDay === null
      ? dateRange(endDate)
      : start.anchorDay === null ? [project(endDate.anchorDay), project(endDate.anchorDay)] : null,
    ending: end.kind,
  };
}
