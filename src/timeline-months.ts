import { calendarTicks } from "./timeline-calendar.js";
import type { CalendarTicks } from "./timeline-calendar.js";
import type { TimeDomain } from "./timeline-viewport.js";
import type { TimelineLevel } from "./timeline-level.js";
import type { TimelineContextPeriod } from "./timeline-presentation.js";
import { timeScale } from "./timeline-viewport.js";
import type { PlotMarks } from "./timeline-plot-contract.js";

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
  return labels;
}

export function mountAxisLabels(axis: HTMLElement, labels: DocumentFragment): void {
  axis.replaceChildren(labels);
  // An end-aligned final tick reads leftward and can collide with its neighbor.
  const endTick = axis.querySelector(".gt-date[data-end]");
  const beforeEnd = endTick?.previousElementSibling;
  if (endTick && beforeEnd && beforeEnd.getBoundingClientRect().right > endTick.getBoundingClientRect().left) {
    endTick.remove();
  }
}
