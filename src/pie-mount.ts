import type { PieDiagnostic, PieModel, PiePanel, PieRadii, PieRecord, PieState } from "./pie.js";
import type { Result } from "./validation.js";

export interface PieBrowserOptions<R> {
  readonly name?: string;
  readonly radii?: PieRadii;
  readonly initialState?: PieState;
  readonly onStateChange?: (state: PieState) => void;
  readonly onDetail?: (record: R) => void;
  readonly describeMetadata?: (record: R) => string | undefined;
}

export interface PieBrowser<R extends PieRecord> {
  getState(): PieState;
  setState(state: PieState): Result<PieState, PieDiagnostic>;
  update(model: PieModel<R>, state?: PieState, radii?: PieRadii): Result<PieState, PieDiagnostic>;
  back(): Result<PieState, PieDiagnostic>;
  reset(): Result<PieState, PieDiagnostic>;
  resize(): void;
  destroy(): void;
}

const svgNamespace = "http://www.w3.org/2000/svg";
const viewBoxSize = 2.12;
const minimumUpDiameter = 44;
const palette = ["#007e84", "#524ba3", "#a53e60", "#386a37", "#9a531b", "#24628e", "#734893", "#85651b"];
const copyState = (state: PieState): PieState => ({ ...state, path: [...state.path] });
const amount = ({ display, unit }: { display: string; unit?: string }) => unit ? `${display} ${unit}` : display;
const samePath = (a: PieState, b: PieState) =>
  a.hierarchyId === b.hierarchyId && a.path.length === b.path.length && a.path.every((id, i) => id === b.path[i]);
const normalizedInnerRadius = ({ inner, outer }: PieRadii) => Math.min(inner / outer, 1 - Number.EPSILON / 2);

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
  host: HTMLElement, model: PieModel<R>, options: PieBrowserOptions<R> = {},
  createPresentation?: (context: {
    root: HTMLElement; plot: HTMLElement; activate: (id: string) => void;
  }) => PiePresentation<R>,
): Result<PieBrowser<R>, PieDiagnostic> {
  const doc = host.ownerDocument;
  if (!doc.defaultView) throw new TypeError("Mount the pie in a document with a window.");
  const win = doc.defaultView;
  let state = copyState(options.initialState ?? model.initialState);
  let radii = { ...(options.radii ?? { outer: 1, inner: 0.58 }) };
  const initial = browserPanel(model, state, radii);
  if (!initial.ok) return initial;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K) => doc.createElementNS(svgNamespace, tag);
  const button = (text: string) => {
    const node = el("button", "", text);
    node.type = "button";
    return node;
  };

  const root = el("section", "graphiti-pie");
  root.setAttribute("aria-label", options.name ?? "Pie breakdown");
  const toolbar = el("div", "gp-controls");
  const backButton = button("Back");
  const resetButton = button("Reset");
  toolbar.append(backButton, resetButton);
  const summary = el("div", "gp-summary");
  summary.setAttribute("aria-live", "polite");
  const heading = el("h3", "gp-title");
  heading.tabIndex = -1;
  const coverage = el("p", "gp-coverage");
  summary.append(heading, coverage);
  const plot = el("div", "gp-plot");
  const left = el("div", "gp-callouts gp-left");
  const right = el("div", "gp-callouts gp-right");
  const chart = el("div", "gp-chart");
  const center = button("Up");
  center.className = "gp-up";
  center.setAttribute("aria-label", "Up one level");
  const svg = svgEl("svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", `${-viewBoxSize / 2} ${-viewBoxSize / 2} ${viewBoxSize} ${viewBoxSize}`);
  const connectors = svgEl("svg");
  connectors.classList.add("gp-connectors");
  connectors.setAttribute("aria-hidden", "true");
  const defs = svgEl("defs");
  const hatch = svgEl("pattern");
  const hatchId = `graphiti-pie-${win.crypto.randomUUID?.() ?? [...win.crypto.getRandomValues(new Uint32Array(4))].join("-")}`;
  hatch.id = hatchId;
  hatch.setAttribute("patternUnits", "userSpaceOnUse");
  hatch.setAttribute("patternTransform", "rotate(45)");
  hatch.setAttribute("width", "0.08");
  hatch.setAttribute("height", "0.08");
  const stripe = svgEl("path");
  stripe.setAttribute("d", "M 0 0 V 0.08");
  stripe.setAttribute("stroke-width", "0.04");
  hatch.append(stripe);
  defs.append(hatch);
  const marks = svgEl("g");
  svg.append(defs, marks);
  chart.append(svg, center);
  plot.append(left, chart, right, connectors);
  const catalogue = el("ol", "gp-catalogue");
  catalogue.setAttribute("aria-label", "All categories");
  root.append(toolbar, summary, plot, catalogue);
  host.append(root);
  const presentation = createPresentation?.({ root, plot, activate(id) {
    hovered = focused = undefined;
    activate(id);
  } });

  const abort = new AbortController();
  const { signal } = abort;
  const motion = win.matchMedia("(prefers-reduced-motion: reduce)");
  let animation: Animation | undefined;
  let disposed = false;
  let elements = new Map<string, Element[]>();
  let anchors: { x: number; y: number; button: HTMLButtonElement }[] = [];
  let hovered: string | undefined;
  let focused: string | undefined;
  let selected: string | undefined;
  let highlighted: string | undefined;
  const add = (id: string, node: Element) => {
    const linked = elements.get(id) ?? [];
    linked.push(node);
    elements.set(id, linked);
    node.setAttribute("data-gp-id", id);
  };
  const highlight = () => {
    const next = hovered ?? focused ?? selected;
    if (highlighted === next) return;
    if (highlighted !== undefined) elements.get(highlighted)?.forEach((node) => node.classList.remove("gp-highlight"));
    if (next !== undefined) elements.get(next)?.forEach((node) => node.classList.add("gp-highlight"));
    highlighted = next;
    presentation?.highlight(next);
  };
  const stopMotion = () => {
    if (!animation) return;
    animation.onfinish = null;
    animation.cancel();
    animation = undefined;
  };
  const activeElement = () => {
    const tree = root.getRootNode();
    return tree instanceof win.ShadowRoot ? tree.activeElement : doc.activeElement;
  };
  const targetOf = (target: EventTarget | null) =>
    target instanceof win.Element && target.closest(".graphiti-pie") === root ? target.closest("[data-gp-id]") : null;
  const idOf = (target: EventTarget | null) => targetOf(target)?.getAttribute("data-gp-id") ?? undefined;
  const rowFor = (id: string) => elements.get(id)?.find((node) => node.classList.contains("gp-row-action"));
  const moveFocus = (node: HTMLElement) => {
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  };

  function resize() {
    if (disposed) return;
    presentation?.resize();
    const bounds = plot.getBoundingClientRect();
    if (!bounds.width) return;
    plot.dataset.compact = String(bounds.width < 620);
    const viewport = svg.getBoundingClientRect();
    const holeFraction = normalizedInnerRadius(radii) * 2 / viewBoxSize;
    const hideUp = state.path.length === 1 || viewport.width * holeFraction < minimumUpDiameter;
    if (hideUp && !backButton.disabled && activeElement() === center) moveFocus(backButton);
    center.hidden = hideUp;
    center.style.setProperty("--gp-hole-inset", `${(1 - holeFraction) * 50}%`);
    connectors.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
    connectors.replaceChildren();
    if (plot.dataset.compact === "true" || !viewport.width) return;
    for (const anchor of anchors) {
      const target = anchor.button.getBoundingClientRect();
      const x = viewport.left - bounds.left + viewport.width * (0.5 + anchor.x / viewBoxSize);
      const y = viewport.top - bounds.top + viewport.height * (0.5 + anchor.y / viewBoxSize);
      const toX = (anchor.x < 0 ? target.right : target.left) - bounds.left;
      const toY = target.top + target.height / 2 - bounds.top;
      const elbow = (anchor.x < 0 ? viewport.left : viewport.right) - bounds.left;
      const line = svgEl("polyline");
      line.setAttribute("points", `${x},${y} ${elbow},${y} ${toX},${toY}`);
      connectors.append(line);
    }
  }

  function render(current: PiePanel<R>, direction?: "drill" | "up") {
    stopMotion();
    elements = new Map();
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
    marks.replaceChildren();
    left.replaceChildren();
    right.replaceChildren();
    catalogue.replaceChildren();

    const indices = new Map(current.rows.map((record, index) => [record.id, index]));
    const arcPath = (path: string) => {
      const node = svgEl("path");
      node.setAttribute("d", path);
      marks.append(node);
      return node;
    };
    const drawable = current.slices.flatMap((slice) => {
      if (slice.path === null) return [];
      const id = slice.record.id;
      const index = indices.get(id) ?? 0;
      const node = arcPath(slice.path);
      node.setAttribute("fill", palette[index % palette.length] ?? "currentColor");
      node.classList.add("gp-slice");
      add(id, node);
      const title = svgEl("title");
      title.textContent = `${index + 1}. ${slice.record.label}: ${amount(slice.record.value)}`;
      node.append(title);
        const angle = (slice.start + slice.end) / 2;
      return [{ slice, index, x: Math.sin(angle), y: -Math.cos(angle) }];
    });
    if (current.gap?.path) arcPath(current.gap.path).setAttribute("fill", `url(#${hatchId})`);

    for (const side of [left, right]) {
      const candidates = drawable.filter(({ x }) => (x < 0) === (side === left));
      candidates.sort((a, b) => a.slice.sweep - b.slice.sweep);
      const displayed = candidates.slice(0, 4).sort((a, b) => a.y - b.y);
      for (const { slice: { record }, index, x, y } of displayed) {
        const control = button(`${index + 1}. ${record.label}: ${amount(record.value)}`);
        add(record.id, control);
        side.append(control);
        anchors.push({ x, y, button: control });
      }
    }
    for (const [index, record] of current.rows.entries()) {
      const entry = el("li");
      const kind = model.activate(state, record.id);
      const control = button(`${index + 1}. ${record.label}: ${amount(record.value)}`);
      control.className = "gp-row-action";
      if (kind.ok && kind.value.kind === "drill") control.append(el("span", "gp-drill", "Explore breakdown"));
      add(record.id, control);
      entry.append(control);
      const metadata = options.describeMetadata?.(record);
      const notes = [record.value.kind !== "numeric" ? record.value.reason : undefined, metadata].filter(Boolean);
      if (notes.length) {
        const note = el("p", "gp-note", notes.join(" "));
        note.id = `${hatchId}-row-${index}`;
        control.setAttribute("aria-describedby", note.id);
        entry.append(note);
      }
      catalogue.append(entry);
    }
    const rowButtons = [...catalogue.querySelectorAll("button")];
    rowButtons.forEach((control, index) => { control.tabIndex = index === 0 ? 0 : -1; });
    for (const [index, { button: control }] of anchors.entries()) control.tabIndex = index === 0 ? 0 : -1;
    highlight();
    presentation?.render(current, radii, highlighted);
    resize();
    if (direction && !motion.matches && marks.childElementCount) {
      // Keep the inner edge aligned with the Up hit area throughout the transition.
      animation = marks.animate(!atRoot && radii.inner > 0 ? [{ opacity: 0.25 }, { opacity: 1 }] : [
        { opacity: 0.25, transform: direction === "drill" ? "scale(.78)" : "scale(1.08)" },
        { opacity: 1, transform: "scale(1)" },
      ], { duration: 210, easing: "ease-out" });
      animation.onfinish = () => { animation = undefined; };
    }
  }

  const failure = (): Result<never, PieDiagnostic> => ({
    ok: false, diagnostics: [{ code: "invalid-path", field: "state", id: null, message: "This pie instance has been destroyed." }],
  });
  function apply(next: PieState, nextModel = model, nextRadii = radii, direction?: "drill" | "up", restore?: string, fromControl = false): Result<PieState, PieDiagnostic> {
    if (disposed) return failure();
    const result = browserPanel(nextModel, next, nextRadii);
    if (!result.ok) return result;
    const changed = !samePath(state, next);
    const oldFocus = activeElement();
    const wasInside = root.contains(oldFocus);
    const oldId = idOf(oldFocus);
    if (changed || nextModel !== model) selected = undefined;
    model = nextModel;
    state = copyState(next);
    radii = { ...nextRadii };
    render(result.value, changed ? direction : undefined);
    if (fromControl || wasInside && (changed || oldId !== undefined || oldFocus === center && center.hidden)) {
      const focus = restore === undefined ? (!changed && oldId !== undefined ? rowFor(oldId) : undefined) : rowFor(restore);
      moveFocus(focus instanceof win.HTMLElement ? focus : heading);
    }
    const snapshot = copyState(state);
    if (changed) options.onStateChange?.(copyState(snapshot));
    return { ok: true, value: snapshot };
  }

  function activate(id: string) {
    const result = model.activate(state, id);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    if (result.value.kind === "drill") {
      const next = apply(result.value.state, model, radii, "drill", undefined, true);
      if (!next.ok) throw new Error(JSON.stringify(next.diagnostics));
    } else {
      selected = id;
      highlight();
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
    if (node instanceof win.HTMLButtonElement) {
      for (const peer of peersFor(node)) peer.tabIndex = peer === node ? 0 : -1;
    }
    highlight();
  }, { signal });
  root.addEventListener("focusout", (event) => {
    focused = idOf(event.relatedTarget);
    highlight();
  }, { signal });
  root.addEventListener("keydown", (event) => {
    const node = targetOf(event.target);
    if (!(node instanceof win.HTMLButtonElement)) return;
    const peers = peersFor(node);
    const index = peers.indexOf(node);
    const next = event.key === "Home" ? 0
      : event.key === "End" ? peers.length - 1
      : event.key === "ArrowDown" || event.key === "ArrowRight" ? (index + 1) % peers.length
      : event.key === "ArrowUp" || event.key === "ArrowLeft" ? (index + peers.length - 1) % peers.length
      : undefined;
    if (next === undefined) return;
    event.preventDefault();
    peers[next]?.focus();
  }, { signal });
  motion.addEventListener("change", stopMotion, { signal });
  const observer = new win.ResizeObserver(resize);
  observer.observe(plot);
  render(initial.value);

  return { ok: true, value: {
    getState: () => copyState(state),
    setState: (next) => apply(next),
    update: (nextModel, next = state, nextRadii = radii) => apply(next, nextModel, nextRadii),
    back: () => back(),
    reset: () => reset(),
    resize,
    destroy() {
      if (disposed) return;
      disposed = true;
      stopMotion();
      observer.disconnect();
      abort.abort();
      presentation?.destroy();
      elements.clear();
      anchors = [];
      root.remove();
    },
  } };
}
