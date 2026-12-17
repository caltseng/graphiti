// Real-history readability fixtures: European and East Asian states and governments around the
// Second World War, and day-precision wartime events. Facts are self-authored from public reference
// summaries (dates are not copyrightable); no third-party dataset, text or image is reused.
// Where sources disagree, `note` records the alternative instead of silently choosing one.
// Source notes: Wikipedia articles under the entity and campaign names, especially
// https://en.wikipedia.org/wiki/Allied-occupied_Germany (June declaration, not capitulation),
// https://en.wikipedia.org/wiki/French_Committee_of_National_Liberation,
// https://en.wikipedia.org/wiki/Provisional_Government_of_National_Unity and
// https://en.wikipedia.org/wiki/Timeline_of_World_War_II (local event dates).
// French constitutional transition: https://www.elysee.fr/en/french-presidency/constitution-of-4-october-1958
// The links describe selected transitions, not causation or definitive legal succession.
const d = (value) => ({ value });
const end = (value) => value === "ongoing" || value === "unknown" ? { kind: value } : { kind: "known", date: d(value) };
const state = (id, label, lane, start, finish, note) =>
  ({ id, label, lane, kind: "state", note, at: { kind: "interval", start: d(start), end: end(finish) } });
const link = (source, target, kind, phrase, date, note) =>
  ({ id: `${source}>${target}`, source, target, kind, phrase, date, note });

export const statesLanes = [
  ["germany", "Germany"], ["austria", "Austria"], ["france", "France"], ["italy", "Italy"],
  ["poland", "Poland"], ["czechoslovakia", "Czechoslovakia"], ["yugoslavia", "Yugoslavia"],
  ["japan", "Japan and Manchuria"], ["korea", "Korea"], ["international", "International order"],
].map(([id, title]) => ({ id, title }));

export const states = {
  nodes: [
    state("de-empire", "German Empire", "germany", "1871-01-18", "1918-11-09"),
    state("weimar", "Weimar Republic", "germany", "1918-11-09", "1933-01-30", "Alt. end 1933-03-23 (Enabling Act)"),
    state("nazi", "Nazi Germany", "germany", "1933-01-30", "1945-05-08", "Alt. end 1945-05-23 (Flensburg government arrested)"),
    state("zone-us", "American occupation zone", "germany", "1945-06-05", "1949-05-23"),
    state("zone-uk", "British occupation zone", "germany", "1945-06-05", "1949-05-23"),
    state("zone-fr", "French occupation zone", "germany", "1945-06-05", "1949-05-23"),
    state("zone-su", "Soviet occupation zone", "germany", "1945-06-05", "1949-10-07"),
    state("bizone", "Bizone", "germany", "1947-01-01", "1948-08-01"),
    state("trizone", "Trizone", "germany", "1948-08-01", "1949-05-23", "Alt. start 1949-04-08 (Washington agreement)"),
    state("saar", "Saar Protectorate", "germany", "1947-12-17", "1956-12-31"),
    state("frg", "Federal Republic of Germany", "germany", "1949-05-23", "ongoing"),
    state("gdr", "German Democratic Republic", "germany", "1949-10-07", "1990-10-03"),

    state("at-first", "First Austrian Republic", "austria", "1918-11-12", "1934-05-01"),
    state("at-federal", "Federal State of Austria", "austria", "1934-05-01", "1938-03-13"),
    state("at-second", "Second Austrian Republic", "austria", "1945-04-27", "ongoing"),
    state("at-occupied", "Allied-occupied Austria", "austria", "1945-07-09", "1955-07-27"),

    state("fr-third", "French Third Republic", "france", "1870-09-04", "1940-07-10"),
    state("vichy", "Vichy France", "france", "1940-07-10", "1944-08-20", "Alt. end 1944-08-09 (ordinance voiding Vichy acts)"),
    state("free-france", "Free France", "france", "1940-06-18", "1943-06-03"),
    state("giraud", "French Civil and Military Command", "france", "1942-12-26", "1943-06-03"),
    state("cfln", "French Committee of National Liberation", "france", "1943-06-03", "1944-06-03"),
    state("gprf", "Provisional Government of the French Republic", "france", "1944-06-03", "1946-10-27"),
    state("fr-fourth", "French Fourth Republic", "france", "1946-10-27", "1958-10-04"),
    state("fr-fifth", "French Fifth Republic", "france", "1958-10-04", "ongoing"),

    state("it-kingdom", "Kingdom of Italy", "italy", "1861-03-17", "1946-06-18", "Referendum 1946-06-02; result proclaimed 06-18"),
    state("rsi", "Italian Social Republic", "italy", "1943-09-23", "1945-04-25", "Alt. end 1945-04-28 or 05-02 (Caserta surrender effective)"),
    state("it-republic", "Italian Republic", "italy", "1946-06-18", "ongoing", "Alt. start 1946-06-02 (referendum)"),

    state("pl-second", "Second Polish Republic", "poland", "1918-11-11", "1939-10-06"),
    state("pl-exile", "Polish government-in-exile", "poland", "1939-09-30", "1990-12-22"),
    state("pkwn", "Polish Committee of National Liberation", "poland", "1944-07-21", "1944-12-31"),
    state("rtrp", "Provisional Government of the Republic of Poland", "poland", "1944-12-31", "1945-06-28"),
    state("trjn", "Provisional Government of National Unity", "poland", "1945-06-28", "1947-02-19"),
    state("pl-peoples", "Republic of Poland (Polish People's Republic)", "poland", "1947-02-19", "1989-12-31"),
    state("pl-third", "Third Polish Republic", "poland", "1989-12-31", "ongoing"),

    state("cs-first", "First Czechoslovak Republic", "czechoslovakia", "1918-10-28", "1938-09-30"),
    state("cs-second", "Second Czechoslovak Republic", "czechoslovakia", "1938-09-30", "1939-03-15"),
    state("slovak", "Slovak Republic", "czechoslovakia", "1939-03-14", "1945-04-04", "Alt. end 1945-05-08"),
    state("protectorate", "Protectorate of Bohemia and Moravia", "czechoslovakia", "1939-03-16", "1945-05-08"),
    state("cs-exile", "Czechoslovak government-in-exile", "czechoslovakia", "1940-07-21", "1945-04-04", "National Committee formed in Paris, 1939-10"),
    state("cs-third", "Third Czechoslovak Republic", "czechoslovakia", "1945-04-04", "1948-02-25"),

    state("yu-kingdom", "Kingdom of Yugoslavia", "yugoslavia", "1918-12-01", "1941-04-17", "Kingdom of Serbs, Croats and Slovenes until 1929"),
    state("yu-exile", "Yugoslav government-in-exile", "yugoslavia", "1941-04-14", "1945-03-07"),
    state("ndh", "Independent State of Croatia", "yugoslavia", "1941-04-10", "1945-05-08"),
    state("nedic", "Government of National Salvation (occupied Serbia)", "yugoslavia", "1941-08-29", "1944-10-04"),
    state("dfy", "Democratic Federal Yugoslavia", "yugoslavia", "1943-11-29", "1945-11-29"),
    state("fpry", "Federal People's Republic of Yugoslavia", "yugoslavia", "1945-11-29", "1963-04-07"),

    state("jp-empire", "Empire of Japan", "japan", "1868-01-03", "1947-05-03"),
    state("manchukuo", "Manchukuo", "japan", "1932-03-01", "1945-08-18"),
    state("jp-occupation", "Occupation of Japan", "japan", "1945-09-02", "1952-04-28"),
    state("jp-state", "State of Japan", "japan", "1947-05-03", "ongoing"),

    state("kr-japan", "Korea under Japanese rule", "korea", "1910-08-29", "1945-08-15", "Alt. end 1945-09-09 (surrender in Seoul)"),
    state("kr-provisional", "Provisional Government of the Republic of Korea", "korea", "1919-04-11", "1948-08-15"),
    state("usamgik", "US Army Military Government in Korea", "korea", "1945-09-08", "1948-08-15"),
    state("sca", "Soviet Civil Administration in Korea", "korea", "1945-08-24", "1948-09-09"),
    state("rok", "Republic of Korea", "korea", "1948-08-15", "ongoing"),
    state("dprk", "Democratic People's Republic of Korea", "korea", "1948-09-09", "ongoing"),

    state("league", "League of Nations", "international", "1920-01-10", "1946-04-20"),
    state("un", "United Nations", "international", "1945-10-24", "ongoing"),
  ],
  edges: [
    link("de-empire", "weimar", "succession", "became", "1918-11-09"),
    link("weimar", "nazi", "succession", "became", "1933-01-30"),
    link("at-federal", "nazi", "annexation", "annexed into", "1938-03-13"),
    link("cs-first", "nazi", "annexation", "ceded the Sudetenland to", "1938-10-01"),
    link("cs-first", "cs-second", "succession", "became", "1938-09-30"),
    link("cs-second", "slovak", "split", "Slovakia seceded as", "1939-03-14"),
    link("cs-second", "protectorate", "succession", "occupied as", "1939-03-16"),
    link("nazi", "zone-us", "split", "occupied as", "1945-06-05"),
    link("nazi", "zone-uk", "split", "occupied as", "1945-06-05"),
    link("nazi", "zone-fr", "split", "occupied as", "1945-06-05"),
    link("nazi", "zone-su", "split", "occupied as", "1945-06-05"),
    link("zone-us", "bizone", "merge", "economically merged into", "1947-01-01"),
    link("zone-uk", "bizone", "merge", "economically merged into", "1947-01-01"),
    link("bizone", "trizone", "succession", "became", "1948-08-01", "Alt. 1949-04-08"),
    link("zone-fr", "trizone", "merge", "joined", "1948-08-01", "Alt. 1949-04-08"),
    link("zone-fr", "saar", "split", "separated as", "1947-12-17"),
    link("trizone", "frg", "succession", "became", "1949-05-23"),
    link("zone-su", "gdr", "succession", "became", "1949-10-07"),
    link("saar", "frg", "merge", "acceded to", "1957-01-01"),
    link("gdr", "frg", "merge", "acceded to", "1990-10-03"),

    link("at-first", "at-federal", "succession", "became", "1934-05-01"),
    link("nazi", "at-second", "split", "was the state from which Austria declared independence as the", "1945-04-27"),
    link("at-second", "at-occupied", "succession", "placed under four-power occupation as", "1945-07-09"),

    link("fr-third", "vichy", "succession", "full powers voted to", "1940-07-10"),
    link("free-france", "cfln", "merge", "merged into", "1943-06-03"),
    link("giraud", "cfln", "merge", "merged into", "1943-06-03"),
    link("cfln", "gprf", "succession", "became", "1944-06-03"),
    link("vichy", "gprf", "succession", "replaced by", "1944-08-20"),
    link("gprf", "fr-fourth", "succession", "became", "1946-10-27"),
    link("fr-fourth", "fr-fifth", "succession", "new constitution as", "1958-10-04"),
    link("fr-third", "free-france", "claim", "legitimacy claimed by", "1940-06-18"),

    link("it-kingdom", "rsi", "split", "was challenged by the German-backed", "1943-09-23"),
    link("it-kingdom", "it-republic", "succession", "became by referendum", "1946-06-18"),

    link("pl-second", "pl-exile", "succession", "continued in exile as", "1939-09-30"),
    link("pkwn", "rtrp", "succession", "became", "1944-12-31"),
    link("rtrp", "trjn", "succession", "expanded into", "1945-06-28"),
    link("pl-exile", "trjn", "claim", "continued while some exile politicians joined the", "1945-06-28", "Some politicians joined; the exile government continued"),
    link("trjn", "pl-peoples", "succession", "became", "1947-02-19"),
    link("pl-peoples", "pl-third", "succession", "became", "1989-12-31"),
    link("pl-exile", "pl-third", "claim", "presidential insignia handed to", "1990-12-22"),

    link("cs-first", "cs-exile", "claim", "continuity claimed by", "1940-07-21"),
    link("cs-exile", "cs-third", "succession", "returned as", "1945-04-04"),

    link("yu-kingdom", "yu-exile", "succession", "continued in exile as", "1941-04-14"),
    link("yu-kingdom", "ndh", "split", "Axis-backed state proclaimed", "1941-04-10"),
    link("yu-kingdom", "nedic", "split", "occupied Serbia governed by", "1941-08-29"),
    link("yu-exile", "dfy", "merge", "merged government with", "1945-03-07"),
    link("dfy", "fpry", "succession", "became", "1945-11-29"),

    link("jp-empire", "manchukuo", "split", "established the puppet state of", "1932-03-01"),
    link("jp-empire", "jp-occupation", "succession", "occupied as", "1945-09-02"),
    link("jp-empire", "jp-state", "succession", "new constitution as", "1947-05-03"),
    link("jp-empire", "kr-japan", "annexation", "annexed Korea as", "1910-08-29"),
    link("kr-japan", "usamgik", "split", "south occupied as", "1945-09-08"),
    link("kr-japan", "sca", "split", "north occupied as", "1945-08-24"),
    link("usamgik", "rok", "succession", "became", "1948-08-15"),
    link("sca", "dprk", "succession", "became", "1948-09-09"),
    link("kr-provisional", "rok", "claim", "continuity claimed by", "1948-08-15"),

    link("league", "un", "claim", "assets transferred to", "1946-04-20"),
  ],
};

export const stateRoles = {
  "pl-exile": "in exile", "cs-exile": "in exile", "yu-exile": "in exile", "kr-provisional": "in exile",
  "free-france": "in exile", giraud: "rival command", rsi: "German-backed rival state",
  manchukuo: "Japanese puppet state", ndh: "Axis puppet state", nedic: "occupation regime",
  saar: "French protectorate", "at-occupied": "four-power occupation", "jp-occupation": "Allied occupation",
  "zone-us": "occupation administration", "zone-uk": "occupation administration",
  "zone-fr": "occupation administration", "zone-su": "occupation administration",
  bizone: "joint economic administration", trizone: "joint economic administration",
  slovak: "German-aligned state", protectorate: "German protectorate", dfy: "Partisan-led federal state",
  usamgik: "southern occupation government", sca: "northern occupation administration",
};

export const statesOptions = {
  placementOf: (node) => node.at,
  edgePlacementOf: (edge) => ({ kind: "point", date: d(edge.date) }),
  isStructural: (edge) => edge.kind !== "claim",
  lanes: { order: statesLanes.map(({ id }) => id), of: (node) => node.lane },
};

// Editorial display metadata; membership describes eras, not succession.
const eras = [
  ["Allied occupation of Germany", ["zone-us", "zone-uk", "zone-fr", "zone-su", "bizone", "trizone"]],
  ["Free French and provisional governments", ["free-france", "giraud", "cfln", "gprf"]],
  ["Soviet-backed provisional governments", ["pkwn", "rtrp", "trjn"]],
  ["German occupation and partition", ["slovak", "protectorate"]],
  ["Axis partition and rival governments", ["yu-exile", "ndh", "nedic", "dfy"]],
  ["Korea divided under occupation", ["usamgik", "sca"]],
  ["Occupation and German division", ["zone-us", "zone-uk", "zone-fr", "zone-su", "bizone", "trizone", "saar", "frg", "gdr"]],
  ["The two German states", ["frg", "gdr"]],
  ["Allied occupation zones", ["zone-us", "zone-uk", "zone-fr", "zone-su"]],
  ["Austria under Allied occupation", ["at-second", "at-occupied"]],
  ["Vichy, Free France and liberation", ["vichy", "free-france", "giraud", "cfln", "gprf", "fr-fourth"]],
  ["Fascist collapse and republic", ["rsi", "it-republic"]],
  ["War, exile and reconstruction", ["pl-exile", "pkwn", "rtrp", "trjn", "pl-peoples"]],
  ["Occupation, exile and restoration", ["cs-second", "slovak", "protectorate", "cs-exile", "cs-third"]],
  ["Partition and federal reconstruction", ["yu-exile", "ndh", "nedic", "dfy", "fpry"]],
  ["Occupation and postwar constitution", ["jp-occupation", "jp-state"]],
  ["Occupation and division of Korea", ["usamgik", "sca", "rok", "dprk"]],
  ["Weimar, dictatorship and division", ["weimar", "nazi", "zone-us", "zone-uk", "zone-fr", "zone-su", "bizone", "trizone", "saar", "frg", "gdr"]],
];
const shortNames = { frg: "West Germany", gdr: "East Germany", "at-first": "First Republic",
  "at-federal": "Federal State", "at-second": "Second Republic", "fr-third": "Third Republic",
  "fr-fourth": "Fourth Republic", "fr-fifth": "Fifth Republic", "pl-exile": "Exile government" };
export const statesPresentation = {
  relationshipPhrase: (edge) => edge.phrase,
  shortLabel: ({ id }) => shortNames[id], role: ({ id }) => stateRoles[id],
  curatedGroups: eras.map(([title, members]) => ({ title, members })),
  eras: [
    { lane: "germany", title: "Allied occupation of Germany", start: d("1945"), end: d("1949") },
    { lane: "austria", title: "Republic, annexation and restoration", start: d("1918"), end: d("1945") },
    { lane: "france", title: "War, liberation and reconstruction", start: d("1940"), end: d("1946") },
    { lane: "france", title: "From Vichy to the Fifth Republic", start: d("1940"), end: d("1958") },
    { lane: "poland", title: "Exile and postwar reconstruction", start: d("1939"), end: d("1952") },
    { lane: "korea", title: "Occupation and division of Korea", start: d("1945"), end: d("1948") },
  ],
  headlineRelationships: [
    { edgeId: "jp-empire>kr-japan", name: "Japan annexes Korea" },
    { edgeId: "at-federal>nazi", name: "Anschluss" },
    { edgeId: "cs-first>nazi", name: "Munich Agreement" },
  ],
};

const point = (id, label, lane, date) => ({ id, label, lane, kind: "event", at: { kind: "point", date: d(date) } });
const span = (id, label, lane, start, finish) =>
  ({ id, label, lane, kind: "campaign", at: { kind: "interval", start: d(start), end: end(finish) } });

export const warLanes = [
  ["west", "Western Europe"], ["east", "Eastern Front"], ["med", "Mediterranean"],
  ["pacific", "Asia and the Pacific"], ["diplomacy", "Conferences and surrenders"],
].map(([id, title]) => ({ id, title }));

export const war = {
  nodes: [
    span("poland", "Invasion of Poland", "east", "1939-09-01", "1939-10-06"),
    point("soviet-poland", "Soviet invasion of Poland", "east", "1939-09-17"),
    span("france", "Battle of France", "west", "1940-05-10", "1940-06-25"),
    point("paris-falls", "Paris occupied", "west", "1940-06-14"),
    span("britain", "Battle of Britain", "west", "1940-07-10", "1940-10-31"),
    point("barbarossa", "Operation Barbarossa begins", "east", "1941-06-22"),
    point("pearl", "Attack on Pearl Harbor", "pacific", "1941-12-07"),
    span("midway", "Battle of Midway", "pacific", "1942-06-04", "1942-06-07"),
    span("guadalcanal", "Guadalcanal campaign", "pacific", "1942-08-07", "1943-02-09"),
    span("stalingrad", "Battle of Stalingrad", "east", "1942-08-23", "1943-02-02"),
    span("torch", "Operation Torch", "med", "1942-11-08", "1942-11-16"),
    point("cassibile", "Italian armistice announced", "med", "1943-09-08"),
    point("dday", "Normandy landings (D-Day)", "west", "1944-06-06"),
    span("bagration", "Operation Bagration", "east", "1944-06-22", "1944-08-19"),
    span("paris", "Liberation of Paris", "west", "1944-08-19", "1944-08-25"),
    span("bulge", "Battle of the Bulge", "west", "1944-12-16", "1945-01-25"),
    span("yalta", "Yalta Conference", "diplomacy", "1945-02-04", "1945-02-11"),
    span("okinawa", "Battle of Okinawa", "pacific", "1945-04-01", "1945-06-22"),
    point("ve", "German surrender takes effect (VE Day)", "diplomacy", "1945-05-08"),
    span("potsdam", "Potsdam Conference", "diplomacy", "1945-07-17", "1945-08-02"),
    point("hiroshima", "Atomic bombing of Hiroshima", "pacific", "1945-08-06"),
    point("nagasaki", "Atomic bombing of Nagasaki", "pacific", "1945-08-09"),
    { ...point("vj", "Japanese surrender signed", "diplomacy", "1945-09-02"), note: "Announcement 1945-08-15 in Japan; formal signing 1945-09-02" },
  ],
  edges: [],
};

export const warOptions = {
  placementOf: (node) => node.at,
  isStructural: () => false,
  lanes: { order: warLanes.map(({ id }) => id), of: (node) => node.lane },
};
