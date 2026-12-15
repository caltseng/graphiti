import type { GraphEdge, GraphNode } from "./index.js";
import { parseTimelineView, type Timeline, type TimelineView } from "./timeline.js";
import { describePlacement, placementQualifier } from "./timeline-plot.js";
import { edgeStory, nodeStory } from "./timeline-story.js";
import type { TimelinePresentationData } from "./timeline-presentation.js";

type Selection = NonNullable<TimelineView["selection"]>;

export interface TimelineSelectionOptions<N, E extends GraphEdge> {
  readonly nodeLabel: (node: N) => string;
  /** Full recorded relationship title, used in details and contextual names. */
  readonly edgeLabel?: (edge: E) => string;
  /** Short relationship type. Defaults to the edge's kind. */
  readonly edgeTypeLabel?: (edge: E) => string | undefined;
  readonly presentationData?: Pick<TimelinePresentationData<N, E>, "relationshipPhrase">;
  readonly onViewChange?: (view: TimelineView) => void;
}

export const sameSelection = (a: TimelineView["selection"], b: TimelineView["selection"]) =>
  a?.id === b?.id && a?.kind === b?.kind;

export const kindLabel = (kind: string) => kind.replace(/[-_](?=\w)/g, " ");
const meaningful = (text: string) => /^(?:links?|\d+(?: links?)?|[→↗])$/i.test(text) ? "" : text;
const actionKey = (kind: string, id: string) => JSON.stringify([kind, id]);

export function timelineElements(doc: Document) {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const button = (text: string, label = text) => {
    const node = el("button", "", text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    return node;
  };
  return { el, button };
}

export function bindTimelineSelection<N extends GraphNode, E extends GraphEdge>(
  root: HTMLElement, model: Timeline<N, E>, options: TimelineSelectionOptions<N, E>, readView: () => TimelineView,
  presentation: {
    fallbackFocus: () => HTMLElement | undefined;
    findOrigin?: (key: string) => HTMLElement | undefined;
    scrollFocus?: boolean;
    pressInRoot?: boolean;
    revealLabel: string;
    revealDisabled?: () => boolean;
    describeUnplaced?: boolean;
    beforeDetails?: () => void;
    related?: (edge: E) => boolean;
    story?: () => readonly Node[];
    canRevealEdge: (edge: E) => boolean;
  },
) {
  const doc = root.ownerDocument;
  const { el, button } = timelineElements(doc);
  const inspector = el("div", "gt-inspector");
  inspector.hidden = true;
  const catalogue = el("details", "gt-catalogue");
  const summary = el("summary", "", "All entries and relationships");
  const catalogueBody = el("div", "gt-catalogue-body");
  catalogue.append(summary, catalogueBody);
  const indexNodes = (timeline: Timeline<N, E>) => new Map(timeline.nodes.map((node) => [node.record.id, node] as const));
  const indexEdges = (timeline: Timeline<N, E>) => new Map(timeline.edges.map((edge) => [edge.record.id, edge] as const));
  let nodes = indexNodes(model), edges = indexEdges(model);
  let origin: HTMLElement | undefined;

  const active = () => {
    const tree = root.getRootNode();
    return tree instanceof ShadowRoot ? tree.activeElement : doc.activeElement;
  };
  const focusedKey = (scope: HTMLElement) => {
    const node = active();
    return node instanceof HTMLElement && scope.contains(node) ? node.dataset.gtAction : undefined;
  };
  const findButton = (scope: HTMLElement, key: string) =>
    [...scope.querySelectorAll<HTMLButtonElement>("button[data-gt-action]")]
      .find((control) => control.dataset.gtAction === key && control.tabIndex !== -1);
  const focusControl = (control: HTMLElement) => {
    control.focus({ preventScroll: true });
    if (presentation.scrollFocus) control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  };
  const selectionKey = () => {
    const { selection } = readView();
    return selection && actionKey(selection.kind, selection.id);
  };
  const action = (kind: Selection["kind"] | "group" | "route", id: string, name: string, text = name) => {
    const control = button(text, name);
    control.dataset.gtAction = actionKey(kind, id);
    if (kind === "node" || kind === "edge") {
      control.setAttribute("aria-pressed", String(sameSelection({ kind, id }, readView().selection)));
    }
    return control;
  };
  const setPressed = (scope: HTMLElement) => {
    const key = selectionKey();
    for (const control of scope.querySelectorAll("button[aria-pressed][data-gt-action]")) {
      control.setAttribute("aria-pressed", String(control.getAttribute("data-gt-action") === key));
    }
  };
  const list = (controls: readonly HTMLElement[]) => {
    const items = el("ul");
    for (const control of controls) {
      const item = el("li");
      item.append(control);
      items.append(item);
    }
    return items;
  };
  const labelOf = (id: string) => {
    const node = nodes.get(id);
    return node ? options.nodeLabel(node.record) : id;
  };
  const nodeName = (id: string) => {
    const node = nodes.get(id);
    return node ? `${options.nodeLabel(node.record)}. ${describePlacement(node.placement)}` : id;
  };
  const edgeType = (edge: E) => meaningful(options.edgeTypeLabel?.(edge)?.trim() || kindLabel(edge.kind)) || "Relationship";
  const phrase = (edge: E) => meaningful(options.presentationData?.relationshipPhrase?.(edge)?.trim() ?? "");
  const edgeTitle = (edge: E) => phrase(edge) || meaningful(options.edgeLabel?.(edge).trim() ?? "") || edgeType(edge);
  const edgeName = (edge: E) => {
    const supplied = phrase(edge);
    if (supplied) return `${labelOf(edge.source)} ${supplied} ${labelOf(edge.target)}`;
    const title = edgeTitle(edge);
    const type = edgeType(edge);
    return `${labelOf(edge.source)} \u2192 ${labelOf(edge.target)} (${options.edgeTypeLabel && type !== title
      ? `${type}: ${title}` : title})`;
  };
  const edgeButton = (edge: E) => {
    const entry = edges.get(edge.id);
    const name = edgeName(edge);
    return action("edge", edge.id, entry ? `${name} \u00b7 ${describePlacement(entry.placement)}` : name);
  };
  const incident = (id: string) => model.edges.filter(({ record }) => record.source === id || record.target === id);

  const closeDetails = (returnFocus: boolean) => {
    inspector.replaceChildren();
    inspector.hidden = true;
    delete inspector.dataset.eventDetail;
    if (returnFocus) {
      const key = origin?.dataset.gtAction;
      const target = origin?.isConnected && origin.getClientRects().length ? origin : key
        ? presentation.findOrigin?.(key) ?? (catalogue.open ? findButton(catalogueBody, key) : undefined) : undefined;
      focusControl(target ?? presentation.fallbackFocus() ?? summary);
    }
    origin = undefined;
  };
  const openDetails = (title: string, body: Node[], focus: boolean) => {
    delete inspector.dataset.eventDetail;
    const heading = el("h3", "", title);
    heading.tabIndex = -1;
    const close = button("Close details");
    close.dataset.gtControl = "close";
    inspector.replaceChildren(heading, ...body, close);
    inspector.hidden = false;
    if (focus) focusControl(heading);
  };
  const revealButton = () => {
    const control = button(presentation.revealLabel);
    control.dataset.gtControl = "reveal";
    control.disabled = presentation.revealDisabled?.() ?? false;
    return control;
  };
  const showSelection = (focus: boolean) => {
    presentation.beforeDetails?.();
    setPressed(presentation.pressInRoot ? root : catalogue);
    const { selection } = readView();
    if (!selection) {
      closeDetails(focus);
      return;
    }
    const story = presentation.story?.() ?? [];
    const text = <K extends "p" | "h4">(tag: K, content: string) => el(tag, "", content);
    if (selection.kind === "node") {
      const node = nodes.get(selection.id);
      if (!node) return;
      const links = incident(selection.id).map(({ record }) => record)
        .filter((edge) => presentation.related?.(edge) ?? true);
      const body = nodeStory(node, links.length ? list(links.map(edgeButton)) : undefined,
        node.bounds ? revealButton() : undefined, text, story);
      if (presentation.describeUnplaced) {
        const qualifier = placementQualifier(node.placement);
        if (qualifier) body.splice(1, 0, el("p", "gt-qualifier", qualifier));
        if (!node.bounds) body.push(text("p", "Not plotted: no date supplied."));
      }
      openDetails(options.nodeLabel(node.record), body, focus);
    } else {
      const edge = edges.get(selection.id);
      if (!edge) return;
      const { record } = edge;
      const title = edgeTitle(record), type = edgeType(record);
      openDetails(`Relationship: ${title}`, edgeStory(edge, labelOf(record.source), labelOf(record.target),
        type === title ? undefined : type, list([record.source, record.target].map((id) => action("node", id, labelOf(id)))),
        presentation.canRevealEdge(record) ? revealButton() : undefined, text, story), focus);
    }
  };
  const refreshCatalogue = () => {
    const key = focusedKey(catalogueBody);
    catalogueBody.replaceChildren(
      el("h3", "", "Entries"), list(model.nodes.map(({ record }) => action("node", record.id, nodeName(record.id)))),
      el("h3", "", "Relationships"), list(model.graph.edges.map(edgeButton)),
    );
    if (key) focusControl(findButton(catalogueBody, key) ?? summary);
  };
  const getView = () => parseTimelineView(readView());
  return {
    inspector, catalogue, summary, active, focusedKey, findButton, focusControl, action, list,
    labelOf, nodeName, node: (id: string) => nodes.get(id), edgeType, phrase, edgeTitle, edgeName, edgeButton, incident,
    closeDetails, openDetails, showSelection, refreshCatalogue, getView,
    notify: () => options.onViewChange?.(getView()),
    setOrigin: (control: HTMLElement | undefined) => { origin = control; },
    focusCatalogue() {
      const key = selectionKey();
      focusControl((key && findButton(catalogueBody, key)) || summary);
    },
    replaceModel(replacement: Timeline<N, E>) {
      model = replacement;
      nodes = indexNodes(model);
      edges = indexEdges(model);
    },
  };
}
