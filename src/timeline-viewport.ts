export interface TimeDomain {
  readonly start: number;
  readonly end: number;
}

export type TimelineOrientation = "horizontal" | "vertical";

export type TimelineSelection =
  | { readonly kind: "node" | "edge"; readonly id: string }
  | null;

export interface TimelineView {
  readonly version: 1;
  readonly orientation: TimelineOrientation;
  readonly domain: TimeDomain;
  readonly selection: TimelineSelection;
  /** Omit to show all lanes (subject to any host column filter). */
  readonly focusedLane?: string;
}

export interface DomainChange {
  readonly domain: TimeDomain;
  readonly clamped: boolean;
}

function span(domain: TimeDomain): number {
  const length = domain.end - domain.start;
  if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(1 / length)) {
    throw new RangeError("Expected a finite, representable time domain with start before end.");
  }
  return length;
}

export function fitDomain(extent: TimeDomain): TimeDomain {
  span(extent);
  return { start: extent.start, end: extent.end };
}

export function clampDomain(requested: TimeDomain, extent: TimeDomain, minSpan = 1): DomainChange {
  const requestedSpan = span(requested);
  const fullSpan = span(extent);
  if (!Number.isFinite(minSpan) || minSpan <= 0) {
    throw new RangeError("Minimum time span must be finite and positive.");
  }
  const width = Math.min(fullSpan, Math.max(minSpan, requestedSpan));
  if (requestedSpan === width && requested.start >= extent.start && requested.end <= extent.end) {
    return { domain: fitDomain(requested), clamped: false };
  }
  const start = Math.max(extent.start, Math.min(extent.end - width, requested.start + (requestedSpan - width) / 2));
  const domain = width === fullSpan
    ? fitDomain(extent)
    : { start, end: Math.min(extent.end, start + width) };
  span(domain);
  return { domain, clamped: true };
}

export function clampTimeWindow(start: number, end: number, width: number, extent: TimeDomain,
  minSpan = 1): DomainChange {
  const requestedSpan = end - start;
  if (requestedSpan > 0 && Number.isFinite(requestedSpan) && Number.isFinite(1 / requestedSpan)) {
    return clampDomain({ start, end }, extent, minSpan);
  }
  // Translation or zoom can round endpoints together or overflow before the extent clamp.
  const fullSpan = span(extent);
  if (Number.isNaN(start) || !Number.isFinite(width) || width <= 0 || !Number.isFinite(minSpan) || minSpan <= 0) {
    throw new RangeError("Expected a positive finite time window and minimum span.");
  }
  const boundedWidth = Math.min(fullSpan, Math.max(minSpan, width));
  const boundedStart = Math.max(extent.start, Math.min(extent.end - boundedWidth, start + (width - boundedWidth) / 2));
  const boundedEnd = Math.min(extent.end, boundedStart + boundedWidth);
  const domain = boundedWidth === fullSpan || boundedEnd <= boundedStart
    ? fitDomain(extent)
    : { start: boundedStart, end: boundedEnd };
  return { domain, clamped: true };
}

export function timeScale(domain: TimeDomain, pixels: number) {
  const scale = linearTimeScale(domain, pixels);
  return { project: (day: number) => finiteCoordinate(scale.project(day)), invert: scale.invert };
}

function finiteCoordinate(coordinate: number) {
  if (!Number.isFinite(coordinate)) throw new RangeError("Timeline projection produced a non-finite coordinate.");
  return coordinate;
}

function linearTimeScale(domain: TimeDomain, pixels: number) {
  const width = span(domain);
  if (!Number.isFinite(pixels) || pixels <= 0) {
    throw new RangeError("Viewport time-axis size must be finite and positive.");
  }
  return {
    project: (day: number) => ((day - domain.start) / width) * pixels,
    invert: (pixel: number) => finiteCoordinate(domain.start + (pixel / pixels) * width),
  };
}

/** Keep distant browser geometry offscreen without overflowing its coordinate arithmetic. */
export function renderTimeScale(domain: TimeDomain, pixels: number) {
  const scale = linearTimeScale(domain, pixels);
  const limit = Math.max(pixels, 2 ** 40);
  return {
    project: (day: number) => finiteCoordinate(Math.max(-limit, Math.min(limit, scale.project(day)))),
    invert: scale.invert,
  };
}

export function panDomain(domain: TimeDomain, deltaDays: number, extent: TimeDomain, minSpan = 1): DomainChange {
  if (!Number.isFinite(deltaDays)) throw new RangeError("Pan distance must be finite.");
  return clampTimeWindow(domain.start + deltaDays, domain.end + deltaDays, span(domain), extent, minSpan);
}

/** A factor greater than one zooms in; the anchor is a fraction of the visible axis. */
export function zoomDomain(
  domain: TimeDomain, factor: number, anchor: number, extent: TimeDomain, minSpan = 1,
): DomainChange {
  if (!Number.isFinite(factor) || factor <= 0 || !Number.isFinite(anchor) || anchor < 0 || anchor > 1) {
    throw new RangeError("Expected a positive finite zoom factor and an anchor fraction between 0 and 1.");
  }
  if (!Number.isFinite(minSpan) || minSpan <= 0) {
    throw new RangeError("Minimum time span must be finite and positive.");
  }
  const width = span(domain);
  const requestedWidth = width / factor;
  const nextWidth = Math.min(span(extent), Math.max(minSpan, requestedWidth));
  const anchorDay = domain.start + width * anchor;
  const next = clampTimeWindow(
    anchorDay - nextWidth * anchor, anchorDay + nextWidth * (1 - anchor), nextWidth, extent, minSpan,
  );
  return { ...next, clamped: next.clamped || nextWidth !== requestedWidth };
}

export function revealDomain(
  domain: TimeDomain, bounds: TimeDomain, extent: TimeDomain, minSpan = 1,
): DomainChange {
  const width = Math.max(span(domain), span(bounds));
  if (bounds.start >= domain.start && bounds.end <= domain.end) return clampDomain(domain, extent, minSpan);
  const start = Math.max(bounds.end - width, Math.min(bounds.start, domain.start));
  return clampDomain({ start, end: start + width }, extent, minSpan);
}

export function parseTimelineView(input: unknown): TimelineView {
  if (typeof input !== "object" || input === null ||
      !("version" in input) || input.version !== 1 ||
      !("orientation" in input) || (input.orientation !== "horizontal" && input.orientation !== "vertical") ||
      !("domain" in input) || typeof input.domain !== "object" || input.domain === null ||
      !("start" in input.domain) || typeof input.domain.start !== "number" ||
      !("end" in input.domain) || typeof input.domain.end !== "number" ||
      !("selection" in input)) {
    throw new TypeError("Expected a version 1 timeline view with orientation, domain and selection.");
  }
  const focusedLane = "focusedLane" in input ? input.focusedLane : undefined;
  if (focusedLane !== undefined && (typeof focusedLane !== "string" || !focusedLane.trim())) {
    throw new TypeError("Expected a nonblank timeline lane ID.");
  }
  return {
    version: 1, orientation: input.orientation,
    domain: fitDomain({ start: input.domain.start, end: input.domain.end }),
    selection: parseSelection(input.selection),
    ...(focusedLane === undefined ? {} : { focusedLane }),
  };
}

function parseSelection(selection: unknown): TimelineSelection {
  if (selection === null) return null;
  if (typeof selection !== "object" ||
      !("kind" in selection) || (selection.kind !== "node" && selection.kind !== "edge") ||
      !("id" in selection) || typeof selection.id !== "string" || !selection.id.trim()) {
    throw new TypeError("Expected a timeline node/edge selection with a nonblank ID, or null.");
  }
  return { kind: selection.kind, id: selection.id };
}
