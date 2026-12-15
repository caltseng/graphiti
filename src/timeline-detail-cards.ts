import type { NormalizedDate, NormalizedPlacement } from "./temporal.js";
import type { MarkRenderer } from "./timeline-plot-contract.js";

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

export function renderDetailMark<N>(renderer: MarkRenderer<N>): void {
  renderer.renderFoundation();
}
