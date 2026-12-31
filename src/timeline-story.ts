import type { GraphEdge, GraphNode } from "./index.js";
import { appendCitations, type ChartCitation } from "./chart-citations.js";
import { actionKey } from "./timeline-action.js";
import type { NormalizedPlacement } from "./temporal.js";
import type { Timeline, TimelineEdge, TimelineNode } from "./timeline.js";
import { describeExactDate, describePlacement } from "./timeline-annotations.js";
import { formatCalendarDay } from "./timeline-calendar.js";

type StoryText = <K extends "p" | "h4">(tag: K, text: string) => HTMLElementTagNameMap[K];

/**
 * How an entry belongs to a selected story. Ancestors and descendants follow structural edges
 * transitively; a contributor is only the direct structural source of an edge into that line
 * (an annexation or merger input) and is never treated as an ancestor.
 */
export type TimelineStoryRole = "selected" | "ancestor" | "descendant" | "contributor";

/** Original structural edges that read as one sentence: same source, phrase and exact date. */
export interface TimelineStorySentence<E> {
  readonly edges: readonly TimelineEdge<E>[];
  readonly source: string;
  readonly phrase: string;
  /** Sort day of the shared relationship date, or null when the relationship is undated. */
  readonly day: number | null;
}

export interface TimelineStory<E> {
  readonly anchor: string;
  readonly members: ReadonlyMap<string, TimelineStoryRole>;
  readonly lanes: ReadonlySet<string>;
  /** IDs of every structural edge between two members; the sentences hold exactly these edges. */
  readonly edges: ReadonlySet<string>;
  readonly sentences: readonly TimelineStorySentence<E>[];
}

const firstDay = (placement: NormalizedPlacement): number | null =>
  placement.kind === "point" ? placement.date.firstDay : placement.kind === "interval" ? placement.start.firstDay :
    placement.kind === "uncertain" ? placement.earliest.firstDay : null;

/**
 * The selected entry's lineage over the timeline's structural edges, or undefined when it has
 * none. Non-structural links (claims, influence) neither extend the story nor appear in it.
 */
export function selectedStory<N extends GraphNode, E extends GraphEdge>(
  timeline: Pick<Timeline<N, E>, "nodes" | "edges">, anchor: string, phrase: (edge: E) => string,
): TimelineStory<E> | undefined {
  const nodes = new Map<string, TimelineNode<N>>(timeline.nodes.map((node) => [node.record.id, node]));
  if (!nodes.has(anchor)) return undefined;
  const structural: TimelineEdge<E>[] = [];
  const parents = new Map<string, string[]>();
  const children = new Map<string, string[]>();
  const add = (neighbors: Map<string, string[]>, from: string, to: string) => {
    const entries = neighbors.get(from);
    if (entries) entries.push(to);
    else neighbors.set(from, [to]);
  };
  for (const edge of timeline.edges) {
    if (!edge.structural) continue;
    structural.push(edge);
    const { source, target } = edge.record;
    add(parents, target, source);
    add(children, source, target);
  }
  const walk = (neighbors: ReadonlyMap<string, readonly string[]>) => {
    const reached = new Set<string>();
    const pending = [anchor];
    for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
      for (const to of neighbors.get(id) ?? []) {
        if (to !== anchor && !reached.has(to)) {
          reached.add(to);
          pending.push(to);
        }
      }
    }
    return reached;
  };
  const members = new Map<string, TimelineStoryRole>([[anchor, "selected"]]);
  for (const id of walk(parents)) members.set(id, "ancestor");
  for (const id of walk(children)) if (!members.has(id)) members.set(id, "descendant");
  const line = new Set(members.keys());
  for (const { record } of structural) {
    if (line.has(record.target) && !members.has(record.source)) members.set(record.source, "contributor");
  }
  const edges = structural.filter(({ record }) => members.has(record.source) && members.has(record.target));
  if (!edges.length) return undefined;
  const sentences = new Map<string, { edges: TimelineEdge<E>[]; source: string; phrase: string; day: number | null }>();
  for (const edge of edges) {
    const { record, placement } = edge;
    const text = phrase(record);
    const key = placement.kind === "unplaced" ? actionKey("edge", record.id) :
      JSON.stringify([record.source, text, placement]);
    const sentence = sentences.get(key);
    if (sentence) sentence.edges.push(edge);
    else sentences.set(key, { edges: [edge], source: record.source, phrase: text, day: firstDay(placement) });
  }
  const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  return {
    anchor,
    members,
    lanes: new Set([...members.keys()].map((id) => nodes.get(id)!.lane)),
    edges: new Set(edges.map(({ record }) => record.id)),
    sentences: [...sentences.values()]
      .map((sentence) => ({ ...sentence, edges: sentence.edges.sort((a, b) => order(a.record.id, b.record.id)) }))
      .sort((a, b) => (a.day ?? Infinity) - (b.day ?? Infinity) || order(a.edges[0]!.record.id, b.edges[0]!.record.id)),
  };
}

/** Plot emphasis for an action: story members and their relationships stay prominent. */
export function storyEmphasis<E>(
  story: TimelineStory<E>, kind: "node" | "edge" | "group" | "route", id: string,
): "member" | "quiet" {
  if (kind === "node") return story.members.has(id) ? "member" : "quiet";
  if (kind === "edge") return story.edges.has(id) ? "member" : "quiet";
  if (kind === "route" || kind === "group") {
    let ids: unknown;
    try { ids = JSON.parse(id); } catch { return "quiet"; }
    return Array.isArray(ids) && ids.length > 0 && (kind === "group"
      ? ids.some(node => story.members.has(String(node)))
      : ids.every(edge => story.edges.has(String(edge)))) ? "member" : "quiet";
  }
  return "quiet";
}

export interface StoryPanel<E extends GraphEdge> {
  readonly label: (id: string) => string;
  /** One selectable control per original edge; `text` is the visible target name. */
  readonly edgeControl: (edge: TimelineEdge<E>, text: string) => HTMLButtonElement;
  readonly edgeCitations: ((edge: E) => readonly ChartCitation[] | undefined) | undefined;
  readonly element: <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) =>
    HTMLElementTagNameMap[K];
}

/** Chronological story panel: one sentence per bundle, each relationship separately selectable. */
export function storySentences<E extends GraphEdge>(story: TimelineStory<E>, panel: StoryPanel<E>): Node[] {
  const { element, label, edgeControl, edgeCitations } = panel;
  const heading = element("h4", "gt-story-heading", "Selected story");
  const summary = element("p", "gt-story-summary",
    `${story.members.size} entries across ${story.lanes.size} ${story.lanes.size === 1 ? "lane" : "lanes"} \u00b7 ${
      story.edges.size} ${story.edges.size === 1 ? "relationship" : "relationships"}`);
  const items = element("ol", "gt-story");
  const list = new Intl.ListFormat("en", { type: "conjunction" });
  for (const { edges, source, phrase, day } of story.sentences) {
    const item = element("li", "gt-story-sentence");
    const dates = [...new Set(edges.map(({ placement }) => describePlacement(placement, describeExactDate)))].join("; ");
    const time = element("time", "gt-story-year", day === null ? "Undated" : formatCalendarDay(day, "year"));
    time.title = dates;
    if (day !== null) time.dateTime = formatCalendarDay(day, "day");
    const controls = edges.map((edge) => edgeControl(edge, label(edge.record.target)));
    item.append(time, `${label(source)} `, element("span", "gt-story-phrase", phrase), " ");
    let next = 0;
    for (const part of list.formatToParts(controls.map(() => "\u0000"))) {
      item.append(part.type === "element" ? controls[next++]! : part.value);
    }
    if (edgeCitations) appendCitations(item, edges.flatMap(({ record }) => edgeCitations(record) ?? []));
    items.append(item);
  }
  return [heading, summary, items];
}

export function nodeStory<N>(
  node: TimelineNode<N>, related: HTMLUListElement | undefined, reveal: HTMLButtonElement | undefined, text: StoryText,
  story: readonly Node[] = [],
): [HTMLParagraphElement, ...Node[]] {
  return [text("p", describePlacement(node.placement, describeExactDate)), ...story,
    ...(related ? [text("h4", story.length ? "Other relationships" : "Related entries"), related] : []),
    ...(reveal ? [reveal] : [])];
}

export function edgeStory<E extends GraphEdge>(
  edge: TimelineEdge<E>, source: string, target: string, type: string | undefined, endpoints: HTMLUListElement,
  reveal: HTMLButtonElement | undefined, text: StoryText, story: readonly Node[] = [],
): [HTMLParagraphElement, ...Node[]] {
  return [text("p", `${source} \u2192 ${target}`), ...(type ? [text("p", type)] : []),
    text("p", edge.record.id),
    ...(edge.placement.kind === "unplaced" ? [] : [text("p", describePlacement(edge.placement, describeExactDate))]),
    endpoints, reveal ?? text("p", "No plotted route: an endpoint is undated."), ...story];
}
