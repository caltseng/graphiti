// Serialized into the separately hashed host script of the offline fixture.
export function compoundDashboard({ api = window.compoundAPI, size = 41, motion = "off", legacy = false,
  circles = false, hostId } = {}) {
  const root = hostId ? document.getElementById(hostId) : document.querySelector("main");
  const fullname = "Northern Relay \u2014 \u6771\u4eac <Field Station> & \u00c5ngstr\u00f6m Communications";
  const oversizedName = `${(fullname + " ").repeat(24)}Last words`;
  const bands = [{ id: "inner", label: "Inner" }, { id: "outer", label: "Outer" }];
  const center = { id: "hub", kind: "station", role: "center", label: "Central Observatory" };
  const peers = Array.from({ length: size - 3 }, (_, i) => ({
    id: `station-${i}`, kind: "station", label: i < 2 ? "Kit Mora" : `Station ${i}`,
    role: "peer", bandId: bands[i % bands.length].id,
  }));
  const first = { id: "relay-a", kind: "relay", role: "thread", label: fullname };
  const second = { id: "relay-b", kind: "relay", role: "thread", label: "Southern Relay" };
  const nodes = [center, ...peers, first, second];
  const edges = nodes.slice(1).map(({ id }) => ({
    id: `link-${id}`, label: `Signal ${id}`, kind: "signal",
    role: id.startsWith("relay-") ? "activity" : "direct", source: center.id, target: id,
  }));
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
  const members = [
    { id: "kit-a", label: "Kit Mora", avatar: tiles[0], badge: "A" },
    { id: "kit-b", label: "Kit Mora", avatar: tiles[1], badge: "B" },
    { id: "kit-c", label: "Kit Singh", avatar: "data:image/png;base64,AAAA", badge: "<C>" },
  ];
  const events = [], activations = [], views = [];
  function mount(host = root, state) {
    const result = api.mountNetwork(host, snapshot, {
      name: host === root ? "Compound dashboard" : "Secondary compound dashboard",
      layout: { nodeRadius: 9, gap: 18 }, showDetails: false, motion: { level: motion },
      readableLabels: !legacy,
      nodeShape: circles ? "circle" : "role",
      presentNode(node, observation) {
        if (legacy) return undefined;
        if (node.id === first.id) return {
          label: "Northern relay", avatar: tiles[2], avatarFit: "cover",
          group: {
            countText: observation.revision === 1 ? "3 members" : "Roster size unknown",
            relatedNodeIds: [peers[0].id],
            members: observation.revision === 1 ? members
              : observation.revision === 3 ? [members[0]]
              : observation.revision === 4 ? [{ ...members[0], label: oversizedName }, ...members.slice(1),
                { id: "operator-d", label: "Lee Neri" }]
              : [{ ...members[0], label: "Kit Mora-Revised", avatar: tiles[3] }, members[2]],
          },
        };
        if (node.id === second.id) return { group: {
          members: size > 41 ? [...members, { id: "operator-d", label: "Lee Neri" }, { id: "operator-e", label: "Jules Soto" }] : [],
          countText: "Roster size unknown",
        } };
        return node.id === center.id ? { label: "Observatory", ...(circles && { avatarFit: "cover" }) } : undefined;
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
