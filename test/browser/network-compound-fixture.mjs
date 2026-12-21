// Serialized into the separately hashed host script of the offline fixture.
export function ringDashboard({ api = window.GraphitiNetwork, size = 12, hostId, legacy = false } = {}) {
  const root = hostId ? document.getElementById(hostId) : document.querySelector("main");
  const names = ["Ada Reed", "Bea Mercer", "Ciro", "Dee", "Emi", "Finn", "Gia", "Han", "Ida", "Jo",
    "Kai", "Luz", "Mo", "Nia", "Oli", "Paz", "Quin", "Rae", "Sol", "Tao",
    "Uma", "Vik", "Wen", "Xue", "Yara", "Zed", "Ali", "Bo", "Cy", "Dax",
    "Eve", "Fay", "Gus", "Hal", "Ivo", "Jin", "Kit", "Lev", "Mae", "Noa"];
  const members = Array.from({ length: size }, (_, i) => ({
    id: `secret-${i}`, label: names[i] ?? `Scout ${i + 1}`, accessibleLabel: names[i] ?? `Scout ${i + 1}`,
    ...(legacy && { caption: names[i] }),
  }));
  const bands = [{ id: "now", label: "Recent" }, { id: "then", label: "Earlier" }];
  const nodes = [
    { id: "hub", role: "center", label: "Home", kind: "station" },
    { id: "relay", role: "thread", bandId: "now", label: "Field team", kind: "team" },
    { id: "broken", role: "thread", bandId: "then", label: "Backup team", kind: "team" },
    { id: "absent", role: "thread", bandId: "then", label: "Reserve team", kind: "team" },
  ];
  const edges = [{ id: "private-link", role: "activity", source: "hub", target: "relay", label: "Signal", kind: "link" }];
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 40;
  const paint = canvas.getContext("2d");
  paint.fillStyle = "#85c3da";
  paint.fillRect(0, 0, 64, 40);
  paint.fillStyle = "#235c76";
  for (const x of [20, 32, 44]) {
    paint.beginPath();
    paint.arc(x, 16, 4, 0, Math.PI * 2);
    paint.fill();
    paint.fillRect(x - 5, 23, 10, 10);
  }
  const avatar = canvas.toDataURL();
  const activated = [];
  const result = api.mountNetwork(root, { nodes, edges, bands, observation: { id: "fixture" } }, {
    name: "Teams", showDetails: false, layout: { nodeRadius: 9, gap: 18 }, motion: { level: "off" },
    ...(!legacy && {
      memberFan: "rings", selectionLabel: ({ record }) => record.id === "private-link" ? "Field team signal" : record.label,
      presentRing: (ring) => ring.kind === "band" ? { label: ring.band.label } : undefined,
    }),
    presentNode: ({ id }) => id === "relay" ? {
      group: { members },
      avatar,
    } : id === "broken" ? { avatar: "data:image/png;base64,AAAA", group: { members: [] } }
      : id === "absent" ? { group: { members: [] } } : undefined,
    onMemberActivate: ({ group, member }) => activated.push([group.id, member.id]),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  window.ringDashboard = { handle: result.value, activated };
}

export function compoundDashboard({ api = window.compoundAPI, size = 41, motion = "off", legacy = false,
  circles = false, compoundCaptions = false, bandedThreads = false, readableLabels = !legacy, centerCaption = "Observatory", hostId } = {}) {
  const root = hostId ? document.getElementById(hostId) : document.querySelector("main");
  const fullname = "Northern Relay \u2014 \u6771\u4eac <Field Station> & \u00c5ngstr\u00f6m Communications";
  const oversizedName = `${(fullname + " ").repeat(24)}Last words`;
  const bands = bandedThreads ? [
    { id: "today", label: "Today" }, { id: "older", label: "Older" }, { id: "groups", label: "Groups only" },
    { id: "unknown", label: "Unknown date" },
  ] : [{ id: "inner", label: "Inner" }, { id: "outer", label: "Outer" }];
  const center = { id: "hub", kind: "station", role: "center", label: "Central Observatory" };
  const peers = Array.from({ length: size - (compoundCaptions ? 5 : 3) }, (_, i) => ({
    id: `station-${i}`, kind: "station", label: i < 2 ? "Kit Mora" : `Station ${i}`,
    role: "peer", bandId: bandedThreads ? i === 0 ? "today" : "older" : bands[i % bands.length].id,
  }));
  const first = { id: "relay-a", kind: "relay", role: "thread", label: fullname };
  const second = { id: "relay-b", kind: "relay", role: "thread", label: "Southern Relay" };
  const extra = compoundCaptions ? [
    { id: "relay-c", kind: "relay", role: "thread", label: "East Relay" },
    { id: "relay-d", kind: "relay", role: "thread", label: "West Relay" },
  ] : [];
  const groups = [first, second, ...extra];
  const nodes = [center, ...peers, ...(bandedThreads ? groups.map((group, index) => ({ ...group, bandId: bands[index].id })) : groups)];
  const edges = nodes.slice(1).map(({ id }) => ({
    id: `link-${id}`, label: `Signal ${id}`, kind: "signal",
    role: id.startsWith("relay-") ? "activity" : "direct", source: center.id, target: id,
  }));
  if (bandedThreads) {
    edges.find(({ target }) => target === first.id).evidenceKeys = ["shared-chat-observation"];
    edges.push({ id: "relay-member", label: "Roster membership", kind: "signal",
      role: "membership", source: first.id, target: peers[0].id, evidenceKeys: ["roster-observation"] });
  }
  const snapshot = { observation: { id: "synthetic", revision: 1 }, bands, nodes, edges };
  const tile = (background, foreground) => {
    const canvas = document.createElement("canvas");
    canvas.width = 68;
    canvas.height = 44;
    const paint = canvas.getContext("2d");
    paint.fillStyle = background;
    paint.fillRect(0, 0, 68, 44);
    paint.fillStyle = foreground;
    paint.fillRect(23, 10, 22, 24);
    return canvas.toDataURL();
  };
  const tiles = [
    tile("#78bfd8", "#245f77"),
    tile("#e8a974", "#8d3c59"),
    tile("#e8e79d", "#3b682f"),
    tile("#d9b9e7", "#613184"),
  ];
  const members = compoundCaptions ? [
    { id: "kit-a", label: "Kit Avery Mora", caption: "Kit Mora", avatar: tiles[0], badge: "A" },
    { id: "kit-b", label: "Kai Arden Moon", caption: "Kai Moon", avatar: tiles[1], badge: "B" },
    { id: "kit-c", label: "Rae Jules Singh", caption: "Rae Singh", avatar: tiles[2],
      badges: [{ label: "Signal operator", icon: tiles[3] }] },
    { id: "operator-d", label: "Lee Neri of the International Observatory", caption: "Lee Neri of the International Observatory", avatar: tiles[3] },
    { id: "operator-e", label: "Jules Adrian Soto", caption: "Jules Soto", avatar: tiles[0] },
  ] : [
    { id: "kit-a", label: "Kit Mora", avatar: tiles[0], badge: "A" },
    { id: "kit-b", label: "Kit Mora", avatar: tiles[1], badge: "B" },
    { id: "kit-c", label: "Kit Singh", avatar: "data:image/png;base64,AAAA", badge: "<C>" },
  ];
  const events = [], activations = [], views = [];
  function mount(host = root, state) {
    const result = api.mountNetwork(host, snapshot, {
      name: host === root ? "Compound dashboard" : "Secondary compound dashboard",
      layout: { nodeRadius: 9, gap: 18 }, showDetails: false, motion: { level: motion },
      readableLabels,
      nodeShape: circles ? "circle" : "role",
      presentNode(node, observation) {
        if (legacy) return undefined;
        if (node.id === first.id) return {
          label: "Northern relay", avatar: tiles[2], avatarFit: "cover",
          group: {
            countText: observation.revision === 1 ? compoundCaptions ? "5 listed / 12 known" : "3 members" : "Roster size unknown",
            ...(compoundCaptions && { showCountCaption: true }),
            relatedNodeIds: [peers[0].id],
            members: observation.revision === 1 ? members
              : observation.revision === 3 ? [members[0]]
              : observation.revision === 4 ? [{ ...members[0], label: oversizedName }, ...members.slice(1),
                { id: "operator-d", label: "Lee Neri" }]
              : [{ ...members[0], label: "Kit Mora-Revised", avatar: tiles[3] }, members[2]],
          },
        };
        if (node.id === second.id) return { group: {
          members: !compoundCaptions && size > 41 ? [...members, { id: "operator-d", label: "Lee Neri" }, { id: "operator-e", label: "Jules Soto" }] : [],
          countText: "Roster size unknown",
          ...(compoundCaptions && { showCountCaption: true }),
        } };
        if (compoundCaptions && extra.some(({ id }) => id === node.id)) return {
          ...(node.id === "relay-c" && { badges: [{ label: "Verified relay", icon: tiles[1] }] }),
          group: {
            members: [], showCountCaption: true,
            countText: node.id === "relay-c" ? "2 linked / 4 unlinked" : "3 listed",
          },
        };
        return node.id === center.id ? { ...(centerCaption && { label: centerCaption }),
          ...(circles && { avatarFit: "cover" }) } : undefined;
      },
      onMemberActivate: ({ group, member, observation }) =>
        activations.push([group.id, member.id, member.label, observation.revision]),
      onSelectionChange: ({ selection, reason }) => events.push([reason, selection?.record.id ?? null]),
      onViewChange: ({ state }) => views.push(state),
      state,
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    return result.value;
  }
  window.compound = { handle: mount(), snapshot, fullname, oversizedName, tiles, events, activations, views, mount };
}

// A 12-member group on the innermost band beside dense neighbors, as in the owner's 797px side panel.
export function focusDashboard({ api = window.GraphitiNetwork, hostId, motion = "off", size = 12, periods,
  dense = false, longBand = dense, crowded = false, anchoredLabels = false,
  focusPreview, stableCamera, countPillContracts = false, bandPills = anchoredLabels,
  personFocusCase = false, personFocusConnectors, priorityGroups = false } = {}) {
  const root = hostId ? document.getElementById(hostId) : document.querySelector("main");
  const bands = [
    { id: "day", label: "Snapshot day" }, { id: "week", label: "1–6 days before" },
    { id: "fortnight", label: "7–13 days before" }, { id: "month", label: "14–29 days before" },
    { id: "unknown", label: "Date unknown" },
  ];
  const first = ["Ana", "Ben", "Cleo", "Dov", "Eli", "Fen", "Gus", "Hana", "Ines", "Jae", "Kofi", "Lin"];
  const sparse = longBand && !dense && !crowded;
  const peers = Array.from({ length: dense ? 330 : sparse ? 5 : 30 }, (_, i) => {
    const j = i % 30;
    return {
      id: `p${i}`, role: "peer", kind: "person", label: i < 30
        ? `${first[i % 12]} ${String.fromCharCode(65 + Math.floor(i / 12))}.` : `Synthetic peer ${i}`,
      bandId: bands[sparse ? i : j < 6 ? 0 : j < 13 ? 1 : j < 20 ? 2 : j < 26 ? 3 : 4].id,
    };
  });
  const groups = [
    { id: "greece", role: "thread", kind: "group", label: "Greece trip", bandId: "day" },
    { id: "book", role: "thread", kind: "group", label: "Book club", bandId: "day" },
    { id: "choir", role: "thread", kind: "group", label: "Choir", bandId: "week" },
    { id: "team", role: "thread", kind: "group", label: "Team", bandId: "fortnight" },
  ];
  if (longBand) bands[4].label = "Undated records from synthetic stations without a recorded observation or reporting interval";
  if (dense) {
    const topics = ["Orchard", "Bridge", "Studio", "Cycling", "Kitchen", "Sketch", "Harbor", "Market", "Trail", "Workshop"];
    groups.push(...Array.from({ length: 50 }, (_, i) => ({
      id: `team-${i}`, role: "thread", kind: "group",
      label: personFocusCase ? `${topics[i % topics.length]} ${1 + Math.floor(i / topics.length)} group` : `Synthetic group ${i}`,
      bandId: bands[i % bands.length].id,
    })));
  }
  const nodes = [{ id: "me", role: "center", kind: "person", label: "Owner" }, ...peers, ...groups];
  const edges = [
    ...peers.map(({ id }) => ({ id: `e-${id}`, role: "direct", kind: "message", source: "me", target: id, label: "Messages" })),
    ...groups.map(({ id }) => ({ id: `e-${id}`, role: "activity", kind: "chat", source: "me", target: id, label: "Chat" })),
  ];
  if (personFocusCase) {
    groups[3].label = "Regional team with a deliberately long group name";
    edges.push({ id: "p0-choir", role: "membership", kind: "chat", source: "p0", target: "choir", label: "Choir member" },
      { id: "p0-p2", role: "direct", kind: "message", source: "p0", target: "p2", label: "Messages" });
  }
  const members = Array.from({ length: size }, (_, i) => {
    const peer = i < 4 && peers[i * 2];
    return peer ? { id: peer.id, label: peer.label } : { id: `m${i}`, label: `Member ${first[i % 12]}` };
  });
  const counts = { greece: `${size} listed`, book: "3 listed", choir: "5 listed", team: "Members unlinked" };
  const selections = [];
  // Optional date-slider periods: each observes every edge, so the slider only adds its inline mark opacity.
  const timeline = periods && Array.from({ length: periods }, (_, i) =>
    ({ date: `2042-06-0${i + 1}`, observedEdgeIds: edges.map(({ id }) => id) }));
  const data = { nodes, edges, bands, observation: { id: "focus" }, periods: timeline };
  const result = api.mountNetwork(root, data, {
    name: "Connections", showDetails: false, layout: { nodeRadius: 9, gap: 18 }, motion: { level: motion, ...(periods && { networkTime: true }) },
    readableLabels: true, memberFan: "focus", ...(focusPreview && { focusPreview }), ...(stableCamera && { stableCamera }),
    ...(anchoredLabels && { nodeLabels: priorityGroups ? "anchored-priority-groups" : "anchored" }),
    ...(personFocusCase && { centerEdges: "focused" }), ...(personFocusConnectors && { personFocusConnectors }),
    ...(bandPills && { bandLabels: "on-ring" }),
    presentRing: (ring) => ring.kind === "band" ? { label: ring.band.label } : undefined,
    presentNode: ({ id, role }) => role === "thread" ? {
      ...(anchoredLabels && id === "greece" && { caption: "Group caption" }),
      ...(anchoredLabels && id === "team" && { caption: counts.team }),
      ...(countPillContracts && id === "choir" && { showLabel: false }),
      group: { members: id === "greece" ? members : personFocusCase ? members.slice(1, 3) : members.slice(0, 2),
        ...(personFocusCase && id === "team" && { relatedNodeIds: ["p0"] }),
        countText: countPillContracts && (id === "book" || id === "choir") ? undefined :
          anchoredLabels && id === "team" ? "Hidden count" : counts[id],
        ...(countPillContracts && id === "book" && { countPill: { text: "3 members", accessibleLabel: "3 listed members" } }),
        ...(countPillContracts && id === "choir" && { countPill: { text: "5", accessibleLabel: "5 listed members" } }),
        showCountCaption: !anchoredLabels || id !== "team" },
    } : anchoredLabels && id === "p0" ? { caption: "Field contact" } : undefined,
    onSelectionChange: ({ selection }) => selections.push(selection?.record.id ?? null),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  window.focusDashboard = { handle: result.value, members, selections, bands, data,
    counts: Object.fromEntries(Object.entries(counts).map(([id, text]) => [text, id])),
    names: Object.fromEntries(nodes.map(({ id, label }) => [label, id])) };
}