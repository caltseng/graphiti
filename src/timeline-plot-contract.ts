import type { LabelSize, Point, TimeDomain } from "./timeline.js";
import type { TimelineMark } from "./timeline.js";
import type { TimelineLevel } from "./timeline-level.js";
import type { TimelineKeyContribution } from "./timeline-key.js";

export type PlotAction = (
  kind: "node" | "edge" | "group" | "route", id: string, name: string, text?: string,
) => HTMLButtonElement;

export type PlotElement = <K extends keyof SVGElementTagNameMap>(
  tag: K, attrs: Record<string, string | number>, parent?: Node,
) => SVGElementTagNameMap[K];

export type PlotLabel = (button: HTMLElement, x: number, y: number, label: LabelSize, parent?: Node) => void;

export interface PlotMarks {
  readonly vertical: boolean;
  readonly length: number;
  readonly group: SVGGElement;
  readonly element: PlotElement;
  readonly point: (along: number, cross: number) => Point;
  readonly line: (a: Point, b: Point, name: string, parent?: Node) => SVGLineElement;
  readonly visible: (along: number) => boolean;
  readonly within: (along: number) => number;
  readonly band: (start: number, end: number, cross: number, type: string) => SVGLineElement | undefined;
  /**
   * Off-view parts of a time range, up to one view length beyond each edge. They are drawn in the
   * `.gt-overscan` layer, which is shown only while a drag or glide translates the drawing.
   */
  readonly outside: (start: number, end: number) => readonly (readonly [number, number])[];
  readonly overscan: SVGGElement;
  readonly noteEncoding: (entry: TimelineKeyContribution) => void;
}

export interface MarkRenderer<N> {
  readonly level: TimelineLevel;
  readonly frame: PlotMarks;
  readonly mark: TimelineMark<N>;
  readonly role: string | undefined;
  readonly detail?: { readonly domain: TimeDomain; readonly text: string; readonly fullName: string };
  readonly action: PlotAction;
  readonly placeCard: (control: HTMLButtonElement, rect: Point & LabelSize) => void;
  readonly placeHit: (control: HTMLButtonElement) => void;
  readonly renderFoundation: () => void;
}
