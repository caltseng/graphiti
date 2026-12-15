interface Position {
  readonly along: number;
  readonly cross: number;
}

interface GestureCamera {
  position(event: PointerEvent | WheelEvent): Position;
  /** Drag: translate the domain so the date at from follows the pointer to to. */
  move(from: number, to: number, cross: number): void;
  /** Wheel: scale the domain about the date at at. */
  zoom(at: number, factor: number): void;
  startPinch(at: number): (to: number, factor: number, cross: number) => void;
  endPinch(): void;
}

function pinchPosition(a: Position, b: Position) {
  return {
    along: (a.along + b.along) / 2,
    cross: (a.cross + b.cross) / 2,
    distance: Math.max(12, Math.hypot(a.along - b.along, a.cross - b.cross)),
  };
}

export function bindTimelineGestures(surface: HTMLElement, camera: GestureCamera, signal: AbortSignal) {
  // Keep each pointer's latest event, not its position: a repaint can scroll the plot between
  // samples, so positions are read in the current frame.
  const pointers = new Map<number, PointerEvent>();
  let pinch: { start: ReturnType<typeof pinchPosition>; move: ReturnType<GestureCamera["startPinch"]> } | undefined;
  let moving = false;
  let suppressClick = false;
  let input = "";
  const capture = (id: number) => {
    if (!surface.hasPointerCapture(id)) surface.setPointerCapture(id);
  };
  const rebase = () => {
    const [a, b] = pointers.values();
    if (!a || !b) return;
    const start = pinchPosition(camera.position(a), camera.position(b));
    pinch = { start, move: camera.startPinch(start.along) };
  };
  const endPinch = () => {
    if (pinch) camera.endPinch();
    pinch = undefined;
  };
  const clear = () => {
    for (const id of pointers.keys()) {
      if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    }
    pointers.clear();
    endPinch();
    moving = false;
    surface.classList.remove("is-panning");
  };
  surface.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size >= 2 || (pointers.size &&
        (input !== "touch" || event.pointerType !== "touch"))) return;
    if (!pointers.size) {
      suppressClick = false;
      input = event.pointerType;
    }
    pointers.set(event.pointerId, event);
    if (pointers.size === 2) {
      moving = suppressClick = true;
      for (const id of pointers.keys()) capture(id);
      rebase();
    } else if (input !== "touch" && !(event.target instanceof Element && event.target.closest("button"))) {
      capture(event.pointerId);
    }
  }, { signal });
  surface.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    if (input === "touch" && !moving && pointers.size === 1 && surface.hasAttribute("data-time-scroll")) return;
    const before = camera.position(last);
    const after = camera.position(event);
    if (!moving && Math.hypot(after.along - before.along, after.cross - before.cross) < 5) return;
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, event);
    moving = suppressClick = true;
    capture(event.pointerId);
    surface.classList.add("is-panning");
    if (other && pinch) {
      const current = pinchPosition(after, camera.position(other));
      pinch.move(current.along, current.distance / pinch.start.distance, current.cross - pinch.start.cross);
    } else {
      camera.move(before.along, after.along, after.cross - before.cross);
    }
  }, { signal });
  const release = (event: PointerEvent) => {
    // Implicit touch capture may move from a child control to the surface.
    if (event.type === "lostpointercapture" && event.target !== surface) return;
    if (!pointers.delete(event.pointerId)) return;
    endPinch();
    if (!pointers.size) clear();
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    surface.addEventListener(type, release, { signal });
  }
  surface.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch" && !surface.hasPointerCapture(event.pointerId)) release(event);
  }, { signal });
  surface.addEventListener("click", (event) => {
    if (suppressClick && event.detail !== 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, { capture: true, signal });
  surface.addEventListener("wheel", (event) => {
    if (!event.cancelable || event.shiftKey || event.deltaY === 0) return;
    if (!event.ctrlKey && surface.hasAttribute("data-time-scroll") && Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    if (surface.hasAttribute("data-page-scroll") && !event.ctrlKey &&
        (surface.hasAttribute("data-phone-overview") || !surface.contains(surface.ownerDocument.activeElement))) return;
    event.preventDefault();
    const at = camera.position(event).along;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1);
    camera.zoom(at, Math.exp(-Math.max(-240, Math.min(240, delta)) / 240));
  }, { passive: false, signal });
  return { clear, rebase };
}
