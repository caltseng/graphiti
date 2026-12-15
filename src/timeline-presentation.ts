import type { CalendarDate } from "./temporal.js";

/** Presentation metadata refers to existing record IDs; it does not edit the graph. */
export interface TimelinePresentationData<N, E> {
  readonly shortLabel?: (node: N) => string | undefined;
  /** A human-readable secondary role, such as 'in exile'. Unspecified means governing. */
  readonly role?: (node: N) => string | undefined;
  /** Reads between the source and target names. Dating comes from the temporal model. */
  readonly relationshipPhrase?: (edge: E) => string | undefined;
  readonly curatedGroups?: readonly TimelineCuratedGroup[];
  readonly headlineRelationships?: readonly TimelineHeadlineRelationship[];
  readonly contextPeriods?: readonly TimelineContextPeriod[];
}

export interface TimelineCuratedGroup {
  readonly title: string;
  readonly members: readonly string[];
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
}
