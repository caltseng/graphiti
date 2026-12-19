import { svgEl } from "./dom.js";
import type { NetworkBand } from "./network.js";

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
  readonly avatar?: string;
  readonly badge?: string;
  readonly badges?: readonly NetworkIconBadge[];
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
  readonly badges?: readonly NetworkIconBadge[];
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

const maxBadgeChips = 4;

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
  const shown = badges.length > maxBadgeChips ? badges.slice(0, maxBadgeChips - 1) : badges;
  for (const [index, badge] of shown.entries()) {
    const chip = doc.createElement("span");
    chip.className = "gn-icon-badge";
    chip.dataset.networkBadge = String(index);
    const glyph = typeof badge.text === "string" && badge.text.trim() ? badge.text.trim() : badge.label.trim();
    const fallback = doc.createElement("span");
    fallback.className = "gn-icon-fallback";
    fallback.textContent = Array.from(glyph).slice(0, typeof badge.text === "string" && badge.text.trim() ? 2 : 1)
      .join("").toLocaleUpperCase();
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
  if (shown.length < badges.length) {
    const more = doc.createElement("span");
    more.className = "gn-icon-badge gn-icon-more";
    more.dataset.networkBadge = "more";
    more.textContent = `+${badges.length - shown.length}`;
    container.append(more);
  }
  return container;
}

/**
 * Places chips clockwise from the top-right along the right rim of a mark of screen radius `rim`.
 * Returns chip offsets from the mark center so callers can reserve their area.
 */
export function placeNetworkIconBadges(container: HTMLElement, rim: number, size: number) {
  const orbit = Math.max(rim + size * 0.15, size + 1);
  const step = 2 * Math.asin(Math.min(1, (size / 2 + 1) / orbit));
  const start = -Math.PI / 2 + step * 0.55;
  return [...container.children].map((chip, i) => {
    const angle = start + i * step;
    const x = orbit * Math.cos(angle);
    const y = orbit * Math.sin(angle);
    const style = (chip as HTMLElement).style;
    style.width = style.height = `${size}px`;
    style.left = `${x}px`;
    style.top = `${y}px`;
    return { x, y };
  });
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
  // Icon badges are painted by the overlay; the scalar badge then stays out of their space.
  if (badge && !networkIconBadges(style.badges).length) mark.append(networkMarkText(doc, badge, radius, -radius * 0.65, radius * 0.75));
}
