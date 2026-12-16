import type { Result } from "./validation.js";

export interface CalendarDate {
  readonly value: string;
  readonly approximate?: boolean;
}

export type IntervalEnd =
  | { readonly kind: "known"; readonly date: CalendarDate }
  | { readonly kind: "ongoing" }
  | { readonly kind: "unknown" };

export type TemporalPlacement =
  | { readonly kind: "point"; readonly date: CalendarDate }
  | { readonly kind: "interval"; readonly start: CalendarDate; readonly end: IntervalEnd }
  | { readonly kind: "uncertain"; readonly earliest: CalendarDate; readonly latest: CalendarDate }
  | { readonly kind: "unplaced" };

export interface DayBounds {
  readonly firstDay: number;
  readonly afterLastDay: number;
}

export interface NormalizedDate extends DayBounds {
  readonly original: CalendarDate;
  readonly precision: "year" | "month" | "day";
  readonly anchorDay: number | null;
}

export type NormalizedIntervalEnd =
  | { readonly kind: "known"; readonly date: NormalizedDate }
  | Exclude<IntervalEnd, { kind: "known" }>;

export type NormalizedPlacement =
  | { readonly kind: "point"; readonly date: NormalizedDate }
  | { readonly kind: "interval"; readonly start: NormalizedDate; readonly end: NormalizedIntervalEnd }
  | { readonly kind: "uncertain"; readonly earliest: NormalizedDate; readonly latest: NormalizedDate; readonly window: DayBounds }
  | { readonly kind: "unplaced" };

export interface TemporalDiagnostic {
  readonly code: "missing-record" | "unsupported-date" | "invalid-bound" | "unsupported-placement" | "unsupported-ending";
  readonly id: string | null;
  readonly index: number;
  readonly field: "record" | "kind" | "date" | "start" | "end.kind" | "end.date" | "earliest" | "latest";
  readonly message: string;
}

export interface TemporalRecord<T> {
  readonly record: T;
  readonly original: TemporalPlacement | undefined;
  readonly placement: NormalizedPlacement;
}

const millisecondsPerDay = 86_400_000;
export { millisecondsPerDay };

function utcDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  // Date.UTC offsets years 0–99 into the 1900s.
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

function normalizeDate(original: CalendarDate): NormalizedDate | undefined {
  const match = /^([0-9]{4})(?:-([0-9]{2})(?:-([0-9]{2}))?)?$/.exec(original.value);
  if (!match || match[0] !== original.value) return undefined;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText ?? 1);
  const day = Number(dayText ?? 1);
  const date = utcDate(year, month, day);
  if (!year || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return undefined;
  }

  const firstDay = date.getTime() / millisecondsPerDay;
  const precision = dayText ? "day" : monthText ? "month" : "year";
  const afterLastDay = precision === "day"
    ? firstDay + 1
    : utcDate(year + (precision === "year" ? 1 : 0), month + (precision === "month" ? 1 : 0), 1)
      .getTime() / millisecondsPerDay;
  return {
    original, precision, firstDay, afterLastDay,
    anchorDay: precision === "day" && !original.approximate ? firstDay : null,
  };
}

function normalizePlacement(
  original: TemporalPlacement | undefined,
  issue: (code: TemporalDiagnostic["code"], field: TemporalDiagnostic["field"], message: string) => void,
): NormalizedPlacement | undefined {
  const read = (input: CalendarDate, field: TemporalDiagnostic["field"]) => {
    const date = normalizeDate(input);
    if (!date) {
      issue("unsupported-date", field, `Expected a Gregorian date in years 0001–9999 as YYYY, YYYY-MM or YYYY-MM-DD; got ${JSON.stringify(input.value)}.`);
    }
    return date;
  };
  if (original === undefined) return { kind: "unplaced" };
  switch (original.kind) {
    case "unplaced":
      return { kind: "unplaced" };
    case "point": {
      const date = read(original.date, "date");
      return date && { kind: "point", date };
    }
    case "uncertain": {
      const earliest = read(original.earliest, "earliest");
      const latest = read(original.latest, "latest");
      if (!earliest || !latest) return undefined;
      if (earliest.firstDay >= latest.afterLastDay) {
        issue("invalid-bound", "latest", "The latest possible day precedes the earliest possible day.");
        return undefined;
      }
      return {
        kind: "uncertain", earliest, latest,
        window: { firstDay: earliest.firstDay, afterLastDay: latest.afterLastDay },
      };
    }
    case "interval": {
      const start = read(original.start, "start");
      switch (original.end.kind) {
        case "known": {
          const date = read(original.end.date, "end.date");
          if (!start || !date) return undefined;
          if (start.firstDay >= date.afterLastDay) {
            issue("invalid-bound", "end.date", "The latest possible ending day precedes the earliest possible starting day.");
            return undefined;
          }
          return { kind: "interval", start, end: { kind: "known", date } };
        }
        case "ongoing":
        case "unknown":
          return start && { kind: "interval", start, end: original.end };
        default:
          issue("unsupported-ending", "end.kind", "Expected a known, ongoing or unknown ending.");
          return undefined;
      }
    }
    default:
      issue("unsupported-placement", "kind", "Expected a point, interval, uncertain placement or unplaced record.");
      return undefined;
  }
}

/** Normalize optional dates without annotating or filtering the caller's records. */
export function normalizeTemporal<T extends { readonly id: string }>(
  records: readonly T[],
  placementOf: (record: T) => TemporalPlacement | undefined,
): Result<readonly TemporalRecord<T>[], TemporalDiagnostic> {
  const diagnostics: TemporalDiagnostic[] = [];
  const normalized: TemporalRecord<T>[] = [];
  for (const [index, record] of records.entries()) {
    if (record === undefined) {
      diagnostics.push({
        code: "missing-record", id: null, index, field: "record",
        message: `Missing temporal record at index ${index}.`,
      });
      continue;
    }
    const original = placementOf(record);
    const placement = normalizePlacement(original, (code, field, message) => {
      diagnostics.push({ code, id: record.id, index, field, message });
    });
    if (placement) normalized.push({ record, original, placement });
  }
  return diagnostics.length ? { ok: false, diagnostics } : { ok: true, value: normalized };
}
