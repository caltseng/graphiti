import { states, statesLanes, statesPresentation } from "/demo/ww2-fixtures.mjs";
import { shortLabels } from "./ww2-presentation.mjs";

const year = (value) => String(value).padStart(4, "0");
const time = (value) => Date.parse(value);
const compact = (value) => value.slice(0, 4).replace(/^0+(?=\d)/, "");
const compare = (a, b) => time(a.start) - time(b.start);
const demoLanes = ["Early churches", "Reformation", "Baptist", "Revival movements", "Local churches"];
// Synthetic Church History-shaped data, not a reconstruction of ChurchTree.
const history = [
  [[325, 787], [451, 1054], [1054, 1054]],
  [[1517, "?"], [1521, 1546], [1525, "now"], [1534, "now"], [1580, 1648]],
  [[1606, 1644], [1609, 1671], [1612, 1700], [1638, "now"], [1644, 1790],
    [1707, "now"], [1740, 1801], [1814, 1846], [1907, 1924]],
  [[1727, 1791], [1738, "now"], [1801, 1844], [1830, 1880], [1867, "?"], [1935, "now"]],
  [[1814, 1846], [1843, 1861], [1901, 1940], [1912, "now"], [1935, "now"], [1972, "now"], [2024, "now"]],
];
const subjects = ["Council", "Fellowship", "Community", "Congregation", "Association", "Mission", "Union",
  "Assembly", "Convention"];

const windows = {
  overview: ["1860", "2005", 20],
  decades: ["1905", "1965", 10],
  years: ["1936", "1951", 2],
  months: ["1944-05", "1946-02", 0],
};

const dates = (start, end, spoken = false) => {
  const first = compact(start);
  if (first === compact(end)) return first;
  const last = end === "now" ? (spoken ? "present" : end) :
    end === "?" ? (spoken ? "an unknown end" : end) : compact(end);
  return `${first}${spoken ? " to " : "\u2013"}${last}`;
};

export function renderTrueDateMock(query) {
  const level = query.get("true");
  const vertical = query.has("vertical");
  const regional = query.has("history");
  const phone = innerWidth < 600;
  const [from, to, step] = regional ? ["0300", "2050", 200] : windows[level];
  const lanes = regional ? demoLanes.map((title) => ({ id: title, title })) : statesLanes;
  const records = regional ? history.flatMap((entries, i) => entries.map(([start, end], j) => ({
    lane: demoLanes[i], title: i === 2 ? `Baptist ${subjects[j]}` : subjects[j], start: year(start),
    end: typeof end === "number" ? year(end) : end,
  }))) : states.nodes.map(({ id, label, lane, at }) => ({
    id, lane, title: shortLabels[id] ?? label, start: at.start.value,
    end: at.end.kind === "known" ? at.end.date.value : at.end.kind === "ongoing" ? "now" : "?",
  }));
  const displayed = phone ? lanes.filter(({ id }) => id === "germany") : lanes;
  const start = time(from), end = time(to);
  const length = vertical ? 760 : innerWidth - 200;
  const cross = vertical ? (phone ? 313 : 182) : 73;
  const cardLength = vertical ? 64 : (regional ? 158 : 184);
  const span = (day) => (day - start) * length / (end - start);
  const plot = document.querySelector("#plot");
  document.body.style.padding = phone ? "10px" : "16px";
  document.querySelector("#level").textContent = level;
  document.querySelector("#title").textContent = regional ? "Regional church history" : "States and governments";
  document.querySelector("#zoombar").textContent = `${compact(from)} \u2013 ${compact(to)}   |   ${vertical ? "Vertical" : "Horizontal"}`;
  plot.style.overflow = "hidden";
  plot.style.width = `${vertical ? 52 + displayed.length * cross : 138 + length}px`;
  plot.style.height = `${vertical ? 43 + length : 30 + displayed.length * cross}px`;
  const [x0, y0] = vertical ? [52, 43] : [138, 30];
  const point = (at, across) => vertical ? [x0 + across, y0 + at] : [x0 + at, y0 + across];
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  plot.append(svg);
  const line = (a, b, ink, width = 1) => {
    const node = document.createElementNS(svg.namespaceURI, "line");
    for (const [key, value] of Object.entries({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: ink, "stroke-width": width })) {
      node.setAttribute(key, value);
    }
    svg.append(node);
  };
  const label = (tag, cls, text, x, y, parent = plot) => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    Object.assign(node.style, { position: "absolute", left: `${x}px`, top: `${y}px` });
    parent.append(node);
    return node;
  };
  const ticks = [];
  if (step) {
    for (let y = Math.ceil(Number(from) / step) * step; y < Number(to); y += step) ticks.push(year(y));
  } else {
    for (const value of ["1944-06", "1944-09", "1944-12", "1945-03", "1945-06", "1945-09", "1945-12"]) ticks.push(value);
  }
  for (const tick of ticks) {
    const at = span(time(tick));
    line(point(at, 0), point(at, displayed.length * cross), "var(--hair)");
    label("span", "", compact(tick), ...(vertical ? [0, y0 + at - 8] : [x0 + at + 2, 0]));
  }
  const layer = label("div", "", "", x0, y0);
  Object.assign(layer.style, { width: `${vertical ? displayed.length * cross : length}px`,
    height: `${vertical ? length : displayed.length * cross}px`, overflow: "hidden" });
  let previewShown = false;
  for (const [i, { id, title }] of displayed.entries()) {
    const across = i * cross;
    const members = records.filter((body) => body.lane === id).sort(compare);
    const context = members.filter((body) => time(body.start) < start &&
      (body.end === "now" || time(body.end) > start));
    const heading = label("b", "lane", title, ...(vertical ? [x0 + across + 6, 0] : [0, y0 + across + 5]));
    if (context.length) {
      const active = document.createElement("small");
      active.textContent = context.length === 1 ? context[0].title : `${context.length} continuing`;
      active.title = context.map(({ title }) => title).join(", ");
      Object.assign(active.style, { display: "block", textTransform: "none", letterSpacing: "normal" });
      heading.append(active);
    }
    line(point(0, across), point(length, across), "var(--hair)");
    const groups = [];
    for (const [index, member] of members.entries()) {
      const at = span(time(member.start));
      const rail = vertical ? across + 3 + index * 2 : across + 51 + index * 1.5;
      const stop = member.end === "now" ? length : member.end === "?" ? at : span(time(member.end));
      if (at <= length && stop >= 0) line(point(Math.max(0, at), rail),
        point(Math.min(length, Math.max(at + 3, stop)), rail), "var(--body)", 2);
      const last = groups.at(-1);
      if (last && at < last.at + cardLength + 6) last.members.push(member);
      else groups.push({ at, members: [member] });
    }
    for (const { at, members } of groups) {
      const first = members[0];
      const last = members.some(({ end }) => end === "now") ? "now" :
        members.some(({ end }) => end === "?") ? "?" :
          members.map(({ end }) => end).sort((a, b) => time(b) - time(a))[0];
      const group = members.length > 1;
      const era = !regional && (statesPresentation.curatedGroups.find(g =>
        g.members.length === members.length && members.every(m => g.members.includes(m.id))) ??
        statesPresentation.eras.find(e => e.lane === id && members.every(m =>
          m.start.slice(0, 4) >= e.start.value && m.start.slice(0, 4) <= e.end.value)));
      const name = group ? era?.title ?? `${first.title} and ${members.at(-1).title}` : first.title;
      const text = `${group ? `${members.length} bodies \u00b7 ` : ""}${dates(first.start, last)}`;
      const card = label("button", `card${group ? " group" : ""}`, "", ...(vertical ? [across + 32, at] : [at, across + 6]), layer);
      Object.assign(card.style, { width: `${vertical ? cross - 44 : cardLength}px`, height: `${vertical ? cardLength : 58}px`,
        textAlign: "left", overflow: "hidden", whiteSpace: "normal", lineHeight: "14px",
        boxShadow: group ? "inset 4px 0 var(--tint)" : "none" });
      card.title = `${name} \u00b7 ${text}`;
      card.setAttribute("aria-label", `${name}. ${group ? `${members.length} bodies. ` : ""}${dates(first.start, last, true)}`);
      if (at + cardLength <= 0 || at >= length) card.tabIndex = -1;
      card.append(Object.assign(document.createElement("b"), { textContent: name }),
        Object.assign(document.createElement("small"), { textContent: text }));
      Object.assign(card.firstChild.style, { display: "-webkit-box", webkitLineClamp: "2", webkitBoxOrient: "vertical" });
      Object.assign(card.lastChild.style, { whiteSpace: "nowrap", fontSize: "10px" });
      if (group && at >= 0 && at < length) {
        const preview = () => {
          document.querySelector(".pop")?.remove();
          const sheet = label("section", `pop${phone ? " sheet" : ""}`, "", 0, 0, document.body);
          if (phone) Object.assign(sheet.style, { position: "fixed", top: "auto" });
          else Object.assign(sheet.style, { left: "auto", right: "20px", top: "68px" });
          sheet.append(Object.assign(document.createElement("strong"), { textContent: `${name} \u00b7 ${text}` }));
          const list = document.createElement("ul");
          for (const body of members) {
            const row = document.createElement("li");
            row.textContent = `${body.title} \u00b7 ${dates(body.start, body.end)}`;
            list.append(row);
          }
          sheet.append(list);
          const close = document.createElement("button");
          close.textContent = "Close";
          close.onclick = () => sheet.remove();
          sheet.append(close);
        };
        card.onclick = preview;
        if (!previewShown && query.has("preview")) {
          preview();
          previewShown = true;
        }
      }
    }
  }
  window.ready = true;
}
