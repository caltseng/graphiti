export const networkOptions = { nodeRadius: 9, gap: 18 };

const packedBands = ["Harbor", "Coastal", "Regional", "Offshore", "Long range", "Reserve"]
  .map((label, index) => ({ id: `band-${index}`, label }));
export const packedBandColors = new Map(packedBands.map(({ id }, index) =>
  [id, ["#296745", "#5d8b5f", "#8da66c", "#b3bb75", "#c69b61", "#8c9397"][index]]));
const packedRecords = [14, 97, 80, 110, 470, 41].flatMap((count, band) =>
  Array.from({ length: count }, (_, index) => {
    const group = band === 0 && index < 2;
    return {
      id: `relay-${band}-${String(index).padStart(3, "0")}`, bandId: packedBands[band].id,
      label: group ? ["Harbor watch", "Relay crews"][index] : `Relay ${band + 1}-${index + 1}`,
      role: group ? "thread" : "peer", kind: group ? "crew" : "relay",
    };
  }));
const packedCenter = { id: "desk", label: "Signal desk", role: "center", kind: "station" };
export const packedNetwork = {
  observation: { id: "packed-relay-registry" },
  bands: packedBands,
  nodes: [packedCenter, ...packedRecords],
  edges: [
    ...packedRecords.map(({ id, role }) => ({
      id: `dispatch-${id}`, label: "Dispatch", role: role === "peer" ? "direct" : "activity",
      kind: "signal-record", source: packedCenter.id, target: id,
    })),
    { id: "watch-relay", label: "Watch dispatch", role: "activity", kind: "signal-record",
      source: packedRecords[2].id, target: packedRecords[0].id },
  ],
};

const crewSizes = [12, 40];
const crews = new Map(packedRecords.slice(0, 2).map(({ id }, index) =>
  [id, packedRecords.slice(14, 14 + crewSizes[index]).map(({ id, label }) => ({ id, label }))]));
export const packedNetworkOptions = {
  name: "Relay registry",
  layout: { nodeRadius: 28, gap: 40, mode: "packed-rings" },
  describeObservation: () => "813 records across six evidence bands",
  centerEdges: "focused",
  memberFan: "focus",
  focusPreview: "stationary",
  stableCamera: true,
  nodeLabels: "anchored-priority-groups",
  presentRing: (ring) => ({ label: ring.kind === "band" ? ring.band.label : "Threads" }),
  presentNode: ({ id }) => {
    const members = crews.get(id);
    return members ? { group: { members, countText: `${members.length} listed` } } : { showLabel: false };
  },
};

const center = { id: "station", label: "Harbor Signal Desk", kind: "station", role: "center" };
const thread = { id: "logbook", label: "Evening logbook", kind: "logbook", role: "thread" };
const peer = (id, label, bandId, note) =>
  ({ id, label, bandId, note, kind: "correspondent", role: "peer" });
const edge = (id, role, source, target, label, evidenceKeys) =>
  ({ id, role, kind: "signal-record", source, target, label, evidenceKeys });
const bands = (entries) => entries.map(([id, label]) => ({ id, label }));

export const frequency = {
  observation: {
    id: "ten-date-ledger",
    description: "Period: 2–11 June 2042 (10 local dates, UTC, including partial dates). As of 12 June; synthetic harbor and tender ledgers, revision 1. Tender ledger coverage is partial.",
  },
  bands: bands([
    ["frequent", "Frequent (50%+)"], ["regular", "Regular (20% to under 50%)"],
    ["occasional", "Occasional (positive, under 20%)"], ["group", "Observed group only"],
    ["unknown", "Unknown"], ["zero", "Covered inactive (known zero)"],
  ]),
  nodes: [
    center, thread,
    peer("mira-north", "Mira Vale", "frequent", "5 of 10 direct active dates; last observed 11 June 2042. Harbor ledger coverage complete."),
    peer("mira-south", "Mira Vale", "regular", "2 of 10 direct active dates; last observed 9 June 2042. A separate correspondent with the same display name."),
    peer("oro", "Oro Finch", "occasional", "At least 1 of 10 direct active dates; last observed 6 June 2042. This is a lower bound from partial tender coverage."),
    peer("juno", "Juno Bay", "group", "Observed in the evening logbook on 8 June 2042; no observed direct record in this snapshot."),
    peer("pax", "Pax Reed", "unknown", "Direct count unknown, not zero. Covered dates and last observation are unknown. Membership is not activity."),
    peer("sol", "Sol Ember", "zero", "0 direct active dates under declared full harbor coverage. No last observation in this period."),
  ],
  edges: [
    edge("north-direct", "direct", "mira-north", "station", "Harbor dispatches", ["harbor:north-5"]),
    edge("south-direct", "direct", "station", "mira-south", "Harbor dispatches", ["harbor:south-2"]),
    edge("oro-direct", "direct", "oro", "station", "Tender dispatch", ["tender:oro-1"]),
    edge("juno-activity", "activity", "juno", "logbook", "Log entry received", ["logbook:jun-08"]),
    edge("pax-membership", "membership", "logbook", "pax", "Roster entry only", ["logbook:roster-4"]),
  ],
};

const cohort = Array.from({ length: 60 }, (_, index) => {
  const number = index + 1;
  const id = `relay-${String(number).padStart(2, "0")}`;
  if (index >= 48) return peer(id, `Relay ${number}`, "unobserved", "Last observed date unknown; not evidence of inactivity.");
  const day = index < 36 ? 9 : 2;
  return peer(id, `Relay ${number}`, day === 9 ? "newer" : "older",
    `Last observed ${day} June 2042. This is snapshot-relative recency, not frequency.`);
});

export const recency = {
  observation: {
    id: "relay-snapshot",
    description: "Snapshot: 12 June 2042, UTC. Synthetic relay registry, revision 2. Bands show days since last observation, not how often a correspondent appears.",
  },
  bands: bands([["newer", "Within 7 days"], ["older", "8–30 days"], ["unobserved", "Date unknown"]]),
  nodes: [center, ...cohort],
  edges: cohort.filter(({ bandId }) => bandId !== "unobserved").map(({ id }) =>
    edge(`${id}-signal`, "direct", id, center.id, "Last observed signal", [`registry:${id}`])),
  periods: Array.from({ length: 10 }, (_, index) => {
    const day = index + 3;
    const observedEdgeIds = [];
    const peerBands = {};
    for (const [i, { id, bandId }] of cohort.entries()) {
      if (bandId === "unobserved") continue;
      const last = i < 36 ? 9 : 2;
      const dates = [1 + i % last, last];
      const latest = Math.max(...dates.filter((date) => date <= day));
      if (day - latest <= 2) observedEdgeIds.push(`${id}-signal`);
      peerBands[id] = latest === -Infinity ? "unobserved" : day - latest <= 7 ? "newer" : "older";
    }
    return { date: `2042-06-${String(day).padStart(2, "0")}`,
      label: `${day - 2}\u2013${day} June 2042 (three UTC dates)`, observedEdgeIds, peerBands };
  }),
};
