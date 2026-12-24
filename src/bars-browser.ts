import { button as createButton, el } from "./dom.js";
import { appendCitations, type ChartCitation } from "./chart-citations.js";
import { bindDataFlip } from "./data-motion.js";
import { chartEntrance, chartFeedback, entranceSequence } from "./chart-appearance.js";
import { checkedMotion, createMotion, type MotionHandle, type MotionOption } from "./motion.js";
import type { BarModel, BarRecord } from "./bars.js";

export interface BarsBrowserOptions<R> extends MotionOption {
  readonly caption: string;
  readonly categoryHeader?: string;
  readonly valueHeader?: string;
  readonly detailsHeader?: string;
  readonly axisLabel?: (value: number) => string;
  readonly describeMetadata?: (record: R) => string | undefined;
  readonly citations?: (record: R) => readonly ChartCitation[] | undefined;
  readonly onSelect?: (record: R) => void;
  readonly selectedId?: string;
  readonly emptyMessage?: string;
  /** Render the complete table without decorative graphics. */
  readonly textOnly?: boolean;
}

export interface BarsBrowser<R extends BarRecord> extends MotionHandle {
  update(model: BarModel<R>): void;
  setSelected(id?: string): void;
  destroy(): void;
}

export function mountBars<R extends BarRecord>(
  host: HTMLElement, initialModel: BarModel<R>, options: BarsBrowserOptions<R>,
): BarsBrowser<R> {
  const doc = host.ownerDocument;
  const motion = createMotion(doc.defaultView, checkedMotion(options.motion));
  const root = el(doc, "div", "graphiti-bars");
  const changes = options.textOnly ? undefined : bindDataFlip(motion, function* () {
    for (const row of root.querySelectorAll<HTMLElement>("[data-bar-id]")) {
      yield [`row:${row.dataset.barId}`, row] as const;
      const fill = row.querySelector<HTMLElement>(".gb-fill");
      if (fill) yield [`fill:${row.dataset.barId}`, fill, true] as const;
    }
  });
  const entrance = options.textOnly ? undefined : chartEntrance(root, motion);
  const onSelect = options.onSelect;
  if (onSelect) {
    root.tabIndex = -1;
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", options.caption);
  }
  const feedbackRows = () => {
    if (onSelect) return;
    for (const row of root.querySelectorAll<HTMLTableRowElement>("tr:has(.gb-fill)")) {
      if (motion.enabled("feedback")) row.tabIndex = 0;
      else row.removeAttribute("tabindex");
    }
  };
  if (!options.textOnly) chartFeedback(root, motion, feedbackRows);
  const appear = () => entrance?.play(() => entranceSequence(root, ".gb-fill", { scale: root.dataset.orientation === "vertical"
    ? "1 0" : "0 1" }));
  let destroyed = false;
  let selectedId = options.selectedId;
  let buttons = new Map<string, HTMLButtonElement>();
  function markCurrent() {
    for (const [id, button] of buttons) {
      if (id === selectedId) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
  }
  function render(model: BarModel<R>) {
    const format = options.axisLabel ?? String;
    const nextButtons = new Map<string, HTMLButtonElement>();
    const table = el(doc, "table");
    const caption = el(doc, "caption", "", options.caption);
    table.append(caption);
    const head = el(doc, "thead");
    const headers = el(doc, "tr");
    for (const text of [options.categoryHeader ?? "Category", options.valueHeader ?? "Published value", options.detailsHeader ?? "Notes and sources"]) {
      const th = el(doc, "th", "", text);
      th.scope = "col";
      headers.append(th);
    }
    head.append(headers);
    const showEmpty = model.rows.length === 0 && options.emptyMessage !== undefined;
    if (!showEmpty) table.append(head);
    const sections = [
      { group: undefined, rows: model.rows.filter(({ record }) => record.groupId === undefined) },
      ...model.groups.map((group) => ({ group, rows: model.rows.filter(({ record }) => record.groupId === group.id) })),
    ];
    for (const { group, rows } of sections) {
      if (!rows.length) continue;
      const body = el(doc, "tbody");
      if (group) {
        const tr = el(doc, "tr", "gb-group");
        const heading = el(doc, "th", "", group.label);
        heading.colSpan = 3;
        heading.scope = "rowgroup";
        tr.append(heading);
        body.append(tr);
      }
      for (const { record, fraction } of rows) {
        const tr = el(doc, "tr");
        tr.dataset.barId = record.id;
        const label = el(doc, "th", "", record.label);
        label.scope = "row";
        const value = el(doc, "td", "gb-value");
        const published = el(doc, "span", "gb-display", record.display);
        const citations = options.citations?.(record);
        const button = onSelect && fraction !== null ? createButton(doc, "", () => onSelect(record)) : undefined;
        if (button) {
          button.className = "gb-inspect";
          button.setAttribute("aria-label", `${record.label}: ${record.display}`);
          nextButtons.set(record.id, button);
          value.append(button);
        } else {
          appendCitations(published, citations);
        }
        const graphicHost = button ?? value;
        graphicHost.append(published);
        if (fraction !== null && !options.textOnly) {
          const track = el(doc, "span", "gb-track");
          track.setAttribute("aria-hidden", "true");
          const fill = el(doc, "span", "gb-fill");
          fill.style.setProperty("--gb-fraction", String(fraction));
          track.append(fill);
          if (model.orientation === "vertical") {
            const graphic = el(doc, "span", "gb-vertical");
            graphic.setAttribute("aria-hidden", "true");
            graphic.append(el(doc, "span", "", format(model.domain[1])), track, el(doc, "span", "", format(model.domain[0])));
            graphicHost.append(graphic);
          } else graphicHost.append(track);
        }
        if (button && citations?.length) {
          const sources = el(doc, "span");
          appendCitations(sources, citations);
          value.append(sources);
        }
        const details = el(doc, "td", "gb-details");
        if (typeof record.value !== "number") details.append(el(doc, "p", "", record.value.reason));
        const metadata = options.describeMetadata?.(record);
        if (metadata) details.append(el(doc, "p", "", metadata));
        tr.append(label, value, details);
        if (!onSelect && fraction !== null && !options.textOnly && motion.enabled("feedback")) tr.tabIndex = 0;
        body.append(tr);
      }
      table.append(body);
    }
    if (showEmpty) {
      const body = el(doc, "tbody");
      const row = el(doc, "tr");
      const message = el(doc, "td", "", options.emptyMessage);
      message.colSpan = 3;
      row.append(message);
      body.append(row);
      table.append(body);
    }
    const contents: HTMLElement[] = [];
    if (!showEmpty && !options.textOnly && model.orientation === "horizontal") {
      const axis = el(doc, "div", "gb-axis");
      axis.append(el(doc, "span", "", format(model.domain[0])), el(doc, "span", "", format(model.domain[1])));
      contents.push(axis);
    }
    contents.push(table);
    const prior = root.isConnected ? changes?.capture() : undefined;
    const previousIds = [...buttons.keys()];
    const focusedIndex = previousIds.findIndex((id) => buttons.get(id)?.matches(":focus"));
    const focusedId = previousIds[focusedIndex];
    root.dataset.orientation = model.orientation;
    // Prepare everything first so a throwing host formatter leaves the previous view intact.
    root.replaceChildren(...contents);
    buttons = nextButtons;
    markCurrent();
    if (focusedId !== undefined) {
      const survivor = buttons.get(focusedId);
      const fallback = survivor ?? [...buttons.values()][Math.min(focusedIndex, buttons.size - 1)] ?? root;
      fallback.focus({ preventScroll: true });
    }
    changes?.play(prior);
  }
  render(initialModel);
  host.append(root);
  appear();
  return {
    setMotion: motion.setMotion,
    setSelected(id) {
      if (destroyed) return;
      selectedId = id;
      markCurrent();
    },
    update(model) {
      if (destroyed) return;
      // An update animates as an M4 data change when it is on; otherwise it replays the entrance.
      const changing = changes?.enabled() ?? false;
      if (changing) entrance?.cancel();
      render(model);
      if (!changing) appear();
    },
    destroy() { destroyed = true; buttons.clear(); changes?.stop(); entrance?.cancel(); motion.destroy(); root.remove(); },
  };
}
