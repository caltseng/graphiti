export const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

export function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document, tag: K, className = "", text = "",
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
  doc: Document, tag: K, attrs?: Record<string, string | number>,
): SVGElementTagNameMap[K];
export function svgEl(doc: Document, tag: string, attrs?: Record<string, string | number>): SVGElement;
export function svgEl(doc: Document, tag: string, attrs: Record<string, string | number> = {}) {
  const node = doc.createElementNS(SVG_NAMESPACE, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

export function button(doc: Document, text = "", onClick?: () => void, signal?: AbortSignal): HTMLButtonElement {
  const node = el(doc, "button", "", text);
  node.type = "button";
  if (onClick) node.addEventListener("click", onClick, signal && { signal });
  return node;
}

export function activeIn(root: Element): Element | null {
  const doc = root.ownerDocument;
  const tree = root.getRootNode();
  const Shadow = doc.defaultView?.ShadowRoot;
  return Shadow && tree instanceof Shadow ? tree.activeElement : doc.activeElement;
}
