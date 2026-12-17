import { wheelDeltaPixels } from "./wheel.js";

interface Point {
  x: number;
  y: number;
}

interface GestureOptions<Sample> {
  sample(event: PointerEvent): Sample;
  project(sample: Sample): Point;
  move(from: Point, to: Point): void;
  endDrag?(commit: boolean): void;
  startPinch(at: Point): (to: Point, factor: number) => void;
  endPinch?(): void;
  zoom(event: WheelEvent, factor: number): void;
  ignoreWheel(event: WheelEvent): boolean;
  /** Receives wheel zoom; defaults to the surface. */
  wheelTarget?: HTMLElement;
  captureOnDown?(event: PointerEvent): boolean;
  nativeTouchScroll?(): boolean;
  suppressOnCancel?: boolean;
  draggingClass: string;
  /** Added a frame after a drag starts, so a restyle it causes does not land in the drag's first frame. */
  grabbingClass?: string;
}

function pair(a: Point, b: Point) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

export function bindPanZoomGestures<Sample extends object>(
  surface: HTMLElement, signal: AbortSignal, options: GestureOptions<Sample>,
) {
  const pointers = new Map<number, Sample>();
  const extraTouches = new Set<number>();
  const active = () => pointers.size > 0 || extraTouches.size > 0;
  let press: Sample | undefined;
  let input = "";
  let dragging = false;
  let commitDrag = false;
  let suppressClick = false;
  let pinch: { distance: number; move: (to: Point, factor: number) => void } | undefined;

  function capture(id: number) {
    if (!surface.hasPointerCapture(id)) surface.setPointerCapture(id);
  }
  function rebase() {
    const [a, b] = pointers.values();
    if (!a || !b) return;
    const start = pair(options.project(a), options.project(b));
    pinch = { distance: start.distance, move: options.startPinch(start) };
  }
  function endPinch() {
    if (pinch) options.endPinch?.();
    pinch = undefined;
  }
  function stopDrag() {
    dragging = false;
    surface.classList.remove(options.draggingClass);
    if (grabFrame) surface.ownerDocument.defaultView?.cancelAnimationFrame(grabFrame);
    grabFrame = 0;
    if (options.grabbingClass) surface.classList.remove(options.grabbingClass);
  }
  let grabFrame = 0;
  function grab() {
    const { grabbingClass } = options;
    const win = surface.ownerDocument.defaultView;
    if (!grabbingClass || grabFrame || surface.classList.contains(grabbingClass) || !win) return;
    // A frame requested from an input event runs before that event's own rendering, so wait for the next one.
    grabFrame = win.requestAnimationFrame(() => {
      grabFrame = win.requestAnimationFrame(() => {
        grabFrame = 0;
        if (dragging) surface.classList.add(grabbingClass);
      });
    });
  }
  function clear() {
    const ids = [...pointers.keys(), ...extraTouches];
    if (ids.length && options.suppressOnCancel) suppressClick = true;
    pointers.clear();
    extraTouches.clear();
    press = undefined;
    endPinch();
    const wasDragging = dragging;
    stopDrag();
    if (wasDragging) options.endDrag?.(false);
    for (const id of ids) {
      if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    }
  }
  surface.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || (active() && (input !== "touch" || event.pointerType !== "touch"))) return;
    if (pointers.size >= 2 || (!pointers.size && extraTouches.size)) {
      // Extra contacts don't drive the camera, but they still delay release.
      extraTouches.add(event.pointerId);
      capture(event.pointerId);
      return;
    }
    const sample = options.sample(event);
    if (!pointers.size) {
      suppressClick = false;
      input = event.pointerType;
      press = sample;
    }
    pointers.set(event.pointerId, sample);
    if (pointers.size === 2) {
      press = undefined;
      dragging = suppressClick = true;
      for (const id of pointers.keys()) capture(id);
      rebase();
    } else if (options.captureOnDown?.(event)) {
      capture(event.pointerId);
    }
  }, { signal });
  surface.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const sample = options.sample(event);
    // Keep the latest contact for a pinch even while measuring drag slop from the press.
    pointers.set(event.pointerId, sample);
    if (input === "touch" && !dragging && pointers.size === 1 && options.nativeTouchScroll?.()) return;
    const before = options.project(press ?? last);
    const after = options.project(sample);
    if (!dragging && Math.hypot(after.x - before.x, after.y - before.y) < 5) return;
    press = undefined;
    dragging = suppressClick = true;
    capture(event.pointerId);
    surface.classList.add(options.draggingClass);
    grab();
    if (pinch) {
      for (const [id, other] of pointers) {
        if (id === event.pointerId) continue;
        const current = pair(after, options.project(other));
        pinch.move(current, current.distance / pinch.distance);
        return;
      }
    }
    options.move(before, after);
  }, { signal });
  function end(event: PointerEvent) {
    // Implicit touch capture can transfer from a child to the surface.
    if (event.type === "lostpointercapture" && event.target !== surface) return;
    const tracked = pointers.delete(event.pointerId);
    if (!tracked && !extraTouches.delete(event.pointerId)) return;
    if (event.type !== "pointerup" && options.suppressOnCancel) suppressClick = true;
    if (tracked) {
      endPinch();
      // Surplus touches can delay release but don't decide whether the drag commits.
      if (!pointers.size) commitDrag = event.type === "pointerup";
    }
    if (!active()) {
      press = undefined;
      const wasDragging = dragging;
      stopDrag();
      if (wasDragging) options.endDrag?.(commitDrag);
    }
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    surface.addEventListener(type, end, { signal });
  }
  surface.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch" && !surface.hasPointerCapture(event.pointerId)) end(event);
  }, { signal });
  surface.addEventListener("click", (event) => {
    if (!suppressClick || !event.detail) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, signal });
  (options.wheelTarget ?? surface).addEventListener("wheel", (event) => {
    if (!event.cancelable || event.shiftKey || !event.deltaY || options.ignoreWheel(event)) return;
    event.preventDefault();
    const delta = wheelDeltaPixels(event, 240);
    options.zoom(event, Math.exp(-Math.max(-240, Math.min(240, delta)) / 240));
  }, { passive: false, signal });
  return { clear, rebase, active };
}
