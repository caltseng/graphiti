import { activeIn, button, el, svgEl } from "./dom.js";
import { appendCitations, citedControl, matchingCitation, type ChartCitation } from "./chart-citations.js";
import type { PieDiagnostic, PieModel, PiePanel, PieRadii, PieRecord, PieState } from "./pie.js";
import { fitPieLabel, pieLabel, wrapPieLabel } from "./pie-labels.js";
import type { Result } from "./validation.js";
import { bindPieDataMotion, type PieSector } from "./pie-data-motion.js";
import { chartEntrance, chartFeedback } from "./chart-appearance.js";
import { createMotion, motionTiming, validateMotion,
  type MotionDiagnostic, type MotionHandle, type MotionOption } from "./motion.js";
import { bindStory, type StoryHandle, type StoryStep } from "./story.js";

export interface PieBrowserOptions<R> {
  readonly name?: string;
  readonly radii?: PieRadii;
  readonly initialState?: PieState;
  readonly onStateChange?: (state: PieState) => void;
  readonly onDetail?: (record: R) => void;
  readonly onDetailClear?: () => void;
  readonly renderDetail?: (record: R) => Node;
  readonly describeMetadata?: (record: R) => string | undefined;
  readonly citations?: (record: R) => readonly ChartCitation[] | undefined;
}

/** One scroll story step: a pie level to show and a leaf record ID to select there. */
export type PieStoryStep = StoryStep<PieState, string>;

export interface PieBrowser<R extends PieRecord> extends MotionHandle {
  /** Scroll story steps (motion key `stories`); inert while that key is off. */
  readonly story: StoryHandle<PieStoryStep>;
  getState(): PieState;
  setState(state: PieState): Result<PieState, PieDiagnostic>;
  update(model: PieModel<R>, state?: PieState, radii?: PieRadii): Result<PieState, PieDiagnostic>;
  back(): Result<PieState, PieDiagnostic>;
  reset(): Result<PieState, PieDiagnostic>;
  resize(): void;
  destroy(): void;
}

const viewBoxSize = 2.12;
const minimumUpDiameter = 44;
const palette = ["#007e84", "#524ba3", "#a53e60", "#386a37", "#9a531b", "#24628e", "#734893", "#85651b"];
const copyState = (state: PieState): PieState => ({ ...state, path: [...state.path] });
const amount = ({ display, unit }: { display: string; unit?: string }) => unit ? `${display} ${unit}` : display;
const samePath = (a: PieState, b: PieState) =>
  a.hierarchyId === b.hierarchyId && a.path.length === b.path.length && a.path.every((id, i) => id === b.path[i]);
const normalizedInnerRadius = ({ inner, outer }: PieRadii) => Math.min(inner / outer, 1 - Number.EPSILON / 2);
const includesPath = (parent: PieState, child: PieState) =>
  parent.hierarchyId === child.hierarchyId && parent.path.length < child.path.length &&
  parent.path.every((id, i) => id === child.path[i]);

function parentIcon(doc: Document) {
  const control = button(doc, "");
  control.setAttribute("aria-label", "Up one level");
  const icon = svgEl(doc, "svg", { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true" });
  icon.append(svgEl(doc, "path", { d: "m3 10 5-5 5 5", fill: "none", stroke: "currentColor",
    "stroke-width": 1.75, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  control.append(icon);
  return control;
}

function fitIntoWedge(sectors: ReadonlyMap<string, PieSector>, wedge: PieSector) {
  const fraction = wedge.sweep / (2 * Math.PI);
  return new Map([...sectors].map(([id, sector]) => [id, {
    start: wedge.start + sector.start * fraction, sweep: sector.sweep * fraction,
    fill: id === "gap" ? sector.fill : wedge.fill,
  }] satisfies [string, PieSector]));
}

function browserPanel<R extends PieRecord>(model: PieModel<R>, state: PieState, radii: PieRadii) {
  const { outer, inner } = radii;
  if (!Number.isFinite(outer) || outer <= 0 || !Number.isFinite(inner) || inner < 0 || inner >= outer) {
    return model.panel(state, radii);
  }
  // The CSS size is independent of radius; only the hole ratio belongs in the SVG.
  return model.panel(state, { outer: 1, inner: normalizedInnerRadius(radii) });
}

export interface PiePresentation<R extends PieRecord> {
  render(panel: PiePanel<R>, radii: PieRadii, highlighted: string | undefined): void;
  highlight(id: string | undefined): void;
  resize(): void;
  destroy(): void;
}

export function mountPieWithPresentation<R extends PieRecord>(
  host: HTMLElement, model: PieModel<R>, options: PieBrowserOptions<R> & MotionOption = {},
  createPresentation?: (context: {
    root: HTMLElement; plot: HTMLElement; activate: (id: string) => void; layout: () => void;
    setPlotVisible: (visible: boolean) => boolean;
  }) => PiePresentation<R>,
): Result<PieBrowser<R>, PieDiagnostic | MotionDiagnostic> {
  const config = validateMotion(options.motion);
  if (!config.ok) return config;
  const doc = host.ownerDocument;
  if (!doc.defaultView) throw new TypeError("Mount the pie in a document with a window.");
  const win = doc.defaultView;
  let state = copyState(options.initialState ?? model.initialState);
  let radii = { ...(options.radii ?? { outer: 1, inner: 0.58 }) };
  const initial = browserPanel(model, state, radii);
  if (!initial.ok) return initial;


  const root = el(doc, "section", "graphiti-pie");
  root.setAttribute("aria-label", options.name ?? "Pie breakdown");
  const toolbar = el(doc, "div", "gp-controls");
  const backButton = parentIcon(doc);
  backButton.className = "gp-back";
  const resetButton = button(doc, "Reset");
  toolbar.append(backButton, resetButton);
  const summary = el(doc, "div", "gp-summary");
  summary.setAttribute("aria-live", "polite");
  const heading = el(doc, "h3", "gp-title");
  heading.tabIndex = -1;
  const coverage = el(doc, "p", "gp-coverage");
  summary.append(heading, coverage);
  const plot = el(doc, "div", "gp-plot");
  const left = el(doc, "div", "gp-callouts gp-left");
  const right = el(doc, "div", "gp-callouts gp-right");
  const rail = el(doc, "div", "gp-rail");
  const detail = el(doc, "div", "gp-detail");
  detail.setAttribute("aria-live", "polite");
  rail.append(right, detail);
  const chart = el(doc, "div", "gp-chart");
  const center = parentIcon(doc);
  center.className = "gp-up";
  const svg = svgEl(doc, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", `${-viewBoxSize / 2} ${-viewBoxSize / 2} ${viewBoxSize} ${viewBoxSize}`);
  const connectors = svgEl(doc, "svg");
  connectors.classList.add("gp-connectors");
  connectors.setAttribute("aria-hidden", "true");
  const defs = svgEl(doc, "defs");
  const hatch = svgEl(doc, "pattern");
  const hatchId = `graphiti-pie-${win.crypto.randomUUID?.() ?? [...win.crypto.getRandomValues(new Uint32Array(4))].join("-")}`;
  hatch.id = hatchId;
  hatch.setAttribute("patternUnits", "userSpaceOnUse");
  hatch.setAttribute("patternTransform", "rotate(45)");
  hatch.setAttribute("width", "0.08");
  hatch.setAttribute("height", "0.08");
  const stripe = svgEl(doc, "path");
  stripe.setAttribute("d", "M 0 0 V 0.08");
  stripe.setAttribute("stroke-width", "0.04");
  hatch.append(stripe);
  defs.append(hatch);
  const marks = svgEl(doc, "g");
  const names = svgEl(doc, "g", { class: "gp-names", "pointer-events": "none" });
  svg.append(defs, marks);
  chart.append(svg, center);
  plot.append(left, chart, rail, connectors);
  const catalogue = el(doc, "ol", "gp-catalogue");
  catalogue.setAttribute("aria-label", "All categories");
  root.append(toolbar, summary, plot, catalogue);
  host.append(root);
  let plotVisible = true;
  const presentation = createPresentation?.({ root, plot, layout: resize, setPlotVisible(visible) {
    if (plotVisible === visible) return false;
    plotVisible = visible;
    plot.toggleAttribute("data-spatial", !visible);
    for (const part of [left, chart, right, connectors]) part.toggleAttribute("hidden", !visible);
    return true;
  }, activate(id) {
    hovered = focused = undefined;
    activate(id);
  } });

  const abort = new AbortController();
  const { signal } = abort;
  const motion = createMotion(win, config.value);
  const changes = bindPieDataMotion(marks, hatchId, motion);
  const levelMotion = bindPieDataMotion(marks, `${hatchId}-level`, motion, "transitions");
  const sectors = (panel: PiePanel<R>) => {
    const indices = new Map(panel.rows.map(({ id }, index) => [id, index]));
    const result = new Map<string, PieSector>(
      panel.slices.filter(({ path }) => path !== null).map(({ record, start, sweep }) => [
      `slice:${record.id}`, { start, sweep, fill: palette[(indices.get(record.id) ?? 0) % palette.length]! },
    ] as const));
    if (panel.gap?.path) {
      const { start, sweep } = panel.gap;
      result.set("gap", { start, sweep, fill: `url(#${hatchId})` });
    }
    return result;
  };
  let rendered = initial.value;
  const paintedValues = new Map<string, number>();
  const countable = (panel: PiePanel<R>) => new Map(panel.rows.flatMap(({ id, value }) =>
    value.kind === "numeric" && Number.isSafeInteger(value.value) && value.display === String(value.value) ?
      [[id, value.value] as const] : []));
  const entrance = chartEntrance(root, motion);
  const appear = () => entrance.play((cleanup) => {
    if (!marks.childElementCount || !plotVisible) return [];
    const maskId = `${hatchId}-entrance`;
    const mask = svgEl(doc, "mask", { id: maskId, maskUnits: "userSpaceOnUse",
      x: -1.1, y: -1.1, width: 2.2, height: 2.2 });
    const sweep = svgEl(doc, "circle", { r: .5, pathLength: 1, fill: "none", stroke: "white",
      "stroke-width": 1.02, "stroke-dasharray": "1 1", transform: "rotate(-90)" });
    mask.append(sweep);
    defs.append(mask);
    marks.setAttribute("mask", `url(#${maskId})`);
    cleanup(() => { marks.removeAttribute("mask"); mask.remove(); });
    return [{ node: sweep, from: { strokeDashoffset: "1" }, delay: 0, duration: motionTiming.entrance }];
  });
  let disposed = false;
  let elements = new Map<string, Element[]>();
  const callouts = new Map<string, HTMLButtonElement>();
  let sliceLabels: { record: R; index: number; fill: string; start: number; end: number; x: number; y: number }[] = [];
  let paintedLabels = new Map<string, SVGTextElement>();
  let retainedCallout: HTMLButtonElement | undefined;
  let anchors: { x: number; y: number; button: HTMLButtonElement }[] = [];
  let hovered: string | undefined;
  let focused: string | undefined;
  let selected: string | undefined;
  let detailOpen = false;
  let highlighted: string | undefined;
  const lifts = new Map<SVGPathElement, number>();
  let sliceWidth = 0;
  let lifted: Element | undefined;
  const syncFeedback = () => {
    const id = hovered ?? focused;
    const next = motion.enabled("feedback") && id !== undefined
      ? elements.get(id)?.find((node) => node.classList.contains("gp-slice")) : undefined;
    if (lifted === next) return;
    lifted?.removeAttribute("data-gp-feedback");
    next?.setAttribute("data-gp-feedback", "");
    lifted = next;
  };
  const syncLift = () => {
    const unit = motion.enabled("feedback") && sliceWidth ? 4 * viewBoxSize / sliceWidth : 0;
    for (const [slice, angle] of lifts) {
      if (unit) {
        slice.style.setProperty("--gp-lift-x", `${Math.sin(angle) * unit}px`);
        slice.style.setProperty("--gp-lift-y", `${-Math.cos(angle) * unit}px`);
      } else if (slice.style.removeProperty("--gp-lift-x")) {
        slice.style.removeProperty("--gp-lift-y");
        if (!slice.style.length) slice.removeAttribute("style");
      }
    }
  };
  chartFeedback(root, motion, () => { syncLift(); syncFeedback(); });
  const add = (id: string, node: Element) => {
    const linked = elements.get(id) ?? [];
    linked.push(node);
    elements.set(id, linked);
    node.setAttribute("data-gp-id", id);
  };
  const highlight = () => {
    syncFeedback();
    const next = selected ?? hovered ?? focused;
    if (highlighted === next) return;
    if (highlighted !== undefined) elements.get(highlighted)?.forEach((node) => node.classList.remove("gp-highlight"));
    if (next !== undefined) elements.get(next)?.forEach((node) => node.classList.add("gp-highlight"));
    if (highlighted !== undefined) paintedLabels.get(highlighted)?.classList.remove("gp-highlight");
    if (next !== undefined) paintedLabels.get(next)?.classList.add("gp-highlight");
    highlighted = next;
    presentation?.highlight(next);
  };
  const syncSelection = () => {
    for (const [id, linked] of elements) {
      for (const node of linked) {
        if (node.hasAttribute("aria-pressed")) node.setAttribute("aria-pressed", String(id === selected));
      }
    }
    highlight();
  };
  const clearSelection = () => {
    if (selected === undefined) return false;
    selected = hovered = focused = undefined;
    detail.replaceChildren();
    syncSelection();
    if (detailOpen) {
      detailOpen = false;
      options.onDetailClear?.();
    }
    return true;
  };
  const targetOf = (target: EventTarget | null) =>
    target instanceof win.Element && target.closest(".graphiti-pie") === root ? target.closest("[data-gp-id]") : null;
  const idOf = (target: EventTarget | null) => targetOf(target)?.getAttribute("data-gp-id") ?? undefined;
  const rowFor = (id: string) => elements.get(id)?.find((node) => node.classList.contains("gp-row-action"));
  const moveFocus = (node: HTMLElement) => {
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  };

  function layoutLabels(width: number, compact: boolean) {
    const scale = viewBoxSize / width, inner = normalizedInnerRadius(radii);
    const labelFor = (slice: typeof sliceLabels[number], text: string) => {
      const label = pieLabel(doc, text);
      // A halo in the slice's own color keeps the name legible if a host fades the slice.
      label.style.setProperty("--gp-halo", slice.fill);
      return label;
    };
    const candidates = sliceLabels.filter(({ start, end }) => (end - start) / scale >= 8)
      .map((slice) => ({ slice, label: labelFor(slice, slice.record.label) }));
    names.replaceChildren(...candidates.map(({ label }) => label));
    const place = (items: typeof candidates, tryWrap = false) => {
      const placed = items.map(({ slice, label }) => ({ slice, label,
        transform: fitPieLabel(label, slice.start, slice.end, inner, scale) }));
      const wrapped = tryWrap ? placed.filter(({ transform, label }) => transform === undefined && wrapPieLabel(label)) : [];
      for (const item of wrapped) item.transform = fitPieLabel(item.label, item.slice.start, item.slice.end, inner, scale);
      for (const { slice, label, transform } of placed) {
        if (transform === undefined) label.remove();
        else {
          label.setAttribute("transform", transform);
          label.classList.toggle("gp-highlight", slice.record.id === highlighted);
          paintedLabels.set(slice.record.id, label);
        }
      }
    };
    paintedLabels = new Map();
    place(candidates, true);
    const active = activeIn(root);
    const activeCallout = active && anchors.find(({ button: control }) => control === active);
    const activeId = activeCallout ? activeCallout.button.dataset.gpId : undefined;
    const activeRow = activeId === undefined ? undefined : rowFor(activeId);
    const rowVisible = activeRow instanceof win.HTMLElement && activeRow.getClientRects().length > 0;
    // Without a visible catalogue equivalent, a focused callout stays until it loses focus.
    const retained = activeCallout && !rowVisible ? activeId : undefined;
    const fallback = sliceLabels.filter(({ record }) => !paintedLabels.has(record.id));
    const numbers = new Map<string, SVGTextElement>();
    if (compact) {
      for (const slice of fallback) {
        const label = labelFor(slice, String(slice.index + 1));
        names.append(label);
        const transform = fitPieLabel(label, slice.start, slice.end, inner, scale);
        if (transform === undefined) label.remove();
        else {
          label.setAttribute("transform", transform);
          numbers.set(slice.record.id, label);
        }
      }
    }
    anchors = [];
    for (const side of [left, right]) {
      const sided = fallback.filter(({ x }) => (x < 0) === (side === left))
        .sort((a, b) => (a.end - a.start) - (b.end - b.start));
      // Compact layouts first spend callouts on wedges that can show their matching number,
      // then keep the remaining budget for the largest unnamed and the tiniest slices.
      const budget = compact ? 6 : 4;
      const chosen = sided.filter(({ record }) => numbers.has(record.id)).reverse().slice(0, 4);
      const remaining = sided.filter((slice) => !chosen.includes(slice));
      const largest = remaining.pop();
      if (largest && chosen.length < budget) chosen.push(largest);
      chosen.push(...remaining.slice(0, budget - chosen.length));
      const keep = retained === undefined ? undefined : sliceLabels.find(({ record, x }) =>
        record.id === retained && (x < 0) === (side === left));
      if (keep && !chosen.includes(keep)) chosen.push(keep);
      const displayed = chosen.sort((a, b) => a.y - b.y);
      const controls = displayed.map(({ record, index, x, y }) => {
        let control = callouts.get(record.id);
        if (!control) {
          control = button(doc, `${index + 1}. ${record.label}: ${amount(record.value)}`);
          const kind = model.activate(state, record.id);
          if (kind.ok && kind.value.kind === "detail") control.setAttribute("aria-pressed", String(record.id === selected));
          control.classList.toggle("gp-highlight", record.id === highlighted);
          control.tabIndex = -1;
          callouts.set(record.id, control);
          add(record.id, control);
        }
        anchors.push({ x, y, button: control });
        return control;
      });
      for (const child of [...side.children]) {
        if (!controls.some((control) => control === child)) child.remove();
      }
      controls.forEach((control, index) => {
        if (side.children[index] !== control) side.insertBefore(control, side.children[index] ?? null);
      });
    }
    for (const [id, label] of numbers) {
      if (!anchors.some(({ button: control }) => control.dataset.gpId === id)) label.remove();
      else {
        label.classList.toggle("gp-highlight", id === highlighted);
        paintedLabels.set(id, label);
      }
    }
    const tabStop = anchors.find(({ button: control }) => control.tabIndex === 0) ?? anchors[0];
    if (tabStop) tabStop.button.tabIndex = 0;
    if (activeCallout && !activeCallout.button.isConnected && activeRow instanceof win.HTMLElement) {
      activeRow.focus({ preventScroll: true });
    }
    if (retained !== undefined && activeCallout && retainedCallout !== activeCallout.button) {
      const control = retainedCallout = activeCallout.button;
      control.addEventListener("blur", () => {
        if (retainedCallout === control) retainedCallout = undefined;
        win.requestAnimationFrame(resize);
      }, { once: true, signal });
    }
  }

  function resize() {
    if (disposed) return;
    presentation?.resize();
    const width = plotVisible ? plot.getBoundingClientRect().width : 0;
    if (!width) {
      backButton.hidden = state.path.length === 1;
      return;
    }
    const compact = width < 620;
    plot.dataset.compact = String(compact);
    const viewport = svg.getBoundingClientRect();
    sliceWidth = viewport.width;
    syncLift();
    const holeFraction = normalizedInnerRadius(radii) * 2 / viewBoxSize;
    const hideUp = state.path.length === 1 || viewport.width * holeFraction < minimumUpDiameter;
    const active = activeIn(root);
    center.hidden = hideUp;
    backButton.hidden = state.path.length === 1 || !hideUp;
    if (hideUp && !backButton.hidden && active === center) moveFocus(backButton);
    if (!hideUp && active === backButton) moveFocus(center);
    center.style.setProperty("--gp-hole-inset", `${(1 - holeFraction) * 50}%`);
    connectors.replaceChildren();
    if (!viewport.width) return;
    layoutLabels(viewport.width, compact);
    if (compact) return;
    const plotBounds = plot.getBoundingClientRect();
    const chartBounds = svg.getBoundingClientRect();
    connectors.setAttribute("viewBox", `0 0 ${plotBounds.width} ${plotBounds.height}`);
    for (const anchor of anchors) {
      const target = anchor.button.getBoundingClientRect();
      const x = chartBounds.left - plotBounds.left + chartBounds.width * (0.5 + anchor.x / viewBoxSize);
      const y = chartBounds.top - plotBounds.top + chartBounds.height * (0.5 + anchor.y / viewBoxSize);
      const toX = (anchor.x < 0 ? target.right : target.left) - plotBounds.left;
      const toY = target.top + target.height / 2 - plotBounds.top;
      const line = svgEl(doc, "polyline");
      const edge = (anchor.x < 0 ? chartBounds.left : chartBounds.right) - plotBounds.left;
      const elbow = toX + (anchor.x < 0 ? 3 : -3);
      line.setAttribute("points", `${x},${y} ${edge},${y} ${elbow},${toY} ${toX},${toY}`);
      connectors.append(line);
    }
  }

  function render(current: PiePanel<R>) {
    entrance.cancel();
    lifts.clear();
    lifted = undefined;
    levelMotion.stop();
    elements = new Map();
    callouts.clear();
    retainedCallout = undefined;
    paintedLabels.clear();
    anchors = [];
    hovered = focused = highlighted = undefined;
    const atRoot = state.path.length === 1;
    backButton.disabled = resetButton.disabled = atRoot;
    heading.textContent = current.group.label;
    const notes = [
      current.breakdown.completeness === "partial" ? "Partial breakdown." : "Complete breakdown.",
      current.denominator ? `Published denominator: ${amount(current.denominator)}.` : "No published denominator.",
      `Known numeric total: ${current.knownTotal}.`,
      ...(presentation ? [`Geometry total: ${current.geometryTotal}.`] : []),
    ];
    if (current.overflow) notes.push("Known values exceed the published denominator; angles use the known total. Published values are unchanged.");
    if (current.gap) notes.push(current.gap.kind === "unitemized"
      ? "Hatching marks unitemized coverage, not an estimated category."
      : "Hatching marks the rounding gap, not a category.");
    if (current.status !== "drawable") notes.push(current.status === "all-zero"
      ? "All known numeric values are zero." : "No numeric values are available.");
    const groupMetadata = options.describeMetadata?.(current.group);
    if (groupMetadata) notes.push(groupMetadata);
    coverage.textContent = notes.join(" ");
    appendCitations(coverage, options.citations?.(current.group));
    marks.replaceChildren();
    left.replaceChildren();
    right.replaceChildren();
    catalogue.replaceChildren();

    const indices = new Map(current.rows.map((record, index) => [record.id, index]));
    const arcPath = (path: string) => {
      const node = svgEl(doc, "path");
      node.classList.add("gp-sector");
      node.setAttribute("d", path);
      marks.append(node);
      return node;
    };
    sliceLabels = current.slices.flatMap((slice) => {
      if (slice.path === null) return [];
      const id = slice.record.id;
      const index = indices.get(id) ?? 0;
      const node = arcPath(slice.path);
      node.setAttribute("fill", palette[index % palette.length] ?? "currentColor");
      node.classList.add("gp-slice");
      add(id, node);
      const title = svgEl(doc, "title");
      title.textContent = `${index + 1}. ${slice.record.label}: ${amount(slice.record.value)}`;
      node.append(title);
      const angle = (slice.start + slice.end) / 2;
      lifts.set(node, angle);
      return [{ record: slice.record, index, fill: palette[index % palette.length] ?? "currentColor",
        start: slice.start, end: slice.end, x: Math.sin(angle), y: -Math.cos(angle) }];
    });
    if (current.gap?.path) arcPath(current.gap.path).setAttribute("fill", `url(#${hatchId})`);
    names.replaceChildren();
    marks.append(names);
    for (const [index, record] of current.rows.entries()) {
      const entry = el(doc, "li");
      const kind = model.activate(state, record.id);
      const control = button(doc, `${index + 1}. ${record.label}: ${amount(record.value)}`);
      control.className = "gp-row-action";
      add(record.id, control);
      const line = citedControl(control, options.citations?.(record));
      entry.append(line);
      const descriptions = [];
      if (kind.ok && kind.value.kind === "drill") {
        const hint = el(doc, "span", "gp-drill", "Explore breakdown");
        if (line === control) control.append(hint);
        else {
          hint.id = `${hatchId}-drill-${index}`;
          descriptions.push(hint.id);
          entry.append(hint);
        }
      }
      if (kind.ok && kind.value.kind === "detail") control.setAttribute("aria-pressed", "false");
      const metadata = options.describeMetadata?.(record);
      const notes = [record.value.kind !== "numeric" ? record.value.reason : undefined, metadata].filter(Boolean);
      if (notes.length) {
        const note = el(doc, "p", "gp-note", notes.join(" "));
        note.id = `${hatchId}-row-${index}`;
        descriptions.push(note.id);
        entry.append(note);
      }
      if (descriptions.length) control.setAttribute("aria-describedby", descriptions.join(" "));
      catalogue.append(entry);
    }
    const rowButtons = [...catalogue.querySelectorAll("button")];
    rowButtons.forEach((control, index) => { control.tabIndex = index === 0 ? 0 : -1; });
    syncSelection();
    presentation?.render(current, radii, highlighted);
    resize();
  }

  const failure = (): Result<never, PieDiagnostic> => ({
    ok: false, diagnostics: [{ code: "invalid-path", field: "state", id: null, message: "This pie instance has been destroyed." }],
  });
  let clearingForReplacement = false;
  function apply(next: PieState, nextModel = model, nextRadii = radii, direction?: "drill" | "up", restore?: string, fromControl = false, keepFocus = false, storyIsCurrent?: () => boolean): Result<PieState, PieDiagnostic> {
    if (disposed) return failure();
    const result = browserPanel(nextModel, next, nextRadii);
    if (!result.ok) return result;
    const changed = !samePath(state, next);
    const replaced = nextModel !== model;
    direction = changed && !replaced ? direction ??
      (includesPath(state, next) ? "drill" : includesPath(next, state) ? "up" : undefined) : undefined;
    const oldInner = normalizedInnerRadius(radii);
    const oldSectors = direction && plotVisible && levelMotion.enabled() ? sectors(rendered) : undefined;
    const wedgeKey = `slice:${direction === "drill" ? next.path[state.path.length] : state.path[next.path.length]}`;
    const previous = !direction && changes.enabled() && plotVisible
      ? changes.sample(sectors(rendered), normalizedInnerRadius(radii)) : undefined;
    const priorValues = previous ? new Map([...countable(rendered), ...paintedValues]) : undefined;
    changes.stop();
    const oldFocus = activeIn(root);
    const wasInside = root.contains(oldFocus);
    const oldCitation = wasInside ? oldFocus?.closest<HTMLAnchorElement>(".graphiti-citations a") : undefined;
    const oldRow = oldCitation?.closest("li")?.querySelector<HTMLButtonElement>(".gp-row-action");
    const oldId = idOf(oldRow ?? oldFocus);
    const priorState = state;
    if (replaced) {
      const wasClearing = clearingForReplacement;
      clearingForReplacement = true;
      try {
        clearSelection();
      } finally {
        clearingForReplacement = wasClearing;
      }
    } else if (changed) clearSelection();
    if (storyIsCurrent && (!storyIsCurrent() || state !== priorState || selected !== undefined || disposed)) {
      return { ok: false, diagnostics: [{ code: "invalid-path", field: "state", id: null,
        message: "A host callback superseded this story panel change." }] };
    }
    model = nextModel;
    state = copyState(next);
    radii = { ...nextRadii };
    if (replaced) story.resetProgress();
    render(result.value);
    rendered = result.value;
    const replacementCitation = oldCitation && !changed && matchingCitation(
      oldId === undefined ? coverage : rowFor(oldId)?.closest("li"), oldCitation);
    if (replacementCitation) {
      replacementCitation.focus({ preventScroll: true });
    } else if (keepFocus && oldFocus?.isConnected) {
      // Keep the reader's place.
    } else if (fromControl || wasInside && (changed || oldCitation || oldId !== undefined || oldFocus === center && center.hidden)) {
      const focus = restore === undefined ? (!changed && oldId !== undefined ? rowFor(oldId) : undefined) : rowFor(restore);
      moveFocus(focus instanceof win.HTMLElement ? focus : heading);
    }
    const snapshot = copyState(state);
    if (oldSectors && plotVisible) {
      const nextSectors = sectors(rendered);
      const wedge = (direction === "drill" ? oldSectors : nextSectors).get(wedgeKey);
      if (wedge && oldSectors.size && nextSectors.size) {
        const inner = normalizedInnerRadius(radii);
        if (direction === "drill") {
          const expanded = fitIntoWedge(nextSectors, wedge);
          levelMotion.play(new Map([...oldSectors, ...expanded]), nextSectors, oldInner, inner);
        } else {
          const contracted = fitIntoWedge(oldSectors, wedge);
          levelMotion.play(oldSectors, new Map([...nextSectors, ...contracted]), oldInner, inner);
        }
      }
    }
    if (previous) {
      const nextSectors = sectors(rendered);
      const counters = previous.sectors.size || nextSectors.size ? rendered.rows.flatMap((record, index) => {
        const from = priorValues?.get(record.id);
        const value = record.value;
        if (from === undefined || value.kind !== "numeric" || !Number.isSafeInteger(value.value) ||
            from === value.value || value.display !== String(value.value)) return [];
        return (elements.get(record.id) ?? []).flatMap((element) => {
          const text = element.firstChild;
          if (!(element instanceof win.HTMLButtonElement) || !(text instanceof win.Text)) return [];
          const finalText = text.data;
          const finalLabel = element.getAttribute("aria-label");
          element.setAttribute("aria-label", finalLabel ?? element.textContent ?? finalText);
          return [{ element, id: record.id, text, prefix: `${index + 1}. ${record.label}: `, from, value, finalText, finalLabel }];
        });
      }) : [];
      changes.play(previous.sectors, nextSectors, previous.inner, normalizedInnerRadius(radii), counters.length ? {
        tick(progress) {
          for (const { id, text, prefix, from, value } of counters) {
            const current = Math.round(from + (value.value - from) * progress);
            paintedValues.set(id, current);
            text.data = prefix + amount({ ...value, display: String(current) });
          }
        },
        finish() {
          paintedValues.clear();
          for (const { text, finalText, element, finalLabel } of counters) {
            text.data = finalText;
            if (finalLabel === null) element.removeAttribute("aria-label");
            else element.setAttribute("aria-label", finalLabel);
          }
        },
      } : undefined);
    }
    if (changed && !storyIsCurrent) options.onStateChange?.(copyState(snapshot));
    return { ok: true, value: snapshot };
  }

  function activate(id: string) {
    const result = model.activate(state, id);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    if (result.value.kind === "drill") {
      const next = apply(result.value.state, model, radii, "drill", undefined, true);
      if (!next.ok) throw new Error(JSON.stringify(next.diagnostics));
    } else {
      if (selected === id && detailOpen) return;
      changes.stop();
      selected = id;
      syncSelection();
      if (options.renderDetail) detail.replaceChildren(options.renderDetail(result.value.record));
      detailOpen = true;
      options.onDetail?.(result.value.record);
    }
  }

  const leaveFor = (next: PieState, fromControl: boolean) =>
    apply(next, model, radii, "up", state.path[next.path.length], fromControl);
  const back = (fromControl = false) => {
    if (disposed) return failure();
    const next = model.back(state);
    return next.ok ? leaveFor(next.value, fromControl) : next;
  };
  const reset = (fromControl = false) => leaveFor(model.initialState, fromControl);
  const onControl = (action: (fromControl: boolean) => Result<PieState, PieDiagnostic>) => () => {
    const result = action(true);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  };
  center.addEventListener("click", onControl(back), { signal });
  backButton.addEventListener("click", onControl(back), { signal });
  resetButton.addEventListener("click", onControl(reset), { signal });
  root.addEventListener("click", (event) => {
    const id = idOf(event.target);
    if (id !== undefined) activate(id);
    else if (event.target instanceof win.Element && event.target.closest(".graphiti-pie") === root &&
      !event.target.closest("button, a, .gp-detail, .gp3d-stage")) clearSelection();
  }, { signal });
  root.addEventListener("pointerover", (event) => {
    hovered = idOf(event.target);
    highlight();
  }, { signal });
  root.addEventListener("pointerout", (event) => {
    hovered = idOf(event.relatedTarget);
    highlight();
  }, { signal });
  const peersFor = (node: HTMLButtonElement) => catalogue.contains(node)
    ? [...catalogue.querySelectorAll("button")]
    : anchors.map(({ button: control }) => control);
  root.addEventListener("focusin", (event) => {
    const node = targetOf(event.target);
    focused = idOf(node);
    hovered = undefined;
    const peers = node instanceof win.HTMLButtonElement ? peersFor(node) : [];
    if (node instanceof win.HTMLButtonElement && peers.includes(node)) {
      for (const peer of peers) peer.tabIndex = peer === node ? 0 : -1;
    }
    highlight();
  }, { signal });
  root.addEventListener("focusout", (event) => {
    focused = idOf(event.relatedTarget);
    highlight();
  }, { signal });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.defaultPrevented && !event.repeat &&
      event.target instanceof win.Element && event.target.closest(".graphiti-pie") === root) {
      if (clearSelection() || state.path.length > 1 && back(true).ok) event.preventDefault();
      return;
    }
    const node = targetOf(event.target);
    if (!(node instanceof win.HTMLButtonElement)) return;
    const peers = peersFor(node);
    const index = peers.indexOf(node);
    if (index < 0) return;
    const next = event.key === "Home" ? 0
      : event.key === "End" ? peers.length - 1
      : event.key === "ArrowDown" || event.key === "ArrowRight" ? (index + 1) % peers.length
      : event.key === "ArrowUp" || event.key === "ArrowLeft" ? (index + peers.length - 1) % peers.length
      : undefined;
    if (next === undefined) return;
    event.preventDefault();
    peers[next]?.focus();
  }, { signal });
  const isState = (value: unknown): value is PieState => {
    const { hierarchyId, path } = (value ?? {}) as Partial<PieState>;
    return typeof value === "object" && value !== null && typeof hierarchyId === "string" &&
      Array.isArray(path) && path.length > 0 && path.every((id) => typeof id === "string");
  };
  let storyStart = copyState(state);
  const inherited = (earlier: readonly PieStoryStep[]) => [...earlier].reverse().find(({ view }) => view !== undefined)?.view;
  const isLeaf = (level: PieState, selection: unknown, panel: PiePanel<R>) => {
    if (typeof selection !== "string" || !panel.rows.some(({ id }) => id === selection)) return false;
    const leaf = model.activate(level, selection);
    return leaf.ok && leaf.value.kind === "detail";
  };
  const story = bindStory<PieStoryStep>(root, motion, {
    check(step, field, reject, earlier) {
      const target: unknown = step.view !== undefined ? step.view : inherited(earlier) ?? state;
      const level = isState(target) ? target : undefined;
      const panel = level && browserPanel(model, level, radii);
      if (step.view !== undefined && !panel?.ok) {
        reject(`${field}.view`, "Expected a pie state in this model.");
      }
      const selection: unknown = step.selection;
      if (selection !== undefined && selection !== null) {
        if (!(level && panel?.ok && isLeaf(level, selection, panel.value))) {
          reject(`${field}.selection`, "Expected a leaf record ID shown at that level, or null.");
        }
      }
      if (step.highlights !== undefined) reject(`${field}.highlights`, "Pie stories emphasize a record through selection.");
    },
    tryShow(step, _animate, earlier, isCurrent) {
      if (clearingForReplacement || state.hierarchyId !== storyStart.hierarchyId) return false;
      const target = step.view ?? (step.selection != null ? inherited(earlier) ?? storyStart : state);
      if (!isState(target)) return false;
      const panel = browserPanel(model, target, radii);
      if (!panel.ok || (step.selection != null && !isLeaf(target, step.selection, panel.value))) return false;
      let notify: (() => void) | undefined;
      if (!samePath(state, target)) {
        const currentModel = model;
        const moved = apply(target, model, radii, undefined, undefined, false, true, isCurrent);
        if (!moved.ok || disposed || model !== currentModel || !samePath(state, target)) return false;
        const snapshot = moved.value;
        notify = () => options.onStateChange?.(copyState(snapshot));
        if (!isCurrent() || selected !== undefined) {
          // Focus can supersede the story after the new panel has already rendered.
          notify();
          return false;
        }
      }
      if (step.selection !== undefined) {
        changes.stop();
        const priorState = state;
        clearSelection();
        if (!isCurrent() || state !== priorState || selected !== undefined || disposed) return false;
        selected = step.selection ?? undefined;
        syncSelection();
      }
      return notify ?? true;
    },
    interrupt() {
      levelMotion.stop();
      changes.stop();
    },
    release() {
      clearSelection();
    },
  }, (panel) => toolbar.after(panel), "gp");
  const observer = new win.ResizeObserver(resize);
  observer.observe(plot);
  observer.observe(rail);
  doc.fonts.addEventListener("loadingdone", resize, { signal });
  render(initial.value);
  appear();

  return { ok: true, value: {
    setMotion: motion.setMotion,
    story: {
      ...story.handle,
      set(steps, options) {
        const start = copyState(state);
        const result = story.handle.set(steps, options);
        if (result.ok) storyStart = start;
        return result;
      },
    },
    getState: () => copyState(state),
    setState: (next) => apply(next),
    update: (nextModel, next = state, nextRadii = radii) => {
      const replaced = nextModel !== model;
      const result = apply(next, nextModel, nextRadii);
      if (result.ok && replaced && !changes.enabled()) appear();
      return result;
    },
    back: () => back(),
    reset: () => reset(),
    resize,
    destroy() {
      if (disposed) return;
      story.destroy();
      disposed = true;
      changes.stop();
      entrance.cancel();
      levelMotion.stop();
      motion.destroy();
      observer.disconnect();
      abort.abort();
      presentation?.destroy();
      elements.clear();
      callouts.clear();
      paintedLabels.clear();
      sliceLabels = [];
      anchors = [];
      root.remove();
    },
  } };
}
