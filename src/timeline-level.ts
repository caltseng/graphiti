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
const returnMargin = 1.15;

export function timelineLevel(domain: TimeDomain, previous?: TimelineLevel): TimelineLevel {
  const span = domain.end - domain.start;
  let index = previous === undefined ? 0 : levels.indexOf(previous);
  while (index > 0 && span <= thresholds[index - 1]!) index--;
  while (index < thresholds.length && span > thresholds[index]! * (previous === undefined ? 1 : returnMargin)) index++;
  return levels[index]!;
}

/** Once the level commits, scrub its motion over another hysteresis-width of zoom. */
export function timelineTransitionProgress(from: TimelineLevel, to: TimelineLevel, domain: TimeDomain): number {
  const index = levels.indexOf(from);
  const toward = levels.indexOf(to);
  if (index === toward) return 1;
  const closer = toward < index;
  const boundary = closer ? thresholds[index - 1]! : thresholds[index]! * returnMargin;
  const span = domain.end - domain.start;
  const ratio = closer ? boundary / span : span / boundary;
  return Math.max(0, Math.min(1, Math.log(ratio) / Math.log(returnMargin)));
}
