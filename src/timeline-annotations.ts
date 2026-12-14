import type { NormalizedDate, NormalizedPlacement } from "./temporal.js";
import { timeScale, type TimeDomain } from "./timeline-viewport.js";

export function describePlacement(placement: NormalizedPlacement): string {
  const date = ({ original }: NormalizedDate) => `${original.approximate ? "About " : ""}${original.value}`;
  switch (placement.kind) {
    case "point": return date(placement.date);
    case "uncertain": return `Uncertain: ${date(placement.earliest)} to ${date(placement.latest)}`;
    case "unplaced": return "Date not supplied";
    case "interval": return `${date(placement.start)} to ${
      placement.end.kind === "known" ? date(placement.end.date) :
        placement.end.kind === "ongoing" ? "ongoing" : "an unknown end"}`;
  }
}

export function formatDay(day: number): string {
  const date = new Date(day * 86_400_000);
  return Number.isFinite(date.getTime()) ? date.toISOString().split("T")[0] ?? "" : String(day);
}

export function* timelineTicks(domain: TimeDomain, length: number) {
  const scale = timeScale(domain, length);
  const divisions = Math.max(2, Math.floor(length / 110));
  const value = (domain.end - domain.start) / divisions;
  const unit = 10 ** Math.floor(Math.log10(value));
  const step = Math.max(1, ([1, 2, 5, 10].find((n) => n * unit >= value) ?? 10) * unit);
  for (let index = 0; index <= divisions; index++) {
    const day = (Math.ceil(domain.start / step) + index) * step;
    if (!Number.isFinite(day) || day >= domain.end) break;
    yield { along: scale.project(day), label: formatDay(day) };
  }
}
