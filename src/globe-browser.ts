import { adjustGlobeView, hitTestGlobe, initialGlobeView, projectGlobeLine, projectGlobePoint } from "./globe.js";
import type { GeoPoint, GlobeFeature, GlobeHitTarget, GlobePoint, GlobeView } from "./globe.js";

export interface GlobeOptions {
  readonly features: readonly GlobeFeature[];
  readonly selection?: string | null;
  readonly view?: GlobeView;
  readonly onSelect?: (id: string) => void;
}

export interface GlobeHandle {
  getView(): GlobeView;
  setView(view: GlobeView): void;
  update(features: readonly GlobeFeature[], selection?: string | null): void;
  destroy(): void;
}

function snapshotFeatures(features: readonly GlobeFeature[]): GlobeFeature[] {
  const copyPoint = ({ longitude, latitude }: GeoPoint): GeoPoint => ({ longitude, latitude });
  return features.map(({ id, label, geometry }) => ({
    id,
    label,
    geometry: geometry.type === "point"
      ? { type: "point", point: copyPoint(geometry.point) }
      : { type: "line", points: geometry.points.map(copyPoint) },
  }));
}

function projectFeatures(features: readonly GlobeFeature[], view: GlobeView): GlobeHitTarget[] {
  const ids = new Set<string>();
  return features.map(({ id, label, geometry }) => {
    if (!id.trim() || !label.trim() || ids.has(id)) throw new Error(`Missing or duplicate globe feature ID or label: ${id}`);
    ids.add(id);
    if (geometry.type === "point") {
      const point = projectGlobePoint(geometry.point, view);
      return { id, paths: point ? [[point]] : [] };
    }
    if (geometry.points.length < 2) throw new RangeError(`Globe line ${id} needs at least two points`);
    return { id, paths: projectGlobeLine(geometry.points, view) };
  });
}

export function mountGlobe(host: HTMLElement, options: GlobeOptions): GlobeHandle {
  const doc = host.ownerDocument;
  const root = doc.createElement("div");
  const canvas = doc.createElement("canvas");
  const controls = doc.createElement("div");
  const list = doc.createElement("ul");
  const drawingContext = canvas.getContext("2d");
  if (!drawingContext) throw new Error("Globe requires a 2D canvas context");
  const context = drawingContext;
  let view = adjustGlobeView(options.view ?? initialGlobeView, 0, 0);
  let targets: GlobeHitTarget[] = [];
  let features: readonly GlobeFeature[] = [];
  let selection: string | null = null;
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
  canvas.setAttribute("aria-label", "Globe. Arrow keys rotate, plus and minus zoom, Home resets.");
  list.setAttribute("aria-label", "Globe features");
  root.append(canvas, controls, list);

  function viewport() {
    const box = canvas.getBoundingClientRect();
    return { box, radius: Math.min(box.width, box.height) * 0.46 * view.zoom };
  }

  function draw(): void {
    const { box, radius } = viewport();
    if (!radius) return;
    const scale = doc.defaultView?.devicePixelRatio ?? 1;
    const width = Math.max(1, Math.round(box.width * scale));
    const height = Math.max(1, Math.round(box.height * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    context.clearRect(-box.width / 2 - 1, -box.height / 2 - 1, box.width + 2, box.height + 2);
    context.save();
    context.beginPath();
    context.arc(0, 0, radius, 0, 2 * Math.PI);
    context.fillStyle = "#12324a";
    context.fill();
    context.strokeStyle = "#538499";
    context.lineWidth = 2;
    context.stroke();
    context.clip();

    for (const { id, paths } of targets) {
      const selected = id === selection;
      context.strokeStyle = selected ? "#ffe083" : "#72c9c4";
      context.fillStyle = selected ? "#ffe083" : "#e4fafa";
      context.lineWidth = selected ? 4 : 2;
      for (const path of paths) {
        const [start] = path;
        if (!start) continue;
        context.beginPath();
        if (path.length === 1) {
          context.arc(start.x * radius, start.y * radius, selected ? 7 : 4, 0, 2 * Math.PI);
          context.fill();
        } else {
          context.moveTo(start.x * radius, start.y * radius);
          for (let i = 1; i < path.length; i++) context.lineTo(path[i]!.x * radius, path[i]!.y * radius);
          context.stroke();
        }
      }
    }
    context.restore();
  }

  function setView(next: GlobeView): void {
    const normalized = adjustGlobeView(next, 0, 0);
    const projected = projectFeatures(features, normalized);
    view = normalized;
    targets = projected;
    draw();
  }

  function move(east: number, north: number, zoom = 1): void {
    setView(adjustGlobeView(view, east, north, zoom));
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
    const button = doc.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", run, { signal });
    controls.append(button);
  }
  canvas.addEventListener("keydown", (event) => {
    const action = actions.find(([key]) => key === event.key);
    if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    action[2]();
  }, { signal });

  function pointer(event: PointerEvent): GlobePoint {
    return { x: event.clientX, y: event.clientY };
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size >= 2) return;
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
  canvas.addEventListener("pointermove", (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const next = pointer(event);
    if (!dragged && origin && Math.hypot(next.x - origin.x, next.y - origin.y) < 5) return;
    dragged = true;
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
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
    const { box, radius } = viewport();
    if (!radius) return;
    const id = hitTestGlobe(targets, {
      x: (event.clientX - box.left - box.width / 2) / radius,
      y: (event.clientY - box.top - box.height / 2) / radius,
    }, 9 / radius);
    if (id !== null) options.onSelect?.(id);
  }, { signal });
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, (event) => {
      if (pointers.delete(event.pointerId)) {
        dragged = true;
        pinch = undefined;
      }
    }, { signal });
  }

  function update(next: readonly GlobeFeature[], selected: string | null = selection): void {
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
        button = doc.createElement("button");
        button.type = "button";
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
    features = snapshot;
    selection = selected;
    targets = projected;
    draw();
  }
  list.addEventListener("click", (event) => {
    const Button = doc.defaultView?.HTMLButtonElement;
    if (Button && event.target instanceof Button) options.onSelect?.(event.target.value);
  }, { signal });

  update(options.features, options.selection ?? null);
  const observer = new ResizeObserver(draw);
  host.append(root);
  observer.observe(canvas);
  draw();
  return {
    getView: () => ({ ...view }),
    setView: (next) => { if (!destroyed) setView(next); },
    update: (next, selected) => { if (!destroyed) update(next, selected); },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      listeners.abort();
      observer.disconnect();
      pointers.clear();
      root.remove();
    },
  };
}
