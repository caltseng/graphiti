import type { LabelSize, Point } from "./timeline.js";

export type PlotBounds = Point & LabelSize;

const margin = 160;
const guard = 64;

function intersects(a: PlotBounds, b: PlotBounds) {
  return a.x <= b.x + b.width && a.x + a.width >= b.x &&
    a.y <= b.y + b.height && a.y + a.height >= b.y;
}

/** Geometry stays in plot coordinates; only the retained DOM follows the camera. */
export function plotVisibility(initial: PlotBounds) {
  type Mount = {
    bounds: PlotBounds; make: () => Element; retain?: (node?: Element) => boolean;
    beforeRestore?: (node: Element) => void; node?: Element;
  };
  const mounts = new Map<Element, Mount[]>();
  type Layer = { bounds: PlotBounds; retain: () => boolean };
  const layers = new Map<HTMLElement | SVGElement, Layer>();
  const pad = (box: PlotBounds): PlotBounds => ({
    x: box.x - margin, y: box.y - margin, width: box.width + 2 * margin, height: box.height + 2 * margin,
  });
  let window = pad(initial);
  const syncLayer = (node: HTMLElement | SVGElement, { bounds, retain }: Layer) => {
    const display = intersects(window, bounds) || retain() ? "" : "none";
    if (node.style.display !== display) node.style.display = display;
  };
  return {
    mount(parent: Element, bounds: PlotBounds, make: () => Element, retain?: (node?: Element) => boolean,
      beforeRestore?: (node: Element) => void) {
      const items = mounts.get(parent) ?? [];
      if (!mounts.has(parent)) mounts.set(parent, items);
      const item: Mount = { bounds, make, ...(retain ? { retain } : {}), ...(beforeRestore ? { beforeRestore } : {}) };
      items.push(item);
      if (intersects(window, bounds) || retain?.()) parent.append(item.node = make());
    },
    layer(node: HTMLElement | SVGElement, bounds: PlotBounds, retain: () => boolean) {
      const layer = { bounds, retain };
      layers.set(node, layer);
      syncLayer(node, layer);
    },
    forget(node: HTMLElement | SVGElement) {
      if (layers.delete(node)) node.style.removeProperty("display");
    },
    update(box: PlotBounds, moving: boolean, force = false) {
      if (!force && moving && box.x >= window.x + guard && box.y >= window.y + guard &&
          box.x + box.width <= window.x + window.width - guard &&
          box.y + box.height <= window.y + window.height - guard) return false;
      const next = pad(box);
      if (!force && next.x === window.x && next.y === window.y &&
          next.width === window.width && next.height === window.height) return false;
      window = next;
      for (const [parent, items] of mounts) {
        let before: Element | null = null;
        // Insert newly visible siblings in their original paint and keyboard order.
        for (let i = items.length - 1; i >= 0; i--) {
          const item = items[i]!;
          if (intersects(window, item.bounds) || item.retain?.(item.node)) {
            let node = item.node;
            if (!node) {
              node = item.node = item.make();
              parent.insertBefore(node, before);
            } else if (node.parentNode !== parent) {
              item.beforeRestore?.(node);
              parent.insertBefore(node, before);
            }
            before = node;
          } else item.node?.remove();
        }
      }
      for (const [node, layer] of layers) syncLayer(node, layer);
      return true;
    },
  };
}

export type PlotVisibility = ReturnType<typeof plotVisibility>;
