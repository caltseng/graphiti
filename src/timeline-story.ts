import type { GraphEdge } from "./index.js";
import type { TimelineEdge, TimelineNode } from "./timeline.js";
import { describePlacement } from "./timeline-annotations.js";

type StoryText = <K extends "p" | "h4">(tag: K, text: string) => HTMLElementTagNameMap[K];

export function nodeStory<N>(
  node: TimelineNode<N>, related: HTMLUListElement | undefined, reveal: HTMLButtonElement | undefined, text: StoryText,
): Node[] {
  return [text("p", describePlacement(node.placement)), ...(related ? [text("h4", "Related entries"), related] : []),
    ...(reveal ? [reveal] : [])];
}

export function edgeStory<E extends GraphEdge>(
  edge: TimelineEdge<E>, source: string, target: string, type: string | undefined, endpoints: HTMLUListElement,
  reveal: HTMLButtonElement | undefined, text: StoryText,
): Node[] {
  return [text("p", `${source} \u2192 ${target}`), ...(type ? [text("p", type)] : []),
    text("p", edge.record.id),
    ...(edge.placement.kind === "unplaced" ? [] : [text("p", describePlacement(edge.placement))]),
    endpoints, reveal ?? text("p", "No plotted route: an endpoint is undated.")];
}
