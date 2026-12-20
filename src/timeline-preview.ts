import { button, el } from "./dom.js";
import { appendCitations, matchingCitation } from "./chart-citations.js";
import { motionEasing, motionTiming, type MotionController } from "./motion.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { describeExactDate, spokenPlacement, describePlacement } from "./timeline-annotations.js";
import { groupRange } from "./timeline-groups.js";
import { clusterSpan } from "./timeline-anchored.js";
import type { TimeDomain, TimelineEdge, TimelineNode, TimelineEntry } from "./timeline.js";
import type { TimelineSelectionOptions } from "./timeline-selection.js";

export interface PreviewGroup<N> {
  readonly id: string;
  readonly title: string;
  readonly bounds: TimeDomain;
  readonly members: Extract<TimelineEntry<N>, { kind: "group" }>["members"];
}

export type TimelinePreview<N, E> =
  | { readonly kind: "group"; readonly group: PreviewGroup<N> }
  | { readonly kind: "lifespan"; readonly title: string; readonly member: TimelineNode<N>;
      readonly edges: readonly TimelineEdge<E>[] }
  | { readonly kind: "route" | "node"; readonly title: string; readonly type?: string;
      readonly edges: readonly TimelineEdge<E>[] };

export function bindTimelinePreview<N extends GraphNode, E extends GraphEdge>(
  root: HTMLElement,
  scopes: readonly HTMLElement[],
  signal: AbortSignal,
  motion: MotionController,
  options: {
    readonly active: () => Element | null;
    readonly resolve: (key: string, target: HTMLButtonElement) => TimelinePreview<N, E> | undefined;
    readonly onPreviewChange: (key?: string) => void;
    readonly memberButton: (member: TimelineNode<N>) => HTMLButtonElement;
    readonly edgeButton: (edge: E) => HTMLButtonElement;
    readonly nodeLabel: (id: string) => string;
    readonly citations: Pick<TimelineSelectionOptions<N, E>, "nodeCitations" | "edgeCitations">;
    readonly useNaturalTabOrder: (trigger: HTMLButtonElement) => boolean;
    readonly previewOnHover: (trigger: HTMLButtonElement) => boolean;
    readonly endpointButton: (id: string) => HTMLButtonElement;
    readonly edgePhrase: (edge: E) => string;
    readonly openGroup?: (trigger: HTMLButtonElement) => void;
    readonly zoomTo: (bounds: TimeDomain) => void;
    readonly positionSelection: (card: HTMLElement, trigger: HTMLElement) => void;
    readonly onSelectionDismiss: () => void;
  },
) {
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  const element = doc.createElement("div");
  element.className = "gt-preview";
  element.hidden = true;
  element.setAttribute("role", "region");
  let trigger: HTMLButtonElement | undefined;
  let hovering = false;
  let selected = false;
  let panState: "idle" | "dragging" | "released" = "idle";
  let leaveTimer: number | undefined;
  const cancelLeave = () => {
    win.clearTimeout(leaveTimer);
    leaveTimer = undefined;
  };
  let suppressed: HTMLButtonElement | undefined;
  let endpointsOpen = false;
  let repainting = false;
  let opening: Animation | undefined;
  motion.observe("feedback", () => opening?.cancel());
  let swipe: { id: number; x: number; y: number } | undefined;
  // Layout and scrolling under a resting cursor deliver pointerover without the pointer moving.
  let pointer: { x: number; y: number } | undefined;
  let swept: HTMLButtonElement | undefined;
  const dismiss = (restore = false) => {
    const origin = trigger;
    if (!origin) return;
    const dismissedSelection = selected && !repainting;
    cancelLeave();
    hovering = false;
    selected = false;
    // Removing a focused control can synchronously re-enter dismiss via focusout.
    trigger = undefined;
    options.onPreviewChange();
    opening?.cancel();
    opening = undefined;
    origin.setAttribute("aria-expanded", "false");
    if (element.hasAttribute("popover")) {
      if (element.matches(":popover-open")) element.hidePopover();
      element.removeAttribute("popover");
    }
    element.hidden = true;
    element.replaceChildren();
    endpointsOpen = false;
    if (dismissedSelection) options.onSelectionDismiss();
    if (restore && origin.isConnected) {
      suppressed = origin;
      origin.focus({ preventScroll: true });
    }
  };
  const previewButton = (label: string, key: string, onClick: () => void) => {
    const control = button(doc, label, onClick);
    control.dataset.gtPreviewKey = key;
    return control;
  };
  const position = () => {
    if (!trigger) return;
    if (selected || win.innerWidth < 600) {
      options.positionSelection(element, trigger);
      return;
    }
    const box = trigger.getBoundingClientRect(), frame = root.getBoundingClientRect();
    const height = element.offsetHeight;
    const below = win.innerHeight - box.bottom;
    const above = box.top;
    const y = below >= height || below >= above ? box.bottom : box.top - height;
    element.style.left = `${Math.max(0, Math.min(root.clientWidth - element.offsetWidth, box.left - frame.left - root.clientLeft))}px`;
    element.style.top = `${Math.max(0, Math.min(win.innerHeight - height, y)) - frame.top - root.clientTop}px`;
  };
  const show = (target: HTMLButtonElement, showEndpoints = false, hover = false, selection = false) => {
    if (target === trigger && (!selection || selected)) {
      cancelLeave();
      if (!hover) hovering = false;
      return;
    }
    dismiss();
    const key = target.dataset.gtAction;
    const data = key && options.resolve(key, target);
    if (!data) return;
    const group = data.kind === "group" ? data.group : undefined;
    const lifespan = data.kind === "lifespan" ? data.member : undefined;
    const edges = data.kind === "group" ? [] : data.edges;
    const dates = [...new Set(edges.map(({ placement }) => describePlacement(placement)))];
    const edgeRows = edges.map(({ record, placement }) => ({
      name: `${options.nodeLabel(record.source)} \u2192 ${options.nodeLabel(record.target)}`,
      detail: `${options.edgePhrase(record)} \u00b7 ${describePlacement(placement)}`,
      label: "Select", control: options.edgeButton(record), citations: options.citations.edgeCitations?.(record),
    }));
    const rows = data.kind === "group" ? data.group.members.map((member) => ({
      name: options.nodeLabel(member.record.id), detail: describePlacement(member.placement),
      label: "Show", control: options.memberButton(member), citations: options.citations.nodeCitations?.(member.record),
    })) : data.kind === "lifespan" ? [{
      name: data.title, detail: describePlacement(data.member.placement),
      label: "Open details", control: options.memberButton(data.member),
      citations: options.citations.nodeCitations?.(data.member.record),
    }, ...edgeRows] : edgeRows;
    if (!rows.length) return;
    trigger = target;
    options.onPreviewChange(key);
    hovering = hover;
    selected = selection;
    element.classList.toggle("gt-selection-card", selected);
    if (!selected) {
      element.style.maxHeight = "";
      element.style.removeProperty("--gt-sheet-bottom");
    }
    suppressed = undefined;
    target.setAttribute("aria-expanded", "true");
    if (options.useNaturalTabOrder(target)) target.setAttribute("aria-keyshortcuts", selection ? "F2 ArrowDown" : "ArrowDown");
    const title = data.kind === "group" ? data.group.title : data.title;
    element.setAttribute("aria-label", `Timeline preview: ${title}`);
    const header = doc.createElement("header");
    const summary = group ? `${rows.length} members · ${clusterSpan(group.members, "years")}` : lifespan ? "" :
      `${rows.length} ${rows.length === 1 ? "relationship" : "relationships"} \u00b7 ${dates.length === 1 ? dates[0] : "Multiple dates"}${
        (data.kind === "node" || data.kind === "route") && data.type ? ` \u00b7 ${data.type}` : ""}`;
    const close = previewButton("Close", "close", () => dismiss(true));
    close.setAttribute("aria-label", "Close preview");
    header.append(el(doc, "strong", "", title));
    if (summary) header.append(el(doc, "small", "", summary));
    const list = doc.createElement("ul");
    const copiedRows: string[] = [];
    for (const [index, { control, name, detail, label, citations }] of rows.entries()) {
      const item = doc.createElement("li");
      const description = doc.createElement("span");
      const line = el(doc, "small", "", detail);
      appendCitations(line, citations);
      const edge = edges[index - Number(Boolean(lifespan))];
      if (edge) {
        const links = Array.from(line.querySelectorAll("a"));
        const markers = links.map((link) => link.textContent).join("");
        const references = links.map((link) => `${link.textContent} ${link.title} (${link.href})`).join("; ");
        const exact = `${options.edgePhrase(edge.record)} \u00b7 ${describePlacement(edge.placement, describeExactDate)}`;
        copiedRows.push(`${name} \u00b7 ${exact}${links.length ? ` ${markers} \u2014 ${references}` : ""}`);
      }
      if (!lifespan || edge) description.append(el(doc, "b", "", name));
      description.append(line);
      control.textContent = label;
      const spoken = edge ? `${name}, ${options.edgePhrase(edge.record)} · ${spokenPlacement(edge.placement)}`
        : `${name}. ${spokenPlacement(lifespan?.placement ?? group!.members[index]!.placement)}`;
      control.setAttribute("aria-label", `${label}: ${spoken}`);
      item.append(description, control);
      list.append(item);
    }
    const footer = doc.createElement("footer");
    const status = el(doc, "span");
    status.setAttribute("role", "status");
    const endpoints = doc.createElement("div");
    endpoints.className = "gt-preview-endpoints";
    endpoints.hidden = true;
    if (group) {
      const { openGroup } = options;
      if (openGroup) footer.append(previewButton("Open group in place", "open", () => openGroup(target)));
      footer.append(
        previewButton(`Zoom to ${groupRange(group.bounds)}`, "zoom", () => {
          dismiss(true);
          options.zoomTo(group.bounds);
        }),
      );
    } else if (edges.length) {
      const ids = new Set(edges.flatMap(({ record }) => [record.source, record.target]));
      endpoints.append(el(doc, "strong", "", "Endpoints"), ...[...ids].map(options.endpointButton));
      const toggle = previewButton("Show all endpoints", "endpoints", () => {
        setEndpoints(!endpointsOpen);
        position();
      });
      const setEndpoints = (open: boolean) => {
        endpointsOpen = open;
        endpoints.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
        toggle.textContent = open ? "Hide endpoints" : "Show all endpoints";
      };
      setEndpoints(showEndpoints);
      footer.append(toggle, previewButton("Copy as text", "copy", () => {
        const content = copiedRows.join("\n");
        const clipboard = win.navigator.clipboard;
        if (!clipboard) {
          status.textContent = "Clipboard unavailable.";
          return;
        }
        void clipboard.writeText(content).then(
          () => { status.textContent = "Relationships copied."; },
          () => { status.textContent = "Could not copy relationships."; },
        );
      }));
    }
    footer.append(status, el(doc, "small", "", "Esc closes \u00b7 Arrow keys move \u00b7 Enter selects"));
    close.className = "gt-preview-close";
    element.replaceChildren(header, list, footer, endpoints, close);
    element.hidden = false;
    if (selected && element.isConnected && typeof element.showPopover === "function") {
      element.setAttribute("popover", "manual");
      element.showPopover();
    }
    position();
    if (!repainting && motion.enabled("feedback")) {
      const reduced = motion.level() === "reduced";
      opening = element.animate([{ opacity: 0 }, { opacity: 1 }],
        { duration: reduced ? motionTiming.reduced : motionTiming.feedback,
          easing: reduced ? motionEasing.reduced : motionEasing.move });
    }
  };
  const rowButtons = () => Array.from(element.querySelectorAll<HTMLButtonElement>("li button"));
  const onKey = (event: KeyboardEvent) => {
    const current = options.active();
    if (!trigger || (current !== trigger && !element.contains(current))) return false;
    const naturalTab = options.useNaturalTabOrder(trigger);
    if (event.key === "Escape") dismiss(true);
    else if (!naturalTab && current === trigger && event.key === "Tab" && !event.shiftKey) {
      element.querySelector<HTMLElement>("li :is(a[href], button)")?.focus();
    } else if (element.contains(current) && event.key === "Tab" && event.shiftKey &&
        current === element.querySelector("li :is(a[href], button)")) {
      trigger.focus({ preventScroll: true });
    } else if (event.key === "ArrowDown" || (event.key === "ArrowUp" && (!naturalTab || current !== trigger))) {
      const rows = rowButtons();
      const index = rows.findIndex((row) => row === current);
      rows[index < 0 ? (event.key === "ArrowDown" ? 0 : rows.length - 1) :
        (index + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length]?.focus();
    } else return false;
    event.preventDefault();
    return true;
  };
  const snapshot = () => {
    const current = options.active();
    const focused = current instanceof HTMLElement && element.contains(current);
    const citation = focused && current instanceof win.HTMLAnchorElement ? current : undefined;
    const action = citation?.closest("li")?.querySelector<HTMLButtonElement>("button")?.dataset.gtAction ??
      (focused ? current.dataset.gtAction : undefined);
    return { key: hovering && leaveTimer !== undefined ? undefined : trigger?.dataset.gtAction,
      focused, hovering, selected, action, citation,
      control: focused ? current.dataset.gtPreviewKey : undefined, endpointsOpen,
      dismissedKey: suppressed?.dataset.gtAction };
  };
  const suppress = (target: HTMLButtonElement) => {
    suppressed = target;
    target.setAttribute("aria-expanded", "false");
  };
  const restore = (target: HTMLButtonElement, state: ReturnType<typeof snapshot>) => {
    if (state.hovering && panState !== "idle") return;
    show(target, state.endpointsOpen, state.hovering, state.selected);
    if (state.focused) {
      const replacement = Array.from(element.querySelectorAll<HTMLButtonElement>("button")).find((control) =>
        state.action ? control.dataset.gtAction === state.action :
          state.control !== undefined && control.dataset.gtPreviewKey === state.control);
      const citation = state.citation && matchingCitation(replacement?.closest("li"), state.citation);
      (citation || replacement || target).focus({ preventScroll: true });
    }
  };
  for (const scope of scopes) {
    for (const event of ["pointerover", "pointermove", "focusin"]) scope.addEventListener(event, (e) => {
      if (e instanceof PointerEvent) {
        if (panState === "dragging" || e.pointerType === "touch") return;
        // Capture release and layout can synthesize pointerover under a stationary cursor.
        if (e.type === "pointermove") {
          if (panState === "released") panState = "idle";
          else if (!(swept && e.target instanceof Node && swept.contains(e.target))) return;
        } else if (panState === "released") return;
      } else if (repainting && panState !== "idle") return;
      const target = e.target instanceof Element && e.target.closest<HTMLButtonElement>("button[data-gt-action]");
      if (!target || target.tabIndex === -1 && !target.classList.contains("gt-lifespan-name") ||
          target === suppressed || element.contains(options.active())) return;
      if (e instanceof PointerEvent) {
        if (selected || !options.previewOnHover(target)) return;
        // Relayout under a resting cursor must not replace a focused or explicitly dismissed preview.
        const focused = trigger ?? suppressed;
        if (pointer?.x === e.clientX && pointer.y === e.clientY && focused && options.active() === focused) {
          swept = target;
          return;
        }
        swept = undefined;
        show(target, false, true);
      } else if (target.matches(":focus-visible") || (panState === "idle" && target !== trigger)) {
        // A second press without movement must not turn mouse focus into a pinned preview.
        show(target);
      }
    }, { signal });
    scope.addEventListener("focusout", (event) => {
      if (event.target === suppressed) suppressed = undefined;
    }, { signal });
    scope.addEventListener("pointerout", (event) => {
      const { target, relatedTarget } = event;
      if (target instanceof Node && suppressed?.contains(target) &&
          !(relatedTarget instanceof Node && suppressed.contains(relatedTarget))) suppressed = undefined;
    }, { signal });
  }
  element.addEventListener("focusin", () => { hovering = false; }, { signal });
  // Bubbling to the document runs after the scope listeners compare against the previous position.
  for (const event of ["pointerover", "pointermove", "pointerdown", "pointerup"] as const) {
    doc.addEventListener(event, ({ clientX: x, clientY: y }) => { pointer = { x, y }; }, { signal });
  }
  element.addEventListener("pointerenter", cancelLeave, { signal });
  root.addEventListener("pointerout", ({ target, relatedTarget }) => {
    if (!hovering || !trigger || !(target instanceof Node) ||
        !(trigger.contains(target) || element.contains(target))) return;
    if (relatedTarget instanceof Node && (trigger.contains(relatedTarget) || element.contains(relatedTarget))) return;
    // Allow the pointer to cross the gap to the interactive preview.
    cancelLeave();
    leaveTimer = win.setTimeout(() => { if (hovering) dismiss(); }, 160);
  }, { signal });
  signal.addEventListener("abort", cancelLeave, { once: true });
  root.addEventListener("pointerleave", () => {
    suppressed = undefined;
    if (!element.contains(options.active()) && options.active() !== trigger) dismiss();
  }, { signal });
  root.addEventListener("focusout", (e) => {
    if (!(e.relatedTarget instanceof Node) || !element.contains(e.relatedTarget) && e.relatedTarget !== trigger) dismiss();
  }, { signal });
  const insidePointers = new WeakSet<Event>();
  root.addEventListener("pointerdown", (event) => {
    const path = event.composedPath();
    if (path.includes(element) || (trigger && path.includes(trigger))) insidePointers.add(event);
  }, { signal, capture: true });
  doc.addEventListener("pointerdown", (event) => {
    if (trigger && !insidePointers.has(event) && event.target instanceof Node &&
        !element.contains(event.target) && !trigger.contains(event.target)) dismiss();
  }, { signal });
  doc.addEventListener("keydown", (event) => {
    if (trigger && !event.defaultPrevented && event.key === "Escape" && !root.contains(options.active())) {
      dismiss(true);
      event.preventDefault();
    }
  }, { signal });
  element.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" || !(event.target instanceof HTMLElement) || !event.target.matches("header")) return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.target.setPointerCapture(event.pointerId);
  }, { signal });
  element.addEventListener("pointerup", (event) => {
    if (swipe?.id === event.pointerId && event.clientY - swipe.y > 55 &&
        event.clientY - swipe.y > Math.abs(event.clientX - swipe.x)) dismiss(true);
    swipe = undefined;
  }, { signal });
  element.addEventListener("pointercancel", () => { swipe = undefined; }, { signal });
  win.addEventListener("scroll", position, { signal, capture: true, passive: true });
  return { element, show, dismiss, snapshot, restore, suppress, onKey,
    setPanning(active: boolean) {
      panState = active ? "dragging" : "released";
      if (active && hovering) dismiss();
    },
    beginPaint() { repainting = true; dismiss(); },
    endPaint() { repainting = false; },
    get trigger() { return trigger; },
    get selectedTrigger() { return selected ? trigger : undefined; } };
}
