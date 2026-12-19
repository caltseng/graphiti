import type { TimelineLevel } from "./timeline-level.js";

const foundationEncodings = {
  duration: "Named line: when a record existed",
  start: "Dot: exact start",
  group: "Named band: records grouped where cards would collide",
  uncertain: "Dashes: date or span is uncertain",
  leader: "Label guide",
  structural: "Source to target",
  reference: "Non-structural relationship",
  continued: "Continues beyond view",
  crossings: "Gaps at crossings do not connect.",
  endpoints: "Outlined names reveal hidden endpoints.",
} as const;

export type TimelineKeyEntry = keyof typeof foundationEncodings;

export interface TimelineKeyContribution {
  readonly id: string;
  readonly label: string;
}

// All four levels draw the foundation marks until their owning slices replace them.
const foundationKey = Object.keys(foundationEncodings) as TimelineKeyEntry[];
const keys: Readonly<Record<TimelineLevel, readonly TimelineKeyEntry[]>> = {
  overview: foundationKey, decades: foundationKey, years: foundationKey, months: foundationKey,
};

export function renderTimelineKey(
  container: HTMLElement, level: TimelineLevel, drawn: ReadonlySet<TimelineKeyEntry>,
  contributions: readonly TimelineKeyContribution[],
): void {
  const entries = keys[level].filter((entry) => drawn.has(entry)).map((entry) => {
    const label = container.ownerDocument.createElement(entry === "crossings" || entry === "endpoints" ? "small" : "span");
    label.className = `gt-key-${entry}`;
    label.textContent = foundationEncodings[entry];
    return label;
  });
  for (const { id, label } of new Map(contributions.map((entry) => [entry.id, entry])).values()) {
    const item = container.ownerDocument.createElement("span");
    item.className = `gt-key-${id}`;
    item.textContent = label;
    entries.push(item);
  }
  container.dataset.level = level;
  container.hidden = entries.length === 0;
  container.replaceChildren(...entries);
}
