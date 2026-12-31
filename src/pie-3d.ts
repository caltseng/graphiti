import { activeIn, el } from "./dom.js";
import { mountPieWithPresentation } from "./pie-mount.js";
import type { PieBrowser, PieBrowserOptions } from "./pie-browser.js";
import type { PieDiagnostic, PieModel, PiePanel, PieRecord } from "./pie.js";
import { buildPieScene, type PieScene } from "./pie-scene.js";
import { bindSpatialControls, createSpatialRetry, createSpatialStatus, mountSpatialView } from "./spatial-view.js";
import type { Result } from "./validation.js";
import type { MotionDiagnostic, MotionOption } from "./motion.js";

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
  host: HTMLElement, model: PieModel<R>, options?: Pie3DOptions<R> & { readonly motion?: never },
): Result<Pie3D<R>, PieDiagnostic>;
export function mountPie3D<R extends PieRecord>(
  host: HTMLElement, model: PieModel<R>, options?: Pie3DOptions<R> & MotionOption,
): Result<Pie3D<R>, PieDiagnostic | MotionDiagnostic>;
export function mountPie3D<R extends PieRecord>(
  host: HTMLElement, model: PieModel<R>, options: Pie3DOptions<R> & MotionOption = {},
): Result<Pie3D<R>, PieDiagnostic | MotionDiagnostic> {
  const doc = host.ownerDocument;
  if (!doc.defaultView) throw new TypeError("Mount the 3D pie in a document with a window.");
  let mode = options.initialMode ?? "3d";
  let available = false;
  let destroyed = false;
  let spatial: ReturnType<typeof mountSpatialView> | undefined;
  let scene: PieScene | undefined;
  let displayMode = () => {};
  let refresh = () => {};
  let focusEquivalent = (_category?: string) => {};
  let chartRoot: HTMLElement;
  const result = mountPieWithPresentation(host, model, options, ({ root, plot, activate, layout, setPlotVisible }) => {
    chartRoot = root;
    const abort = new AbortController();
    const help = el(doc, "p", "gp3d-help",
      "Drag to orbit; Shift+drag to pan; wheel to zoom. One touch orbits; two pan/pinch. "
      + "Arrow keys orbit, Shift+arrows pan, +/\u2212 zoom, Home resets. Select a surface to drill or read a leaf.");
    const truth = el(doc, "p", "gp3d-help",
      "Angles use the same totals as 2D. Constant thickness is decorative, not a value. "
      + "Perspective distorts apparent areas. Orbit to inspect back/underside faces; hidden, tiny, zero and missing categories "
      + "remain in the exact-value list. Gaps are striped non-categories. Camera limits prevent pole flips; Home restores the reading pose.");
    const controls = el(doc, "div", "gp-controls gp3d-controls");
    const stage = el(doc, "div", "gp3d-stage");
    stage.tabIndex = 0;
    stage.setAttribute("role", "group");
    stage.setAttribute("aria-label", "3D pie camera");
    const canvas = el(doc, "canvas");
    canvas.setAttribute("aria-hidden", "true");
    stage.append(canvas);
    const status = createSpatialStatus(doc, "gp3d-status");
    const exact = el(doc, "p", "gp3d-exact", "Exact labels and values for every category are in the list below.");
    exact.setAttribute("aria-live", "polite");
    const retry = createSpatialRetry(doc, () => {
      if (!spatial || destroyed) return;
      available = true;
      spatial.retry();
      if (available) {
        status.hide();
        retry.hidden = true;
        mode = "3d";
        displayMode();
        stage.focus({ preventScroll: true });
        options.onModeChange?.(mode);
      }
    }, abort.signal);
    plot.before(help, truth, controls, stage, status.element, retry, exact);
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
    const focusList = (category?: string) => {
      const buttons = [...root.querySelectorAll<HTMLButtonElement>(".gp-row-action")];
      (buttons.find((node) => node.dataset.gpId === category) ??
        buttons.find((node) => node.dataset.gpId === highlighted) ?? buttons[0])?.focus({ preventScroll: true });
    };
    focusEquivalent = focusList;
    displayMode = () => {
      const spatialMode = mode === "3d" && available;
      const switched = setPlotVisible(!spatialMode);
      stage.hidden = controls.hidden = help.hidden = truth.hidden = !spatialMode;
      exact.hidden = !spatialMode;
      spatial?.setActive(spatialMode);
      spatial?.resize();
      if (switched) layout();
    };
    function fallback(error: Error) {
      const active = activeIn(root);
      const restore = stage.contains(active) || controls.contains(active) || active === retry ||
        active === root.querySelector(".gp-back");
      available = false;
      mode = "2d";
      status.show(`3D view unavailable: ${error.message} The same breakdown remains in 2D and the exact-value list.`);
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
            status.hide();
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
    bindSpatialControls(() => spatial, controls, stage, abort.signal, {
      home: { label: "Reset camera", run: () => spatial?.reset() },
    });
    return {
      render(next, nextRadii, id) {
        panel = next;
        radii = nextRadii;
        highlighted = id;
        showExact();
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
      const active = activeIn(chartRoot);
      const owned = active !== null && chartRoot.contains(active);
      const category = owned && active?.matches(".gp-callouts button[data-gp-id]")
        ? active.getAttribute("data-gp-id") ?? undefined : undefined;
      const changed = mode !== next;
      mode = next;
      if (next === "3d" && !spatial) refresh();
      displayMode();
      if (owned && active) {
        const current = activeIn(chartRoot);
        const doc = chartRoot.ownerDocument;
        if (current === active || !doc.activeElement || doc.activeElement === doc.body) {
          if (!chartRoot.contains(active) || active.closest("[hidden]")) {
            focusEquivalent(category);
          }
        }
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
