import { svgEl } from "./dom.js";
import type { NetworkBand } from "./network.js";

export interface NetworkStroke {
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

export interface NetworkNodePresentation extends NetworkStroke {
  readonly label?: string;
  readonly avatar?: string;
  readonly badge?: string;
}

export interface NetworkEdgePresentation extends NetworkStroke {
  readonly label?: string;
}

export type NetworkRing = { readonly kind: "band"; readonly band: NetworkBand } | { readonly kind: "threads" };

export function applyNetworkStroke(mark: SVGElement, style: NetworkStroke | undefined) {
  const { stroke, strokeWidth } = style ?? {};
  if (typeof stroke === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(stroke)) {
    mark.setAttribute("stroke", stroke);
  }
  if (typeof strokeWidth === "number" && Number.isFinite(strokeWidth) && strokeWidth >= 0.5 && strokeWidth <= 6) {
    mark.setAttribute("stroke-width", String(strokeWidth));
  }
}

export function networkMarkText(doc: Document, text: string, x: number, y: number, size: number) {
  const label = svgEl(doc, "text", { class: "gn-mark-text", x, y, "font-size": size, "text-anchor": "middle" });
  label.textContent = text;
  return label;
}

export function decorateNetworkNode(mark: SVGGElement, style: NetworkNodePresentation, radius: number) {
  const doc = mark.ownerDocument;
  const { label, avatar, badge } = style;
  if (typeof avatar === "string" && /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+={0,2}$/i.test(avatar)) {
    const half = radius * 0.46;
    mark.append(svgEl(doc, "image", {
      class: "gn-avatar", href: avatar, x: -half, y: -half, width: 2 * half, height: 2 * half,
    }));
  }
  if (label) mark.append(networkMarkText(doc, label, 0, radius * 1.8, radius * 0.8));
  if (badge) mark.append(networkMarkText(doc, badge, radius, -radius * 0.65, radius * 0.75));
}
