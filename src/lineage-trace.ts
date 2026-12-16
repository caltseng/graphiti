import { svgEl } from "./dom.js";
import { motionEasing, motionTiming, type MotionController } from "./motion.js";

export interface TraceLink {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly order: number;
  readonly tentative: boolean;
}

export function traceLineage(seed: string, links: readonly TraceLink[]) {
  const index = (side: "source" | "target") => {
    const map = new Map<string, TraceLink[]>();
    for (const link of links) {
      if (link.tentative) continue;
      const entries = map.get(link[side]);
      if (entries) entries.push(link);
      else map.set(link[side], [link]);
    }
    return map;
  };
  const nodes = new Set([seed]);
  const edges = new Map<string, TraceLink>();
  const walk = (from: "source" | "target", to: "source" | "target") => {
    const adjacent = index(from);
    const seen = new Set([seed]);
    for (const id of seen) {
      for (const link of adjacent.get(id) ?? []) {
        edges.set(link.id, link);
        seen.add(link[to]);
        nodes.add(link[to]);
      }
    }
  };
  walk("target", "source");
  walk("source", "target");
  const structural = new Set(nodes);
  // Merge inputs stay in the trace as direct contributors, like the timeline story, without becoming ancestors.
  for (const link of links) {
    if (!link.tentative && structural.has(link.target) && !structural.has(link.source)) {
      edges.set(link.id, link);
      nodes.add(link.source);
    }
  }
  // Like the story, every structural edge between two traced bodies belongs to the trace.
  for (const link of links) {
    if (!link.tentative && nodes.has(link.source) && nodes.has(link.target)) edges.set(link.id, link);
  }
  for (const link of links) {
    if (link.tentative && (structural.has(link.source) || structural.has(link.target))) {
      edges.set(link.id, link);
      nodes.add(link.source);
      nodes.add(link.target);
    }
  }
  return { nodes, edges: [...edges.values()].sort((a, b) => a.order - b.order) };
}

export function isTentativeLink(kind: string) {
  return kind === "claim" || kind === "claimed" || kind === "disputed";
}

export interface TraceMark {
  readonly element: Element;
  readonly kind: "node" | "edge";
  readonly ids: readonly string[];
  readonly paths?: readonly SVGPathElement[];
}

export function bindLineageTrace(root: HTMLElement, motion: MotionController,
  selection: () => string | undefined, links: () => readonly TraceLink[], marks: () => readonly TraceMark[],
  settle?: Window) {
  let seed: string | undefined;
  let decorated: Element[] = [];
  type Pulse = { path: SVGPathElement; animation: Animation };
  let running: { abort: AbortController; pulses: Pulse[]; frame?: number } | undefined;
  const stop = () => {
    if (!running) return;
    const { abort, pulses, frame } = running;
    running = undefined;
    abort.abort();
    if (frame !== undefined) settle?.cancelAnimationFrame(frame);
    for (const { path, animation } of pulses) {
      animation.cancel();
      path.remove();
    }
    root.removeAttribute("data-trace-running");
  };
  const clear = () => {
    stop();
    for (const element of decorated) element.removeAttribute("data-lineage-trace");
    decorated = [];
  };
  function paint(animate: boolean) {
    const next = selection();
    const requested = animate && (seed !== next || running?.frame !== undefined);
    clear();
    seed = next;
    if (next === undefined || !motion.enabled("trace")) return;
    const { nodes, edges } = traceLineage(next, links());
    const byId = new Map(edges.map((edge) => [edge.id, edge]));
    const paths = new Map<SVGPathElement, TraceLink>();
    for (const { element, kind, ids, paths: strokes } of marks()) {
      const selected = kind === "node" && ids.includes(next);
      const link = kind === "edge" ? ids.map((id) => byId.get(id)).find((edge) => edge !== undefined) : undefined;
      const member = kind === "node" ? ids.some((id) => nodes.has(id)) : link !== undefined;
      if (selected || !member) {
        element.setAttribute("data-lineage-trace", selected ? "selected" : "quiet");
        decorated.push(element);
      }
      if (link) for (const stroke of strokes ?? []) paths.set(stroke, link);
    }
    if (!requested || motion.level() !== "full" || !paths.size) return;
    const ordered = [...paths].sort((a, b) => a[1].order - b[1].order);
    const hops = [...new Set(ordered.map(([, edge]) => edge.id))];
    const duration = motionTiming.change;
    // Keep dense lineages chronological by pulsing adjacent hops together rather than dropping links.
    const slots = Math.floor(motionTiming.sequence / duration);
    const delays = new Map(hops.map((id, i) => [id, Math.floor(i * Math.min(slots, hops.length) / hops.length) * duration]));
    const abort = new AbortController();
    const sequence: NonNullable<typeof running> = { abort, pulses: [] };
    running = sequence;
    for (const event of ["pointerdown", "keydown", "wheel", "click", "input"]) {
      root.addEventListener(event, stop, { capture: true, passive: true, signal: abort.signal });
    }
    const start = () => {
      delete sequence.frame;
      if (selection() !== next) { stop(); return; }
      for (const [stroke, edge] of ordered) {
        const d = stroke.getAttribute("d");
        if (!d || !stroke.isConnected) continue;
        const path = svgEl(stroke.ownerDocument, "path", { d, pathLength: 100, class: "graphiti-trace-pulse",
          "aria-hidden": "true", "data-trace-edge": edge.id });
        if (edge.tentative) path.setAttribute("data-tentative", "");
        stroke.after(path);
        const animation = path.animate([
          { strokeDashoffset: edge.tentative ? "16px" : "12px", opacity: 0 },
          { opacity: 1, offset: .12 },
          { opacity: 1, offset: .88 },
          { strokeDashoffset: edge.tentative ? "0px" : "-100px", opacity: 0 },
        ], { duration, delay: delays.get(edge.id)!, easing: motionEasing.move });
        sequence.pulses.push({ path, animation });
      }
      if (!sequence.pulses.length) { stop(); return; }
      root.setAttribute("data-trace-running", "");
      void Promise.allSettled(sequence.pulses.map(({ animation }) => animation.finished)).then(() => {
        if (running === sequence) stop();
      });
    };
    // Let the timeline commit any selection-driven reflow before animating its final paths.
    if (settle) {
      // ResizeObserver delivery can request a follow-up paint after the selection commit.
      let frames = 2;
      const afterLayout = () => {
        sequence.frame = settle.requestAnimationFrame(frames-- > 0 ? afterLayout : start);
      };
      afterLayout();
    }
    else start();
  }
  motion.observe("trace", () => paint(false));
  return { paint, clear, stop };
}
