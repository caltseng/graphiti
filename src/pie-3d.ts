import { mountPieWithPresentation } from "./pie-mount.js";
import type { PieBrowser, PieBrowserOptions } from "./pie-browser.js";
import type { PieDiagnostic, PieModel, PiePanel, PieRecord } from "./pie.js";
import { buildPieScene, type PieScene } from "./pie-scene.js";
import { mountSpatialView } from "./spatial-view.js";
import type { Result } from "./validation.js";

export { buildPieScene, pieSceneThickness, pieSceneSegmentLimit } from "./pie-scene.js";
export type { PieScene } from "./pie-scene.js";

export interface Pie3DOptions<R> extends PieBrowserOptions<R> {
  readonly initialMode?: "2d" | "3d";
  readonly onModeChange?: (mode: "2d" | "3d") => void;
  readonly onFallback?: (error: Error) => void;
}

export interface Pie3D<R extends PieRecord> extends PieBrowser<R> {
  readonly available: boolean;
  getMode(): "2d" | "3d";
  /** Returns false if destroyed or 3D is unavailable; the equivalent 2D/list remains usable. */
  setMode(mode: "2d" | "3d"): boolean;
  resetCamera(): void;
  /** Canvas-relative CSS pixels of an anchor; not a visibility or hit-test guarantee. */
  locate(id: string): { readonly x: number; readonly y: number } | undefined;
}

export function mountPie3D<R extends PieRecord>(
  host: HTMLElement, model: PieModel<R>, options: Pie3DOptions<R> = {},
): Result<Pie3D<R>, PieDiagnostic> {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new TypeError("Mount the 3D pie in a document with a window.");
  let mode = options.initialMode ?? "3d";
  let available = false;
  let destroyed = false;
  let spatial: ReturnType<typeof mountSpatialView> | undefined;
  let scene: PieScene | undefined;
  let displayMode = () => {};
  let refresh = () => {};
  let focusEquivalent = () => {};
  const result = mountPieWithPresentation(host, model, options, ({ root, plot, activate }) => {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
      const node = doc.createElement(tag);
      node.className = className;
      node.textContent = text;
      return node;
    };
    const button = (text: string, action: () => void) => {
      const node = el("button", "", text);
      node.type = "button";
      node.addEventListener("click", action, { signal: abort.signal });
      return node;
    };
    const abort = new AbortController();
    const help = el("p", "gp3d-help",
      "Drag to orbit; Shift+drag to pan; wheel to zoom. One touch orbits; two pan/pinch. "
      + "Arrow keys orbit, Shift+arrows pan, +/\u2212 zoom, Home resets. Select a surface to drill or read a leaf.");
    const truth = el("p", "gp3d-help",
      "Angles use the same totals as 2D. Constant thickness is decorative, not a value. "
      + "Perspective distorts apparent areas. Orbit to inspect back/underside faces; hidden, tiny, zero and missing categories "
      + "remain in the exact-value list. Gaps are striped non-categories. Camera limits prevent pole flips; Home restores the reading pose.");
    const controls = el("div", "gp-controls gp3d-controls");
    const stage = el("div", "gp3d-stage");
    stage.tabIndex = 0;
    stage.setAttribute("role", "group");
    stage.setAttribute("aria-label", "3D pie camera");
    const canvas = el("canvas");
    canvas.setAttribute("aria-hidden", "true");
    stage.append(canvas);
    const status = el("p", "gp3d-status");
    status.setAttribute("role", "status");
    status.hidden = true;
    const exact = el("p", "gp3d-exact", "Exact labels and values for every category are in the list below.");
    exact.setAttribute("aria-live", "polite");
    const retry = button("Retry 3D", () => {
      if (!spatial || destroyed) return;
      available = true;
      spatial.retry();
      if (available) {
        status.hidden = retry.hidden = true;
        mode = "3d";
        displayMode();
        stage.focus({ preventScroll: true });
        options.onModeChange?.(mode);
      }
    });
    retry.hidden = true;
    plot.before(help, truth, controls, stage, status, retry, exact);
    root.classList.add("gp3d");
    let panel: PiePanel<R> | undefined;
    let radii = options.radii ?? { outer: 1, inner: .58 };
    let highlighted: string | undefined;
    let failureMessage: string | undefined;
    const showExact = () => {
      const row = panel?.rows.find((record) => record.id === highlighted);
      exact.textContent = row
        ? `${row.label}: ${row.value.display}${row.value.unit ? ` ${row.value.unit}` : ""}. `
          + (row.value.kind === "numeric" ? "" : row.value.reason)
        : "Exact labels and values for every category are in the list below.";
    };
    const focusList = () => {
      const buttons = [...root.querySelectorAll<HTMLButtonElement>(".gp-row-action")];
      (buttons.find((node) => node.dataset.gpId === highlighted) ?? buttons[0])?.focus({ preventScroll: true });
    };
    focusEquivalent = focusList;
    displayMode = () => {
      const spatialMode = mode === "3d" && available;
      plot.hidden = spatialMode;
      stage.hidden = controls.hidden = help.hidden = truth.hidden = !spatialMode;
      exact.hidden = up.hidden = !spatialMode;
      spatial?.setActive(spatialMode);
      spatial?.resize();
    };
    function fallback(error: Error) {
      const tree = root.getRootNode();
      const active = tree instanceof win!.ShadowRoot ? tree.activeElement : doc.activeElement;
      const restore = stage.contains(active) || controls.contains(active) || active === retry || active === up;
      available = false;
      mode = "2d";
      status.hidden = false;
      if (failureMessage !== error.message) {
        status.textContent = `3D view unavailable: ${error.message} The same breakdown remains in 2D and the exact-value list.`;
      }
      displayMode();
      if (restore) focusList();
      if (failureMessage !== error.message) {
        failureMessage = error.message;
        options.onFallback?.(error);
      }
      options.onModeChange?.(mode);
    }
    function draw(highlightOnly = false) {
      if (!panel || mode === "2d" && !spatial) {
        displayMode();
        return;
      }
      try {
        scene = buildPieScene(panel, radii, highlighted);
        if (spatial) {
          // A focus/hover change recolours the same sectors; keep any pointer contact that just started.
          spatial.update(scene, highlightOnly);
          if (spatial.available && !available) {
            available = true;
            status.hidden = true;
          }
        }
        else {
          available = true;
          stage.hidden = false;
          spatial = mountSpatialView(canvas, scene, {
            onSelect: activate,
            onFallback: fallback,
            onRetryAvailable: () => { retry.hidden = false; },
          });
        }
      } catch (error) {
        fallback(error instanceof Error ? error : new Error(String(error)));
      }
      displayMode();
    }
    refresh = () => draw();
    const cameraButtons: [string, () => void][] = [
      ["Orbit left", () => spatial?.orbit(-.2, 0)], ["Orbit right", () => spatial?.orbit(.2, 0)],
      ["Orbit up", () => spatial?.orbit(0, .15)], ["Orbit down", () => spatial?.orbit(0, -.15)],
      ["Pan left", () => spatial?.pan(-35, 0)], ["Pan right", () => spatial?.pan(35, 0)],
      ["Pan up", () => spatial?.pan(0, -35)], ["Pan down", () => spatial?.pan(0, 35)],
      ["Zoom in", () => spatial?.zoom(.8)], ["Zoom out", () => spatial?.zoom(1.25)],
      ["Reset camera", () => spatial?.reset()],
    ];
    for (const [label, action] of cameraButtons) controls.append(button(label, action));
    const up = button("Up one level", () => {
      const back = result.ok ? result.value.back() : undefined;
      if (back && !back.ok) throw new Error(JSON.stringify(back.diagnostics));
    });
    root.querySelector(".gp-controls")?.append(up);
    stage.addEventListener("keydown", (event) => {
      const x = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const y = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (x || y) {
        if (event.shiftKey) spatial?.pan(x * 35, y * 35);
        else spatial?.orbit(x * .2, -y * .15);
      } else if (event.key === "+" || event.key === "=") spatial?.zoom(.8);
      else if (event.key === "-") spatial?.zoom(1.25);
      else if (event.key === "Home") spatial?.reset();
      else return;
      event.preventDefault();
    }, { signal: abort.signal });
    return {
      render(next, nextRadii, id) {
        panel = next;
        radii = nextRadii;
        highlighted = id;
        showExact();
        up.disabled = next.group.parentId === null;
        draw();
      },
      highlight(id) {
        highlighted = id;
        showExact();
        draw(true);
      },
      resize() { spatial?.resize(); },
      destroy() {
        destroyed = true;
        abort.abort();
        spatial?.destroy();
      },
    };
  });
  if (!result.ok) return result;
  return { ok: true, value: {
    ...result.value,
    get available() { return available && !destroyed; },
    getMode: () => mode,
    setMode(next) {
      if (destroyed || next === "3d" && !available && spatial) return false;
      const active = doc.activeElement;
      const changed = mode !== next;
      mode = next;
      if (next === "3d" && !spatial) refresh();
      displayMode();
      if (active instanceof win.HTMLElement && active.closest("[hidden]")) {
        focusEquivalent();
      }
      if (changed && mode === next) options.onModeChange?.(mode);
      return mode === next;
    },
    resetCamera: () => spatial?.reset(),
    locate(id) {
      const anchor = scene?.anchors.get(id);
      const pixel = anchor && available && !destroyed ? spatial?.project(anchor) : undefined;
      return pixel ? { x: pixel[0], y: pixel[1] } : undefined;
    },
  } };
}
