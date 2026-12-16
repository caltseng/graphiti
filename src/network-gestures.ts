import type { NetworkPoint } from "./network.js";
import { bindPanZoomGestures } from "./pan-zoom-gestures.js";

interface GestureCamera {
  move(from: NetworkPoint, to: NetworkPoint): void;
  pinch(at: NetworkPoint): (to: NetworkPoint, factor: number) => void;
  zoom(at: NetworkPoint, factor: number): void;
}

export function bindNetworkGestures(surface: HTMLElement, signal: AbortSignal, camera: GestureCamera) {
  const local = (event: PointerEvent | WheelEvent) => {
    const box = surface.getBoundingClientRect();
    return { x: event.clientX - box.left - surface.clientLeft, y: event.clientY - box.top - surface.clientTop };
  };
  return bindPanZoomGestures(surface, signal, {
    sample: local,
    project: (point) => point,
    move: (from, to) => camera.move(from, to),
    startPinch: (at) => camera.pinch(at),
    zoom: (event, factor) => camera.zoom(local(event), factor),
    ignoreWheel: (event) => event.ctrlKey || event.metaKey,
    suppressOnCancel: true,
    draggingClass: "gn-dragging",
  }).clear;
}
