import type { Result } from "./validation.js";

export interface BarRecord<Metadata = unknown> {
  readonly id: string;
  readonly label: string;
  readonly value: number | { readonly kind: "unplotted"; readonly reason: string };
  readonly display: string;
  readonly groupId?: string;
  readonly metadata?: Metadata;
}

export interface BarGroup {
  readonly id: string;
  readonly label: string;
}

export interface BarInput<R extends BarRecord> {
  readonly records: readonly R[];
  readonly domain?: readonly [number, number];
  readonly orientation?: "horizontal" | "vertical";
  readonly groups?: readonly BarGroup[];
}

export interface BarDiagnostic {
  readonly code: "invalid-domain" | "invalid-orientation" | "invalid-id" | "duplicate-id"
    | "invalid-value" | "invalid-text" | "unknown-group" | "missing-record";
  readonly id: string | null;
  readonly field: string;
  readonly message: string;
  readonly index?: number;
}

export interface BarModel<R extends BarRecord> {
  readonly domain: readonly [number, number];
  readonly orientation: "horizontal" | "vertical";
  readonly groups: readonly BarGroup[];
  readonly rows: readonly { readonly record: R; readonly fraction: number | null }[];
}

const nonblank = (value: string) => typeof value === "string" && value.trim().length > 0;

/** Fixed, independent quantitative values. No aggregation or automatic scaling. */
export function createBarModel<R extends BarRecord>(input: BarInput<R>): Result<BarModel<R>, BarDiagnostic> {
  const diagnostics: BarDiagnostic[] = [];
  const domain: readonly [number, number] = input.domain ?? [0, 100];
  const orientation = input.orientation ?? "horizontal";
  if (domain.length !== 2 || domain[0] !== 0 || !Number.isFinite(domain[1]) || domain[1] <= 0) {
    diagnostics.push({ code: "invalid-domain", id: null, field: "domain", message: "Use a fixed [0, positive finite maximum] domain." });
  }
  if (orientation !== "horizontal" && orientation !== "vertical") {
    diagnostics.push({ code: "invalid-orientation", id: null, field: "orientation", message: "Use horizontal or vertical bars." });
  }
  const groups = new Set<string>();
  const validateId = (id: string, ids: Set<string>, field: string, index: number) => {
    if (!nonblank(id)) diagnostics.push({ code: "invalid-id", id, field, index, message: "Expected a nonblank ID." });
    else if (ids.has(id)) diagnostics.push({ code: "duplicate-id", id, field, index, message: "ID already appears in this collection." });
    else ids.add(id);
  };
  for (const [index, group] of (input.groups ?? []).entries()) {
    validateId(group.id, groups, "groups.id", index);
    if (!nonblank(group.label)) diagnostics.push({ code: "invalid-text", id: group.id, field: "groups.label", index, message: "Expected a nonblank group label." });
  }
  const ids = new Set<string>();
  for (const [index, record] of input.records.entries()) {
    if (record === undefined) {
      diagnostics.push({ code: "missing-record", id: null, index, field: "records", message: "Missing bar record." });
      continue;
    }
    const { id, label, value, display, groupId } = record;
    validateId(id, ids, "id", index);
    for (const [field, text] of [["label", label], ["display", display]] as const) {
      if (typeof text !== "string" || (field === "label" && !nonblank(text))) {
        diagnostics.push({ code: "invalid-text", id, index, field, message: "Expected display text and a nonblank label." });
      }
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value) || value < 0 || value > domain[1]) {
        diagnostics.push({ code: "invalid-value", id, index, field: "value", message: "Expected a finite value within the fixed domain." });
      }
    } else if (!value || value.kind !== "unplotted" || !nonblank(value.reason)) {
      diagnostics.push({ code: "invalid-value", id, index, field: "value", message: "Unplotted values require an explicit reason." });
    }
    if (groupId !== undefined && !groups.has(groupId)) {
      diagnostics.push({ code: "unknown-group", id, index, field: "groupId", message: "No group has this ID." });
    }
  }
  if (diagnostics.length) return { ok: false, diagnostics };
  return { ok: true, value: Object.freeze({
    domain: Object.freeze([domain[0], domain[1]] as const),
    orientation,
    groups: Object.freeze((input.groups ?? []).map((group) => Object.freeze({ ...group }))),
    rows: Object.freeze(input.records.map((record) => Object.freeze({
      record, fraction: typeof record.value === "number" ? record.value / domain[1] : null,
    }))),
  }) };
}
