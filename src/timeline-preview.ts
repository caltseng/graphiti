import type { GraphEdge } from "./index.js";
import type { TimeDomain, TimelineEdge, TimelineNode } from "./timeline.js";

export interface PreviewGroup<N> {
  readonly id: string;
  readonly title: string;
  readonly bounds: TimeDomain;
  readonly members: readonly TimelineNode<N>[];
}

export type TimelinePreview<N, E> =
  | { readonly kind: "group"; readonly group: PreviewGroup<N> }
  | { readonly kind: "route"; readonly edges: readonly TimelineEdge<E>[]; readonly type: string; readonly title: string }
  | { readonly kind: "node"; readonly edges: readonly TimelineEdge<E>[] };

export function bindTimelinePreview<N, E extends GraphEdge>(
  root: HTMLElement,
  scopes: readonly HTMLElement[],
  signal: AbortSignal,
  options: {
    readonly active: () => Element | null;
    readonly resolve: (key: string) => TimelinePreview<N, E> | undefined;
    readonly memberButton: (member: TimelineNode<N>) => HTMLButtonElement;
    readonly edgeButton: (edge: E) => HTMLButtonElement;
    readonly nodeLabel: (id: string) => string;
    readonly zoomTo: (bounds: TimeDomain) => void;
  },
) {
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  const element = doc.createElement("div");
  element.className = "gt-preview";
  element.hidden = true;
  element.setAttribute("role", "region");
  element.setAttribute("aria-label", "Timeline preview");
  let trigger: HTMLButtonElement | undefined;
  const dismiss = () => {
    element.hidden = true;
    element.replaceChildren();
    trigger = undefined;
  };
  const show = (target: HTMLButtonElement) => {
    if (target === trigger) return;
    dismiss();
    const key = target.dataset.gtAction;
    const data = key && options.resolve(key);
    if (!data) return;
    const controls = data.kind === "group" ? data.group.members.map(options.memberButton) :
      data.edges.map(({ record }) => options.edgeButton(record));
    if (!controls.length) return;
    trigger = target;
    const heading = doc.createElement("strong");
    heading.textContent = data.kind === "group" ? "Group members" : "Relationships";
    const list = doc.createElement("ul");
    for (const control of controls) {
      const item = doc.createElement("li");
      item.append(control);
      list.append(item);
    }
    const close = doc.createElement("button");
    close.type = "button";
    close.textContent = "Close preview";
    close.addEventListener("click", () => { target.focus({ preventScroll: true }); dismiss(); });
    element.replaceChildren(heading, list, close);
    element.hidden = false;
    const box = target.getBoundingClientRect(), frame = root.getBoundingClientRect();
    element.style.left = `${Math.max(0, Math.min(frame.width - element.offsetWidth - 2, box.left - frame.left))}px`;
    element.style.top = `${(box.bottom + element.offsetHeight > win.innerHeight && box.top > element.offsetHeight
      ? box.top - element.offsetHeight : box.bottom) - frame.top - root.clientTop}px`;
  };
  for (const scope of scopes) {
    for (const event of ["pointerover", "focusin"]) scope.addEventListener(event, (e) => {
      const target = e.target instanceof Element && e.target.closest<HTMLButtonElement>("button[data-gt-action]");
      if (target && target.tabIndex !== -1 && !element.contains(options.active())) show(target);
    }, { signal });
  }
  root.addEventListener("pointerleave", () => {
    if (!element.contains(options.active()) && options.active() !== trigger) dismiss();
  }, { signal });
  root.addEventListener("focusout", (e) => {
    if (e.relatedTarget instanceof Node && !element.contains(e.relatedTarget) && e.relatedTarget !== trigger) dismiss();
  }, { signal });
  return { element, show, dismiss, get trigger() { return trigger; } };
}
