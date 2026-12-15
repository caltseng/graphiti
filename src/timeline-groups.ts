import type { TimelineCuratedGroup } from "./timeline-presentation.js";
import { formatCalendarDay } from "./timeline-calendar.js";
import type { TimeDomain } from "./timeline-viewport.js";
import type { MarkRenderer } from "./timeline-plot-contract.js";

export function curatedGroupTitle(groups: readonly TimelineCuratedGroup[] | undefined, ids: readonly string[]) {
  const members = new Set(ids);
  return groups?.find((group) => group.members.length === members.size &&
    new Set(group.members).size === members.size && group.members.every((id) => members.has(id)))?.title.trim();
}

export function groupRange(bounds: TimeDomain): string {
  const start = formatCalendarDay(bounds.start, "year");
  const end = formatCalendarDay(bounds.end - 1, "year");
  return start === end ? start : `${start} \u2013 ${end}`;
}

export function groupContext(count: number, bounds: TimeDomain): string {
  return `${count} entries \u00b7 ${groupRange(bounds)}`;
}

export function addGroupContext(button: HTMLButtonElement, context: string): void {
  if (!context) return;
  const sub = button.ownerDocument.createElement("span");
  sub.className = "gt-group-context";
  sub.textContent = context;
  sub.setAttribute("aria-hidden", "true");
  button.append(sub);
}

export function decorateGroupCard(button: HTMLButtonElement, bounds: TimeDomain, showContext: boolean): void {
  button.classList.add("gt-label", "gt-group-label");
  if (showContext) addGroupContext(button, groupRange(bounds));
}

export function renderGroupMark<N>(renderer: MarkRenderer<N>): void {
  renderer.renderFoundation();
}
