import { activeIn, button as createButton } from "./dom.js";
import { bindDataMotion } from "./data-motion.js";
import { chartEntrance, chartFeedback } from "./chart-appearance.js";
import {
  adjustGlobeView, globeAreaContains, hitTestGlobe, initialGlobeView,
  projectGlobeLeg, projectGlobeLine, projectGlobePoint, projectGlobePolygon,
} from "./globe.js";
import type { GeoPoint, GlobeFeature, GlobeHitTarget, GlobePoint, GlobePolygon, GlobeView } from "./globe.js";
import { wheelDeltaPixels } from "./wheel.js";
import { globeJourney, type GlobeJourneyStop } from "./globe-journey.js";
import { checkedMotion, createGlide, createMotion, glideTiming, interruptibleAnimation, motionEffect, motionTiming,
  roundScale, type MotionHandle, type MotionOption } from "./motion.js";
import { bindStory, type StoryHandle, type StoryStep } from "./story.js";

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
  readonly journey?: readonly string[];
}

/** One scroll story step: a camera view and a feature ID to select. */
export type GlobeStoryStep = StoryStep<GlobeView, string>;

export interface GlobeHandle extends MotionHandle {
  /** Scroll story steps (motion key `stories`); inert while that key is off. */
  readonly story: StoryHandle<GlobeStoryStep>;
  getView(): GlobeView;
  setView(view: GlobeView): void;
  flyTo(view: GlobeView, durationMs?: number): void;
  setAutoRotate(rotating: boolean): void;
  setJourney(stops: readonly string[] | null): void;
  playJourney(stopIndex?: number): void;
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

function journeyStops(ids: readonly string[], features: readonly GlobeBrowserFeature[]): GlobeJourneyStop[] {
  if (!Array.isArray(ids) || ids.length < 2) throw new RangeError("A globe journey needs at least two stops");
  const byId = new Map(features.map((feature) => [feature.id, feature]));
  const stops = Array.from(ids, (id) => {
    const feature = byId.get(id);
    if (feature?.geometry.type !== "point") throw new RangeError(`Unknown globe journey marker: ${id}`);
    return { id: feature.id, label: feature.label, point: feature.geometry.point };
  });
  for (let i = 1; i < stops.length; i++) {
    projectGlobeLeg(stops[i - 1]!.point, stops[i]!.point, initialGlobeView, 0);
  }
  return stops;
}

export function mountGlobe(host: HTMLElement, options: GlobeOptions): GlobeHandle {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new Error("Globe requires a browser window");
  const browser = win;
  const motion = createMotion(win, checkedMotion(options.motion));
  const changes = bindDataMotion(motion);
  const dark = win.matchMedia("(prefers-color-scheme: dark)");
  const labelMinZoom = options.labelMinZoom ?? 1.5;
  if (!Number.isFinite(labelMinZoom) || labelMinZoom < 1) throw new RangeError("Invalid globe label minimum zoom");
  const root = doc.createElement("div");
  const entrance = chartEntrance(root, motion);
  const canvas = doc.createElement("canvas");
  let previousGlobe: HTMLCanvasElement | undefined;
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
  let cameraRevision = 0;
  let frame: number | undefined;
  let finishFlight: (() => void) | undefined;
  let flight: ReturnType<typeof interruptibleAnimation> | undefined;
  // While a story step applies, its camera notification waits until the story publishes the step.
  let heldView: GlobeView | null | undefined;
  let selection: string | null = null;
  let hovered: string | undefined, focused: string | undefined;
  let destroyed = false;
  const listeners = new AbortController();
  const { signal } = listeners;
  const pointers = new Map<number, GlobePoint>();
  let origin: GlobePoint | undefined;
  let dragged = false;
  let pinch: { distance: number; zoom: number } | undefined;
  const glide = createGlide(browser);
  const gliding = () => motion.enabled("glide") && motion.level() === "full";
  // Accumulated drag offset in CSS pixels; glide coasts in the same space.
  let dragPoint = { x: 0, y: 0 };
  let pinched = false;
  let stoppedGlide = false;
  let zoomSettle: ReturnType<typeof interruptibleAnimation> | undefined;
  let settleTimer: number | undefined;
  let itinerary = options.journey === undefined ? null : journeyStops(options.journey, options.features);
  const journey = globeJourney(root, motion, () => view, setView, pauseMotion,
    () => canvas.focus({ preventScroll: true }));
  let cachedBox: DOMRect | undefined;
  let cachedScale = 1;
  const colors = new Map<string, string>();
  const labelWidths = new Map<string, number>();
  const labelFont = "600 12px system-ui, sans-serif";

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
    drawCanvas(false, capture);
  }

  function drawCanvas(frame: boolean, capture?: (area: number) => void): void {
    if (destroyed) return;
    if (!frame || !cachedBox) {
      cachedBox = canvas.getBoundingClientRect();
      cachedScale = Math.min(browser.devicePixelRatio, 2);
      colors.clear();
    }
    const box = cachedBox;
    const radius = Math.min(box.width, box.height) * 0.46 * view.zoom;
    if (!radius) return;
    const scale = cachedScale;
    const width = Math.max(1, Math.round(box.width * scale));
    const height = Math.max(1, Math.round(box.height * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    let style: CSSStyleDeclaration | undefined;
    const color = (token: string, light: string, night = light) => {
      let value = colors.get(token);
      if (value === undefined) {
        style ??= browser.getComputedStyle(canvas);
        value = style.getPropertyValue(`--graphiti-globe-${token}`).trim() || (dark.matches ? night : light);
        colors.set(token, value);
      }
      return value;
    };
    const selectedColor = color("selected", "#743600", "#ffe083");
    const markerColor = color("marker", "#16374a", "#e4fafa");
    const emphasized = hovered ?? focused;
    const lineColor = color("line", "#174e5c", "#bce9e5");
    const labelBackground = color("label-background", "#fff", "#0c202e");
    const labelText = color("label-text", "#16374a", "#e4fafa");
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
    const areaOutline = color("area-outline", "#354e57", "#d2e6eb");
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
      context.strokeStyle = areaOutline;
      context.lineWidth = id === selection || id === emphasized || fill === "selected" ? 3 : 1;
      context.stroke();
    }
    for (const { id, paths, kind } of targets) {
      if (kind !== "line") continue;
      const selected = id === selection || id === emphasized;
      const stroke = selected ? selectedColor : lineColor;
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
    const { stop, pulses } = journey.marker();
    const journeyPaths = journey.paths(view);
    if (journeyPaths.length) {
      context.beginPath();
      for (const [first, ...rest] of journeyPaths) {
        if (!first) continue;
        context.moveTo(first.x * radius, first.y * radius);
        for (const point of rest) context.lineTo(point.x * radius, point.y * radius);
      }
      context.strokeStyle = lineColor;
      context.lineWidth = 3;
      context.stroke();
    }
    const markerSelection = stop?.id ?? selection;
    const markers = targets.filter(({ kind }) => kind === "marker");
    const selectedMarker = markers.find(({ id }) => id === markerSelection);
    const markerOrder = markers.filter(({ id }) => id !== markerSelection);
    if (selectedMarker) markerOrder.push(selectedMarker);
    for (const { id, paths } of markerOrder) {
      const center = paths[0]?.[0];
      if (!center) continue;
      context.beginPath();
      const selected = id === markerSelection || id === selection;
      context.arc(center.x * radius, center.y * radius, selected ? 7 : 4, 0, 2 * Math.PI);
      context.fillStyle = selected ? selectedColor : markerColor;
      context.fill();
      if (id === stop?.id) {
        context.strokeStyle = selectedColor;
        context.lineWidth = 2;
        for (const pulse of [0, ...pulses]) {
          context.beginPath();
          context.arc(center.x * radius, center.y * radius, 10 + 20 * pulse, 0, 2 * Math.PI);
          context.globalAlpha = 1 - pulse;
          context.stroke();
        }
        context.globalAlpha = 1;
      }
    }
    context.restore();

    context.font = labelFont;
    context.textBaseline = "middle";
    const occupied: { x: number; y: number; width: number }[] = [];
    markerOrder.reverse();
    for (const { id, label, paths } of markerOrder) {
      const center = paths[0]?.[0];
      if (!center || (id !== markerSelection && id !== selection && view.zoom < labelMinZoom)) continue;
      const x = center.x * radius;
      const y = center.y * radius;
      if (Math.abs(x) > box.width / 2 || Math.abs(y) > box.height / 2 || box.width <= 10 || box.height < 20) continue;
      const width = Math.min(labelWidths.get(label)! + 10, box.width);
      const left = Math.max(-box.width / 2, Math.min(x + 10, box.width / 2 - width));
      const top = Math.max(-box.height / 2, Math.min(y - 10, box.height / 2 - 20));
      if (occupied.some((other) => left < other.x + other.width + 2 && left + width + 2 > other.x
        && top < other.y + 22 && top + 22 > other.y)) continue;
      occupied.push({ x: left, y: top, width });
      context.fillStyle = labelBackground;
      context.fillRect(left, top, width, 20);
      context.fillStyle = labelText;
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

  function setView(next: GlobeView, frame = false): void {
    const normalized = adjustGlobeView(next, 0, 0);
    const changed = view.longitude !== normalized.longitude
      || view.latitude !== normalized.latitude || view.zoom !== normalized.zoom;
    if (changed) {
      entrance.cancel();
      targets = projectFeatures(features, normalized);
    }
    view = normalized;
    drawCanvas(frame);
    if (!changed) return;
    if (heldView !== undefined) heldView = { ...view };
    else options.onViewChange?.({ ...view });
  }

  function move(east: number, north: number, zoom = 1): void {
    setView(adjustGlobeView(view, east, north, zoom));
  }

  function cancelMotion(): void {
    changes.stop();
    if (frame !== undefined) browser.cancelAnimationFrame(frame);
    frame = undefined;
    flight?.stop();
    flight = undefined;
    finishFlight = undefined;
    glide.stop();
    zoomSettle?.stop();
    zoomSettle = undefined;
    if (settleTimer !== undefined) browser.clearTimeout(settleTimer);
    settleTimer = undefined;
  }

  // After a wheel or pinch zoom rests, ease the zoom to a round scale.
  function scheduleZoomSettle(): void {
    if (!gliding()) return;
    settleTimer = browser.setTimeout(() => {
      settleTimer = undefined;
      const target = roundScale(view.zoom, 1, 4);
      if (destroyed || !gliding() || Math.abs(Math.log(target / view.zoom)) < 1e-3) return;
      const animation = interruptibleAnimation(browser, view.zoom, (zoom) => setView({ ...view, zoom }));
      zoomSettle = animation;
      animation.to(target, glideTiming.settle, (progress) => 1 - (1 - progress) ** 3, () => {
        if (zoomSettle === animation) zoomSettle = undefined;
      });
    }, glideTiming.wheelIdle);
  }

  function releaseGlide(): void {
    const { radius } = viewport();
    if (!radius) return glide.reset();
    const degrees = 65 / radius;
    let painted = dragPoint;
    const minY = dragPoint.y + (-90 - view.latitude) / degrees;
    const maxY = dragPoint.y + (90 - view.latitude) / degrees;
    glide.release(dragPoint, {
      // Longitude wraps freely; latitude rests at the poles.
      bounds: { minX: -Infinity, maxX: Infinity, minY, maxY },
      paint: (point) => {
        // The view clamps at a pole, so track the clamped point; otherwise the spring back from an
        // overshoot would turn the globe away from the pole it should rest on.
        const y = Math.min(maxY, Math.max(minY, point.y));
        const east = (painted.x - point.x) * degrees;
        const north = (y - painted.y) * degrees;
        painted = { x: point.x, y };
        if (east || north) move(east, north);
      },
      done() {},
    });
  }

  function setAutoRotate(enabled: boolean, revision?: number): void {
    if (destroyed || enabled === rotating ||
        (enabled && (!motion.enabled("autoRotate") || motion.level() !== "full"))) return;
    const operation = revision ?? ++cameraRevision;
    cancelMotion();
    if (enabled) journey.stop();
    if (operation !== cameraRevision || destroyed) return;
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

  function pauseMotion(): boolean {
    const revision = ++cameraRevision;
    journey.stop();
    if (rotating) setAutoRotate(false, revision);
    else cancelMotion();
    return !destroyed && revision === cameraRevision;
  }

  /** Returns false when a newer camera command or disposal superseded the flight before it started. */
  function flyTo(next: GlobeView, durationMs: number = motionTiming.entrance): boolean {
    const end = adjustGlobeView(next, 0, 0);
    if (!Number.isFinite(durationMs) || durationMs < 0) throw new RangeError("Invalid globe flight duration");
    if (!pauseMotion()) return false;
    if (!durationMs || motion.level() !== "full") {
      setView(end);
      return true;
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
    return true;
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
      if (pauseMotion()) run();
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
    if (!gliding()) {
      glide.stop();
      zoomSettle?.stop();
      zoomSettle = undefined;
      if (settleTimer !== undefined) browser.clearTimeout(settleTimer);
      settleTimer = undefined;
    }
    if (destroyed) return;
    showRotation(enabled && (options.autoRotate !== undefined || motion.configured("autoRotate") === true));
    if (rotationButton) rotationButton.disabled = !full;
  });
  dark.addEventListener("change", () => { entrance.cancel(); draw(); }, { signal });
  canvas.addEventListener("keydown", (event) => {
    const action = actions.find(([key]) => key === event.key);
    if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (pauseMotion()) action[2]();
  }, { signal });
  canvas.addEventListener("wheel", (event) => {
    if (event.ctrlKey || event.metaKey || event.deltaY === 0 || !event.cancelable) return;
    event.preventDefault();
    if (!pauseMotion()) return;
    const delta = wheelDeltaPixels(event, canvas.clientHeight);
    move(0, 0, Math.exp(-Math.max(-200, Math.min(200, delta)) / 300));
    scheduleZoomSettle();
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
    // A press that stops a glide only stops it.
    if (!pointers.size) stoppedGlide = glide.active;
    pauseMotion();
    if (destroyed) return;
    canvas.setPointerCapture(event.pointerId);
    const point = pointer(event);
    const [other] = pointers.values();
    pointers.set(event.pointerId, point);
    if (pointers.size === 1) {
      origin = point;
      dragged = false;
      pinched = false;
      dragPoint = { x: 0, y: 0 };
      glide.reset();
    } else if (other) {
      dragged = true;
      pinched = true;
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
    pointers.set(event.pointerId, next);
    if (rotating || flight || journey.active()) {
      const current = pauseMotion();
      if (other) {
        // A newer camera command wins this input; use its view for subsequent pinch samples.
        const anchor = current ? last : next;
        pinch = { distance: Math.hypot(anchor.x - other.x, anchor.y - other.y), zoom: view.zoom };
      }
      if (!current) return;
    }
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
      if (gliding() && !pinched) {
        dragPoint = { x: dragPoint.x + next.x - last.x, y: dragPoint.y + next.y - last.y };
        glide.track(dragPoint);
      }
    }
  }, { signal });
  canvas.addEventListener("pointerup", (event) => {
    if (!pointers.delete(event.pointerId)) return;
    pinch = undefined;
    if (dragged && !pointers.size && gliding()) {
      if (pinched) scheduleZoomSettle();
      else releaseGlide();
    }
    if (dragged || !origin || stoppedGlide ||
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

  function update(
    next: readonly GlobeBrowserFeature[],
    selected: string | null = selection,
    snapshot: readonly GlobeBrowserFeature[] = snapshotFeatures(next),
  ): void {
    const projected = projectFeatures(snapshot, view);
    if (selected !== null && !snapshot.some(({ id }) => id === selected)) {
      throw new Error(`Unknown globe selection: ${selected}`);
    }
    // Check the itinerary before touching motion so a rejected update leaves the chart as it was.
    const nextItinerary = itinerary && journeyStops(itinerary.map(({ id }) => id), snapshot);
    // New data stops a coasting glide or pending zoom settle where it is.
    glide.stop();
    zoomSettle?.stop();
    zoomSettle = undefined;
    if (settleTimer !== undefined) browser.clearTimeout(settleTimer);
    settleTimer = undefined;
    let outgoing: HTMLCanvasElement | undefined;
    if (canvas.isConnected && changes.enabled() && !rotating && !flight && (next !== featureInput || selected === selection)) {
      outgoing = doc.createElement("canvas");
      outgoing.width = canvas.width;
      outgoing.height = canvas.height;
      const paint = outgoing.getContext("2d");
      if (!paint) throw new Error("Globe update requires a 2D canvas context");
      paint.drawImage(canvas, 0, 0);
      if (previousGlobe) {
        paint.globalAlpha = Number(browser.getComputedStyle(previousGlobe).opacity);
        paint.drawImage(previousGlobe, 0, 0);
      }
    }
    changes.stop();
    const previousItinerary = itinerary;
    const changedItinerary = nextItinerary && previousItinerary && nextItinerary.some(({ label, point }, index) => {
      const previous = previousItinerary[index]!;
      return label !== previous.label || point.longitude !== previous.point.longitude ||
        point.latitude !== previous.point.latitude;
    });
    labelWidths.clear();
    context.font = labelFont;
    for (const { kind, label } of projected) {
      if (kind === "marker" && !labelWidths.has(label)) labelWidths.set(label, context.measureText(label).width);
    }
    const buttons = Array.from(list.querySelectorAll("button"));
    const active = activeIn(list);
    const focused = buttons.find((button) => button === active);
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
    const replaced = next !== featureInput;
    featureInput = next;
    features = snapshot;
    selection = selected;
    targets = projected;
    itinerary = nextItinerary;
    list.replaceChildren(...items);
    if (!destroyed && itinerary === nextItinerary) {
      if (changedItinerary && nextItinerary) journey.replace(nextItinerary);
      else journey.stop(false);
    }
    if (outgoing) {
      entrance.cancel();
      draw();
      canvas.style.gridArea = "1 / 1";
      outgoing.style.gridArea = "1 / 1";
      outgoing.style.pointerEvents = "none";
      outgoing.style.zIndex = "1";
      outgoing.setAttribute("aria-hidden", "true");
      canvas.after(outgoing);
      previousGlobe = outgoing;
      const layer = outgoing;
      changes.animate(layer, [{ opacity: 1 }, { opacity: 0 }], () => {
        layer.remove();
        previousGlobe = undefined;
        canvas.style.removeProperty("grid-area");
      });
    } else if (root.isConnected && replaced) appear();
    else draw();
    const current = doc.activeElement;
    if (focused && (!current || current === doc.body)) {
      (list.contains(focused) ? focused : canvas).focus({ preventScroll: true });
    }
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
  if (itinerary) journey.replace(itinerary);
  let storyFlight: typeof flight;
  const story = bindStory<GlobeStoryStep>(root, motion, {
    check(step, field, reject) {
      const target: unknown = step.view;
      if (target !== undefined) {
        try {
          if (typeof target !== "object" || target === null) throw new TypeError("Expected a view object");
          adjustGlobeView(target as GlobeView, 0, 0);
        } catch {
          reject(`${field}.view`, "Expected a finite { longitude, latitude, zoom } view with latitude from -90 to 90.");
        }
      }
      const selected: unknown = step.selection;
      if (selected !== undefined && selected !== null && !features.some(({ id }) => id === selected)) {
        reject(`${field}.selection`, "Expected a globe feature ID or null.");
      }
      if (step.highlights !== undefined) reject(`${field}.highlights`, "Globe stories emphasize a feature through selection.");
    },
    tryShow(step, animate, _earlier, isCurrent) {
      // Resolve against the accepted snapshot before selecting, stopping motion or publishing the step.
      const selected = step.selection === undefined ? selection : step.selection;
      if (selected !== null && !features.some(({ id }) => id === selected)) return false;
      const end = step.view && adjustGlobeView(step.view, 0, 0);
      const settled = !end || (end.longitude === view.longitude && end.latitude === view.latitude &&
        end.zoom === view.zoom && !flight && !rotating && !glide.active && !journey.active());
      heldView = null;
      let landed = true;
      let held: GlobeView | null;
      try {
        // Select within the accepted snapshot; the caller may have mutated its input since.
        if (selected !== selection) update(featureInput ?? features, selected, features);
        if (end && !settled) {
          // Reduced motion and level off jump; at full the camera flies and input stops it where it is.
          landed = flyTo(end, animate ? motionTiming.story : 0);
          storyFlight = flight;
        }
      } finally {
        // setView writes heldView during the step; control-flow narrowing cannot see that.
        held = heldView as GlobeView | null | undefined ?? null;
        heldView = undefined;
      }
      // Observers of the step's camera run once, after the story publishes it.
      const camera = held;
      const notify = camera ? () => options.onViewChange?.({ ...camera }) : undefined;
      if (!landed || destroyed || !isCurrent()) {
        notify?.();
        return false;
      }
      return notify ?? true;
    },
    interrupt() {
      if (storyFlight && flight === storyFlight) cancelMotion();
      storyFlight = undefined;
    },
    release() {
      storyFlight = undefined;
    },
  }, (panel) => controls.after(panel), "graphiti-globe");
  motion.observe("journeys", journey.sync);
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
    story: story.handle,
    setView: (next) => {
      if (destroyed) return;
      const normalized = adjustGlobeView(next, 0, 0);
      if (pauseMotion()) setView(normalized);
    },
    flyTo: (next, duration) => { if (!destroyed) flyTo(next, duration); },
    setAutoRotate: (enabled) => setAutoRotate(enabled),
    setJourney(stops) {
      if (destroyed) return;
      itinerary = stops === null ? null : journeyStops(stops, features);
      journey.replace(itinerary ?? []);
      draw();
    },
    playJourney(stopIndex) { if (!destroyed) journey.play(stopIndex); },
    hitTest,
    update: (next, selected) => { if (!destroyed) update(next, selected); },
    destroy: () => {
      if (destroyed) return;
      story.destroy();
      destroyed = true;
      entrance.cancel();
      bindFeedback(false);
      cancelMotion();
      journey.destroy();
      motion.destroy();
      showRotation(false);
      listeners.abort();
      observer.disconnect();
      pointers.clear();
      root.remove();
    },
  };
}
