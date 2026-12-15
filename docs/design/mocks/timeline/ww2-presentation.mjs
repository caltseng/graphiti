// Presentation data the mocks needed but the plain records lacked (the "data gaps").
// Each field is host-authored editorial context, not inferred by the library.

// Everyday short names (never unexplained acronyms) for when the full name does not fit.
export const shortLabels = {
  "de-empire": "German Empire", weimar: "Weimar Republic", nazi: "Nazi Germany",
  "zone-us": "US zone", "zone-uk": "British zone", "zone-fr": "French zone", "zone-su": "Soviet zone",
  bizone: "Bizone", trizone: "Trizone", saar: "Saar", frg: "West Germany", gdr: "East Germany",
  "at-first": "First Republic", "at-federal": "Federal State", "at-second": "Second Republic",
  "at-occupied": "Allied occupation", "fr-third": "Third Republic", vichy: "Vichy France",
  "free-france": "Free France", giraud: "Giraud's command", cfln: "Liberation Committee",
  gprf: "Provisional Government", "fr-fourth": "Fourth Republic", "it-kingdom": "Kingdom of Italy",
  rsi: "Salò Republic", "it-republic": "Italian Republic", "pl-second": "Second Republic",
  "pl-exile": "Exile government", pkwn: "Lublin Committee", rtrp: "Provisional Government",
  trjn: "National Unity government", "pl-peoples": "People's Republic", "pl-third": "Third Republic",
  "cs-first": "First Republic", "cs-second": "Second Republic", slovak: "Slovak State",
  protectorate: "Protectorate", "cs-exile": "Exile government", "cs-third": "Third Republic",
  "yu-kingdom": "Kingdom of Yugoslavia", "yu-exile": "Exile government", ndh: "Independent Croatia",
  nedic: "Nedić's Serbia", dfy: "Partisan federal state", fpry: "People's Republic",
  "jp-empire": "Empire of Japan", manchukuo: "Manchukuo", "jp-occupation": "Allied occupation",
  "jp-state": "Post-war Japan", "kr-japan": "Japanese rule", "kr-provisional": "Exile government",
  usamgik: "US military government", sca: "Soviet administration", rok: "South Korea",
  dprk: "North Korea", league: "League of Nations", un: "United Nations",
};

// Parallel bodies run beside the governing line. The role is shown as text on the card, so the
// distinction never depends on color or stroke alone. Editorial judgement, recorded for review.
export const roles = {
  "pl-exile": "in exile", "cs-exile": "in exile", "yu-exile": "in exile", "kr-provisional": "in exile",
  "free-france": "in exile", giraud: "rival command", rsi: "German-backed rival state",
  manchukuo: "Japanese puppet state", ndh: "Axis puppet state", nedic: "occupation regime",
  saar: "French protectorate", "at-occupied": "four-power occupation", "jp-occupation": "Allied occupation",
};
export const secondary = new Set(Object.keys(roles));

// Curated groups summarize crowded periods when zoomed out. Membership is presentation only.
export const groups = [
  { id: "g-de-occupation", lane: "germany", title: "Allied occupation of Germany",
    members: ["zone-us", "zone-uk", "zone-fr", "zone-su", "bizone", "trizone"] },
  { id: "g-fr-liberation", lane: "france", title: "Free French and provisional governments",
    members: ["free-france", "giraud", "cfln", "gprf"] },
  { id: "g-pl-provisional", lane: "poland", title: "Soviet-backed provisional governments",
    members: ["pkwn", "rtrp", "trjn"] },
  { id: "g-cs-occupation", lane: "czechoslovakia", title: "German occupation and partition",
    members: ["slovak", "protectorate"] },
  { id: "g-yu-partition", lane: "yugoslavia", title: "Axis partition and rival governments",
    members: ["yu-exile", "ndh", "nedic", "dfy"] },
  { id: "g-kr-division", lane: "korea", title: "Korea divided under occupation",
    members: ["usamgik", "sca"] },
];

// Headline relationships carry a recognised event name for the overview, where only a few
// connections can be drawn. All others appear from the decade level down.
export const headlines = {
  "jp-empire>kr-japan": "Japan annexes Korea",
  "at-federal>nazi": "Anschluss",
  "cs-first>nazi": "Munich Agreement",
  "nazi>zone-us": "Allied occupation",
  "it-kingdom>it-republic": "Referendum ends monarchy",
  "gdr>frg": "Reunification",
  "league>un": "League hands over to UN",
};

// Context periods shaded behind every level.
export const periods = [
  { label: "First World War", start: "1914-07-28", end: "1918-11-11" },
  { label: "Second World War", start: "1939-09-01", end: "1945-09-02" },
];
