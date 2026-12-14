import {
  dolly, fitCamera, frameCamera, orbit, project, type Bounds, type Camera, type Point, type Pose, type Vec3,
} from "./spatial-camera.js";
import { createSpatialRenderer, prepareMeshes, type Mesh } from "./spatial-renderer.js";

type Scene = { bounds: Bounds; meshes: readonly Mesh[]; pose?: Pose | undefined; background?: Vec3 | undefined };
type Options = {
  onSelect: (id: string) => void;
  onFallback: (reason: Error) => void;
  onRetryAvailable: () => void;
  onFrame?: () => void;
};
type Contact = { start: Point; point: Point; pan: boolean };
type Pinch = { camera: Camera; center: Point; gap: number; anchor: Vec3 | undefined };

const separation = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const dragThreshold = 5;

export function mountSpatialView(canvas: HTMLCanvasElement, scene: Scene, options: Options) {
  const win = canvas.ownerDocument.defaultView;
  if (!win) throw new Error("Spatial canvas must belong to a window");
  const measure = () => {
    const { width, height } = canvas.getBoundingClientRect();
    return { width: Math.max(1, width), height: Math.max(1, height) };
  };
  const localPoint = (event: MouseEvent): Point => {
    const { left, top } = canvas.getBoundingClientRect();
    return [event.clientX - left, event.clientY - top];
  };
  let pose = scene.pose;
  let background = scene.background;
  let camera = fitCamera(scene.bounds, measure(), pose);
  let prepared = prepareMeshes(scene.meshes, scene.bounds);
  let renderer: ReturnType<typeof createSpatialRenderer> | undefined;
  let pending: number | undefined;
  let destroyed = false;
  let lost = false;
  let active = true;
  const contacts = new Map<number, Contact>();
  const listeners = new AbortController();
  let suppress = false;
  let pinch: Pinch | undefined;

  function release(id: number) {
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function cancel() {
    const ids = [...contacts.keys()];
    contacts.clear();
    suppress = false;
    pinch = undefined;
    ids.forEach(release);
  }

  function stopFrame() {
    if (pending !== undefined) win!.cancelAnimationFrame(pending);
    pending = undefined;
  }

  function fail(error: unknown) {
    stopFrame();
    cancel();
    renderer?.dispose();
    renderer = undefined;
    options.onFallback(error instanceof Error ? error : new Error(String(error)));
  }

  function invalidate() {
    if (!active || !renderer || pending !== undefined) return;
    pending = win!.requestAnimationFrame(() => {
      pending = undefined;
      try {
        if (!renderer) return;
        renderer.draw(camera, measure(), background);
      } catch (error) {
        fail(error);
        return;
      }
      options.onFrame?.();
    });
  }

  function retry() {
    if (destroyed || lost || renderer) return;
    try {
      renderer = createSpatialRenderer(canvas);
      renderer.update(prepared);
      invalidate();
    } catch (error) {
      fail(error);
    }
  }

  function anchor(point: Point) {
    try { return renderer?.anchor(camera, measure(), point); } catch (error) {
      fail(error);
      return undefined;
    }
  }

  function rebase() {
    pinch = undefined;
    const [a, b] = [...contacts.values()];
    if (contacts.size === 2 && a && b) {
      const center = midpoint(a.point, b.point);
      const plane = anchor(center);
      if (renderer) pinch = { center, gap: Math.max(1, separation(a.point, b.point)), camera, anchor: plane };
    }
  }

  function down(event: PointerEvent) {
    if (!active || !renderer || event.button !== 0 || contacts.has(event.pointerId)) return;
    if (event.pointerType === "mouse" && event.buttons !== 1) return;
    const point = localPoint(event);
    contacts.set(event.pointerId, { start: point, point, pan: event.shiftKey && event.pointerType !== "touch" });
    if (contacts.size > 1) {
      suppress = true;
      for (const id of contacts.keys()) canvas.setPointerCapture(id);
      rebase();
    }
  }

  function move(event: PointerEvent) {
    const contact = contacts.get(event.pointerId);
    if (!renderer || !contact) return;
    if (event.pointerType === "mouse" && event.buttons !== 1) {
      cancel();
      return;
    }
    const point = localPoint(event);
    const previous = contact.point;
    contact.point = point;
    if (!suppress) {
      if (separation(contact.start, point) < dragThreshold) return;
      suppress = true;
      canvas.setPointerCapture(event.pointerId);
    }
    const size = measure();
    const [a, b] = [...contacts.values()];
    if (contacts.size === 2 && pinch && a && b) {
      camera = dolly(pinch.camera, size, pinch.center, midpoint(a.point, b.point),
        pinch.gap / Math.max(1, separation(a.point, b.point)), pinch.anchor);
    } else if (contacts.size === 1) {
      camera = contact.pan ? dolly(camera, size, previous, point, 1)
        : orbit(camera, (previous[0] - point[0]) * 0.008, (point[1] - previous[1]) * 0.008);
    }
    invalidate();
  }

  function up(event: PointerEvent) {
    const contact = contacts.get(event.pointerId);
    if (!contact) return;
    const point = localPoint(event);
    const select = event.button === 0 && !suppress && separation(contact.start, point) < dragThreshold;
    contacts.delete(event.pointerId);
    release(event.pointerId);
    if (contacts.size) rebase();
    else {
      suppress = false;
      pinch = undefined;
    }
    if (!select) return;
    let id: string | undefined;
    try { id = renderer?.pick(camera, measure(), point); } catch (error) { fail(error); }
    if (id !== undefined) options.onSelect(id);
  }

  const signal = listeners.signal;
  canvas.addEventListener("pointerdown", down, { signal });
  canvas.addEventListener("pointermove", move, { signal });
  canvas.addEventListener("pointerup", up, { signal });
  for (const name of ["pointercancel", "lostpointercapture", "pointerleave"] as const) {
    canvas.addEventListener(name, (event) => {
      if (contacts.has(event.pointerId)
        && (name !== "pointerleave" || !canvas.hasPointerCapture(event.pointerId))) cancel();
    }, { signal });
  }
  canvas.addEventListener("wheel", (event) => {
    if (!active || !renderer || contacts.size || event.ctrlKey || event.metaKey || !event.deltaY) return;
    event.preventDefault();
    const point = localPoint(event);
    const size = measure();
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1;
    const factor = Math.exp(Math.max(-1, Math.min(1, event.deltaY * units * 0.002)));
    const plane = anchor(point);
    if (!renderer) return;
    camera = dolly(camera, size, point, point, factor, plane);
    invalidate();
  }, { passive: false, signal });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    if (renderer) fail(new Error("WebGL2 context lost; use the list until retry is available"));
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    options.onRetryAvailable();
  }, { signal });
  win.addEventListener("blur", cancel, { signal });
  win.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && contacts.size) cancel();
  }, { signal });
  win.addEventListener("resize", invalidate, { signal });
  const sizeObserver = new ResizeObserver(() => {
    cancel();
    invalidate();
  });
  sizeObserver.observe(canvas);
  retry();

  return {
    get available() { return renderer !== undefined && !destroyed; },
    /** `keepInput` preserves in-progress contacts for appearance-only redraws with unchanged geometry. */
    update(next: Scene, keepInput = false) {
      if (destroyed) throw new Error("Spatial view is destroyed");
      const size = measure();
      const fitted = fitCamera(next.bounds, size);
      const candidate = prepareMeshes(next.meshes, next.bounds);
      if (!keepInput) cancel();
      prepared = candidate;
      pose = next.pose;
      background = next.background;
      if (fitted.bounds.radius !== camera.bounds.radius
        || fitted.bounds.center.some((v, i) => v !== camera.bounds.center[i])) {
        camera = { ...fitted, yaw: camera.yaw, pitch: camera.pitch };
      }
      try { renderer?.update(candidate); } catch (error) { fail(error); }
      invalidate();
    },
    orbit(yaw: number, pitch: number) {
      if (!renderer) return;
      cancel();
      camera = orbit(camera, yaw, pitch);
      invalidate();
    },
    pan(dx: number, dy: number) {
      if (!renderer) return;
      cancel();
      const size = measure();
      const center: Point = [size.width / 2, size.height / 2];
      camera = dolly(camera, size, center, [center[0] + dx, center[1] + dy], 1);
      invalidate();
    },
    zoom(factor: number) {
      if (!renderer) return;
      cancel();
      const size = measure();
      const center: Point = [size.width / 2, size.height / 2];
      camera = dolly(camera, size, center, center, factor);
      invalidate();
    },
    reset() {
      if (!renderer) return;
      cancel();
      camera = fitCamera(camera.bounds, measure(), pose);
      invalidate();
    },
    /** Frames a focus sphere at the scene pose, or at the current orbit when requested. */
    frame(focus: Bounds, keepOrbit = false) {
      if (!renderer) return;
      cancel();
      camera = frameCamera(camera, focus, measure(), keepOrbit ? camera : pose);
      invalidate();
    },
    project(point: Vec3) { return project(camera, measure(), point); },
    setActive(enabled: boolean) {
      if (enabled === active || destroyed) return;
      active = enabled;
      cancel();
      stopFrame();
      invalidate();
    },
    resize() { invalidate(); },
    size: measure,
    retry,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      listeners.abort();
      sizeObserver.disconnect();
      stopFrame();
      cancel();
      renderer?.dispose();
      renderer = undefined;
    },
  };
}
