import type { Result } from "./validation.js";

export interface PieAmount {
  readonly value: number;
  readonly display: string;
  readonly unit?: string;
}

export type PieValue =
  | (PieAmount & { readonly kind: "numeric" })
  | { readonly kind: "threshold" | "suppressed" | "unavailable"; readonly display: string; readonly reason: string; readonly unit?: string };

export type PieBreakdown = {
  readonly completeness: "complete" | "partial";
} & (
  | { readonly normalization: "known-sum"; readonly denominator: PieAmount | null }
  | { readonly normalization: "denominator-or-sum"; readonly denominator: PieAmount }
);

export interface PieRecord<Metadata = unknown> {
  readonly id: string;
  readonly parentId: string | null;
  readonly label: string;
  readonly value: PieValue;
  readonly breakdown?: PieBreakdown;
  readonly metadata?: Metadata;
}

export interface PieHierarchy<R extends PieRecord> {
  readonly id: string;
  readonly records: readonly R[];
}

export interface PieState {
  readonly version: 1;
  readonly hierarchyId: string;
  readonly path: readonly string[];
}

export interface PieRadii {
  readonly outer: number;
  readonly inner: number;
}

export interface PieDiagnostic {
  readonly code: "missing-record" | "invalid-id" | "duplicate-id" | "invalid-value" | "invalid-denominator"
    | "invalid-policy" | "dangling-parent" | "invalid-root" | "missing-breakdown" | "cycle"
    | "nonfinite-total" | "invalid-radii" | "invalid-path";
  readonly id: string | null;
  readonly field: string;
  readonly message: string;
  readonly index?: number;
}

export interface PieArc {
  /** Radians clockwise from twelve o'clock. */
  readonly start: number;
  readonly end: number;
  readonly sweep: number;
  readonly path: string | null;
}

export interface PiePanel<R extends PieRecord> {
  readonly group: R;
  readonly breakdown: PieBreakdown;
  readonly rows: readonly R[];
  readonly slices: readonly (PieArc & { readonly record: R })[];
  readonly status: "drawable" | "all-zero" | "no-numeric-values";
  readonly denominator: PieAmount | null;
  readonly knownTotal: number;
  readonly geometryTotal: number;
  readonly overflow: boolean;
  readonly gap: (PieArc & { readonly kind: "unitemized" | "rounding"; readonly treatment: "hatch" }) | null;
}

export interface PieModel<R extends PieRecord> {
  readonly initialState: PieState;
  readonly panel: (state: PieState, radii?: PieRadii) => Result<PiePanel<R>, PieDiagnostic>;
  readonly activate: (state: PieState, id: string) => Result<
    { readonly kind: "drill"; readonly state: PieState } | { readonly kind: "detail"; readonly record: R },
    PieDiagnostic
  >;
  readonly back: (state: PieState) => Result<PieState, PieDiagnostic>;
}

const turn = 2 * Math.PI;
const validId = (id: string) => typeof id === "string" && id.trim().length > 0;
const nonnegative = (n: number) => Number.isFinite(n) && n >= 0;

function arc(start: number, end: number, sweep: number, { outer, inner }: PieRadii): PieArc {
  function point(radius: number, angle: number): string {
    if (angle === 0 || angle === turn) return `0 ${-radius}`;
    if (angle === Math.PI) return `0 ${radius}`;
    return `${radius * Math.sin(angle)} ${-radius * Math.cos(angle)}`;
  }
  const segment = (radius: number, large: number, direction: number, angle: number) =>
    `A ${radius} ${radius} 0 ${large} ${direction} ${point(radius, angle)}`;
  let path = null;
  if (start === 0 && end === turn && sweep === turn) {
    const circle = (radius: number, direction: number) =>
      `M ${point(radius, 0)} ${segment(radius, 0, direction, Math.PI)} ${segment(radius, 0, direction, 0)} Z`;
    // Separate oppositely wound rings leave a hole without introducing a radial seam.
    path = inner === 0 ? circle(outer, 1) : `${circle(outer, 1)} ${circle(inner, 0)}`;
  } else if (sweep > 0 && end > start && point(outer, start) !== point(outer, end)) {
    const large = sweep > Math.PI ? 1 : 0;
    const rim = `M ${point(outer, start)} ${segment(outer, large, 1, end)}`;
    path = inner === 0
      ? `${rim} L 0 0 Z`
      : `${rim} L ${point(inner, end)} ${segment(inner, large, 0, start)} Z`;
  }
  return { start, end, sweep, path };
}

function accumulator() {
  let total = 0;
  let error = 0;
  let scale = 1;
  return (value: number) => {
    let term = value / scale;
    if (scale === 1 && total + term === Infinity) {
      // Leave room for the saved correction before deciding whether the sum overflows.
      scale = 2;
      total /= scale;
      error /= scale;
      term /= scale;
    }
    const next = total + term;
    // Keep low-order terms when small observations follow a much larger one.
    if (Number.isFinite(next)) {
      error += total >= term ? (total - next) + term : (term - next) + total;
    }
    total = next;
    return (total + error) * scale;
  };
}

export function createPieModel<R extends PieRecord>(hierarchy: PieHierarchy<R>): Result<PieModel<R>, PieDiagnostic> {
  const diagnostics: PieDiagnostic[] = [];
  const records = new Map<string, R>();
  const children = new Map<string, R[]>();
  const totals = new Map<string, number>();
  const roots: R[] = [];
  if (!validId(hierarchy.id)) {
    diagnostics.push({ code: "invalid-id", id: null, field: "hierarchyId", message: "Expected a nonblank hierarchy ID." });
  }
  for (const [index, record] of hierarchy.records.entries()) {
    if (record === undefined) {
      diagnostics.push({ code: "missing-record", id: null, index, field: "record", message: "Missing pie record." });
      continue;
    }
    const { id, parentId, value, breakdown } = record;
    const at = { id, index };
    if (!validId(id)) {
      diagnostics.push({ ...at, code: "invalid-id", field: "id", message: "Expected a nonblank record ID." });
    } else if (records.has(id)) {
      diagnostics.push({ ...at, code: "duplicate-id", field: "id", message: "Record ID already appears in this hierarchy." });
    } else {
      records.set(id, record);
    }
    if (parentId === null) roots.push(record);
    else {
      const siblings = children.get(parentId);
      if (siblings) siblings.push(record);
      else children.set(parentId, [record]);
    }
    if (value.kind === "numeric" && !nonnegative(value.value)) {
      diagnostics.push({ ...at, code: "invalid-value", field: "value", message: "Expected a finite nonnegative numeric value." });
    }
    if (value.kind !== "numeric" && !value.reason.trim()) {
      diagnostics.push({ ...at, code: "invalid-value", field: "reason", message: "Explain why the numeric value is unavailable." });
    }
    if (breakdown) {
      const { completeness, normalization, denominator } = breakdown;
      if ((denominator !== null && !nonnegative(denominator.value))
        || (normalization === "denominator-or-sum" && denominator === null)) {
        diagnostics.push({ ...at, code: "invalid-denominator", field: "denominator", message: "Use a finite nonnegative denominator; denominator-or-sum requires one." });
      }
      if ((normalization !== "known-sum" && normalization !== "denominator-or-sum")
        || (completeness !== "partial" && completeness !== "complete")) {
        diagnostics.push({ ...at, code: "invalid-policy", field: "breakdown", message: "Declare a supported normalization and completeness policy." });
      }
    }
  }
  const root = roots[0];
  if (roots.length !== 1 || !root?.breakdown) {
    diagnostics.push({ code: "invalid-root", id: root?.id ?? null, field: "parentId", message: "Expected exactly one root with a breakdown." });
  }
  for (const [index, record] of hierarchy.records.entries()) {
    if (record === undefined) continue;
    const { id, parentId, breakdown } = record;
    const at = { id, index };
    if (parentId !== null && !records.has(parentId)) {
      diagnostics.push({ ...at, code: "dangling-parent", field: "parentId", message: `No parent has ID ${JSON.stringify(parentId)}.` });
    }
    const rows = children.get(id) ?? [];
    if (rows.length && !breakdown) {
      diagnostics.push({ ...at, code: "missing-breakdown", field: "breakdown", message: "A parent must declare its breakdown policy." });
    }
    if (breakdown?.completeness === "complete" && rows.some(({ value }) => value.kind !== "numeric")) {
      diagnostics.push({ ...at, code: "invalid-policy", field: "completeness", message: "A complete breakdown cannot contain children without numeric values." });
    }
    const add = accumulator();
    let total = 0;
    for (const { value } of rows) if (value.kind === "numeric") total = add(value.value);
    if (!Number.isFinite(total)) {
      diagnostics.push({ ...at, code: "nonfinite-total", field: "value", message: "Child total is outside the finite numeric range." });
    }
    totals.set(id, total);
    Object.freeze(rows);
  }
  const checked = new Set<string>();
  for (const record of records.values()) {
    const chain = new Set<string>();
    for (let node: R | undefined = record; node && !checked.has(node.id);) {
      if (chain.has(node.id)) {
        diagnostics.push({ code: "cycle", id: node.id, field: "parentId", message: "Parent links form a cycle." });
        break;
      }
      chain.add(node.id);
      if (node.parentId === null) break;
      node = records.get(node.parentId);
    }
    for (const id of chain) checked.add(id);
  }
  if (diagnostics.length || !root) return { ok: false, diagnostics };

  const hierarchyId = hierarchy.id;
  const rootId = root.id;
  const makeState = (path: readonly string[]): PieState =>
    Object.freeze({ version: 1, hierarchyId, path: Object.freeze([...path]) });
  const initialState = makeState([rootId]);
  const invalidPath = (message: string, id: string | null, index?: number): Result<never, PieDiagnostic> => ({
    ok: false, diagnostics: [{ code: "invalid-path", field: "path", id, message, ...(index === undefined ? {} : { index }) }],
  });
  function resolve(state: PieState): Result<{ group: R; breakdown: PieBreakdown }, PieDiagnostic> {
    if (state.version !== 1 || state.hierarchyId !== hierarchyId || state.path[0] !== rootId) {
      return invalidPath("Path version, hierarchy or root does not match.", state.path[0] ?? null, 0);
    }
    let selected;
    for (const [index, id] of state.path.entries()) {
      const record = records.get(id);
      if (!record?.breakdown || record.parentId !== (state.path[index - 1] ?? null) || (index > 0 && !children.has(id))) {
        return invalidPath("Path entry is not a breakdown at this position.", id, index);
      }
      selected = { group: record, breakdown: record.breakdown };
    }
    return selected ? { ok: true, value: selected } : invalidPath("Path must include its root.", null);
  }

  return {
    ok: true,
    value: {
      initialState,
      panel(state, radii = { outer: 1, inner: 0 }) {
        const resolved = resolve(state);
        if (!resolved.ok) return resolved;
        const { group, breakdown } = resolved.value;
        if (!Number.isFinite(radii.outer) || radii.outer <= 0 || !nonnegative(radii.inner) || radii.inner >= radii.outer) {
          return { ok: false, diagnostics: [{ code: "invalid-radii", id: group.id, field: "radii", message: "Require finite radii with 0 <= inner < outer." }] };
        }
        const { completeness, denominator } = breakdown;
        const rows = children.get(group.id) ?? [];
        const positive = rows.flatMap((record) => record.value.kind === "numeric" && record.value.value > 0
          ? [{ record, value: record.value.value }] : []);
        const knownTotal = totals.get(group.id) ?? 0;
        const geometryTotal = breakdown.normalization === "denominator-or-sum"
          ? Math.max(breakdown.denominator.value, knownTotal)
          : knownTotal;
        const gapValue = geometryTotal - knownTotal;
        const angle = (amount: number) => {
          const ratio = amount / geometryTotal;
          return ratio === 0 && amount > 0 ? (amount * turn) / geometryTotal : ratio * turn;
        };
        const knownEnd = gapValue > 0 ? angle(knownTotal) : turn;
        const add = accumulator();
        let end = 0;
        const slices = positive.map(({ record, value }, index) => {
          const start = end;
          const cumulative = add(value);
          end = index === positive.length - 1 ? knownEnd : Math.min(knownEnd, angle(cumulative));
          return { record, ...arc(start, end, angle(value), radii) };
        });
        return {
          ok: true,
          value: {
            group, breakdown, rows, slices, denominator, knownTotal, geometryTotal,
            status: positive.length ? "drawable" : rows.some(({ value }) => value.kind === "numeric") ? "all-zero" : "no-numeric-values",
            overflow: denominator !== null && knownTotal > denominator.value,
            gap: gapValue > 0 ? {
              ...arc(knownEnd, turn, angle(gapValue), radii),
              kind: completeness === "partial" ? "unitemized" : "rounding",
              treatment: "hatch",
            } : null,
          },
        };
      },
      activate(state, id) {
        const resolved = resolve(state);
        if (!resolved.ok) return resolved;
        const record = records.get(id);
        if (!record || record.parentId !== resolved.value.group.id) {
          return invalidPath("Selection must be a child of the active breakdown.", id, state.path.length);
        }
        return {
          ok: true,
          value: children.has(id) ? { kind: "drill", state: makeState([...state.path, id]) } : { kind: "detail", record },
        };
      },
      back(state) {
        const resolved = resolve(state);
        return resolved.ok ? { ok: true, value: makeState(state.path.slice(0, Math.max(1, state.path.length - 1))) } : resolved;
      },
    },
  };
}
