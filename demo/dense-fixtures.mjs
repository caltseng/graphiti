// Synthetic dense registry: eighteen fictional families of coastal stations across nine centuries.
// Counts and span mirror a large consumer's scale; every name, date and relationship is invented.
const families = [
  ["capes", "Northern Capes", 4, 1054], ["reefs", "Outer Reefs", 4, 1130], ["harbors", "Harbor Wardens", 14, 1609],
  ["lights", "Lighthouse Keepers", 3, 1180], ["skerry", "Skerry Watch", 1, 1730], ["dunes", "Dune Patrols", 7, 1830],
  ["estuary", "Estuary Guilds", 4, 1800], ["fjord", "Fjord Signalers", 10, 1520], ["tidal", "Tidal Surveyors", 10, 1730],
  ["gale", "Gale Reporters", 10, 1900], ["abbey", "Abbey Bells", 1, 1060], ["shoals", "Shoal Pilots", 7, 1530],
  ["inlet", "Inlet Registrars", 11, 1560], ["mist", "Mist Horn Society", 1, 1708], ["cliff", "Cliffside Orders", 3, 1150],
  ["ferry", "Ferry Wardens", 2, 1780], ["isles", "Isle Archivists", 1, 1830], ["buoy", "Buoy Tenders", 1, 1870],
];
const words = ["Station", "Relay", "Watch", "Society", "Lodge", "Office", "Circle", "Board", "Post", "Union"];
const places = ["North", "Bay", "Ridge", "Rock", "Point", "Sound", "Haven", "Mouth", "Crest", "Shore", "Pass", "Moor", "Head", "Strand"];

export const denseLanes = families.map(([id, title]) => ({ id, title }));

export const denseRegistry = (() => {
  const nodes = [];
  for (const [index, [id, title, count, first]] of families.entries()) {
    const stem = title.split(" ")[0];
    for (let n = 0; n < count; n++) {
      const spread = Math.round(first + (2009 - first) * (count === 1 ? 0 : n / count) + ((index * 7 + n * 13) % 9));
      // The final Gale Reporters record closes the span at 2009.
      const year = id === "gale" && n === count - 1 ? 2009 : spread;
      nodes.push({
        id: `${id}-${n}`, lane: id, kind: "station",
        label: `${places[(index + n * 3) % places.length]} ${stem} ${words[(index + n) % words.length]}`,
        at: { kind: "point", date: { value: String(Math.min(2009, year)).padStart(4, "0") } },
      });
    }
  }
  return { nodes, edges: [] };
})();

export const denseOptions = {
  placementOf: (node) => node.at,
  isStructural: () => false,
  lanes: { order: families.map(([id]) => id), of: (node) => node.lane },
};

// Synthetic lifespans: sixteen fictional guild traditions over 1009–2009, most founded after 1810. Every house is an
// interval with a known, ongoing or unknown end, linked by splits within a tradition and influences across them.
const guilds = [
  ["quill", "Quill", 9, 1009, "ongoing"], ["lamp", "Lamplight", 8, 1054, "ongoing"], ["anvil", "Anvil", 7, 1240, "1540"],
  ["loom", "Loom", 7, 1380, "ongoing"], ["kiln", "Kiln", 6, 1517, "ongoing"], ["press", "Press", 6, 1609, "unknown"],
  ["ledger", "Ledger", 6, 1702, "ongoing"], ["compass", "Compass", 6], ["harp", "Harp", 5], ["mill", "Mill", 5],
  ["forge", "Forge", 5], ["sail", "Sail", 5], ["prism", "Prism", 5], ["orchard", "Orchard", 4], ["bridge", "Bridge", 4],
  ["beacon", "Beacon", 3],
];
const halls = ["House", "Hall", "Circle", "Lodge", "Chapter", "Society", "Fellowship", "Workshop", "Assembly"];
const ending = (end) => end === "ongoing" || end === "unknown" ? { kind: end } : { kind: "known", date: { value: end } };

export const lifespanLanes = guilds.map(([id, name]) => ({ id, title: `${name} Guilds` }));

export const lifespanRegistry = (() => {
  const nodes = [];
  const edges = [];
  for (const [index, [id, name, count, founded, foundedEnd]] of guilds.entries()) {
    const houses = [];
    if (founded !== undefined) {
      houses.push({ id: `${id}-0`, start: founded, end: ending(foundedEnd) });
    }
    const late = count - houses.length;
    for (let n = 0; n < late; n++) {
      // Even spacing across 1810–2000 keeps each tradition's late houses overlapping at the gallery's default zoom.
      const start = 1810 + Math.floor(190 * n / late) + ((index * 7 + n * 13) % 9);
      const kind = (index + n) % 3;
      const end = kind === 0 ? { kind: "ongoing" } : kind === 2 ? { kind: "unknown" }
        : { kind: "known", date: { value: String(Math.min(2009, start + 15 + ((index * 11 + n * 7) % 70))) } };
      houses.push({ id: `${id}-${houses.length}`, start, end });
    }
    for (const [n, { id: houseId, start, end }] of houses.entries()) {
      nodes.push({
        id: houseId, lane: id, kind: "house",
        label: `${places[(index + n * 5) % places.length]} ${name} ${halls[(index + n) % halls.length]}`,
        at: { kind: "interval", start: { value: String(start).padStart(4, "0") }, end },
      });
      // Each later house splits from an earlier one in its tradition; a split never ends its parent.
      if (n > 0) edges.push({ id: `${houseId}-split`, source: houses[Math.floor((n - 1) / 2)].id, target: houseId, kind: "split" });
    }
  }
  for (let index = 0; index < 8; index++) {
    const [from] = guilds[index];
    const [to] = guilds[index + 8];
    edges.push({ id: `${from}-${to}-influence`, source: `${from}-1`, target: `${to}-1`, kind: "influence" });
  }
  return { nodes, edges };
})();

export const lifespanOptions = {
  placementOf: (node) => node.at,
  isStructural: (edge) => edge.kind === "split",
  lanes: { order: guilds.map(([id]) => id), of: (node) => node.lane },
};
