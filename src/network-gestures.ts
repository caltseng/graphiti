import type { NetworkPoint } from "./network.js";

interface GestureCamera {
  move(from: NetworkPoint, to: NetworkPoint): void;
  pinch(at: NetworkPoint): (to: NetworkPoint, factor: number) => void;
  zoom(at: NetworkPoint, factor: number): void;
}

function pair(a: NetworkPoint, b: NetworkPoint) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}

export function bindNetworkGestures(surface: HTMLElement, signal: AbortSignal, camera: GestureCamera) {
  const pointers = new Map<number, NetworkPoint>();
  const local = (event: PointerEvent | WheelEvent) => {
    const box = surface.getBoundingClientRect();
    return { x: event.clientX - box.left - surface.clientLeft, y: event.clientY - box.top - surface.clientTop };
  };
  let input = "";
  let dragging = false;
  let suppressClick = false;
  let pinch: { distance: number; move: ReturnType<GestureCamera["pinch"]> } | undefined;
  function capture(id: number) {
    if (!surface.hasPointerCapture(id)) surface.setPointerCapture(id);
  }
  function stopDrag() {
    dragging = false;
    surface.classList.remove("gn-dragging");
  }
  function cancel() {
    const ids = [...pointers.keys()];
    if (ids.length) suppressClick = true;
    pointers.clear();
    pinch = undefined;
    stopDrag();
    for (const id of ids) {
      if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    }
  }
  surface.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size >= 2 ||
        (pointers.size > 0 && (input !== "touch" || event.pointerType !== "touch"))) return;
    if (!pointers.size) {
      suppressClick = false;
      input = event.pointerType;
    }
    pointers.set(event.pointerId, local(event));
    const [a, b] = pointers.values();
    if (a && b) {
      const start = pair(a, b);
      pinch = { distance: start.distance, move: camera.pinch(start) };
      dragging = suppressClick = true;
      for (const id of pointers.keys()) capture(id);
    }
  }, { signal });
  surface.addEventListener("pointermove", (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const after = local(event);
    if (!dragging && Math.hypot(after.x - before.x, after.y - before.y) < 5) return;
    pointers.set(event.pointerId, after);
    dragging = suppressClick = true;
    capture(event.pointerId);
    surface.classList.add("gn-dragging");
    const [a, b] = pointers.values();
    if (a && b && pinch) {
      const current = pair(a, b);
      pinch.move(current, current.distance / pinch.distance);
    } else {
      camera.move(before, after);
    }
  }, { signal });
  function end(event: PointerEvent) {
    // Implicit touch capture can transfer from an SVG mark to the map.
    if (event.type === "lostpointercapture" && event.target !== surface) return;
    if (!pointers.delete(event.pointerId)) return;
    if (event.type !== "pointerup") suppressClick = true;
    pinch = undefined;
    if (!pointers.size) stopDrag();
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    surface.addEventListener(type, end, { signal });
  }
  surface.addEventListener("pointerleave", (event) => {
    if (!surface.hasPointerCapture(event.pointerId) && event.pointerType !== "touch") end(event);
  }, { signal });
  surface.addEventListener("click", (event) => {
    if (!suppressClick || !event.detail) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, signal });
  surface.addEventListener("wheel", (event) => {
    if (!event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 240 : 1);
    camera.zoom(local(event), Math.exp(-Math.max(-240, Math.min(240, delta)) / 240));
  }, { passive: false, signal });
  return cancel;
}
