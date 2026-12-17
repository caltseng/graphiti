import type { GraphNode } from "./index.js";
import type { NormalizedDate, NormalizedPlacement } from "./temporal.js";
import { describeDate, describeMonthDate, describePlacement } from "./timeline-annotations.js";
import type { TimelineLevel } from "./timeline-level.js";
import type { MarkRenderer, PlotMarks } from "./timeline-plot-contract.js";
import type { LabelSize, Point, TimeDomain, TimelineGlyph } from "./timeline.js";

export function placementQualifier(placement: NormalizedPlacement): string {
  const precision = (date: NormalizedDate) => [
    date.original.approximate ? "Approximate" : "",
    date.precision === "day" ? "" : `${date.precision} precision`,
  ].filter(Boolean).join(" \u00b7 ");
  switch (placement.kind) {
    case "point": return precision(placement.date);
    case "uncertain": {
      const earliest = precision(placement.earliest);
      const latest = precision(placement.latest);
      return ["Uncertain window", earliest && `Earliest: ${earliest}`, latest && `Latest: ${latest}`]
        .filter(Boolean).join("; ");
    }
    case "unplaced": return "";
    case "interval": {
      const start = precision(placement.start);
      const end = placement.end.kind === "known" ? precision(placement.end.date) : "";
      return [
        start ? `Start: ${start}` : "",
        end ? `End: ${end}` : "",
        placement.end.kind === "ongoing" ? "Ongoing" : placement.end.kind === "unknown" ? "Unknown end" : "",
      ].filter(Boolean).join("; ");
    }
  }
}

export function addQualifier(button: HTMLButtonElement, qualifier: string): void {
  if (!qualifier) return;
  const indicator = button.ownerDocument.createElement("span");
  indicator.className = "gt-qualifier";
  indicator.textContent = qualifier;
  indicator.setAttribute("aria-hidden", "true");
  button.append(indicator);
}

export function decorateDetailCard(button: HTMLButtonElement, context: string): void {
  button.classList.add("gt-label", "gt-node-label");
  addQualifier(button, context);
}

export function detailCardLabel(fullName: string, shortName?: string): string {
  return shortName?.trim() || fullName;
}

export function usesDetailCards(level: TimelineLevel, horizontalFlow: boolean): boolean {
  return horizontalFlow && (level === "decades" || level === "years" || level === "months");
}

export function detailCardContent(placement: NormalizedPlacement, domain: TimeDomain, role?: string, level?: TimelineLevel) {
  const date = level === "months" ? describeMonthDate : describeDate;
  const context = placement.kind === "interval" &&
    (placement.start.anchorDay ?? placement.start.firstDay) < domain.start - (domain.end - domain.start) / 2;
  let dates: string;
  if (placement.kind !== "interval") {
    dates = describePlacement(placement, date);
  } else {
    const start = date(placement.start);
    switch (placement.end.kind) {
      case "known": {
        const end = date(placement.end.date);
        dates = context ? `Since ${start} \u00b7 until ${end}` : `${start} \u2013 ${end}`;
        break;
      }
      case "ongoing": dates = `${start} \u2192`; break;
      case "unknown": dates = `${start} \u2013 ?`; break;
    }
  }
  return { context, dates, role: role?.trim() || undefined };
}

export function noteDetailCardDates(placement: NormalizedPlacement, noteEncoding: PlotMarks["noteEncoding"]): void {
  if (placement.kind !== "interval") return;
  if (placement.end.kind === "ongoing") {
    noteEncoding({ id: "card-ongoing", label: "\u2192 after a date: ongoing" });
  } else if (placement.end.kind === "unknown") {
    noteEncoding({ id: "card-unknown", label: "\u2013 ? after a date: end unknown" });
  }
}

export function decorateDatedCard(button: HTMLButtonElement, content: ReturnType<typeof detailCardContent>): void {
  decorateDetailCard(button, [content.dates, content.role].filter(Boolean).join(" \u00b7 "));
  button.classList.add("gt-dated-card");
  button.classList.toggle("gt-context-card", content.context);
  button.classList.toggle("gt-parallel-card", content.role !== undefined);
}

/**
 * Keeps an edge-pinned mark at the view edge while a drag or glide translates the drawing. The mark
 * counter-translates by the pan, clamped to `[from, until]` (pixels along time from its laid-out
 * position) so it rejoins the drawing where its true start or end enters the view.
 */
export function pinToView(mark: HTMLElement | SVGElement, from: number, until = Infinity, at = 0): void {
  const px = (value: number) => `${Math.max(-1e6, Math.min(1e6, value))}px`;
  mark.classList.add("gt-view-pin");
  mark.style.setProperty("--gt-pin-from", px(Math.min(0, from)));
  mark.style.setProperty("--gt-pin-until", px(Math.max(0, until)));
  if (at) mark.style.setProperty("--gt-pin-at", px(at));
  else mark.style.removeProperty("--gt-pin-at");
}

/**
 * Pins a card whose interval runs on past the leading edge of the view. A card that began before the view sits
 * at the edge and stays there until its true start enters; a card that begins in view follows the drawing until
 * its start reaches the leading edge, then stays there until its interval ends, as the layout at rest would place it.
 */
export function pinEdgeCard(card: HTMLElement, glyph: TimelineGlyph, label: Point & LabelSize,
  vertical: boolean, leader?: SVGElement): void {
  const along = vertical ? label.y : label.x;
  const end = glyph.end ?? glyph.endPrecision?.[1] ?? (glyph.kind === "point" ? glyph.start : Infinity);
  // The layout at rest keeps an edge card while any of its interval remains in view, even if the card overhangs it:
  // the card leaves the edge when the interval's end does. A vertical card placed above its start reaches the edge
  // first, and the layout at rest holds it there rather than above the view.
  const at = Math.max(0, vertical ? Math.min(glyph.start, along) : glyph.start);
  const until = end - at;
  if (glyph.start >= 0 && until <= 0) return;
  for (const mark of leader ? [card, leader] : [card]) {
    if (glyph.start < 0) pinToView(mark, glyph.start - along, until);
    else pinToView(mark, 0, until, at);
  }
}

export function renderDetailMark<N extends GraphNode>(renderer: MarkRenderer<N>): void {
  const { mark, frame, detail, action, placeCard, placeHit } = renderer;
  if (!detail || mark.entry.kind !== "node") {
    renderer.renderFoundation();
    return;
  }
  const { entry: { node }, glyph, label, origin } = mark;
  const content = detailCardContent(node.placement, detail.domain, renderer.role, renderer.level);
  const name = detail.text === detail.fullName ? detail.text : `${detail.text} (${detail.fullName})`;
  const accessibleName = [name, describePlacement(node.placement), content.role].filter(Boolean).join(". ");
  const control = action("node", node.record.id, accessibleName, detail.text);
  control.title = accessibleName;
  decorateDatedCard(control, content);
  noteDetailCardDates(node.placement, frame.noteEncoding);
  placeCard(control, label);
  pinEdgeCard(control, glyph, label, frame.vertical);

  const { band, visible, point, group, element, within } = frame;
  const y = origin.y;
  if (glyph.kind === "interval") {
    const start = glyph.startPrecision?.[1] ?? glyph.start;
    const end = glyph.end ?? glyph.endPrecision?.[0] ?? (glyph.ending === "ongoing" ? 2 * frame.length : null);
    if (end !== null && end >= start && end >= 0 && start <= frame.length) {
      const left = within(start), width = within(end) - left;
      if (content.role && width > 0) {
        const cap = Math.min(1, width / 4);
        const outline = `M${left} ${y - 2}h${width}v4h${-width}Z`;
        const hole = `M${left + cap} ${y - 1}h${width - 2 * cap}v2h${2 * cap - width}Z`;
        element("path", { d: outline + hole, "fill-rule": "evenodd", class: "gt-hollow-duration" }, group);
        frame.noteEncoding({ id: "parallel", label: "Hollow lifespan: role named on card" });
      } else {
        const track = band(start, end, y, `gt-duration gt-detail-duration${content.context ? " gt-context-duration" : ""}`);
        if (track && start < 0) track.dataset.gtContext = node.record.id;
      }
      if (glyph.ending === "ongoing") {
        const x = frame.length;
        pinToView(element("path", { d: `M${x - 5} ${y - 4}L${x} ${y}L${x - 5} ${y + 4}`, class: "gt-ongoing-tip",
          "data-gt-ongoing": node.record.id }, group), start - x);
        frame.noteEncoding({ id: "ongoing", label: "Arrow: ongoing lifespan" });
      }
    }
  } else if (glyph.kind === "uncertain" && glyph.end !== null) {
    band(glyph.start, glyph.end, y, "gt-window gt-dashed");
  }
  for (const range of [glyph.startPrecision, glyph.endPrecision]) {
    if (range && range[0] !== range[1]) band(range[0], range[1], y, "gt-window gt-dashed");
  }
  const dot = (x: number) => {
    if (visible(x)) element("circle", { cx: x, cy: y, r: 2.5, class: "gt-anchor" }, group);
  };
  if (glyph.kind !== "uncertain" && !glyph.startPrecision) dot(glyph.start);
  const end = glyph.kind === "interval" ? glyph.end ??
    (glyph.endPrecision?.[0] === glyph.endPrecision?.[1] ? glyph.endPrecision?.[0] : undefined) : undefined;
  if (end != null && end !== glyph.start) dot(end);
  if (visible(glyph.start)) {
    frame.line(point(glyph.start, y), point(Math.max(label.x, Math.min(label.x + label.width, glyph.start)),
      label.y + label.height), "gt-leader", group);
    placeHit(action("node", node.record.id, accessibleName, ""));
  }
}
