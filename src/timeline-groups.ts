import type { TimelineCuratedGroup } from "./timeline-presentation.js";
import { formatCalendarDay } from "./timeline-calendar.js";
import type { TimeDomain } from "./timeline-viewport.js";
import type { MarkRenderer } from "./timeline-plot-contract.js";
import type { GraphNode } from "./index.js";
import type { TimelineNode } from "./timeline.js";
import { placementQualifier } from "./timeline-detail-cards.js";

/** Place complete, disjoint host sets first. Without editorial metadata, only
 * co-dated starts in one lane are grouped; this implies no relationship. */
export function detailMembership<N extends GraphNode>(nodes: readonly TimelineNode<N>[],
  groups: readonly TimelineCuratedGroup[] = [], availableRows = 1): Map<string, string> {
  const placed = new Map(nodes.filter(n => n.bounds).map(n => [n.record.id, n]));
  const membership = new Map<string, string>();
  const assign = (ids: readonly string[]) => {
    const key = JSON.stringify([...ids].sort());
    for (const id of ids) membership.set(id, key);
  };
  for (const { members } of groups) {
    if (members.length < 2 || new Set(members).size !== members.length || !members.every(id =>
      placed.has(id) && !membership.has(id) && placed.get(id)!.lane === placed.get(members[0]!)?.lane)) continue;
    assign(members);
  }
  const starts = new Map<string, string[]>();
  for (const [id, node] of placed) {
    if (membership.has(id)) continue;
    const key = JSON.stringify([node.lane, node.bounds!.start]);
    const ids = starts.get(key);
    if (ids) ids.push(id); else starts.set(key, [id]);
  }
  for (const ids of starts.values()) if (ids.length > availableRows) assign(ids);
  return membership;
}

export function groupCaption<N>(members: readonly TimelineNode<N>[], bounds: TimeDomain,
  name: (record: N) => string, stacked: boolean, domain: TimeDomain): string {
  const qualifiers = new Set(members.map(({ placement }) => placementQualifier(placement)).filter(Boolean));
  const visible = members.filter(({bounds: b, placement}) => b && b.start < domain.end &&
    (b.end > domain.start || placement.kind === "interval" && placement.end.kind === "ongoing")).length;
  const count = visible === members.length ? `${members.length} members` : `${visible} of ${members.length} members in view`;
  const summary = [count, groupRange(bounds), ...qualifiers].join(" \u00b7 ");
  return stacked ? `${members.map(({record}) => name(record)).join(", ")} \u00b7 ${summary}` : summary;
}

export function decorateDetailGroup(button: HTMLElement, caption: string, stacked: boolean): void {
  button.classList.add(stacked ? "gt-group-stack" : "gt-group-heading");
  if (stacked) button.classList.add("gt-label", "gt-group-label");
  const sub = button.ownerDocument.createElement("span");
  sub.className = "gt-group-context";
  sub.textContent = caption;
  button.append(sub);
}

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

export function renderGroupMark<N>(renderer: MarkRenderer<N>, caption?: string): void {
  const { entry, label, glyph, origin } = renderer.mark;
  if (!caption || entry.kind !== "group") return renderer.renderFoundation();
  const name = `Group: ${entry.title}. ${caption}`;
  const button = renderer.action("group", entry.id, name, entry.title);
  button.title = name;
  decorateDetailGroup(button, caption, true);
  renderer.placeCard(button, label);
  renderer.frame.band(glyph.start, glyph.end!, origin.y, "gt-window gt-group-window");
  if (renderer.frame.visible(glyph.start)) renderer.placeHit(renderer.action("group", entry.id, name, ""));
}
