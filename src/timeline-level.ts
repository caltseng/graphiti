import type { TimeDomain } from "./timeline-viewport.js";

export type TimelineLevel = "overview" | "decades" | "years" | "months";
export type TimelineTheme = "light" | "dark";

export interface TimelineLevelChange {
  readonly previousLevel: TimelineLevel;
  readonly level: TimelineLevel;
  readonly domain: TimeDomain;
}

const levels = ["months", "years", "decades", "overview"] as const;
const thresholds = [4, 20, 60].map((years) => years * 365.2425);

export function timelineLevel(domain: TimeDomain, previous?: TimelineLevel): TimelineLevel {
  const span = domain.end - domain.start;
  let index = previous === undefined ? 0 : levels.indexOf(previous);
  while (index > 0 && span <= thresholds[index - 1]!) index--;
  const returnMargin = previous === undefined ? 1 : 1.15;
  while (index < thresholds.length && span > thresholds[index]! * returnMargin) index++;
  return levels[index]!;
}
