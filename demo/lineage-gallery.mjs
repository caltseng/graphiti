import { mountLineage } from "../dist/lineage-browser.js";
import { demoMotion, watchDemoMotion } from "./motion-panel.mjs";
import { lineageOverview, lineageScope } from "./lineage-fixtures.mjs";

const host = document.querySelector("#program-lineage");
const scope = document.querySelector("#lineage-scope");
const detail = document.querySelector("#lineage-detail");
const up = document.querySelector("#lineage-up");
let openedFamily;
const mounted = mountLineage(host, lineageOverview, {
  motion: demoMotion,
  name: "Program lineage",
  onSelect(selection) {
    detail.textContent = selection ? selection.type === "node" ? selection.record.label
      : `${selection.record.label}${selection.record.role === "collapsed-ancestry" ? `: ${selection.record.hiddenHops} hidden relationships, not a direct split` : ""}`
      : "Choose a card or connection to inspect its lineage.";
  },
  onDrill(node) {
    changeScope(lineageScope(node.id));
    openedFamily = node.id;
  },
});
if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
watchDemoMotion(mounted.value);
function changeScope(next) {
  const result = mounted.value.update(next);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  scope.textContent = next.scope;
  up.disabled = next === lineageOverview;
}
up.addEventListener("click", () => {
  changeScope(lineageOverview);
  const cards = [...host.querySelectorAll("[data-lineage-node]")];
  (cards.find((card) => card.dataset.lineageNode === openedFamily) ?? cards[0])?.focus();
});
