const d = (value) => ({ value });
const point = (id, label, value, lane = "stations") =>
  ({ id, label, lane, kind: "event", at: { kind: "point", date: d(value) } });
const interval = (id, label, start, end) => ({
  id, label, lane: "stations", kind: "station", at: {
    kind: "interval", start: d(start), end: ["ongoing", "unknown"].includes(end)
      ? { kind: end } : { kind: "known", date: d(end) },
  },
});
const edge = (id, source, target, kind, at) => ({
  id, source, target, kind, ...(at ? { at: { kind: "point", date: d(at) } } : {}),
});

export const stationLog = {
  nodes: [
    interval("shoal", "Shoal Observatory", "1870-04-02", "1969-06-20"),
    interval("east", "East Beacon Lab", "1910-02-10", "1954-06-30"),
    interval("west", "West Tide Station", "1922-03-27", "1967-11-03"),
    interval("atlas", "Atlas Field Program", "1952-08-30", "ongoing"),
    interval("buoy", "Overnight buoy calibration", "1958-08-10", "1958-08-11"),
    interval("foghorn", "Foghorn Annex", "1977-04-22", "unknown"),
    {
      id: "survey", label: "First undersea survey", lane: "field-notes", kind: "event",
      at: { kind: "uncertain", earliest: d("1981-04"), latest: d("1985-10") },
    },
    point("relay", "Relay commissioned", "2000-05-01", "field-notes"),
    point("map", "First coastwide signal map", "2010-08-11", "field-notes"),
    point("charts", "Harbor charts digitized", "2020-01-09", "field-notes"),
    point("logs", "Tide log opened", "2020-01-09", "field-notes"),
    point("index", "Index of remote coastal stations and historical beacon locations", "2020-01-09", "field-notes"),
    point("last", "Shared logbook launched", "2029-10-02", "field-notes"),
    { id: "notebook", label: "Undated field notebook", kind: "artifact", lane: "field-notes" },
  ],
  edges: [
    edge("east-split", "shoal", "east", "split", "1910-02-10"),
    edge("west-split", "shoal", "west", "split", "1922-03-27"),
    edge("east-merge", "east", "atlas", "merge", "1952-08-30"),
    edge("west-merge", "west", "atlas", "merge", "1952-08-30"),
    edge("logs-index", "logs", "index", "references"),
    edge("charts-map", "charts", "map", "references"),
    edge("logs-map", "logs", "map", "references"),
    edge("notebook-atlas", "notebook", "atlas", "references"),
  ],
};

export const longView = {
  nodes: [
    point("early", "Earliest shore marker", "1140-03-01"),
    point("bell", "Tide bell described", "1499"),
    { id: "tower", label: "First signal tower", lane: "field-notes", kind: "event",
      at: { kind: "point", date: { value: "1663", approximate: true } } },
    interval("watch", "Harbor watch", "1760-04-03", "1830-07-08"),
    point("archive", "Beacon archive opened", "2029-10-02"),
  ],
  edges: [],
};

export const timelineOptions = {
  placementOf: (node) => node.at,
  edgePlacementOf: (edge) => edge.at,
  isStructural: (edge) => edge.kind === "split" || edge.kind === "merge",
  lanes: { order: ["stations", "field-notes"], of: (node) => node.lane },
};
