import { bindPanZoomGestures } from "./pan-zoom-gestures.js";

interface Position {
  readonly along: number;
  readonly cross: number;
}

interface GestureCamera {
  position(event: PointerEvent | WheelEvent): Position;
  /** Drag: translate the domain so the date at from follows the pointer to to. */
  move(from: number, to: number, cross: number): void;
  endDrag(commit: boolean): void;
  /** Wheel: scale the domain about the date at at. */
  zoom(at: number, factor: number): void;
  startPinch(at: number): (to: number, factor: number, cross: number) => void;
  endPinch(): void;
}

export function bindTimelineGestures(surface: HTMLElement, camera: GestureCamera, signal: AbortSignal) {
  return bindPanZoomGestures(surface, signal, {
    // Reproject saved events because a repaint can scroll the plot between samples.
    sample: (event) => event,
    project(event) {
      const { along, cross } = camera.position(event);
      return { x: along, y: cross };
    },
    move: (from, to) => camera.move(from.x, to.x, to.y - from.y),
    endDrag: (commit) => camera.endDrag(commit),
    startPinch(at) {
      const move = camera.startPinch(at.x);
      return (to, factor) => move(to.x, factor, to.y - at.y);
    },
    endPinch: () => camera.endPinch(),
    zoom: (event, factor) => camera.zoom(camera.position(event).along, factor),
    captureOnDown(event) {
      if (event.pointerType === "touch") return false;
      const control = event.target instanceof Element ? event.target.closest("button") : null;
      // Capture on the control until the drag threshold so an ordinary click still reaches it.
      if (control) control.setPointerCapture(event.pointerId);
      return !control;
    },
    suppressOnCancel: true,
    nativeTouchScroll: () => surface.hasAttribute("data-time-scroll"),
    ignoreWheel: (event) => !event.ctrlKey && (
      (surface.hasAttribute("data-time-scroll") && Math.abs(event.deltaX) >= Math.abs(event.deltaY)) ||
      (surface.hasAttribute("data-page-scroll") &&
        (surface.hasAttribute("data-phone-overview") || !surface.contains(surface.ownerDocument.activeElement)))
    ),
    draggingClass: "is-panning",
  });
}
