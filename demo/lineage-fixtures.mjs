export const lineageLanes = [
  { id: "coast", label: "Coastal observatories" },
  { id: "inland", label: "Inland field schools" },
  { id: "relay", label: "Relay cooperatives" },
];
const node = (id, label, laneId, ordinal, extra = {}) => ({ id, kind: "program", label, laneId, ordinal, ...extra });
const edge = (id, source, target, extra = {}) =>
  ({ id, kind: "lineage", role: "split", label: "Program split", source, target, ...extra });

export const lineageOverview = {
  scope: "All program families",
  lanes: lineageLanes,
  nodes: [
    node("beacon", "Beacon observatory", "coast", 1840),
    node("coast-family", "Coastal watch programs", "coast", 1870, { aggregate: { memberIds: ["tide", "cliff", "bay"] }, activeToday: true }),
    node("inland-family", "Inland field schools", "inland", 1880, { aggregate: { memberIds: ["reed", "ridge"] } }),
    node("relay-family", "Relay cooperatives", "relay", 2005, { aggregate: { memberIds: ["north", "south"] }, activeToday: true }),
  ],
  edges: [
    edge("coast-origin", "beacon", "coast-family"),
    edge("inland-origin", "beacon", "inland-family"),
    edge("relay-context", "coast-family", "relay-family", {
      role: "collapsed-ancestry", label: "Origin context", hiddenHops: 3,
    }),
  ],
};

export function lineageScope(id) {
  const memberNodes = {
    "coast-family": [
      node("tide", "Tidal survey and observation school", "coast", 1870),
      node("cliff", "Clifftop watch", "coast", 1870, { activeToday: true }),
      node("bay", "Bay listening program", "coast", 1970, { activeToday: true }),
    ],
    "inland-family": [
      node("reed", "Reed marsh field school", "inland", 1880),
      node("ridge", "Ridge research school", "inland", 1910, { activeToday: true }),
    ],
    "relay-family": [
      node("north", "Northern relay cooperative", "relay", 2005),
      node("south", "Southern relay cooperative", "relay", 2024, { activeToday: true }),
    ],
  }[id];
  if (!memberNodes) throw new Error(`Unknown synthetic group ${id}`);
  return {
    scope: lineageOverview.nodes.find((node) => node.id === id).label,
    lanes: lineageLanes,
    nodes: [lineageOverview.nodes[0], ...memberNodes],
    edges: memberNodes.map((node, index) => edge(`scope-${node.id}`, index ? memberNodes[index - 1].id : "beacon", node.id,
      id === "relay-family" && index === 0 ? { role: "collapsed-ancestry", label: "Origin context", hiddenHops: 4 } : {})),
  };
}
