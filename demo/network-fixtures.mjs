export const networkOptions = { nodeRadius: 9, gap: 18 };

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
