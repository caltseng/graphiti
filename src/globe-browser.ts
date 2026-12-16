import { button as createButton } from "./dom.js";
import { chartEntrance, chartFeedback } from "./chart-appearance.js";
import {
  adjustGlobeView, globeAreaContains, hitTestGlobe, initialGlobeView,
  projectGlobeLine, projectGlobePoint, projectGlobePolygon,
} from "./globe.js";
import type { GeoPoint, GlobeFeature, GlobeHitTarget, GlobePoint, GlobePolygon, GlobeView } from "./globe.js";
import { wheelDeltaPixels } from "./wheel.js";
import { checkedMotion, createMotion, interruptibleAnimation, motionEffect, motionTiming,
  type MotionHandle, type MotionOption } from "./motion.js";

export type GlobeAreaFill = "base" | "highlighted" | "covered" | "selected";
export interface GlobeAreaFeature {
  readonly id: string;
  readonly label: string;
  readonly geometry: GlobePolygon & { readonly type: "polygon" };
  readonly fill?: GlobeAreaFill;
}

export type GlobeBrowserFeature = GlobeFeature | GlobeAreaFeature;
export interface GlobePick {
  readonly id: string;
  readonly kind: "marker" | "line" | "area";
}

export interface GlobeOptions extends MotionOption {
  readonly features: readonly GlobeBrowserFeature[];
  readonly selection?: string | null;
  readonly view?: GlobeView;
  readonly onSelect?: (id: string) => void;
  readonly onPick?: (target: GlobePick) => void;
  readonly onViewChange?: (view: GlobeView) => void;
  readonly onAutoRotateChange?: (rotating: boolean) => void;
  readonly autoRotate?: boolean;
  readonly labelMinZoom?: number;
}

export interface GlobeHandle extends MotionHandle {
  getView(): GlobeView;
  setView(view: GlobeView): void;
  flyTo(view: GlobeView, durationMs?: number): void;
  setAutoRotate(rotating: boolean): void;
  hitTest(point: GlobePoint, tolerancePx?: number): GlobePick | null;
  update(features: readonly GlobeBrowserFeature[], selection?: string | null): void;
  destroy(): void;
}

function snapshotFeatures(features: readonly GlobeBrowserFeature[]): GlobeBrowserFeature[] {
  const copyPoint = ({ longitude, latitude }: GeoPoint): GeoPoint => ({ longitude, latitude });
  return features.map<GlobeBrowserFeature>((feature) => {
    const { id, label, geometry } = feature;
    switch (geometry.type) {
      case "point": return { id, label, geometry: { type: "point", point: copyPoint(geometry.point) } };
      case "line": return { id, label, geometry: { type: "line", points: geometry.points.map(copyPoint) } };
      case "polygon": {
        const fill = "fill" in feature ? feature.fill : undefined;
        if (fill !== undefined && !["base", "highlighted", "covered", "selected"].includes(fill)) {
          throw new RangeError(`Invalid globe area fill: ${id}`);
        }
        return {
          id, label, ...(fill === undefined ? {} : { fill }),
          geometry: {
            type: "polygon",
            exterior: geometry.exterior.map(copyPoint),
            holes: (geometry.holes ?? []).map((ring) => ring.map(copyPoint)),
          },
        };
      }
    }
  });
}

interface ProjectedFeature extends GlobeHitTarget, GlobePick {
  readonly label: string;
  readonly fill?: GlobeAreaFill;
}

function projectFeatures(features: readonly GlobeBrowserFeature[], view: GlobeView): ProjectedFeature[] {
  const ids = new Set<string>();
  return features.map<ProjectedFeature>((feature) => {
    const { id, label, geometry } = feature;
    if (!id.trim() || !label.trim() || ids.has(id)) throw new Error(`Missing or duplicate globe feature ID or label: ${id}`);
    ids.add(id);
    if (geometry.type === "point") {
      const point = projectGlobePoint(geometry.point, view);
      return { id, label, kind: "marker", paths: point ? [[point]] : [] };
    }
    if (geometry.type === "polygon") {
      const fill = "fill" in feature ? feature.fill : undefined;
      return { id, label, kind: "area", fill: fill ?? "base", paths: projectGlobePolygon(geometry, view) };
    }
    if (geometry.points.length < 2) throw new RangeError(`Globe line ${id} needs at least two points`);
    return { id, label, kind: "line", paths: projectGlobeLine(geometry.points, view) };
  });
}

export function mountGlobe(host: HTMLElement, options: GlobeOptions): GlobeHandle {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new Error("Globe requires a browser window");
  const browser = win;
  const motion = createMotion(win, checkedMotion(options.motion));
  const dark = win.matchMedia("(prefers-color-scheme: dark)");
  const labelMinZoom = options.labelMinZoom ?? 1.5;
  if (!Number.isFinite(labelMinZoom) || labelMinZoom < 1) throw new RangeError("Invalid globe label minimum zoom");
  const root = doc.createElement("div");
  const entrance = chartEntrance(root, motion);
  const canvas = doc.createElement("canvas");
  const controls = doc.createElement("div");
  const list = doc.createElement("ul");
  let rotationButton: HTMLButtonElement | undefined;
  const drawingContext = canvas.getContext("2d");
  if (!drawingContext) throw new Error("Globe requires a 2D canvas context");
  const context = drawingContext;
  let view = adjustGlobeView(options.view ?? initialGlobeView, 0, 0);
  let targets: ProjectedFeature[] = [];
  let features: readonly GlobeBrowserFeature[] = [];
  let featureInput: readonly GlobeBrowserFeature[] | undefined;
  let rotating = false;
  let frame: number | undefined;
  let finishFlight: (() => void) | undefined;
  let flight: ReturnType<typeof interruptibleAnimation> | undefined;
  let selection: string | null = null;
  let hovered: string | undefined, focused: string | undefined;
  let destroyed = false;
  const listeners = new AbortController();
  const { signal } = listeners;
  const pointers = new Map<number, GlobePoint>();
  let origin: GlobePoint | undefined;
  let dragged = false;
  let pinch: { distance: number; zoom: number } | undefined;

  root.className = "graphiti-globe";
  controls.className = "graphiti-globe-controls";
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Globe. Arrow keys rotate, plus and minus zoom, Home resets. Select features in the list.");
  list.setAttribute("aria-label", "Globe features");
  root.append(canvas, controls, list);

  function viewport() {
    const box = canvas.getBoundingClientRect();
    return { box, radius: Math.min(box.width, box.height) * 0.46 * view.zoom };
  }

  function draw(capture?: (area: number) => void): void {
    const { box, radius } = viewport();
    if (!radius) return;
    const scale = Math.min(browser.devicePixelRatio, 2);
    const width = Math.max(1, Math.round(box.width * scale));
    const height = Math.max(1, Math.round(box.height * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const style = browser.getComputedStyle(canvas);
    const color = (token: string, light: string, night = light) =>
      style.getPropertyValue(`--graphiti-globe-${token}`).trim() || (dark.matches ? night : light);
    const selectedColor = color("selected", "#743600", "#ffe083");
    const markerColor = color("marker", "#16374a", "#e4fafa");
    const emphasized = hovered ?? focused;
    context.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    context.clearRect(-box.width / 2 - 1, -box.height / 2 - 1, box.width + 2, box.height + 2);
    context.save();
    context.beginPath();
    context.arc(0, 0, radius, 0, 2 * Math.PI);
    context.fillStyle = color("surface", "#d9eef2", "#12324a");
    context.fill();
    context.strokeStyle = color("limb", "#527480", "#91b9c7");
    context.lineWidth = 2;
    context.stroke();
    context.clip();

    const areaColors = {
      base: color("area-base", "#accdd1", "#31536a"),
      highlighted: color("area-highlighted", "#78b4c2", "#326e85"),
      covered: color("area-covered", "#8bbd9f", "#336e59"),
      selected: color("area-selected", "#e6b679", "#876237"),
    };
    let area = 0;
    for (const { id, paths, kind, fill } of targets) {
      if (kind !== "area" || !paths.length) continue;
      capture?.(area++);
      context.beginPath();
      for (const path of paths) {
        const [start] = path;
        if (!start) continue;
        context.moveTo(start.x * radius, start.y * radius);
        for (let i = 1; i < path.length; i++) context.lineTo(path[i]!.x * radius, path[i]!.y * radius);
        context.closePath();
      }
      context.fillStyle = areaColors[id === selection || id === emphasized ? "selected" : (fill ?? "base")];
      context.fill("evenodd");
      context.strokeStyle = color("area-outline", "#354e57", "#d2e6eb");
      context.lineWidth = id === selection || id === emphasized || fill === "selected" ? 3 : 1;
      context.stroke();
    }
    for (const { id, paths, kind } of targets) {
      if (kind !== "line") continue;
      const selected = id === selection || id === emphasized;
      const stroke = selected ? selectedColor : color("line", "#174e5c", "#bce9e5");
      context.strokeStyle = stroke;
      context.lineWidth = selected ? 4 : 2;
      for (const path of paths) {
        const [start] = path;
        if (!start) continue;
        context.beginPath();
        if (path.length === 1) {
          context.arc(start.x * radius, start.y * radius, selected ? 7 : 4, 0, 2 * Math.PI);
          context.fillStyle = selected ? selectedColor : markerColor;
          context.fill();
          continue;
        }
        context.moveTo(start.x * radius, start.y * radius);
        for (let i = 1; i < path.length; i++) context.lineTo(path[i]!.x * radius, path[i]!.y * radius);
        context.stroke();
      }
    }
    const markers = targets.filter(({ kind }) => kind === "marker");
    const selectedMarker = markers.find(({ id }) => id === selection);
    const markerOrder = markers.filter(({ id }) => id !== selection);
    if (selectedMarker) markerOrder.push(selectedMarker);
    for (const { id, paths } of markerOrder) {
      const center = paths[0]?.[0];
      if (!center) continue;
      context.beginPath();
      context.arc(center.x * radius, center.y * radius, id === selection ? 7 : 4, 0, 2 * Math.PI);
      context.fillStyle = id === selection ? selectedColor : markerColor;
      context.fill();
    }
    context.restore();

    context.font = "600 12px system-ui, sans-serif";
    context.textBaseline = "middle";
    const occupied: { x: number; y: number; width: number }[] = [];
    markerOrder.reverse();
    for (const { id, label, paths } of markerOrder) {
      const center = paths[0]?.[0];
      if (!center || (id !== selection && view.zoom < labelMinZoom)) continue;
      const x = center.x * radius;
      const y = center.y * radius;
      if (Math.abs(x) > box.width / 2 || Math.abs(y) > box.height / 2 || box.width <= 10 || box.height < 20) continue;
      const width = Math.min(context.measureText(label).width + 10, box.width);
      const left = Math.max(-box.width / 2, Math.min(x + 10, box.width / 2 - width));
      const top = Math.max(-box.height / 2, Math.min(y - 10, box.height / 2 - 20));
      if (occupied.some((other) => left < other.x + other.width + 2 && left + width + 2 > other.x
        && top < other.y + 22 && top + 22 > other.y)) continue;
      occupied.push({ x: left, y: top, width });
      context.fillStyle = color("label-background", "#fff", "#0c202e");
      context.fillRect(left, top, width, 20);
      context.fillStyle = color("label-text", "#16374a", "#e4fafa");
      context.fillText(label, left + 5, top + 10, width - 10);
    }
  }

  function appear() {
    if (!entrance.enabled() || rotating || flight) { draw(); return; }
    entrance.play((cleanup) => {
      const count = targets.filter(({ kind, paths }) => kind === "area" && paths.length).length;
      const snapshots: HTMLCanvasElement[] = [];
      const batch = Math.ceil(count / 4);
      draw((area) => {
        if (area % batch !== 0) return;
        const layer = doc.createElement("canvas");
        layer.width = canvas.width;
        layer.height = canvas.height;
        const copy = layer.getContext("2d");
        if (!copy) throw new Error("Globe requires a 2D entrance snapshot context");
        copy.drawImage(canvas, 0, 0);
        layer.className = "graphiti-globe-entrance";
        layer.setAttribute("aria-hidden", "true");
        snapshots.push(layer);
      });
      canvas.after(...[...snapshots].reverse());
      cleanup(() => snapshots.forEach((layer) => layer.remove()));
      return snapshots.length ? snapshots.map((node, index) => ({
        node, from: { opacity: 1 }, delay: index * 40, duration: 440 + index * 40,
      })) : [{ node: canvas, from: { opacity: .2 }, delay: 0, duration: 440 }];
    });
  }

  function setView(next: GlobeView): void {
    const normalized = adjustGlobeView(next, 0, 0);
    const changed = view.longitude !== normalized.longitude
      || view.latitude !== normalized.latitude || view.zoom !== normalized.zoom;
    if (changed) entrance.cancel();
    const projected = projectFeatures(features, normalized);
    view = normalized;
    targets = projected;
    draw();
    if (changed) options.onViewChange?.({ ...view });
  }

  function move(east: number, north: number, zoom = 1): void {
    setView(adjustGlobeView(view, east, north, zoom));
  }

  function cancelMotion(): void {
    if (frame !== undefined) browser.cancelAnimationFrame(frame);
    frame = undefined;
    flight?.stop();
    flight = undefined;
    finishFlight = undefined;
  }

  function setAutoRotate(enabled: boolean): void {
    if (destroyed || enabled === rotating ||
        (enabled && (!motion.enabled("autoRotate") || motion.level() !== "full"))) return;
    cancelMotion();
    rotating = enabled;
    rotationButton?.setAttribute("aria-pressed", String(rotating));
    if (enabled) {
      let previous = browser.performance.now();
      const tick = (now: number) => {
        const elapsed = Math.max(0, Math.min(now - previous, 50));
        previous = now;
        frame = browser.requestAnimationFrame(tick);
        move(8 * elapsed / 1000, 0);
      };
      frame = browser.requestAnimationFrame(tick);
    }
    options.onAutoRotateChange?.(rotating);
  }

  function pauseMotion(): void {
    if (rotating) setAutoRotate(false);
    else cancelMotion();
  }

  function flyTo(next: GlobeView, durationMs: number = motionTiming.entrance): void {
    const end = adjustGlobeView(next, 0, 0);
    if (!Number.isFinite(durationMs) || durationMs < 0) throw new RangeError("Invalid globe flight duration");
    pauseMotion();
    if (destroyed) return;
    if (!durationMs || motion.level() !== "full") {
      setView(end);
      return;
    }
    const start = view;
    const longitudeDelta = adjustGlobeView(initialGlobeView, end.longitude - start.longitude, 0).longitude;
    finishFlight = () => {
      cancelMotion();
      setView(end);
    };
    flight = interruptibleAnimation(browser, 0, (eased) => {
      if (eased === 1) return finishFlight?.();
      setView({
        longitude: start.longitude + longitudeDelta * eased,
        latitude: start.latitude + (end.latitude - start.latitude) * eased,
        zoom: start.zoom + (end.zoom - start.zoom) * eased,
      });
    });
    flight.to(1, durationMs, (progress) => progress * progress * (3 - 2 * progress));
  }

  const actions: readonly [key: string, label: string, run: () => void][] = [
    ["ArrowLeft", "Rotate west", () => move(-10, 0)],
    ["ArrowRight", "Rotate east", () => move(10, 0)],
    ["ArrowUp", "Rotate north", () => move(0, 10)],
    ["ArrowDown", "Rotate south", () => move(0, -10)],
    ["+", "Zoom in", () => move(0, 0, 1.25)],
    ["-", "Zoom out", () => move(0, 0, 0.8)],
    ["Home", "Reset view", () => setView(initialGlobeView)],
  ];
  for (const [, label, run] of actions) {
    const button = createButton(doc, label, () => {
      pauseMotion();
      if (!destroyed) run();
    }, signal);
    controls.append(button);
  }
  const showRotation = motionEffect(() => {
    const control = createButton(doc, "Auto-rotate");
    const toggle = () => setAutoRotate(!rotating);
    control.addEventListener("click", toggle);
    control.setAttribute("aria-pressed", String(rotating));
    rotationButton = control;
    controls.append(control);
    return () => {
      if (doc.activeElement === control) canvas.focus();
      control.removeEventListener("click", toggle);
      control.remove();
      rotationButton = undefined;
    };
  });
  motion.observe(undefined, () => {
    const enabled = motion.enabled("autoRotate");
    const full = motion.level() === "full";
    if (rotating && (!enabled || !full)) setAutoRotate(false);
    if (!full) finishFlight?.();
    if (destroyed) return;
    showRotation(enabled && (options.autoRotate !== undefined || motion.configured("autoRotate") === true));
    if (rotationButton) rotationButton.disabled = !full;
  });
  dark.addEventListener("change", () => { entrance.cancel(); draw(); }, { signal });
  canvas.addEventListener("keydown", (event) => {
    const action = actions.find(([key]) => key === event.key);
    if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    pauseMotion();
    if (!destroyed) action[2]();
  }, { signal });
  canvas.addEventListener("wheel", (event) => {
    if (event.ctrlKey || event.metaKey || event.deltaY === 0 || !event.cancelable) return;
    event.preventDefault();
    pauseMotion();
    if (destroyed) return;
    const delta = wheelDeltaPixels(event, canvas.clientHeight);
    move(0, 0, Math.exp(-Math.max(-200, Math.min(200, delta)) / 300));
  }, { signal, passive: false });

  function hitTest(point: GlobePoint, tolerancePx = 9): GlobePick | null {
    if (!Number.isFinite(tolerancePx) || tolerancePx < 0) throw new RangeError("Invalid globe pick tolerance");
    const { box, radius } = viewport();
    if (destroyed || !radius || !Number.isFinite(point.x) || !Number.isFinite(point.y)
      || point.x < 0 || point.y < 0 || point.x > box.width || point.y > box.height) return null;
    const normalized = { x: (point.x - box.width / 2) / radius, y: (point.y - box.height / 2) / radius };
    const id = hitTestGlobe(targets.filter(({ kind }) => kind !== "area"), normalized, tolerancePx / radius);
    for (let i = targets.length - 1; i >= 0; i--) {
      const target = targets[i]!;
      if (id !== null ? id === target.id : target.kind === "area" && globeAreaContains(target.paths, normalized)) {
        return { id: target.id, kind: target.kind };
      }
    }
    return null;
  }

  function select(target: GlobePick): void {
    options.onSelect?.(target.id);
    options.onPick?.(target);
  }

  const bindFeedback = motionEffect(() => {
    const input = new AbortController();
    const events = { signal: input.signal, passive: true };
    const updateFeedback = (pointer: string | undefined, focus: string | undefined) => {
      const old = hovered ?? focused;
      hovered = pointer;
      focused = focus;
      if ((hovered ?? focused) !== old) { entrance.cancel(); draw(); }
    };
    const pickFeedback = (event: PointerEvent) => {
      if (dragged && pointers.size || event.type === "pointermove" && event.pointerType === "touch") return;
      const box = canvas.getBoundingClientRect();
      updateFeedback(hitTest({ x: event.clientX - box.left, y: event.clientY - box.top })?.id, focused);
    };
    const focusFeedback = (event: FocusEvent) => {
      const node = event.type === "focusin" ? event.target : event.relatedTarget;
      updateFeedback(hovered, node instanceof browser.HTMLButtonElement && list.contains(node) ? node.value : undefined);
    };
    canvas.addEventListener("pointermove", pickFeedback, events);
    canvas.addEventListener("pointerdown", pickFeedback, events);
    canvas.addEventListener("pointerleave", () => updateFeedback(undefined, focused), events);
    canvas.addEventListener("pointercancel", () => updateFeedback(undefined, focused), events);
    canvas.addEventListener("pointerup", (event) => {
      if (event.pointerType === "touch") updateFeedback(undefined, focused);
    }, events);
    list.addEventListener("focusin", focusFeedback, events);
    list.addEventListener("focusout", focusFeedback, events);
    return () => {
      input.abort();
      const needsDraw = hovered !== undefined || focused !== undefined;
      hovered = focused = undefined;
      if (needsDraw && !destroyed) draw();
    };
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size >= 2) return;
    pauseMotion();
    if (destroyed) return;
    canvas.setPointerCapture(event.pointerId);
    const point = pointer(event);
    const [other] = pointers.values();
    pointers.set(event.pointerId, point);
    if (pointers.size === 1) {
      origin = point;
      dragged = false;
    } else if (other) {
      dragged = true;
      pinch = { distance: Math.hypot(point.x - other.x, point.y - other.y), zoom: view.zoom };
    }
  }, { signal });

  function pointer(event: PointerEvent): GlobePoint {
    return { x: event.clientX, y: event.clientY };
  }
  canvas.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const next = pointer(event);
    if (!dragged && origin && Math.hypot(next.x - origin.x, next.y - origin.y) < 5) return;
    dragged = true;
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
    if (rotating || flight) {
      pauseMotion();
      if (destroyed) return;
      if (other) {
        // The camera may have zoomed since pinch start; apply only this move to the current zoom.
        pinch = { distance: Math.hypot(last.x - other.x, last.y - other.y), zoom: view.zoom };
      }
    }
    pointers.set(event.pointerId, next);
    const { radius } = viewport();
    if (!radius) return;
    if (other) {
      const distance = Math.hypot(next.x - other.x, next.y - other.y);
      if (pinch?.distance) {
        const zoom = Math.max(1, pinch.zoom * (distance / pinch.distance));
        setView({ ...view, zoom });
      } else if (distance) {
        pinch = { distance, zoom: view.zoom };
      }
    } else {
      move((last.x - next.x) * 65 / radius, (next.y - last.y) * 65 / radius);
    }
  }, { signal });
  canvas.addEventListener("pointerup", (event) => {
    if (!pointers.delete(event.pointerId)) return;
    pinch = undefined;
    if (dragged || !origin ||
        Math.hypot(event.clientX - origin.x, event.clientY - origin.y) >= 5) return;
    pauseMotion();
    if (destroyed) return;
    const box = canvas.getBoundingClientRect();
    const target = hitTest({ x: event.clientX - box.left, y: event.clientY - box.top });
    if (target) select(target);
  }, { signal });
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, (event) => {
      if (pointers.delete(event.pointerId)) {
        dragged = true;
        pinch = undefined;
      }
    }, { signal });
  }

  function update(next: readonly GlobeBrowserFeature[], selected: string | null = selection): void {
    const snapshot = snapshotFeatures(next);
    const projected = projectFeatures(snapshot, view);
    if (selected !== null && !snapshot.some(({ id }) => id === selected)) {
      throw new Error(`Unknown globe selection: ${selected}`);
    }
    const buttons = Array.from(list.querySelectorAll("button"));
    const focused = buttons.find((button) => button === doc.activeElement);
    const existing = new Map(buttons.map((button) => [button.value, button]));
    const items = snapshot.map(({ id, label }) => {
      let button = existing.get(id);
      if (!button) {
        button = createButton(doc);
        button.value = id;
        doc.createElement("li").append(button);
      }
      button.textContent = label;
      button.setAttribute("aria-pressed", String(selected === id));
      return button.parentElement!;
    });
    list.replaceChildren(...items);
    if (focused && focused !== doc.activeElement) {
      (list.contains(focused) ? focused : canvas).focus({ preventScroll: true });
    }
    const replaced = next !== featureInput;
    featureInput = next;
    features = snapshot;
    selection = selected;
    targets = projected;
    if (root.isConnected && replaced) appear();
    else draw();
  }
  list.addEventListener("click", (event) => {
    if (!(event.target instanceof browser.HTMLButtonElement)) return;
    const { value } = event.target;
    const target = targets.find(({ id }) => id === value);
    if (!target) return;
    pauseMotion();
    if (!destroyed) select({ id: target.id, kind: target.kind });
  }, { signal });

  update(options.features, options.selection ?? null);
  const observer = new ResizeObserver(() => {
    const { box } = viewport();
    const scale = Math.min(browser.devicePixelRatio, 2);
    if (canvas.width !== Math.round(box.width * scale) || canvas.height !== Math.round(box.height * scale)) entrance.cancel();
    draw();
  });
  host.append(root);
  observer.observe(canvas);
  chartFeedback(root, motion, bindFeedback);
  appear();
  if (options.autoRotate) setAutoRotate(true);
  return {
    getView: () => ({ ...view }),
    setMotion: motion.setMotion,
    setView: (next) => {
      if (destroyed) return;
      const normalized = adjustGlobeView(next, 0, 0);
      pauseMotion();
      if (!destroyed) setView(normalized);
    },
    flyTo: (next, duration) => { if (!destroyed) flyTo(next, duration); },
    setAutoRotate,
    hitTest,
    update: (next, selected) => { if (!destroyed) update(next, selected); },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      entrance.cancel();
      bindFeedback(false);
      cancelMotion();
      motion.destroy();
      showRotation(false);
      listeners.abort();
      observer.disconnect();
      pointers.clear();
      root.remove();
    },
  };
}
