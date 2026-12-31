import { activeIn, button, el } from "./dom.js";
import { appendCitations, citedControl, matchingCitation, resolveCitations, type ChartCitation } from "./chart-citations.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { actionKey, parseActionKey } from "./timeline-action.js";
import { parseTimelineView, type Timeline, type TimelineEdge, type TimelineView } from "./timeline.js";
import { placementQualifier } from "./timeline-plot.js";
import { describeDate, describePlacement } from "./timeline-annotations.js";
import { edgeStory, nodeStory } from "./timeline-story.js";
import type { TimelinePresentationData } from "./timeline-presentation.js";

type Selection = NonNullable<TimelineView["selection"]>;
type CatalogueRow = { item: HTMLLIElement; control: HTMLButtonElement; citationKey: string | undefined };

export interface TimelineSelectionOptions<N, E extends GraphEdge> {
  readonly nodeLabel: (node: N) => string;
  /** Full recorded relationship title, used in details and contextual names. */
  readonly edgeLabel?: (edge: E) => string;
  /** Short relationship type. Defaults to the edge's kind. */
  readonly edgeTypeLabel?: (edge: E) => string | undefined;
  readonly nodeCitations?: (node: N) => readonly ChartCitation[] | undefined;
  readonly edgeCitations?: (edge: E) => readonly ChartCitation[] | undefined;
  readonly presentationData?: Pick<TimelinePresentationData<N, E>, "relationshipPhrase">;
  readonly onViewChange?: (view: TimelineView) => void;
}

export const sameSelection = (a: TimelineView["selection"], b: TimelineView["selection"]) =>
  a?.id === b?.id && a?.kind === b?.kind;

export const kindLabel = (kind: string) => kind.replace(/[-_](?=\w)/g, " ");
const meaningful = (text: string) => /^(?:links?|\d+(?: links?)?|[→↗])$/i.test(text) ? "" : text;

export function timelineButton(doc: Document, text: string, label = text) {
  const control = button(doc, text);
  control.setAttribute("aria-label", label);
  return control;
}

export function bindTimelineSelection<N extends GraphNode, E extends GraphEdge>(
  root: HTMLElement, model: Timeline<N, E>, options: TimelineSelectionOptions<N, E>, readView: () => TimelineView,
  presentation: {
    fallbackFocus: () => HTMLElement | undefined;
    findOrigin?: (key: string | undefined, origin: HTMLElement) => HTMLElement | undefined;
    detailsEnabled?: boolean;
    positionDetails?: () => void;
    pressInRoot?: boolean;
    revealLabel: string;
    revealDisabled?: () => boolean;
    describeUnplaced?: boolean;
    beforeDetails?: () => void;
    related?: (edge: E) => boolean;
    story?: () => readonly Node[];
    mergerWording?: (edge: TimelineEdge<E>, phrase: string) => { phrase: string; qualifier: string } | undefined;
    canRevealEdge: (edge: E) => boolean;
  },
) {
  const doc = root.ownerDocument;
  const inspector = el(doc, "div", "gt-inspector");
  inspector.hidden = true;
  const catalogue = el(doc, "details", "gt-catalogue");
  const summary = el(doc, "summary", "", "All entries and relationships");
  const catalogueBody = el(doc, "div", "gt-catalogue-body");
  catalogue.append(summary, catalogueBody);
  const entries = el(doc, "ul"), relationships = el(doc, "ul");
  catalogueBody.append(el(doc, "h3", "", "Entries"), entries, el(doc, "h3", "", "Relationships"), relationships);
  const entryRows = new Map<string, CatalogueRow>(), relationshipRows = new Map<string, CatalogueRow>();
  const indexNodes = (timeline: Timeline<N, E>) => new Map(timeline.nodes.map((node) => [node.record.id, node] as const));
  const indexEdges = (timeline: Timeline<N, E>) => new Map(timeline.edges.map((edge) => [edge.record.id, edge] as const));
  let nodes = indexNodes(model), edges = indexEdges(model);
  let origin: HTMLElement | undefined;

  const active = () => activeIn(root);
  const focusedKey = (scope: HTMLElement) => {
    const node = active();
    return node instanceof HTMLElement && scope.contains(node) ? node.dataset.gtAction : undefined;
  };
  const findButton = (scope: HTMLElement, key: string) =>
    [...scope.querySelectorAll<HTMLButtonElement>("button[data-gt-action]")]
      .find((control) => control.dataset.gtAction === key && control.tabIndex !== -1);
  const focusControl = (control: HTMLElement) => control.focus({ preventScroll: true });
  const selectionKey = () => {
    const { selection } = readView();
    return selection && actionKey(selection.kind, selection.id);
  };
  const action = (kind: Selection["kind"] | "group" | "route", id: string, name: string, text = name) => {
    const control = timelineButton(doc, text, name);
    control.dataset.gtAction = actionKey(kind, id);
    if (kind === "node" || kind === "edge") {
      control.setAttribute("aria-pressed", String(sameSelection({ kind, id }, readView().selection)));
    }
    return control;
  };
  const setPressed = (scope: HTMLElement) => {
    const key = selectionKey();
    for (const control of scope.querySelectorAll("button[aria-pressed][data-gt-action]")) {
      const pressed = String(control.getAttribute("data-gt-action") === key);
      if (control.getAttribute("aria-pressed") !== pressed) control.setAttribute("aria-pressed", pressed);
    }
  };
  const list = (controls: readonly HTMLButtonElement[]) => {
    const items = el(doc, "ul");
    for (const control of controls) {
      const item = el(doc, "li");
      const key = control.dataset.gtAction;
      const action = key ? parseActionKey(key) : undefined;
      const node = action?.kind === "node" ? nodes.get(action.id) : undefined;
      const edge = action?.kind === "edge" ? edges.get(action.id) : undefined;
      item.append(citedControl(control, node ? options.nodeCitations?.(node.record) :
        edge ? options.edgeCitations?.(edge.record) : undefined));
      items.append(item);
    }
    return items;
  };
  const labelOf = (id: string) => {
    const node = nodes.get(id);
    return node ? options.nodeLabel(node.record) : id;
  };
  const nodeName = (id: string, spoken = true) => {
    const node = nodes.get(id);
    return node ? `${options.nodeLabel(node.record)}. ${describePlacement(node.placement, describeDate, spoken)}` : id;
  };
  const edgeType = (edge: E) => meaningful(options.edgeTypeLabel?.(edge)?.trim() || kindLabel(edge.kind)) || "Relationship";
  const phrase = (edge: E) => meaningful(options.presentationData?.relationshipPhrase?.(edge)?.trim() ?? "");
  const edgeNarrative = (edge: E) => meaningful(options.edgeLabel?.(edge).trim() ?? "");
  const mergerWording = (edge: E, supplied = phrase(edge)) => {
    const entry = edges.get(edge.id);
    return entry && presentation.mergerWording?.(entry, supplied);
  };
  const edgeTitle = (edge: E) => {
    const supplied = phrase(edge);
    const merger = mergerWording(edge, supplied);
    if (supplied && !merger) return supplied;
    const title = edgeNarrative(edge);
    return merger ? title || `${merger.qualifier}${merger.phrase}` : title || edgeType(edge);
  };
  const edgeName = (edge: E) => {
    const supplied = phrase(edge);
    const merger = mergerWording(edge, supplied);
    const narrative = merger && !supplied ? edgeNarrative(edge) : "";
    if (merger && !narrative) return `${merger.qualifier}${labelOf(edge.source)} ${merger.phrase} ${labelOf(edge.target)}`;
    if (supplied) return `${labelOf(edge.source)} ${supplied} ${labelOf(edge.target)}`;
    const title = narrative || edgeTitle(edge);
    const type = edgeType(edge);
    return `${labelOf(edge.source)} \u2192 ${labelOf(edge.target)} (${options.edgeTypeLabel && type !== title
      ? `${type}: ${title}` : title})`;
  };
  const edgeControlName = (edge: E, spoken = true) => {
    const entry = edges.get(edge.id);
    const name = edgeName(edge);
    return entry ? `${name} \u00b7 ${describePlacement(entry.placement, describeDate, spoken)}` : name;
  };
  const edgeButton = (edge: E) => action("edge", edge.id, edgeControlName(edge), edgeControlName(edge, false));
  const incident = (id: string) => model.edges.filter(({ record }) => record.source === id || record.target === id);

  const closeDetails = (returnFocus: boolean) => {
    if (inspector.hasAttribute("popover") && inspector.matches(":popover-open")) inspector.hidePopover();
    inspector.replaceChildren();
    inspector.hidden = true;
    delete inspector.dataset.eventDetail;
    if (returnFocus) {
      const key = origin?.dataset.gtAction;
      const target = origin?.isConnected && origin.getClientRects().length ? origin :
        (origin && presentation.findOrigin?.(key, origin)) ??
        (key && catalogue.open ? findButton(catalogueBody, key) : undefined);
      focusControl(target ?? presentation.fallbackFocus() ?? summary);
    }
    origin = undefined;
  };
  const openDetails = (title: string, body: Node[], focus: boolean) => {
    const previous = active();
    const citation = inspector.contains(previous) ? previous?.closest<HTMLAnchorElement>(".graphiti-citations a") : undefined;
    delete inspector.dataset.eventDetail;
    const heading = el(doc, "h3", "", title);
    heading.tabIndex = -1;
    const close = timelineButton(doc, "Close details");
    close.dataset.gtControl = "close";
    inspector.replaceChildren(heading, ...(presentation.positionDetails ? [close, ...body] : [...body, close]));
    inspector.hidden = false;
    presentation.positionDetails?.();
    if (focus || citation) focusControl((citation && matchingCitation(inspector, citation)) || heading);
  };
  const revealButton = () => {
    const control = timelineButton(doc, presentation.revealLabel);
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
    if (presentation.detailsEnabled === false) return;
    const story = presentation.story?.() ?? [];
    const text = <K extends "p" | "h4">(tag: K, content: string) => el(doc, tag, "", content);
    if (selection.kind === "node") {
      const node = nodes.get(selection.id);
      if (!node) return;
      const links = incident(selection.id).map(({ record }) => record)
        .filter((edge) => presentation.related?.(edge) ?? true);
      const body = nodeStory(node, links.length ? list(links.map(edgeButton)) : undefined,
        node.bounds ? revealButton() : undefined, text, story);
      appendCitations(body[0], options.nodeCitations?.(node.record));
      if (presentation.describeUnplaced) {
        const qualifier = placementQualifier(node.placement);
        if (qualifier) body.splice(1, 0, el(doc, "p", "gt-qualifier", qualifier));
        if (!node.bounds) body.push(text("p", "Not plotted: no date supplied."));
      }
      openDetails(options.nodeLabel(node.record), body, focus);
    } else {
      const edge = edges.get(selection.id);
      if (!edge) return;
      const { record } = edge;
      const title = edgeTitle(record), type = edgeType(record);
      const body = edgeStory(edge, labelOf(record.source), labelOf(record.target),
        type === title ? undefined : type, list([record.source, record.target].map((id) => action("node", id, labelOf(id)))),
        presentation.canRevealEdge(record) ? revealButton() : undefined, text, story);
      appendCitations(body[0], options.edgeCitations?.(record));
      openDetails(`Relationship: ${title}`, body, focus);
    }
  };
  function syncRows<R extends { id: string }>(parent: HTMLUListElement, rows: Map<string, CatalogueRow>,
    kind: Selection["kind"], records: readonly R[], hasRecord: (id: string) => boolean, nameOf: (record: R, spoken: boolean) => string,
    citationsOf?: (record: R) => readonly ChartCitation[] | undefined) {
    for (const [id, row] of rows) {
      if (hasRecord(id)) continue;
      row.item.remove();
      rows.delete(id);
    }
    let cursor = parent.firstElementChild;
    for (const record of records) {
      const { id } = record;
      const name = nameOf(record, true);
      const text = nameOf(record, false);
      const citations = citationsOf?.(record);
      const resolved = citations?.length ? resolveCitations(citations) : undefined;
      const citationKey = resolved && JSON.stringify(resolved);
      const existing = rows.get(id);
      const row = existing ?? { item: el(doc, "li"), control: action(kind, id, name, text), citationKey };
      if (row.control.getAttribute("aria-label") !== name || row.control.textContent !== text) {
        row.control.setAttribute("aria-label", name);
        row.control.textContent = text;
      }
      if (!existing || row.citationKey !== citationKey) {
        row.item.replaceChildren(citedControl(row.control, resolved));
        row.citationKey = citationKey;
        rows.set(id, row);
      }
      if (row.item === cursor) cursor = row.item.nextElementSibling;
      else parent.insertBefore(row.item, cursor);
    }
  }
  const refreshCatalogue = () => {
    const previous = active();
    const citation = catalogueBody.contains(previous) ? previous?.closest<HTMLAnchorElement>(".graphiti-citations a") : undefined;
    const key = citation?.closest("li")?.querySelector<HTMLButtonElement>("button")?.dataset.gtAction ?? focusedKey(catalogueBody);
    syncRows(entries, entryRows, "node", model.nodes.map(({ record }) => record),
      (id) => nodes.has(id), ({ id }, spoken) => nodeName(id, spoken), options.nodeCitations);
    syncRows(relationships, relationshipRows, "edge", model.graph.edges, (id) => edges.has(id), edgeControlName,
      options.edgeCitations);
    if (key && active() !== previous) {
      const control = findButton(catalogueBody, key);
      focusControl((citation && matchingCitation(control?.closest("li"), citation)) || control || summary);
    }
  };
  const getView = () => parseTimelineView(readView());
  return {
    inspector, catalogue, summary, active, focusedKey, findButton, focusControl, action, list,
    labelOf, nodeName, node: (id: string) => nodes.get(id), edgeType, phrase, mergerWording,
    edgeNarrative, edgeTitle, edgeName, edgeButton, incident, setPressed,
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
