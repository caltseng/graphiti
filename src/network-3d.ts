import type { NetworkEdge, NetworkNode, NetworkObservation, NetworkPoint } from "./network.js";
import { mountNetworkView, type NetworkBrowser, type NetworkBrowserOptions,
  type NetworkSnapshot, type NetworkSpatialAdapter } from "./network-mount.js";
import { buildNetworkScene, emphasizeNetwork, type NetworkIdentity } from "./network-scene.js";
import { mountSpatialView } from "./spatial-view.js";

export type Network3DMode = "2d" | "3d";
export interface Network3DOptions<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>
  extends NetworkBrowserOptions<N, E, O> {
  readonly initialMode?: Network3DMode;
  readonly onFallback?: (error: Error) => void;
}

export interface Network3D<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>
  extends NetworkBrowser<N, E, O> {
  readonly mode: Network3DMode;
  /** Returns whether the requested view is active. WebGL2 failures retain the working 2D view. */
  setMode(mode: Network3DMode): boolean;
  /** Canvas-relative CSS pixels of a mark anchor; not a guarantee the mark is unoccluded. */
  locate(identity: NetworkIdentity): NetworkPoint | undefined;
  resize(): void;
}

export function mountNetwork3D<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  host: HTMLElement, data: NetworkSnapshot<N, E, O>, options: Network3DOptions<N, E, O>,
) {
  const adapter: NetworkSpatialAdapter = {
    prepare: buildNetworkScene,
    mount({ map, controls, signal }, initial, events) {
      const doc = map.ownerDocument;
      const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css = "", text = "") => {
        const element = doc.createElement(tag);
        if (css) element.className = css;
        element.textContent = text;
        return element;
      };
      const button = (text: string, run: () => void) => {
        const control = el("button", "", text);
        control.type = "button";
        control.addEventListener("click", run, { signal });
        return control;
      };
      const modes = el("div", "gn-mode");
      modes.setAttribute("role", "group");
      modes.setAttribute("aria-label", `${options.name} view`);
      const flat = button("2D", () => setMode("2d"));
      const depth = button("3D", () => setMode("3d"));
      modes.append(flat, depth);
      const toolbar = el("div", "gn-controls gn-spatial-controls");
      toolbar.setAttribute("role", "group");
      toolbar.setAttribute("aria-label", "3D network camera");
      const help = el("p", "gn-spatial-help", "Drag to orbit, Shift+drag to pan, and scroll to zoom. "
        + "One finger orbits; two fingers pan and pinch. Ring order is unchanged. Height is decorative, not frequency, "
        + "recency or closeness. Use the picker for exact values and hidden records.");
      const warning = el("p", "gn-spatial-help");
      warning.hidden = true;
      warning.setAttribute("aria-live", "polite");
      controls.before(modes);
      controls.after(toolbar, help, warning);
      const stage = el("div", "gn-spatial-stage");
      stage.tabIndex = 0;
      stage.setAttribute("role", "region");
      stage.setAttribute("aria-label", `${options.name} 3D map; arrows orbit, Shift plus arrows pan, `
        + "plus and minus zoom, Home resets. The picker contains all records.");
      const canvas = el("canvas");
      canvas.setAttribute("aria-hidden", "true");
      const label = el("p", "gn-spatial-label");
      label.setAttribute("aria-hidden", "true");
      stage.append(canvas, label);
      map.before(stage);

      let scene = initial;
      let selected = "";
      let mode: Network3DMode = "2d";
      let view: ReturnType<typeof mountSpatialView> | undefined;
      let canEnter = true;
      const reset = () => view?.reset();
      const fit = () => view?.frame(scene.bounds, true);
      const zoomIn = () => view?.zoom(0.75);
      const zoomOut = () => view?.zoom(1 / 0.75);
      const arrows = [
        ["ArrowLeft", "left", -1, 0], ["ArrowRight", "right", 1, 0],
        ["ArrowUp", "up", 0, 1], ["ArrowDown", "down", 0, -1],
      ] as const;
      for (const [, direction, dx, dy] of arrows) {
        toolbar.append(button(`Orbit ${direction}`, () => view?.orbit(dx * 0.22, dy * 0.18)));
      }
      for (const [, direction, dx, dy] of arrows) {
        toolbar.append(button(`Pan ${direction}`, () => view?.pan(dx * 48, -dy * 48)));
      }
      toolbar.append(button("Zoom in", zoomIn), button("Zoom out", zoomOut),
        button("Fit 3D", fit), button("Reset 3D", reset));
      stage.addEventListener("keydown", (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const move = arrows.find(([key]) => key === event.key);
        if (move) {
          const [, , dx, dy] = move;
          if (event.shiftKey) view?.pan(dx * 48, -dy * 48);
          else view?.orbit(dx * 0.22, dy * 0.18);
        } else if (event.key === "Home") reset();
        else if (event.key === "+" || event.key === "=") zoomIn();
        else if (event.key === "-") zoomOut();
        else return;
        event.preventDefault();
      }, { signal });

      const focused = () => {
        const tree = map.getRootNode();
        return tree instanceof doc.defaultView!.ShadowRoot ? tree.activeElement : doc.activeElement;
      };
      function display() {
        const in3D = mode === "3d";
        map.hidden = controls.hidden = in3D;
        stage.hidden = toolbar.hidden = help.hidden = !in3D;
        flat.setAttribute("aria-pressed", String(!in3D));
        depth.setAttribute("aria-pressed", String(in3D));
        depth.disabled = !canEnter;
        view?.setActive(in3D);
      }
      function fallback(error: Error) {
        const focus = focused();
        const moveFocus = focus === depth || stage.contains(focus) || toolbar.contains(focus);
        canEnter = false;
        mode = "2d";
        warning.hidden = false;
        warning.textContent = `3D unavailable: ${error.message.replace(/[.!?]+$/, "")}. Use the 2D map or record picker.`;
        display();
        if (moveFocus) events.focusList();
        options.onFallback?.(error);
      }
      function setMode(next: Network3DMode) {
        if (next === mode) return true;
        if (next === "3d" && !canEnter) return false;
        const focus = focused();
        const moveFocus = next === "3d" ? map.contains(focus) || controls.contains(focus)
          : stage.contains(focus) || toolbar.contains(focus);
        events.cancel2D();
        mode = next;
        display();
        if (next === "3d") {
          if (view) view.retry();
          else {
            let startupFailure: Error | undefined;
            view = mountSpatialView(canvas, emphasizeNetwork(scene, selected), {
              onSelect: (key) => events.pick(key, stage),
              onFallback(error) {
                if (view) fallback(error);
                else startupFailure = error;
              },
              onRetryAvailable: () => {
                canEnter = true;
                warning.textContent = "3D is available to retry. Choose 3D to return to the spatial map.";
                display();
              },
            });
            // Publish the handle before notifying a host that may destroy the mount.
            if (startupFailure) fallback(startupFailure);
          }
          if (signal.aborted) return false;
          view.setActive(mode === "3d");
          if (!view.available) return false;
          warning.hidden = true;
          warning.textContent = "";
        }
        if (moveFocus && mode === next) (next === "3d" ? depth : flat).focus({ preventScroll: true });
        return true;
      }
      display();
      setMode(options.initialMode ?? "3d");
      return {
        map: stage,
        get mode() { return mode; },
        setMode,
        show(key, text, next) {
          label.textContent = text;
          if (!next && key === selected) return;
          if (next) scene = next;
          selected = key;
          view?.update(emphasizeNetwork(scene, key), !next);
        },
        reveal(key) {
          const center = scene.anchors.get(key);
          if (!center || !view?.available) return false;
          view.frame({ center, radius: scene.nodeRadius * 3.4 });
          return true;
        },
        locate(key) {
          const at = scene.anchors.get(key);
          if (!at || !view?.available || mode !== "3d") return;
          const point = view.project(at);
          if (!point) return;
          const [x, y] = point;
          const { width, height } = view.size();
          return x >= 0 && x < width && y >= 0 && y < height ? { x, y } : undefined;
        },
        resize() { view?.resize(); },
        destroy() { view?.destroy(); },
      };
    },
  };
  return mountNetworkView(host, data, options, adapter);
}
