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
