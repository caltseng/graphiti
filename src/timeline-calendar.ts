import { millisecondsPerDay } from "./temporal.js";
import type { TimeDomain } from "./timeline-viewport.js";

/** Calendar unit of an axis tick step, chosen from the visible time span and axis length. */
export type CalendarUnit = "day" | "month" | "year" | "decade" | "century" | "millennium";

export interface CalendarTick {
  /** Day offset from 1970-01-01 (proleptic Gregorian, UTC) of the tick boundary. */
  readonly day: number;
  readonly label: string;
}

export interface CalendarTicks {
  readonly unit: CalendarUnit;
  /** Tick step in units of days, months or years for `day`, `month` and year-based units respectively. */
  readonly step: number;
  readonly ticks: readonly CalendarTick[];
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const daySteps = [1, 2, 7, 14] as const;
const monthSteps = [1, 2, 3, 6] as const;
const yearSteps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000] as const;
const maximumTicks = 400;
const dateLimit = 100_000_000; // JavaScript Date's TimeClip limit in epoch days.

/** First day of an astronomical year (year 0 is 1 BCE), month 1–12. */
function dayOf(year: number, month = 1, date = 1): number {
  const value = new Date(0);
  // Date.UTC offsets years 0–99 into the 1900s.
  value.setUTCFullYear(year, month - 1, date);
  return value.getTime() / millisecondsPerDay;
}

function partsOf(day: number) {
  const value = new Date(Math.floor(day) * millisecondsPerDay);
  return { year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, date: value.getUTCDate() };
}

/** Historical year label for an astronomical year: 0 is "1 BCE", -99 is "100 BCE". */
export function formatYear(year: number): string {
  return year >= 1 ? String(year) : `${1 - year} BCE`;
}

/**
 * Format a day offset at a calendar unit's precision. Days in years 1–9999 keep ISO `YYYY-MM-DD`;
 * earlier days use the BCE era.
 */
export function formatCalendarDay(day: number, unit: CalendarUnit = "day"): string {
  if (!Number.isFinite(day) || !Number.isFinite(new Date(Math.floor(day) * millisecondsPerDay).getTime())) {
    return String(day);
  }
  const { year, month, date } = partsOf(day);
  if (unit === "month") return `${months[month - 1]} ${formatYear(year)}`;
  if (unit !== "day") return formatYear(year);
  if (year >= 1 && year <= 9999) {
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
  }
  return `${date} ${months[month - 1]} ${formatYear(year)}`;
}

function yearUnit(step: number): CalendarUnit {
  return step >= 1000 ? "millennium" : step >= 100 ? "century" : step >= 10 ? "decade" : "year";
}

/**
 * Choose calendar-aligned ticks for a visible domain so that consecutive ticks are at least
 * `minSpacing` pixels apart on an axis of `pixels` length. Year-based steps label round historical
 * years on both sides of the era boundary (…, 200 BCE, 100 BCE, 100, 200, …).
 * Throws RangeError for domains outside the UTC Date range or inputs without a finite, positive step.
 */
export function calendarTicks(domain: TimeDomain, pixels: number, minSpacing = 88): CalendarTicks {
  if (domain.start < -dateLimit || domain.end > dateLimit) {
    throw new RangeError("Calendar tick domain endpoints must be UTC day offsets within ±100,000,000 days of 1970-01-01.");
  }
  return viewportCalendarTicks(domain, pixels, minSpacing);
}

/** Keep the viewport's scale but draw ticks only where calendar dates are representable. */
export function viewportCalendarTicks(domain: TimeDomain, pixels: number, minSpacing = 88): CalendarTicks {
  const span = domain.end - domain.start;
  if (!Number.isFinite(span) || span <= 0 || !Number.isFinite(pixels) || pixels <= 0 ||
      !Number.isFinite(minSpacing) || minSpacing <= 0) {
    throw new RangeError("Calendar ticks need a finite domain with start before end and a positive axis length.");
  }
  const perDay = pixels / span;
  const start = Math.max(domain.start, -dateLimit);
  const end = Math.min(domain.end, dateLimit);
  const ticks: CalendarTick[] = [];
  const push = (day: number, unit: CalendarUnit) => {
    if (day >= start && day <= end && ticks.length < maximumTicks) {
      ticks.push({ day, label: formatCalendarDay(day, unit) });
    }
  };
  const dayStep = daySteps.find((step) => step * perDay >= minSpacing);
  if (dayStep !== undefined) {
    for (let day = Math.ceil(start / dayStep) * dayStep; day <= end && ticks.length < maximumTicks;
      day += dayStep) push(day, "day");
    return { unit: "day", step: dayStep, ticks };
  }
  const monthStep = monthSteps.find((step) => step * 28 * perDay >= minSpacing);
  if (monthStep !== undefined) {
    if (start <= end) {
      const first = partsOf(start);
      const last = partsOf(end);
      // Skip an elapsed month boundary, including the partial month at Date's lower limit.
      const firstIndex = first.year * 12 + first.month - 1 + Number(first.date > 1);
      const lastIndex = last.year * 12 + last.month - 1;
      for (let index = Math.ceil(firstIndex / monthStep) * monthStep;
        index <= lastIndex && ticks.length < maximumTicks; index += monthStep) {
        push(dayOf(Math.floor(index / 12), (((index % 12) + 12) % 12) + 1), "month");
      }
    }
    return { unit: "month", step: monthStep, ticks };
  }
  const yearStep = yearSteps.find((step) => step * 365 * perDay >= minSpacing) ??
    10 ** Math.ceil(Math.log10(minSpacing / (365.2425 * perDay)));
  if (!Number.isFinite(yearStep) || yearStep <= 0) {
    throw new RangeError("Calendar ticks need a finite, positive calendar step.");
  }
  const unit = yearUnit(yearStep);
  if (start > end) return { unit, step: yearStep, ticks };
  const first = partsOf(start);
  const firstYear = first.year + Number(first.month !== 1 || first.date !== 1);
  const lastYear = partsOf(end).year;
  if (firstYear <= 0) {
    // BCE ticks at round historical years: astronomical 1 - k·step.
    const k = Math.min(Math.floor((1 - firstYear) / yearStep), maximumTicks);
    for (let n = k; n >= 1; n--) push(dayOf(1 - n * yearStep), unit);
  }
  const startK = Math.max(1, Math.ceil(firstYear / yearStep));
  for (let n = startK; n * yearStep <= lastYear && ticks.length < maximumTicks; n++) push(dayOf(n * yearStep), unit);
  return { unit, step: yearStep, ticks };
}

/**
 * The tick boundary nearest `day` for the viewport's axis step, such as a
 * decade or century, so a settling view rests on a round calendar unit.
 */
export function snapCalendarDay(day: number, domain: TimeDomain, pixels: number, minSpacing = 88): number {
  const { unit, step } = viewportCalendarTicks(domain, pixels, minSpacing);
  if (day < -dateLimit || day > dateLimit) return day;
  const nearest = (a: number, b: number) => Math.abs(a - day) <= Math.abs(b - day) ? a : b;
  const snap = (candidates: number[]) => {
    const valid = candidates.filter(Number.isFinite);
    return valid.length ? valid.reduce(nearest) : day;
  };
  if (unit === "day") return Math.round(day / step) * step;
  const { year, month } = partsOf(day);
  if (unit === "month") {
    const at = (index: number) => dayOf(Math.floor(index / 12), (((index % 12) + 12) % 12) + 1);
    const index = Math.floor((year * 12 + month - 1) / step) * step;
    return snap([at(index), at(index + step)]);
  }
  // Year ticks fall on n·step for CE years and 1 - n·step (astronomical) for BCE years, n ≥ 1.
  const ce = Math.floor(year / step);
  const bce = Math.floor((1 - year) / step);
  return snap([ce * step, (ce + 1) * step].filter((candidate) => candidate >= step)
    .concat([1 - bce * step, 1 - (bce + 1) * step].filter((candidate) => candidate <= 1 - step))
    .map((candidate) => dayOf(candidate)));
}

/** Human-readable inclusive range for a visible domain at the precision of its axis unit. */
export function formatCalendarRange(domain: TimeDomain, unit: CalendarUnit): string {
  const precision = unit === "day" || unit === "month" ? unit : "year";
  return `${formatCalendarDay(Math.floor(domain.start), precision)} \u2013 ${
    formatCalendarDay(Math.ceil(domain.end) - 1, precision)}`;
}
