// Public era titles and spans from ChurchTree's Church History presentation at 0360327.
// Only the Lutheran merger records and representative junctions are needed to reproduce this layout.
export const churchHistoryEras = {
  Catholic: [[1054, 1054, "The East\u2013West Schism"]],
  Orthodox: [[1054, 1921, "The East\u2013West Schism"], [1922, 1970, "North American jurisdictions"]],
  Lutheran: [[1517, 1846, "Reformation and territorial churches"], [1847, 1959, "American synod formation"],
    [1960, 2001, "Synod mergers and realignment"]],
  Reformed: [[1520, 1627, "Swiss and Genevan Reformation"], [1628, 1956, "Dutch churches in North America"],
    [1957, 1957, "Congregational and Reformed union"]],
  Anglican: [[1534, 1784, "The English Reformation"], [1785, 2009, "North American church organization"]],
  Presbyterian: [[1560, 1682, "Scottish Reformation and kirk polity"], [1683, 1788, "Colonial migration and early presbyteries"],
    [1789, 1935, "American assemblies and sectional division"], [1936, 1983, "Confessional departures and reunions"]],
  Baptist: [[1606, 1813, "English Separatist beginnings"], [1814, 1894, "American mission conventions"],
    [1895, 1994, "National conventions and new fellowships"]],
  "Schwarzenau Brethren": [[1723, 1723, "Schwarzenau roots and Pennsylvania settlement"]],
  Methodist: [[1738, 1815, "Wesleyan revival and American organization"], [1816, 1938, "Separate churches and church governance"],
    [1939, 1968, "Reunions and United Methodism"]],
  Revivalist: [[1790, 1790, "Early American revival and camp meetings"]],
  Restorationist: [[1804, 1905, "Stone\u2013Campbell beginnings and union"],
    [1906, 1926, "Distinct Stone\u2013Campbell fellowships"]],
  Adventist: [[1831, 1863, "Millerism and Adventist beginnings"]],
  Holiness: [[1850, 1967, "Revival, reform and new churches"], [1968, 1974, "Wesleyan union and Alliance reorganization"]],
  Evangelical: [[1885, 1950, "Scandinavian immigrant church networks"]],
  Pentecostal: [[1886, 1913, "Holiness revivals and Azusa Street"], [1914, 1973, "Assemblies and Apostolic organization"],
    [1974, 1983, "New charismatic networks"]],
  "Oriental Orthodox": [[1898, 1968, "Diaspora parish foundations"]],
};

export function mountChurchHistory(page, orientation, restyle = false) {
  return page.evaluate(async ({ orientation, spans, restyle }) => {
      const { createTimeline } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const date = year => ({ value: String(year) });
      const interval = (start, end) => ({ kind: "interval", start: date(start),
        end: end ? { kind: "known", date: date(end) } : { kind: "ongoing" } });
      const lanes = Object.keys(spans);
      const nodes = lanes.map(lane => ({ id: lane, lane, name: lane, placement: interval(spans[lane][0][0]) }));
      nodes.push(
        { id: "reformation", lane: "Lutheran", name: "Lutheran Reformation", placement: interval(1517) },
        { id: "alc", lane: "Lutheran", name: "American Lutheran Church", placement: interval(1960, 1988) },
        { id: "lca", lane: "Lutheran", name: "Lutheran Church in America", placement: interval(1962, 1988) },
        { id: "aelc", lane: "Lutheran", name: "Association of Evangelical Lutheran Churches", placement: interval(1976, 1988) },
        { id: "elca", lane: "Lutheran", name: "Evangelical Lutheran Church in America", placement: interval(1988) },
        { id: "register", lane: "Lutheran", name: "Recent events", placement: interval(2025, 2025) },
      );
      const edge = (source, target, year, kind = "split") => ({
        id: `${source}-${target}`, source, target, kind, placement: { kind: "point", date: date(year) },
      });
      const landmarks = [edge("Catholic", "Orthodox", 1054), edge("Catholic", "reformation", 1517),
        edge("Catholic", "Anglican", 1534), edge("Catholic", "Presbyterian", 1560),
        edge("Anglican", "Methodist", 1738), edge("Methodist", "Holiness", 1850), edge("Holiness", "Pentecostal", 1900)];
      const edges = [...landmarks, edge("reformation", "alc", 1960), edge("reformation", "lca", 1962),
        ...["alc", "lca", "aelc"].map(id => edge(id, "elca", 1988, "merge"))];
      const eras = Object.entries(spans).flatMap(([lane, rows]) => rows.map(([start, end, title]) =>
        ({ lane, title, start: date(start), end: date(end) })));
      const timeline = createTimeline({ nodes: nodes.map(node => ({ ...node, kind: "church" })), edges }, {
        lanes: { order: lanes, of: node => node.lane },
        placementOf: node => node.placement, edgePlacementOf: edge => edge.placement,
        isStructural: () => true,
      });
      if (!timeline.ok) throw new Error(JSON.stringify(timeline.diagnostics));
      const host = document.createElement("div");
      host.id = "church-history-probe";
      host.style.setProperty("--gt-height", restyle ? "calc(100dvh - 164px)" : "calc(100dvh - 120px)");
      document.querySelector("main").prepend(host);
      mountTimeline(host, timeline.value, {
        maxPlotHeight: 650, nodeLabel: node => node.name, inspector: false,
        namedLineage: { defaultOrientation: orientation, eraNames: "full" },
        presentationData: { eras, headlineRelationships: landmarks.map(({ id }) => ({ edgeId: id, name: id })),
          relationshipPhrase: ({ kind }) => kind === "merge" ? "merged into" : "gave rise to" },
      });
      if (!restyle) return;
      // Like a host that finishes styling its toolbar after mounting, in the same task.
      const viewport = host.querySelector(".gt-viewport");
      const stale = viewport.clientHeight;
      host.style.setProperty("--gt-height", "calc(100dvh - 120px)");
      await Promise.resolve();
      return { stale, client: viewport.clientHeight, extent: viewport.scrollHeight };
  }, { orientation, spans: churchHistoryEras, restyle });
}

export async function scrollToTrack(plot, name) {
  await plot.evaluate(async (el, name) => {
    const vertical = el.dataset.orientation === "vertical";
    const axis = vertical ? "scrollLeft" : "scrollTop", size = vertical ? el.clientWidth : el.clientHeight;
    const limit = (vertical ? el.scrollWidth : el.scrollHeight) - size;
    for (let offset = 0; ; offset = Math.min(limit, offset + size / 2)) {
      el[axis] = offset;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const viewport = el.getBoundingClientRect();
      const from = vertical ? viewport.left + el.clientLeft : viewport.top + el.clientTop;
      if ([...el.querySelectorAll("[data-gt-track]")].some(header => {
        const bounds = header.getBoundingClientRect();
        return header.getAttribute("aria-label") === name &&
          (vertical ? bounds.right : bounds.bottom) > from &&
          (vertical ? bounds.left : bounds.top) < from + size;
      })) return;
      if (offset >= limit) throw new Error(`Track ${name} was not visible`);
    }
  }, name);
}
