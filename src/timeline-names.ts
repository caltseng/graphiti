import { normalizeTemporal } from "./temporal.js";
import type { TimelineNode } from "./timeline.js";
import type { TimelineCuratedGroup, TimelineEra } from "./timeline-presentation.js";
import { formatCalendarDay } from "./timeline-calendar.js";

const list = new Intl.ListFormat("en");

function eraSpans(eras: readonly TimelineEra[] | undefined) {
  const normalized = normalizeTemporal((eras ?? []).map((era, i) => ({ ...era, id: `era-${i}` })),
    era => ({ kind: "interval", start: era.start, end: { kind: "known", date: era.end } }));
  if (!normalized.ok) {
    throw new TypeError(`Invalid timeline era: ${normalized.diagnostics.map(d => `${d.id}: ${d.message}`).join(" ")}`);
  }
  return normalized.value.map(({ record, placement }) => {
    if (!record.lane.trim() || !record.title.trim() || placement.kind !== "interval" || placement.end.kind !== "known") {
      throw new TypeError(`Timeline ${record.id} requires a lane, title and bounded span.`);
    }
    return { ...record, start: placement.start.firstDay, end: placement.end.date.afterLastDay };
  });
}

/** Records that keep their own card at their true start: listed records plus each milestone era's earliest start. */
export function milestoneIds<N extends { readonly id: string }>(data: {
  readonly eras?: readonly TimelineEra[];
  readonly milestones?: readonly string[];
} | undefined, nodes: readonly TimelineNode<N>[]): Set<string> {
  const ids = new Set(data?.milestones ?? []);
  for (const era of eraSpans(data?.eras?.filter(era => era.milestone))) {
    let first: TimelineNode<N> | undefined;
    for (const node of nodes) {
      if (node.lane !== era.lane || !node.bounds || node.bounds.start < era.start || node.bounds.start >= era.end) continue;
      if (!first || node.bounds.start < first.bounds!.start ||
        (node.bounds.start === first.bounds!.start && node.record.id.localeCompare(first.record.id) < 0)) first = node;
    }
    if (first) ids.add(first.record.id);
  }
  return ids;
}

export function curatedGroupTitle(groups: readonly TimelineCuratedGroup[] | undefined, ids: readonly string[]) {
  const members = new Set(ids);
  return groups?.find(group => group.members.length === members.size &&
    new Set(group.members).size === members.size && group.members.every(id => members.has(id)))?.title.trim();
}

export function clusterNamer<N extends { readonly id: string }>(data?: {
  readonly eras?: readonly TimelineEra[];
  readonly curatedGroups?: readonly TimelineCuratedGroup[];
}, host?: (members: readonly TimelineNode<N>[]) => string | undefined) {
  const spans = eraSpans(data?.eras);
  return (members: readonly TimelineNode<N>[], name: (record: N) => string, width: number, laneTitle?: string) => {
    const first = members[0];
    if (!first?.bounds) throw new RangeError("A cluster requires dated members.");
    const lanes = [first.lane, laneTitle].map(lane => lane?.trim().toLowerCase());
    const meaningful = (text: string) => {
      const lower = text.trim().toLowerCase();
      const subject = lower.replace(/[\s·–—:()\-]*\d+\s*(?:bodies|items|entries|members|records|nodes)?\)?$/, "").trim();
      return !!subject && !lanes.includes(lower) && !lanes.includes(subject);
    };
    const exact = curatedGroupTitle(data?.curatedGroups, members.map(m => m.record.id));
    if (exact && meaningful(exact)) return exact;
    const era = spans.find(e => meaningful(e.title) && members.every(m => m.lane === e.lane && m.bounds &&
      m.bounds.start >= e.start && m.bounds.start < e.end));
    if (era) return era.title.trim();
    const custom = host?.(members)?.trim();
    if (custom && meaningful(custom)) return custom;
    const names = [...new Set(members.map(m => name(m.record).trim()).filter(meaningful))];
    if (!names.length) return `Contemporary records from ${formatCalendarDay(first.bounds.start, "year")}`;
    const budget = Math.floor((width - 16) / 7) * 2;
    if (names.length <= budget && list.format(names).length <= budget) return list.format(names);
    const words = names.map(n => n.split(" "));
    const suffix: string[] = [];
    while (words.every(w => w.length > 1 && w.at(-1) === words[0]!.at(-1))) {
      suffix.unshift(words[0]!.at(-1)!);
      words.forEach(w => w.pop());
    }
    if (suffix.length) {
      const shared = `${list.format(words.map(w => w.join(" ")))} ${suffix.join(" ")}`;
      if (shared.length <= budget) return shared;
    }
    const pair = [names[0], names.at(-1)].join(" · ");
    // Titles wrap rather than truncate, so a pair that exceeds the budget keeps only the earliest full name.
    return names.length === 1 || pair.length > budget ? names[0]! : pair;
  };
}
