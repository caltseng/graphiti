import { activeIn, button, el } from "./dom.js";

export interface TimelineListsPanel {
  /** The header toggle, named "Key and lists". */
  readonly button: HTMLButtonElement;
  readonly panel: HTMLElement;
  /** Holds the timeline key. */
  readonly key: HTMLElement;
  /** Holds the merged entry and relationship list. */
  readonly index: HTMLElement;
  /** Place (or remove) the playback steps section after the key. */
  steps(section: HTMLElement | undefined): void;
  isOpen(): boolean;
  open(): void;
  close(returnFocus: boolean): void;
  position(): void;
}

/**
 * The header "Key and lists" toggle and the one panel it opens: a popover anchored to the button,
 * a bottom sheet below 600px, or the host element passed as `relationshipListHost`.
 */
export function bindListsPanel(win: Window, options: {
  readonly root: HTMLElement;
  readonly header: HTMLElement;
  /** Host-supplied container; otherwise the panel floats from the chart root. */
  readonly external?: HTMLElement;
  /** Keep the button reachable by keyboard but visually hidden until focused. */
  readonly visuallyHidden: boolean;
  readonly signal: AbortSignal;
  /** False while Escape belongs to an inner layer (details, previews). */
  readonly canEscape: () => boolean;
  readonly onToggle: (open: boolean) => void;
}): TimelineListsPanel {
  const { root, header, external, signal } = options;
  const doc = root.ownerDocument;
  const toggle = button(doc);
  toggle.className = "gt-lists-toggle";
  const icon = el(doc, "span", "gt-lists-icon", "\u2630\ufe0e");
  icon.setAttribute("aria-hidden", "true");
  toggle.append(icon, el(doc, "span", "gt-lists-text", "Key and lists"));
  toggle.setAttribute("aria-expanded", "false");
  toggle.toggleAttribute("data-gt-visually-hidden", options.visuallyHidden);
  header.append(toggle);

  const panel = el(doc, "div", "gt-lists");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Key and lists");
  panel.hidden = true;
  const title = el(doc, "h3", "gt-lists-title", "Key and lists");
  title.tabIndex = -1;
  const close = button(doc, "\u00d7");
  close.className = "gt-lists-close";
  close.setAttribute("aria-label", "Close key and lists");
  const head = el(doc, "div", "gt-lists-head");
  head.append(title, close);
  const keySection = el(doc, "section", "gt-lists-key");
  keySection.setAttribute("aria-label", "Timeline key");
  const key = el(doc, "div");
  keySection.append(el(doc, "h4", "", "Timeline key"), key);
  const index = el(doc, "section", "gt-lists-index");
  index.setAttribute("aria-label", "Entries and relationships");
  panel.append(head, keySection, index);
  const floating = !external;
  if (floating && typeof panel.showPopover === "function") panel.setAttribute("popover", "manual");
  (external ?? root).append(panel);

  let opened = false;
  let follow: AbortController | undefined;
  const position = () => {
    if (!opened || !floating) return;
    panel.style.removeProperty("left");
    panel.style.removeProperty("top");
    panel.style.removeProperty("max-height");
    // Below 600px the stylesheet docks the panel as a bottom sheet.
    if (win.innerWidth < 600) return;
    const gap = 8;
    const anchor = (toggle.getClientRects().length ? toggle : header).getBoundingClientRect();
    const maxX = doc.documentElement.clientWidth - gap, maxY = win.innerHeight - gap;
    const below = maxY - anchor.bottom - gap, above = anchor.top - 2 * gap;
    const useAbove = below < 240 && above > below;
    panel.style.maxHeight = `${Math.max(120, useAbove ? above : below)}px`;
    const width = panel.offsetWidth, height = panel.offsetHeight;
    panel.style.left = `${Math.max(gap, Math.min(maxX - width, anchor.right - width))}px`;
    panel.style.top = `${useAbove ? Math.max(gap, anchor.top - gap - height) : anchor.bottom + gap}px`;
  };
  const open = () => {
    if (opened) return;
    opened = true;
    panel.hidden = false;
    if (panel.hasAttribute("popover")) panel.showPopover();
    toggle.setAttribute("aria-expanded", "true");
    if (floating) {
      follow = new AbortController();
      const listen = { signal: follow.signal, passive: true, capture: true };
      win.addEventListener("resize", position, listen);
      doc.addEventListener("scroll", (event) => {
        if (!(event.target instanceof Node && panel.contains(event.target))) position();
      }, listen);
    }
    options.onToggle(true);
    position();
    title.focus({ preventScroll: true });
  };
  const closePanel = (returnFocus: boolean) => {
    if (!opened) return;
    const focused = activeIn(panel);
    const hadFocus = focused instanceof Node && panel.contains(focused);
    opened = false;
    follow?.abort();
    follow = undefined;
    if (panel.hasAttribute("popover") && panel.matches(":popover-open")) panel.hidePopover();
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    options.onToggle(false);
    if (returnFocus || hadFocus) toggle.focus({ preventScroll: true });
  };
  toggle.addEventListener("click", () => opened ? closePanel(true) : open(), { signal });
  close.addEventListener("click", () => closePanel(true), { signal });
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !opened || !options.canEscape()) return;
    event.preventDefault();
    event.stopPropagation();
    closePanel(true);
  };
  panel.addEventListener("keydown", escape, { signal });
  toggle.addEventListener("keydown", escape, { signal });
  signal.addEventListener("abort", () => {
    follow?.abort();
    panel.remove();
  });
  return {
    button: toggle, panel, key, index,
    steps(section) {
      if (section) keySection.after(section);
    },
    isOpen: () => opened,
    open,
    close: closePanel,
    position,
  };
}
