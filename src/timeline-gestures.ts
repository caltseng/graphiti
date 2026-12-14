interface Position {
  readonly along: number;
  readonly cross: number;
}

interface GestureCamera {
  position(event: PointerEvent | WheelEvent): Position;
  move(from: number, to: number, factor: number, cross: number): void;
}

export function bindTimelineGestures(surface: HTMLElement, camera: GestureCamera, signal: AbortSignal): () => void {
  const pointers = new Map<number, Position>();
  let moving = false;
  let suppressClick = false;
  let input = "";
  const capture = (id: number) => {
    if (!surface.hasPointerCapture(id)) surface.setPointerCapture(id);
  };
  const clear = () => {
    for (const id of pointers.keys()) {
      if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    }
    pointers.clear();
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
    pointers.set(event.pointerId, camera.position(event));
    if (pointers.size === 2) {
      moving = suppressClick = true;
      for (const id of pointers.keys()) capture(id);
    } else if (input !== "touch" && !(event.target instanceof Element && event.target.closest("button"))) {
      capture(event.pointerId);
    }
  }, { signal });
  surface.addEventListener("pointermove", (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const after = camera.position(event);
    if (!moving && Math.hypot(after.along - before.along, after.cross - before.cross) < 5) return;
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, after);
    moving = suppressClick = true;
    capture(event.pointerId);
    surface.classList.add("is-panning");
    if (!other) {
      camera.move(before.along, after.along, 1, after.cross - before.cross);
      return;
    }
    const distance = (p: Position) => Math.max(12, Math.hypot(p.along - other.along, p.cross - other.cross));
    camera.move((before.along + other.along) / 2, (after.along + other.along) / 2,
      distance(after) / distance(before), (after.cross - before.cross) / 2);
  }, { signal });
  const release = (event: PointerEvent) => {
    // Implicit touch capture may move from a child control to the surface.
    if (event.type === "lostpointercapture" && event.target !== surface) return;
    if (!pointers.delete(event.pointerId)) return;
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
    event.preventDefault();
    const at = camera.position(event).along;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1);
    camera.move(at, at, Math.exp(-Math.max(-240, Math.min(240, delta)) / 240), 0);
  }, { passive: false, signal });
  return clear;
}
