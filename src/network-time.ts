import { interruptibleAnimation, motionTiming } from "./motion.js";
import { layoutNetworkInSlots, type NetworkEdge, type NetworkLayoutResult, type NetworkNode, type NetworkObservation,
  type NetworkOptions, type NetworkDiagnostic } from "./network.js";
import type { GraphDiagnostic, Result } from "./index.js";
import type { NetworkSnapshot } from "./network-mount.js";

export interface NetworkPeriod {
  /** Unique ISO calendar date (YYYY-MM-DD) identifying this observation period. */
  readonly date: string;
  readonly label?: string;
  readonly observedEdgeIds: readonly string[];
  /** Host-classified band overrides; omitted peers keep their snapshot band. */
  readonly peerBands?: Readonly<Record<string, string>>;
}

export function prepareNetworkTime<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  data: NetworkSnapshot<N, E, O>, options: NetworkOptions,
): Result<{
  periods: readonly NetworkPeriod[];
  layouts: ReadonlyMap<string, NetworkLayoutResult<N, E, O>>;
  undated: ReadonlySet<string>;
}, NetworkDiagnostic | GraphDiagnostic> {
  const periods = data.periods ?? [];
  const peers = new Set<string>();
  const slots = new Map(data.bands.map(({ id }) => [id, new Set<string>()]));
  for (const node of data.nodes) {
    if (node.role === "peer") peers.add(node.id);
    if (node.bandId !== undefined) slots.get(node.bandId)?.add(node.id);
  }
  const undated = new Set(data.edges.map(({ id }) => id));
  const allEdges = new Set(undated);
  function invalid(index: number, message: string): Result<never, NetworkDiagnostic> {
    return { ok: false, diagnostics: [{ code: "invalid-network-time", field: `periods[${index}]`, id: null, message }] };
  }
  for (const [index, period] of periods.entries()) {
    const time = Date.parse(period.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(period.date) || !Number.isFinite(time) ||
        new Date(time).toISOString().slice(0, 10) !== period.date || (index > 0 && periods[index - 1]!.date >= period.date)) {
      return invalid(index, "Expected real ISO dates in strictly increasing order.");
    }
    for (const id of period.observedEdgeIds) {
      if (!allEdges.has(id)) return invalid(index, `Unknown observed relationship: ${id}.`);
      undated.delete(id);
    }
    for (const [peer, band] of Object.entries(period.peerBands ?? {})) {
      const members = slots.get(band);
      if (!peers.has(peer) || !members) return invalid(index, `Unknown peer or activity band: ${peer} / ${band}.`);
      members.add(peer);
    }
  }
  const reserved = new Map([...slots].map(([band, ids]) => [band, [...ids].sort()]));
  const layouts = new Map<string, NetworkLayoutResult<N, E, O>>();
  for (const period of periods) {
    const observed = new Set(period.observedEdgeIds);
    // Keep every route in the layout so filtering cannot change the spacing of parallel edges.
    const result = layoutNetworkInSlots({ ...data, nodes: data.nodes.map((node) =>
      node.role === "peer" && Object.hasOwn(period.peerBands ?? {}, node.id)
        ? { ...node, bandId: period.peerBands![node.id]! } : node,
    ) }, options, reserved);
    if (!result.ok) return result;
    const layout = result.value;
    const visible = ({ edge }: (typeof layout.edges)[number]) => observed.has(edge.id) || undated.has(edge.id);
    layouts.set(period.date, { ...layout, edges: layout.edges.filter(visible),
      incidentEdges: (id) => layout.incidentEdges(id).filter(visible) });
  }
  return { ok: true, value: { periods, layouts, undated } };
}

export function networkFades(win: Window, scene: SVGElement) {
  const visible = new Set<SVGElement>();
  const running = new Map<SVGElement, { from: number; to: number; painted: number }>();
  let animation: ReturnType<typeof interruptibleAnimation> | undefined;
  function show(next: Set<SVGElement>, animate: boolean) {
    animation?.stop();
    for (const mark of new Set([...visible, ...running.keys(), ...next])) {
      const target = next.has(mark) ? 1 : 0;
      const from = running.get(mark)?.painted ?? Number(visible.has(mark));
      mark.toggleAttribute("data-network-exiting", !target);
      if (!animate || from === target) {
        running.delete(mark);
        mark.style.opacity = String(target);
        if (!target) mark.remove();
      } else {
        mark.style.opacity = String(from);
        running.set(mark, { from, to: target, painted: from });
      }
    }
    visible.clear();
    for (const mark of next) visible.add(mark);
    scene.toggleAttribute("data-network-fading", running.size > 0);
    if (!running.size) return;
    animation = interruptibleAnimation(win, 0, (progress) => {
      for (const [mark, state] of running) {
        state.painted = state.from + (state.to - state.from) * progress;
        mark.style.opacity = String(state.painted);
      }
    });
    animation.to(1, motionTiming.change, (t) => t * t * (3 - 2 * t), () => {
      for (const [mark, { to }] of running) if (!to) mark.remove();
      running.clear();
      scene.removeAttribute("data-network-fading");
    });
  }
  return { show, finish: () => { if (running.size) show(new Set(visible), false); },
    clear: () => show(new Set(), false) };
}
