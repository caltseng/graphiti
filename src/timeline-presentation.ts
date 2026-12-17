import type { ChartCitation } from "./chart-citations.js";
import type { CalendarDate, TemporalPlacement } from "./temporal.js";

/** Presentation metadata refers to existing record IDs; it does not edit the graph. */
export interface TimelinePresentationData<N, E> {
  readonly shortLabel?: (node: N) => string | undefined;
  /** A human-readable secondary role, such as 'in exile'. Unspecified means governing. */
  readonly role?: (node: N) => string | undefined;
  /** Reads between the source and target names. Dating comes from the temporal model. */
  readonly relationshipPhrase?: (edge: E) => string | undefined;
  readonly curatedGroups?: readonly TimelineCuratedGroup[];
  /** First same-lane era containing every member start, inclusive at the supplied precision. */
  readonly eras?: readonly TimelineEra[];
  readonly headlineRelationships?: readonly TimelineHeadlineRelationship[];
  readonly contextPeriods?: readonly TimelineContextPeriod[];
  /** Named host-authored events, independent of graph membership. */
  readonly events?: readonly TimelineEvent[];
  /** Optional heading for the event lane; defaults to "Events". */
  readonly eventHeading?: string;
}

export interface TimelineCuratedGroup {
  readonly title: string;
  readonly members: readonly string[];
}

export interface TimelineEra {
  readonly lane: string;
  readonly title: string;
  readonly start: CalendarDate;
  readonly end: CalendarDate;
  readonly source?: string;
}

export interface TimelineHeadlineRelationship {
  readonly edgeId: string;
  readonly name: string;
}

export interface TimelineContextPeriod {
  readonly label: string;
  readonly start: CalendarDate;
  readonly end: CalendarDate;
  readonly source?: string;
  /** Owning lane ID. A lane-owned period is hidden while another lane is focused. */
  readonly lane?: string;
}

export interface TimelineEvent {
  readonly id: string;
  readonly label: string;
  readonly placement: Extract<TemporalPlacement, { kind: "point" }> |
    (Extract<TemporalPlacement, { kind: "interval" }> & { readonly end: { readonly kind: "known"; readonly date: CalendarDate } });
  readonly source?: string;
  /** Owning lane ID. A lane-owned event is hidden while another lane is focused. */
  readonly lane?: string;
  /** Ordered citations for the event detail line. */
  readonly citations?: readonly ChartCitation[];
  /** Legacy primary citation. Use `citations` to supply multiple markers. */
  readonly sourceLink?: { readonly label: string; readonly href: string };
}
