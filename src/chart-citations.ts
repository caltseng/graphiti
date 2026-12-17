import { el } from "./dom.js";
import { isNavigationHref } from "./validation.js";

export interface ChartCitation {
  /** Source title or full credit, used as the link's accessible name and tooltip. */
  readonly name: string;
  /** A relative or HTTP(S) destination; e.g. a fragment in the host's source list. */
  readonly href: string;
  /** Short, unbracketed number or label; defaults to the 1-based position on this line. */
  readonly marker?: string | number;
}

export function resolveCitations(citations: readonly ChartCitation[], field = "citations") {
  return citations.map(({ marker: label, name, href }, index) => {
    const key = `${field}[${index}]`;
    if (typeof name !== "string" || !name.trim()) throw new TypeError(`${key}.name must not be blank.`);
    if (!isNavigationHref(href)) throw new TypeError(`${key}.href must be a relative or HTTP(S) URL.`);
    const marker = label === undefined ? String(index + 1) :
      typeof label === "string" || typeof label === "number" && Number.isFinite(label) ? String(label).trim() : "";
    if (!marker || /[\[\]]/.test(marker)) throw new TypeError(`${key}.marker must be an unbracketed number or label.`);
    return { marker, name: name.trim(), href };
  });
}

export function appendCitations(line: HTMLElement, citations: readonly ChartCitation[] | undefined): void {
  if (!citations?.length) return;
  const doc = line.ownerDocument;
  const markers = el(doc, "span", "graphiti-citations");
  for (const { marker, name, href } of resolveCitations(citations)) {
    if (markers.firstChild) markers.append(el(doc, "wbr"));
    const link = el(doc, "a", "", `[${marker}]`);
    link.setAttribute("href", href);
    link.setAttribute("aria-label", `Source ${marker}: ${name}`);
    link.title = name;
    markers.append(link);
  }
  if (!line.classList.contains("graphiti-cited-control")) line.append("\u00a0");
  line.append(markers);
}

export function matchingCitation(scope: Element | null | undefined, previous: HTMLAnchorElement) {
  const sameSource = Array.from(scope?.querySelectorAll<HTMLAnchorElement>(".graphiti-citations a") ?? [])
    .filter((link) => link.href === previous.href && link.title === previous.title);
  return sameSource.find((link) => link.textContent === previous.textContent) ??
    (sameSource.length === 1 ? sameSource[0] : undefined);
}

export function citedControl(control: HTMLButtonElement, citations: readonly ChartCitation[] | undefined): HTMLElement {
  if (!citations?.length) return control;
  const line = el(control.ownerDocument, "span", "graphiti-cited-control");
  const action = el(control.ownerDocument, "span", "graphiti-cited-action");
  action.append(control);
  line.append(action);
  appendCitations(line, citations);
  return line;
}
