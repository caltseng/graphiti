import type { TimelineLevel } from "./timeline-level.js";
import type { TimelineHeadlineRelationship } from "./timeline-presentation.js";
import type { MarkRenderer } from "./timeline-plot-contract.js";
import { isPhoneOverview } from "./timeline-phone-overview.js";

export interface OverviewPresentation {
  readonly phone: boolean;
  readonly headlines: readonly TimelineHeadlineRelationship[];
}

export function overviewPresentation(
  level: TimelineLevel, width: number, headlines?: readonly TimelineHeadlineRelationship[],
): OverviewPresentation | undefined {
  if (level !== "overview") return undefined;
  return { phone: isPhoneOverview(level, width), headlines: headlines ?? [] };
}

export function renderOverviewMark<N>(renderer: MarkRenderer<N>, _overview: OverviewPresentation): void {
  renderer.renderFoundation();
}
