import { svgEl } from "./dom.js";
import type { NetworkBand, NetworkNode, NetworkPlacement, NetworkPoint } from "./network.js";

export interface NetworkStroke {
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

export interface NetworkIconBadge {
  /** Accessible full name of the badge, for example a source name. Badges without a label are ignored. */
  readonly label: string;
  /** Embedded raster data URL, validated like `avatar`; missing, invalid or undecodable icons fall back to `text`. */
  readonly icon?: string;
  /** Short fallback glyph; defaults to the first letter of `label`. */
  readonly text?: string;
}

export interface NetworkMemberPresentation {
  readonly id: string;
  readonly label: string;
  readonly accessibleLabel?: string;
  readonly caption?: string;
  readonly avatar?: string;
  readonly badge?: string;
  readonly badges?: readonly NetworkIconBadge[];
}

export interface NetworkGroupPresentation {
  readonly members: readonly NetworkMemberPresentation[];
  readonly countText?: string;
  readonly showCountCaption?: boolean;
  /** Compact visual count and its full keyboard description. */
  readonly countPill?: { readonly text: string; readonly accessibleLabel: string };
  readonly relatedNodeIds?: readonly string[];
}

export interface NetworkNodePresentation extends NetworkStroke {
  readonly label?: string;
  /** Optional second line when the browser uses anchored node labels. */
  readonly caption?: string;
  /** Set false to hide map name captions without removing the node's name from previews. */
  readonly showLabel?: boolean;
  readonly avatar?: string;
  readonly avatarFit?: "inset" | "cover" | "circle-cover";
  /** Literal cover-portrait fallback text; defaults to initials from the canonical node label. */
  readonly initials?: string;
  readonly badge?: string;
  readonly badges?: readonly NetworkIconBadge[];
  readonly group?: NetworkGroupPresentation;
}

export interface NetworkEdgePresentation extends NetworkStroke {
  readonly label?: string;
}

export interface NetworkRingPresentation extends NetworkStroke {
  readonly label?: string;
  /** Optional decorative annulus: a hex color and a maximum opacity from 0 to 1. */
  readonly fill?: { readonly color: string; readonly opacity: number };
}

export type NetworkRing<N extends NetworkNode = NetworkNode> = (
  { readonly kind: "band"; readonly band: NetworkBand } | { readonly kind: "threads" }
) & { readonly packed?: { readonly radius: number; readonly members: readonly NetworkPlacement<N>[] } };

export const isNetworkPaint = (color: unknown): color is string =>
  typeof color === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color);

export function networkNodeCaption(style: NetworkNodePresentation | undefined, accessible = false) {
  const count = style?.group?.countText;
  if (style?.group?.showCountCaption !== false && count?.trim()) return count;
  if (style?.caption?.trim()) return style.caption;
  const pill = style?.group?.countPill;
  if (pill?.text.trim()) return accessible ? pill.accessibleLabel || pill.text : pill.text;
}

export function applyNetworkStroke(mark: SVGElement, style: NetworkStroke | undefined) {
  const { stroke, strokeWidth } = style ?? {};
  if (isNetworkPaint(stroke)) {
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

/** Host-ordered badges with a usable label; anything else is dropped. */
export function networkIconBadges(badges: unknown): NetworkIconBadge[] {
  if (!Array.isArray(badges)) return [];
  return badges.filter((badge): badge is NetworkIconBadge => typeof badge === "object" && badge !== null &&
    typeof badge.label === "string" && badge.label.trim() !== "");
}

export function networkBadgeNames(badges: unknown) {
  return networkIconBadges(badges).map(({ label }) => label.trim()).join(", ");
}

/** Builds an aria-hidden zero-size container whose chips are placed by `placeNetworkIconBadges`. */
export function networkIconBadgeChips(doc: Document, badges: readonly NetworkIconBadge[]) {
  const container = doc.createElement("span");
  container.className = "gn-icon-badges";
  container.setAttribute("aria-hidden", "true");
  for (const [index, badge] of badges.entries()) {
    const chip = doc.createElement("span");
    chip.className = "gn-icon-badge";
    chip.dataset.networkBadge = String(index);
    const text = typeof badge.text === "string" ? badge.text.trim() : "";
    const fallback = doc.createElement("span");
    fallback.className = "gn-icon-fallback";
    fallback.textContent = text ? Array.from(text).slice(0, 2).join("")
      : Array.from(badge.label.trim())[0]!.toLocaleUpperCase();
    chip.append(fallback);
    if (isNetworkAvatar(badge.icon)) {
      const image = doc.createElement("img");
      image.alt = "";
      image.hidden = true;
      image.addEventListener("load", () => {
        image.hidden = false;
        fallback.remove();
        chip.setAttribute("data-network-badge-loaded", "");
      }, { once: true });
      image.addEventListener("error", () => image.remove(), { once: true });
      image.src = badge.icon;
      chip.append(image);
    }
    container.append(chip);
  }
  return container;
}

/**
 * Places chips clockwise from the top-right around a mark of screen radius `rim`. Chips that would
 * wrap past a full turn are hidden; their names remain in the accessible label.
 * Returns the painted chip offsets from the mark center so callers can reserve their area.
 */
export function placeNetworkIconBadges(container: HTMLElement, rim: number, size: number,
  blocked?: (offset: NetworkPoint) => boolean) {
  const orbit = Math.max(rim + size * 0.15, size + 1);
  const step = 2 * Math.asin(Math.min(1, (size / 2 + 1) / orbit));
  const capacity = Math.floor(2 * Math.PI / step);
  const start = -Math.PI / 2 + step * 0.55;
  const offsets: NetworkPoint[] = [];
  let slot = 0;
  [...container.children].forEach((chip) => {
    const element = chip as HTMLElement;
    let offset: NetworkPoint | undefined;
    while (slot < capacity) {
      const angle = start + slot++ * step;
      offset = { x: orbit * Math.cos(angle), y: orbit * Math.sin(angle) };
      if (!blocked?.(offset)) break;
      offset = undefined;
    }
    element.hidden = !offset;
    if (!offset) return;
    element.style.width = element.style.height = `${size}px`;
    element.style.left = `${offset.x}px`;
    element.style.top = `${offset.y}px`;
    offsets.push(offset);
  });
  return offsets;
}

export function decorateNetworkNode(mark: SVGGElement, style: NetworkNodePresentation, radius: number,
  canonicalLabel: string, paintLabel: boolean) {
  const doc = mark.ownerDocument;
  const { label, avatar, badge } = style;
  const cover = style.avatarFit === "cover" || style.avatarFit === "circle-cover";
  const fallback = cover ? networkMarkText(doc, "", 0, radius * 0.23, radius * 0.68) : undefined;
  if (fallback) {
    fallback.classList.add("gn-portrait-initials");
    fallback.textContent = style.initials ?? networkInitials(canonicalLabel);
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
      if (style.avatarFit === "circle-cover") image.classList.add("gn-circle-cover");
      image.addEventListener("load", () => {
        fallback?.remove();
        image.setAttribute("data-network-avatar-loaded", "");
      }, { once: true });
      image.addEventListener("error", () => image.remove(), { once: true });
    }
    mark.append(image);
  }
  if (label && paintLabel && style.showLabel !== false) {
    mark.append(networkMarkText(doc, label, 0, radius * (style.group?.countPill?.text.trim() ? -1.2 : 1.8), radius * 0.8));
  }
  // Icon badges are painted by the overlay; the scalar badge then stays out of their space.
  if (badge && !networkIconBadges(style.badges).length) mark.append(networkMarkText(doc, badge, radius, -radius * 0.65, radius * 0.75));
}
