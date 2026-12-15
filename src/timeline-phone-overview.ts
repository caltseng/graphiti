import type { TimelineLevel } from "./timeline-level.js";

export function isPhoneOverview(level: TimelineLevel, width: number): boolean {
  return level === "overview" && width < 600;
}

export function allowsCalendarPageFlow(vertical: boolean, zoomed: boolean, width: number): boolean {
  return !vertical && (zoomed || width < 600);
}
