import { svgEl } from "./dom.js";
import type { NetworkBand } from "./network.js";

export interface NetworkStroke {
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

export interface NetworkMemberPresentation {
  readonly id: string;
  readonly label: string;
  readonly avatar?: string;
  readonly badge?: string;
}

export interface NetworkGroupPresentation {
  readonly members: readonly NetworkMemberPresentation[];
  readonly countText?: string;
  readonly relatedNodeIds?: readonly string[];
}

export interface NetworkNodePresentation extends NetworkStroke {
  readonly label?: string;
  readonly avatar?: string;
  readonly avatarFit?: "inset" | "cover";
  readonly badge?: string;
  readonly group?: NetworkGroupPresentation;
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

export function isNetworkAvatar(avatar: unknown): avatar is string {
  return typeof avatar === "string" && /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+={0,2}$/i.test(avatar);
}

export function networkInitials(label: string) {
  const words = label.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)?.slice(0, 2);
  return words?.map((word) => word.match(/^.\p{M}*/u)?.[0]).join("").toLocaleUpperCase() || "?";
}

export function decorateNetworkNode(mark: SVGGElement, style: NetworkNodePresentation, radius: number,
  canonicalLabel: string, paintLabel: boolean) {
  const doc = mark.ownerDocument;
  const { label, avatar, badge } = style;
  const cover = style.avatarFit === "cover";
  const fallback = cover ? networkMarkText(doc, "", 0, radius * 0.23, radius * 0.68) : undefined;
  if (fallback) {
    fallback.classList.add("gn-portrait-initials");
    fallback.textContent = networkInitials(canonicalLabel);
    mark.append(fallback);
  }
  if (isNetworkAvatar(avatar)) {
    const half = cover ? radius : radius * 0.46;
    const image = svgEl(doc, "image", {
      class: "gn-avatar", href: avatar, x: -half, y: -half, width: 2 * half, height: 2 * half,
      ...(cover ? { preserveAspectRatio: "xMidYMid slice" } : {}),
    });
    if (cover) {
      image.classList.add("gn-avatar-cover");
      image.addEventListener("load", () => {
        fallback?.remove();
        image.setAttribute("data-network-avatar-loaded", "");
      }, { once: true });
      image.addEventListener("error", () => image.remove(), { once: true });
    }
    mark.append(image);
  }
  if (label && paintLabel) mark.append(networkMarkText(doc, label, 0, radius * 1.8, radius * 0.8));
  if (badge) mark.append(networkMarkText(doc, badge, radius, -radius * 0.65, radius * 0.75));
}
