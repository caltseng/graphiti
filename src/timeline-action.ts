type MemberKind = "group" | "route" | "stub";
type RecordKind = "node" | "edge" | "event";

type Action = { kind: RecordKind; id: string } |
  { kind: MemberKind; id: string; members: string[] };

function isMemberKind(kind: unknown): kind is MemberKind {
  return kind === "group" || kind === "route" || kind === "stub";
}

function isMemberList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((member) => typeof member === "string");
}

// Model IDs for groups and route bundles remain serialized lists; DOM keys embed the list directly.
export function actionKey(kind: Action["kind"], id: string): string {
  if (!isMemberKind(kind)) return JSON.stringify([kind, id]);
  const members: unknown = JSON.parse(id);
  if (!isMemberList(members)) throw new TypeError(`Invalid timeline ${kind} ID: ${id}`);
  return memberActionKey(kind, members);
}

export function memberActionKey(kind: MemberKind, members: readonly string[]): string {
  return JSON.stringify([kind, members]);
}

export function parseActionKey(key: string | undefined): Action | undefined {
  if (key === undefined) return undefined;
  let value: unknown;
  try { value = JSON.parse(key); } catch { return undefined; }
  if (!Array.isArray(value) || value.length !== 2) return undefined;
  const [kind, payload] = value;
  if ((kind === "node" || kind === "edge" || kind === "event") && typeof payload === "string") {
    return { kind, id: payload };
  }
  if (isMemberKind(kind) && isMemberList(payload)) {
    return { kind, id: JSON.stringify(payload), members: payload };
  }
  return undefined;
}
