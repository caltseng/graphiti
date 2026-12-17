export const numeric = (value, display = String(value)) => ({ kind: "numeric", value, display });
export const breakdown = (value, completeness = "complete") => ({
  completeness,
  normalization: "denominator-or-sum",
  denominator: { value, display: String(value), unit: "samples" },
});
export const record = (id, parentId, label, value, extra = {}) => ({ id, parentId, label, value, ...extra });
export const root = (label, denominator, completeness = "complete") =>
  record("root", null, label, numeric(denominator), { breakdown: breakdown(denominator, completeness) });

export const sampleInventory = {
  id: "sample-inventory",
  records: [
    root("Samples from the coastal survey", 1000, "partial"),
    record("shallows", "root", "Shallow shelf", numeric(420), {
      breakdown: breakdown(420),
      metadata: [{ marker: 1, name: "Synthetic field register, shallow shelf", href: "/demo/sample-register.html#shallow-shelf" }],
    }),
    ...[
      ["Open channel", 140], ["Tidal flats", 70], ["Outer reef", 48], ["North cove", 42],
      ["Estuary", 40], ["Harbor mouth", 35], ["Windward face", 26], ["Kelp beds", 24],
      ["South spit", 22], ["Dune lagoon", 20], ["Bluff pools", 17], ["Driftwood bank", 15],
      ["Sandbar", 12], ["Far sound", 8], ["Easternmost inlet beneath the old navigation beacon", 1],
    ].map(([label, value], i) => record(`site-${i + 1}`, "root", label, numeric(value))),
    record("unavailable", "root", "Offshore trench", {
      kind: "unavailable", display: "Not recorded", reason: "The synthetic field log was incomplete.",
    }),
    record("shore", "shallows", "Rocky shore", numeric(201, "201 (rounded)"), { breakdown: breakdown(201, "partial") }),
    record("basin", "shallows", "Inshore basin", numeric(220, "220 (rounded)")),
    record("ridge", "shore", "Tide pool ridge", numeric(73), {
      metadata: [{ marker: 2, name: "Synthetic field register, ridge transect 04", href: "/demo/sample-register.html#ridge-transect-04" }],
    }),
    record("crevice", "shore", "Underwater crevice", {
      kind: "threshold", display: "Below reporting threshold", reason: "The synthetic register does not publish a count.",
    }),
    record("shelf", "shore", "Outer ledge", {
      kind: "suppressed", display: "Withheld", reason: "The synthetic partition does not disclose this value.",
    }),
    record("lagoon", "shore", "Rock lagoon", numeric(0)),
  ],
};
