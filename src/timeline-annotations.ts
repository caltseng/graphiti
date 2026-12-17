import type { NormalizedDate, NormalizedPlacement } from "./temporal.js";
import { calendarTicks, formatCalendarDay } from "./timeline-calendar.js";
import { timeScale, type TimeDomain } from "./timeline-viewport.js";

// Years before 1000 read as the axis and range show them (781, not 0781).
const unpadded = (value: string) => value.replace(/^0+(?=\d)/, "");

export const describeDate = ({ original }: NormalizedDate): string =>
  `${original.approximate ? "About " : ""}${unpadded(original.value)}`;

export const describeMonthDate = (date: NormalizedDate): string =>
  `${date.original.approximate ? "About " : ""}${date.precision === "year"
    ? unpadded(date.original.value) : formatCalendarDay(date.firstDay, "month")}`;

export function describePlacement(
  placement: NormalizedPlacement, date: (value: NormalizedDate) => string = describeDate,
): string {
  switch (placement.kind) {
    case "point": return date(placement.date);
    case "uncertain": return `Uncertain: ${date(placement.earliest)} to ${date(placement.latest)}`;
    case "unplaced": return "Date not supplied";
    case "interval": return `${date(placement.start)} to ${
      placement.end.kind === "known" ? date(placement.end.date) :
        placement.end.kind === "ongoing" ? "ongoing" : "an unknown end"}`;
  }
}

export const startDay = (placement: NormalizedPlacement) =>
  placement.kind === "point" ? placement.date.firstDay :
    placement.kind === "uncertain" ? placement.window.firstDay :
      placement.kind === "interval" ? placement.start.firstDay : Infinity;

/** Chronological "earliest – latest" range of dated edges, falling back to unplaced ones only when none are dated. */
export function describeDateRange(
  edges: readonly { readonly record: { readonly id: string }; readonly placement: NormalizedPlacement }[],
): string {
  const dated = edges.filter(({ placement }) => placement.kind !== "unplaced");
  const dates = [...new Set((dated.length ? dated : edges).slice()
    .sort((a, b) => startDay(a.placement) - startDay(b.placement) ||
      (a.record.id < b.record.id ? -1 : a.record.id > b.record.id ? 1 : 0))
    .map(({ placement }) => describePlacement(placement)))];
  return dates.length === 1 ? dates[0]! : `${dates[0]} \u2013 ${dates.at(-1)}`;
}

export function formatDay(day: number): string {
  return formatCalendarDay(day, "day");
}

/** Calendar-aligned grid ticks (see calendarTicks) projected onto an axis of length pixels. */
export function* timelineTicks(domain: TimeDomain, length: number) {
  const scale = timeScale(domain, length);
  for (const { day, label } of calendarTicks(domain, length).ticks) yield { along: scale.project(day), label };
}
