import { svgEl } from "./dom.js";
import { interruptibleAnimation, motionEasing, motionTiming, type MotionController } from "./motion.js";
import { timelineTransitionProgress, type TimelineLevel } from "./timeline-level.js";
import { parseActionKey } from "./timeline-action.js";
import type { TimeDomain, TimelineOrientation } from "./timeline.js";

export type ZoomInput = "step" | "wheel" | "pinch";

export interface MotionFrame {
  readonly level: TimelineLevel;
  readonly domain: TimeDomain;
  readonly orientation: TimelineOrientation;
  readonly length: number;
  readonly inset: number;
  readonly phone: boolean;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

type Part = {
  readonly key: string;
  readonly kind: "label" | "shape" | "wire" | "context";
  readonly variant: string;
  readonly node: HTMLElement | SVGElement;
  readonly ids?: readonly string[];
};
type Snapshot = { readonly part: Part; readonly box: Box; readonly ghost: Element | undefined };

function landmarkIds(parts: readonly Part[]) {
  return new Set(parts
    .filter(({ node }) => node.matches(".gt-overview-event, .gt-phone-row[data-kind='edge']"))
    .map(({ key }) => parseActionKey(key)?.id));
}

// `keep` runs before any per-part read, so a dense plot pays only for the parts inside the clip.
function parts(surface: HTMLElement, level: boolean, overviewSwap: boolean, keep: (node: Element) => boolean): Part[] {
  const result: Part[] = [];
  if (level) {
    for (const node of surface.querySelectorAll<HTMLElement>(
      ".gt-label:not(.gt-hit), .gt-edge-label, .gt-group-heading, .gt-event-label, button[data-gt-action].gt-phone-row",
    )) {
      if (!keep(node)) continue;
      const key = node.dataset.gtAction ?? node.dataset.gtGroupShape;
      if (!key) continue;
      result.push({ key, kind: "label", variant: `${node.className} ${node.dataset.kind ?? ""} ${node.textContent}`, node });
    }
    const graphicSelector = overviewSwap ? "rect[data-gt-group-shape], [data-route-ids]" : "rect[data-gt-group-shape]";
    for (const node of surface.querySelectorAll<SVGElement>(graphicSelector)) {
      if (!keep(node)) continue;
      const key = node.dataset.gtGroupShape;
      if (key) result.push({ key, kind: "shape", variant: node.getAttribute("class") ?? "", node });
      else if (node.dataset.routeIds) result.push({
        key: node.dataset.routeIds, kind: "wire", variant: "", node, ids: JSON.parse(node.dataset.routeIds),
      });
    }
  }
  for (const node of surface.querySelectorAll<SVGLineElement>("line[data-gt-context]")) {
    if (keep(node)) result.push({ key: node.dataset.gtContext!, kind: "context", variant: "", node });
  }
  return result;
}

function boxOf(node: Element, origin: DOMRect): Box {
  const rect = node.getBoundingClientRect();
  return { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height };
}

const textStyle = "color background-color border border-radius box-shadow padding font letter-spacing line-height text-align white-space overflow overflow-wrap display margin".split(" ");
const inkStyle = "fill fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray opacity".split(" ");

// Ghosts contain paint only: no IDs, interactive roles, selectors or focusable copies.
function visualCopy(node: Element, win: Window): Element {
  const svg = node instanceof SVGElement;
  const copy = svg ? svgEl(node.ownerDocument, node.localName) : node.ownerDocument.createElement("span");
  if (svg) {
    for (const { name, value } of node.attributes) {
      if (!/^(?:class|id|style|data-|aria-|tabindex|role)/.test(name)) copy.setAttribute(name, value);
    }
  }
  const style = win.getComputedStyle(node);
  copy.style.cssText = (svg ? inkStyle : textStyle).map((key) => `${key}:${style.getPropertyValue(key)};`).join("");
  for (const child of node.childNodes) {
    copy.append(child instanceof Element ? visualCopy(child, win) : child.cloneNode(false));
  }
  return copy;
}

const place = (node: HTMLElement, box: Box) => {
  Object.assign(node.style, { position: "absolute", boxSizing: "border-box", margin: "0",
    left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
};

function reproject(old: MotionFrame, next: MotionFrame) {
  const sameAxis = old.orientation === next.orientation && !old.phone && !next.phone;
  const pixelsPerDay = next.length / (next.domain.end - next.domain.start);
  const scale = sameAxis ? pixelsPerDay * (old.domain.end - old.domain.start) / old.length : 1;
  const offset = sameAxis ? next.inset + (old.domain.start - next.domain.start) * pixelsPerDay - old.inset * scale : 0;
  const along = (at: number) => at * scale + offset;
  const vertical = old.orientation === "vertical";
  return {
    box(box: Box, resize: boolean): Box {
      return vertical ? { ...box, y: along(box.y), height: box.height * (resize ? scale : 1) } :
        { ...box, x: along(box.x), width: box.width * (resize ? scale : 1) };
    },
    svg(panel: number) {
      return vertical ? `matrix(1 0 0 ${scale} 0 ${panel + along(old.inset)})` :
        `matrix(${scale} 0 0 1 ${along(old.inset)} ${panel})`;
    },
  };
}

export function bindTimelineMotion(surface: HTMLElement, win: Window, motion: MotionController, settled?: () => void) {
  const doc = surface.ownerDocument;
  let overlay: HTMLElement | undefined;
  type Capture = { readonly from: MotionFrame; readonly parts: readonly Snapshot[]; readonly level: boolean;
    readonly overviewSwap: boolean };
  let transition: {
    source: Capture; input: ZoomInput; duration: number;
    progress: number; settling: boolean; startProgress: number;
  } | undefined;
  let animations: Animation[] = [];
  let marked: Element[] = [];
  let wheelEnd = 0;
  const clearPaint = () => {
    animations.forEach((animation) => animation.cancel());
    animations = [];
    for (const node of marked) node.removeAttribute("data-gt-motion-part");
    marked = [];
    overlay?.remove();
    overlay = undefined;
    surface.removeAttribute("data-motion");
  };
  const stop = () => {
    const ending = transition !== undefined || animations.length > 0;
    settle?.stop();
    settle = undefined;
    if (wheelEnd) win.clearTimeout(wheelEnd);
    wheelEnd = 0;
    transition = undefined;
    clearPaint();
    if (ending) settled?.();
  };
  const seek = () => {
    if (!transition) return;
    const time = transition.progress * transition.duration;
    for (const animation of animations) animation.currentTime = time;
  };
  const play = () => {
    seek();
    animations.forEach((animation) => animation.play());
  };
  let settle: ReturnType<typeof interruptibleAnimation> | undefined;
  const finish = () => {
    if (!transition || transition.settling) return;
    const active = transition;
    active.settling = true;
    play();
    settle = interruptibleAnimation(win, active.progress, (value) => {
      active.progress = value;
    });
    settle.to(1, active.duration * (1 - active.progress), undefined, stop);
  };
  const clipBounds = () => {
    const { left, top, right, bottom } = surface.parentElement!.getBoundingClientRect();
    return { left: Math.max(0, left), top: Math.max(0, top), right: Math.min(win.innerWidth, right),
      bottom: Math.min(win.innerHeight, bottom) };
  };
  const visible = (rect: DOMRect, clip: ReturnType<typeof clipBounds>) =>
    rect.right >= clip.left && rect.left <= clip.right && rect.bottom >= clip.top && rect.top <= clip.bottom;
  const capture = (from: MotionFrame, to: TimelineLevel): Capture | undefined => {
    if (!motion.enabled("transitions")) return;
    const level = from.level !== to;
    const overviewSwap = level && (from.level === "overview" || to === "overview");
    const clip = clipBounds();
    if (clip.top > clip.bottom || clip.left > clip.right) return;
    const origin = surface.getBoundingClientRect();
    const svgBox = new Map<SVGSVGElement, Box>();
    const rects = new Map<Element, DOMRect>();
    const candidates = parts(surface, level, overviewSwap, (node) => {
      const rect = node.getBoundingClientRect();
      if (!visible(rect, clip)) return false;
      rects.set(node, rect);
      return true;
    }).map((part) => ({ part, rect: rects.get(part.node)! }));
    const landmarks = from.level === "overview" && overviewSwap ? landmarkIds(candidates.map(({ part }) => part)) : undefined;
    return { from, level, overviewSwap, parts: candidates.flatMap(({ part, rect }) => {
      // On exit from overview, only wires associated with a visible landmark can fade.
      if (part.kind === "wire" && landmarks && !part.ids?.some((id) => landmarks.has(id))) return [];
      let box = { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height };
      if (part.node instanceof SVGElement && part.kind !== "shape") {
        const svg = part.node.ownerSVGElement!;
        box = svgBox.get(svg) ?? boxOf(svg, origin);
        svgBox.set(svg, box);
      }
      return [{ part, box, ghost: part.kind !== "shape" ? visualCopy(part.node, win) : undefined }];
    }) };
  };
  const paint = (source: Capture | undefined, target: MotionFrame, input: ZoomInput) => {
    if (!motion.enabled("transitions") || !source && !transition) return;
    const reduced = motion.level() === "reduced";
    clearPaint();
    const clip = clipBounds();
    if (clip.top > clip.bottom || clip.left > clip.right) return stop();
    const origin = surface.getBoundingClientRect();
    const currentBoxes = new Map<Element, Box>();
    const current = parts(surface, source?.level === true || transition?.source.level === true,
      source?.overviewSwap === true || transition?.source.overviewSwap === true, (node) => {
      const rect = node.getBoundingClientRect();
      if (!visible(rect, clip)) return false;
      currentBoxes.set(node, { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height });
      return true;
    });
    const changedContext = source && !transition?.source.level && (
      source.parts.some(({ part }) => part.kind === "context" &&
        !current.some((next) => next.kind === part.kind && next.key === part.key)) ||
      current.some((part) => part.kind === "context" &&
        !source.parts.some(({ part: old }) => old.kind === part.kind && old.key === part.key)));
    const committed = source && (source.level || changedContext);
    if (source && committed) {
      const reversed = transition?.source.from.level === target.level && source.level ? 1 - transition.progress : 0;
      settle?.stop();
      settle = undefined;
      if (wheelEnd) win.clearTimeout(wheelEnd);
      wheelEnd = 0;
      transition = { source, input, duration: reduced ? motionTiming.reduced : motionTiming.change,
        progress: reversed, startProgress: reversed, settling: false };
    }
    if (!transition) return;
    const { source: old, duration } = transition;
    const animate = (node: Element, frames: Keyframe[]) => {
      const animation = node.animate(frames, {
        duration, easing: reduced ? motionEasing.reduced : motionEasing.legacyTransition, fill: "both",
      });
      animation.pause();
      animations.push(animation);
    };
    const previous = old.parts;
    const project = reproject(old.from, target);
    const axisCompatible = old.from.orientation === target.orientation && !old.from.phone && !target.phone;
    const morph = axisCompatible && !reduced;
    const fadeIn: Keyframe[] = [{ opacity: 0 }, { offset: 1 }];
    const fadeOut: Keyframe[] = [{ offset: 0 }, { opacity: 0 }];
    const reveal = (line: SVGLineElement): Keyframe[] => {
      const length = Math.hypot(line.x2.baseVal.value - line.x1.baseVal.value, line.y2.baseVal.value - line.y1.baseVal.value);
      return [{ strokeDasharray: String(length), strokeDashoffset: String(length) },
        { strokeDasharray: String(length), strokeDashoffset: "0" }];
    };
    const groupShape = (part: Part) => part.kind === "shape" || part.node.classList.contains("gt-group-stack");
    const oldShapes = new Map(previous.filter(({ part }) => groupShape(part)).map((item) => [item.part.key, item]));
    const newShapes = new Map(current.filter(groupShape).map((part) => [part.key, part]));
    const foldSources = new Map<string, Snapshot>();
    const foldTargets = new Map<string, Part>();
    const members = (key: string): readonly string[] => {
      const action = parseActionKey(key);
      return action?.kind === "group" ? action.members : [];
    };
    for (const [key, item] of oldShapes) {
      if (!item.part.node.classList.contains("gt-group-region")) for (const id of members(key)) foldSources.set(id, item);
    }
    for (const [key, part] of newShapes) {
      if (!part.node.classList.contains("gt-group-region")) for (const id of members(key)) foldTargets.set(id, part);
    }
    const counterpart = (part: Part) => `${part.kind}:${part.key}`;
    const oldByKey = new Map(previous.filter(({ part }) => part.kind !== "wire").map((item) =>
      [counterpart(item.part), item]));
    const newByKey = new Map(current.filter(({ kind }) => kind !== "wire").map((part) =>
      [counterpart(part), part]));
    const overviewSwap = (old.from.level === "overview") !== (target.level === "overview");
    const landmarks = landmarkIds(old.from.level === "overview" ? previous.map(({ part }) => part) : current);
    const wireFades = (part: Part) => overviewSwap && part.ids?.some((id) => landmarks.has(id));
    const shift = (from: Box, to: Box) => `translate(${from.x - to.x}px, ${from.y - to.y}px)`;
    overlay = doc.createElement("div");
    overlay.className = "gt-motion";
    overlay.inert = true;
    overlay.setAttribute("aria-hidden", "true");
    const svg = svgEl(doc, "svg");
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    overlay.append(svg);
    for (const item of previous) {
      const { part, box, ghost } = item;
      const next = newByKey.get(counterpart(part));
      const same = next?.variant === part.variant && axisCompatible;
      if (same || (part.kind === "wire" && !wireFades(part))) continue;
      const nextShape = newShapes.get(part.key);
      if (part.kind === "shape" || (morph && groupShape(part) && nextShape)) {
        const from = project.box(box, part.kind === "shape");
        const shape = doc.createElement("span");
        shape.className = "gt-motion-outline";
        place(shape, from);
        overlay.append(shape);
        if (morph && nextShape && from.width > 0 && from.height > 0) {
          const to = currentBoxes.get(nextShape.node)!;
          shape.style.transformOrigin = "top left";
          animate(shape, [{ opacity: 1 }, { opacity: 0,
            transform: `${shift(to, from)} scale(${to.width / from.width}, ${to.height / from.height})` }]);
        } else animate(shape, fadeOut);
      }
      if (ghost instanceof HTMLElement && part.kind === "label") {
        const from = project.box(box, false);
        place(ghost, from);
        overlay.append(ghost);
        const action = parseActionKey(part.key);
        const fold = action?.kind === "node" ? foldTargets.get(action.id) : undefined;
        const to = morph && (fold || next && !part.node.classList.contains("gt-edge-label")) ?
          currentBoxes.get((fold ?? next)!.node) : undefined;
        animate(ghost, to ? [{ opacity: 1 }, { opacity: 0, transform: shift(to, from) }] : fadeOut);
      } else if (ghost) {
        const layer = svgEl(doc, "g");
        layer.setAttribute("transform", project.svg(box.y));
        layer.append(ghost);
        svg.append(layer);
        animate(ghost, morph && ghost instanceof SVGLineElement && part.kind === "context" ?
          reveal(ghost).reverse() : fadeOut);
      }
    }
    for (const part of current) {
      const prior = oldByKey.get(counterpart(part));
      const same = prior?.part.variant === part.variant && axisCompatible;
      if (same || (part.kind === "wire" && !wireFades(part))) continue;
      const action = part.kind === "label" ? parseActionKey(part.key) : undefined;
      const fold = action?.kind === "node" ? foldSources.get(action.id) : undefined;
      const item = fold ?? oldShapes.get(part.key) ?? prior;
      const from = item && project.box(item.box, false);
      const to = part.kind === "label" && from && morph && !part.node.classList.contains("gt-edge-label")
        ? currentBoxes.get(part.node) : undefined;
      if (part.node instanceof HTMLButtonElement) {
        part.node.setAttribute("data-gt-motion-part", "");
        marked.push(part.node);
      }
      animate(part.node, morph && part.kind === "context" && part.node instanceof SVGLineElement ? reveal(part.node) :
        from && to ? [{ opacity: 0, transform: shift(from, to) }, { transform: "none" }] : fadeIn);
    }
    if (animations.length === 0) {
      stop();
      return;
    }
    surface.append(overlay);
    surface.setAttribute("data-motion", "");
    if (old.level && transition.input !== "step" && !reduced && !transition.settling) {
      const progress = timelineTransitionProgress(old.from.level, target.level, target.domain);
      // A discrete wheel notch (or a coalesced pinch event) can skip the entire
      // scrub range. Settle that jump like a step instead of flashing the new level.
      if (committed && progress >= 1) {
        finish();
        return;
      }
      transition.progress = transition.startProgress + (1 - transition.startProgress) * progress;
      if (transition.progress >= 1) {
        stop();
        return;
      }
      if (input === "wheel") {
        if (wheelEnd) win.clearTimeout(wheelEnd);
        wheelEnd = win.setTimeout(finish, motionTiming.reduced);
      }
    } else if (!transition.settling) {
      // Context-only changes can occur at a fixed span, so they have no zoom scrub range.
      finish();
      return;
    }
    if (transition?.settling) play();
    else seek();
  };
  motion.observe("transitions", stop);
  return { capture, paint, finish, stop, active: () => animations.length > 0 };
}
