import type { NormalizedDate, NormalizedPlacement } from "./temporal.js";
import { calendarTicks, formatCalendarDay } from "./timeline-calendar.js";
import { timeScale, type TimeDomain } from "./timeline-viewport.js";

export const describeDate = ({ original }: NormalizedDate): string =>
  `${original.approximate ? "About " : ""}${original.value}`;

export const describeMonthDate = (date: NormalizedDate): string =>
  `${date.original.approximate ? "About " : ""}${date.precision === "year"
    ? date.original.value : formatCalendarDay(date.firstDay, "month")}`;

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

export function formatDay(day: number): string {
  return formatCalendarDay(day, "day");
}

/** Calendar-aligned grid ticks (see calendarTicks) projected onto an axis of length pixels. */
export function* timelineTicks(domain: TimeDomain, length: number) {
  const scale = timeScale(domain, length);
  for (const { day, label } of calendarTicks(domain, length).ticks) yield { along: scale.project(day), label };
}
