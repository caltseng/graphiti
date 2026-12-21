import { activeIn, el, svgEl } from "./dom.js";
import { layoutMemberRings, memberRingCap } from "./network-member-rings.js";
import { isNetworkAvatar, networkBadgeNames, networkIconBadgeChips, networkIconBadges, networkInitials, networkNodeCaption, placeNetworkIconBadges,
  type NetworkMemberPresentation, type NetworkNodePresentation } from "./network-presentation.js";
import type { NetworkNode, NetworkPoint } from "./network.js";

type RecordMark<N> = NetworkPoint & { node: N; mark: SVGElement; style?: NetworkNodePresentation; accessibleLabel?: string };
type Camera = NetworkPoint & { scale: number; width: number; height: number; radius: number };
type Box = { left: number; right: number; top: number; bottom: number };
type Caption = { label: HTMLElement; width: number; height: number; leader: SVGLineElement | undefined };
type BandCaption = Caption & { radius: number; overflow: HTMLLIElement | undefined; clipped?: boolean };
type RecordCaption = Caption & { id: string; overflow: HTMLLIElement; connector: SVGLineElement; priority: boolean };
type LabelOptions = {
  packed: boolean;
  bandOverflow: HTMLUListElement | undefined;
  overflowLeaders: SVGSVGElement | undefined;
  onRing: boolean;
  anchored: boolean;
  priorityGroups: boolean;
  directCenter: ((id: string) => string | undefined) | undefined;
};
type CaptionPlacement = "primary" | "nearby" | "compound" | "anchored";
type EdgeMark = { source: string; target: string; mark: SVGElement };
const hasCaption = (text: unknown): text is string => typeof text === "string" && Boolean(text.trim());
const isGroup = ({ node, style }: RecordMark<NetworkNode>) => node.role === "thread" || Boolean(style?.group);
function captionWidths(preferredWidth: number, width: number) {
  const wide = Math.min(preferredWidth, width - 12);
  return wide > 48 ? [wide, Math.max(48, Math.ceil(wide * 0.65))] : [wide];
}
const roles = { center: 0, thread: 1, peer: 2 };
const pageSize = 3;
const halfTarget = 22;
const cellSize = 48;
const previewIntentMs = 200;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const around = ({ x, y }: NetworkPoint, r: number): Box => ({ left: x - r, right: x + r, top: y - r, bottom: y + r });
const contains = (box: Box, { x, y }: NetworkPoint) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
const intersects = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function screenMatrix(svg: SVGSVGElement | null) {
  const matrix = svg?.getScreenCTM();
  return matrix && matrix.a * matrix.d - matrix.b * matrix.c ? matrix : undefined;
}

function findCaptionPosition(point: NetworkPoint, radius: number, width: number, height: number,
  labelWidth: number, labelHeight: number, placement: CaptionPlacement,
  accept: (x: number, y: number, side?: number) => boolean, outward?: NetworkPoint) {
  const half = labelWidth / 2;
  const center = clamp(point.x, half + 5, width - half - 5);
  const middle = point.y - labelHeight / 2;
  const below = point.y + radius + 3, above = point.y - radius - labelHeight - 3;
  const right = point.x + radius + 6 + half, left = point.x - radius - 6 - half;
  if (placement !== "nearby" && !outward &&
    (accept(center, below) || accept(center, above) || accept(right, middle) || accept(left, middle) ||
      accept(right, below) || accept(left, below) || accept(right, above) || accept(left, above))) {
    return true;
  }
  if (outward) {
    // Ring members name themselves on the outer side so a name never reads as its inner neighbor's.
    const d = Math.SQRT1_2, k = (radius + 3) * d;
    const rightIn = point.x + k + half, leftIn = point.x - k - half, belowIn = point.y + k, aboveIn = point.y - k - labelHeight;
    const slots = [[center, below, 0, 1], [center, above, 0, -1], [right, middle, 1, 0], [left, middle, -1, 0],
      [rightIn, belowIn, d, d], [leftIn, belowIn, -d, d], [rightIn, aboveIn, d, -d], [leftIn, aboveIn, -d, -d]] as const;
    const facing = ([, , x, y]: typeof slots[number]) => x * outward.x + y * outward.y;
    return slots.filter((slot) => facing(slot) > -0.2).sort((a, b) => facing(b) - facing(a)).some(([x, y]) => accept(x, y));
  }
  if (placement === "primary" || placement === "anchored") return false;
  for (let gap = 8; gap <= 88; gap += 8) {
    for (let offset = -gap; offset <= gap; offset += 8) {
      const x = clamp(point.x + offset, half + 5, width - half - 5);
      if (accept(x, below + gap, 0) || accept(x, above - gap, 1)) return true;
      const y = clamp(middle + offset, 3, height - labelHeight - 3);
      if (accept(right + gap, y, 2) || accept(left - gap, y, 3)) return true;
    }
  }
  return false;
}

function fanPoints(anchor: NetworkPoint, count: number, width: number, height: number, r: number,
  occupied: readonly NetworkPoint[]) {
  const orbit = Math.max(66, r + halfTarget + 12);
  const inset = halfTarget + 7;
  let best: NetworkPoint[] = [];
  let bestCost = Infinity;
  for (let direction = 0; direction < 8; direction++) {
    const start = (direction - 2) * Math.PI / 4;
    const points: NetworkPoint[] = [];
    let cost = 0;
    for (let i = 0; i < count; i++) {
      const angle = start + (i - (count - 1) / 2) * Math.PI / 3.4;
      const x = anchor.x + orbit * Math.cos(angle);
      const y = anchor.y + orbit * Math.sin(angle);
      const point = { x: clamp(x, inset, width - inset), y: clamp(y, inset, height - inset) };
      cost += Math.hypot(point.x - x, point.y - y);
      for (const other of points) if (intersects(around(point, halfTarget + 1), around(other, halfTarget + 1))) cost += 1000;
      for (const other of occupied) {
        if (contains(around(point, halfTarget + 6), other)) cost += other === anchor ? 1000 : 16;
      }
      points.push(point);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = points;
    }
  }
  return best;
}

export function networkCompound<N extends NetworkNode>(surface: HTMLElement, signal: AbortSignal, readableLabels: boolean,
  commit: (id: string) => void, activate: ((group: N, member: NetworkMemberPresentation) => void) | undefined,
  mapLabel: SVGTextElement, ringFan: boolean, offsetLayer: SVGGElement, paintBandLabels: boolean,
  focusView: boolean, glide: () => boolean,
  { packed, bandOverflow, overflowLeaders, onRing, anchored, priorityGroups, directCenter }: LabelOptions,
  onNodeFocus: ((id: string | undefined) => void) | undefined, stationary: boolean) {
  const doc = surface.ownerDocument;
  const win = doc.defaultView!;
  const root = el(doc, "div", "gn-overlay");
  const labels = el(doc, "div", "gn-captions");
  if (!packed) labels.setAttribute("aria-hidden", "true");
  // Names reach assistive technology through the node picker and member buttons.
  const badgeLayer = el(doc, "div", "gn-node-badges");
  badgeLayer.setAttribute("aria-hidden", "true");
  const leaders = svgEl(doc, "svg", { class: "gn-caption-leaders", "aria-hidden": "true" });
  const personLines = directCenter ? svgEl(doc, "svg", { class: "gn-person-focus-lines", "aria-hidden": "true" }) : undefined;
  const groupRail = priorityGroups ? el(doc, "ul", "gn-priority-group-rail") : undefined;
  if (groupRail) {
    groupRail.hidden = true;
    groupRail.setAttribute("aria-label", "Group names");
    surface.after(groupRail);
  }
  const compoundLabels = el(doc, "div", "gn-captions");
  compoundLabels.setAttribute("aria-hidden", "true");
  const gateway = el(doc, "button", "gn-group-focus");
  gateway.type = "button";
  const fan = el(doc, "div", ringFan ? "gn-member-fan gn-ring-fan" : "gn-member-fan");
  const ringLayer = svgEl(doc, "svg", { "aria-hidden": "true" });
  fan.setAttribute("role", "group");
  const preview = el(doc, "div", "gn-preview");
  const name = el(doc, "strong");
  const count = el(doc, "span", "gn-group-count");
  preview.setAttribute("role", "region");
  preview.setAttribute("aria-label", "Full name");
  preview.setAttribute("aria-hidden", "true");
  preview.append(name, count);
  // Tab reaches an overflowing group preview; Shift+Tab from a member reaches its preview.
  root.append(badgeLayer, leaders, labels, compoundLabels, gateway, preview, fan);
  if (personLines) root.prepend(personLines);
  root.hidden = gateway.hidden = fan.hidden = preview.hidden = true;
  surface.append(root);

  let measure: CanvasRenderingContext2D | null | undefined;
  let records = new Map<string, RecordMark<N>>();
  let nodeBadges: { id: string; chips: HTMLElement }[] = [];
  let countPills: { id: string; pill: HTMLElement; size?: { width: number; height: number }; rim: number }[] = [];
  let displayGlide = 0;
  let edgeText: SVGElement[] = [];
  let badgeBoxes: Box[] = [];
  let captions: (Caption & { id: string })[] = [];
  let bandCaptions: BandCaption[] = [];
  let recordCaptions: RecordCaption[] = [];
  let priorityCaptions: RecordCaption[] = [];
  let keyPointer: string | undefined;
  let emphasizedConnector: SVGLineElement | undefined;
  let fallbackCaptions: typeof captions = [];
  let countCaptions: (Caption & { id: string })[] = [];
  let memberCaptions: (Caption | undefined)[] = [];
  let groupCaption: Caption | undefined;
  let scalarText: SVGElement[] = [];
  const wrappedHeights = new WeakMap<HTMLElement, Map<number, number>>();
  const compactHeights = new WeakMap<HTMLElement, Map<number, number>>();
  let compoundCaptions = false;
  let groups: string[] = [];
  let projected = new Map<string, NetworkPoint>();
  let visible = new Map<string, NetworkPoint>();
  let camera: Camera | undefined;
  let chosen: string | undefined;
  let hovering: string | undefined;
  let hoverOrigin: (NetworkPoint & { id: string }) | undefined;
  let focusing: string | undefined;
  let navigation: string | undefined;
  let pointedMember: string | undefined;
  let pointedPeer: string | undefined;
  let focusedMember: string | undefined;
  let reportedFocus: string | undefined;
  let suppressed: string | undefined;
  let selectionDismissed = false;
  let bridge: Box | undefined;
  let previewFor: string | undefined;
  let previewMember: string | undefined;
  let previewSize: { width: number; height: number; panelHeight: number } | undefined;
  let paintedGroup: string | undefined;
  let markedContext: SVGElement[] = [];
  let roster: readonly NetworkMemberPresentation[] = [];
  let memberButtons: HTMLButtonElement[] = [];
  let overflowCount: HTMLElement | undefined;
  let pager: HTMLButtonElement | undefined;
  let rosterIndex = 0;
  let replacingMembers = false;
  let display = { x: 0, y: 0, scale: 1 };
  let ringGeometry: ReturnType<typeof layoutMemberRings> | undefined;
  let ringKey = "";
  let hubKey = "";
  let hubInsets: { insetX: number; insetY: number } | undefined;
  let edgeMarks: readonly EdgeMark[] = [];
  const personGroups = new Map<string, Set<string>>();
  let focusedPerson: string | undefined;
  let suppressedEdges: SVGElement[] = [];
  let focusMarks: Element[] = [];
  let kept = new Set<string>();
  // A stationary preview opens a hovered roster only after the pointer rests on its group.
  let intended: string | undefined;
  let intentTimer: number | undefined;
  function cancelIntent() {
    if (intentTimer !== undefined) win.clearTimeout(intentTimer);
    intentTimer = intended = undefined;
  }
  signal.addEventListener("abort", cancelIntent);
  const rosterSize = () => ringFan ? Math.min(roster.length, memberRingCap) : roster.length;
  const firstMember = () => ringFan ? 0 : Math.floor(rosterIndex / pageSize) * pageSize;

  function position(element: HTMLElement, { x, y }: NetworkPoint) {
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
  }
  function emphasizeConnector() {
    const active = keyPointer ?? hovering ?? chosen;
    const entry = active === undefined ? undefined : records.get(active);
    const id = personLines && entry?.node.role === "peer" && !isGroup(entry) ? undefined : active;
    if (emphasizedConnector?.dataset.networkLabelFor === id) return;
    emphasizedConnector?.classList.remove("gn-leader-emphasized");
    emphasizedConnector = recordCaptions.find((caption) => caption.id === id)?.connector;
    emphasizedConnector?.classList.add("gn-leader-emphasized");
  }
  if (overflowLeaders && bandOverflow) {
    bandOverflow.addEventListener("pointerover", (event) => {
      keyPointer = event.target instanceof win.Element
        ? event.target.closest<HTMLElement>(".gn-record-overflow")?.dataset.networkLabelNode : undefined;
      emphasizeConnector();
    }, { signal });
    bandOverflow.addEventListener("pointerleave", () => {
      keyPointer = undefined;
      emphasizeConnector();
    }, { signal });
  }
  function textWidth(text: string) {
    if (measure === undefined) {
      measure = doc.createElement("canvas").getContext("2d");
      if (measure) measure.font = "650 12px system-ui, sans-serif";
    }
    return Math.ceil((measure?.measureText(text).width ?? text.length * 8) + 3);
  }
  function makeCaption(text: string, kind?: "member" | "count" | "nearby-node"): Caption {
    const label = el(doc, "span", kind === "member" || kind === "count" ? `gn-caption gn-caption-${kind}` : "gn-caption");
    label.append(el(doc, "span", "", text));
    const measured = textWidth(text);
    const width = Math.min(kind === "member" ? 104 : kind === "count" ? 164 : 142, measured);
    label.style.width = `${width}px`;
    label.hidden = true;
    const leader = kind ? svgEl(doc, "line", { visibility: "hidden", ...(kind === "member" && { class: "gn-leader-member" }) }) : undefined;
    return { label, width, height: measured > width ? 30 : 15, leader };
  }
  function measureWrappedCaptions(width: number, entries: readonly Caption[], cache = wrappedHeights) {
    // Batch writes and reads once per new caption/width, not once per caption per camera step.
    for (const variant of [0, 1]) {
      const pending: { label: HTMLElement; width: number; heights: Map<number, number> }[] = [];
      for (const { label, width: preferredWidth } of entries) {
        if (width < Math.min(preferredWidth, 48) + 12) continue;
        const candidate = captionWidths(preferredWidth, width)[variant];
        if (candidate === undefined) continue;
        const heights = cache.get(label) ?? new Map<number, number>();
        if (heights.has(candidate)) continue;
        cache.set(label, heights);
        label.style.width = `${candidate}px`;
        label.hidden = false;
        pending.push({ label, width: candidate, heights });
      }
      for (const { label, width, heights } of pending) heights.set(width, label.offsetHeight);
    }
  }
  function mapElementBounds(): (element: Element, padding?: number) => Box {
    const inverse = anchored || onRing ? screenMatrix(mapLabel.ownerSVGElement)?.inverse() : undefined;
    if (inverse) return (element, padding = 0) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      const center = new win.DOMPoint(x + width / 2, y + height / 2).matrixTransform(inverse);
      const w = width / 2 + padding, h = height / 2 + padding;
      const halfWidth = Math.abs(inverse.a) * w + Math.abs(inverse.c) * h;
      const halfHeight = Math.abs(inverse.b) * w + Math.abs(inverse.d) * h;
      return { left: center.x - halfWidth, right: center.x + halfWidth, top: center.y - halfHeight, bottom: center.y + halfHeight };
    };
    const origin = surface.getBoundingClientRect();
    const x = origin.left + surface.clientLeft, y = origin.top + surface.clientTop;
    return (element, padding = 0) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left: left - x - padding, right: right - x + padding,
        top: top - y - padding, bottom: bottom - y + padding };
    };
  }
  function paintCaptions(radius: number, fanPositions: readonly NetworkPoint[] = []) {
    if (!camera || (!captions.length && !recordCaptions.length && !compoundCaptions && !bandCaptions.length)) return;
    const { width, height } = camera;
    const columns = Math.floor(width / cellSize) + 1;
    let cells: (Box[] | undefined)[] = [];
    const priorityBoxes: Box[] = [];
    function indexBox(box: Box) {
      const first = Math.floor(box.left / cellSize), last = Math.floor(box.right / cellSize);
      for (let row = Math.floor(box.top / cellSize); row <= Math.floor(box.bottom / cellSize); row++) {
        for (let cell = row * columns + first, end = row * columns + last; cell <= end; cell++) {
          (cells[cell] ??= []).push(box);
        }
      }
    }
    function reserve(box: Box, background = false) {
      indexBox(box);
      if (groupRail && !background) priorityBoxes.push(box);
    }
    const overlaps = (box: Box, left: number, right: number, top: number, bottom: number) =>
      left < box.right && right > box.left && top < box.bottom && bottom > box.top;
    function obstruction(left: number, right: number, top: number, bottom: number) {
      const first = Math.floor(left / cellSize), last = Math.floor(right / cellSize), lastRow = Math.floor(bottom / cellSize);
      for (let row = Math.floor(top / cellSize); row <= lastRow; row++) {
        for (let cell = row * columns + first, end = row * columns + last; cell <= end; cell++) {
          const boxes = cells[cell];
          if (!boxes) continue;
          for (const box of boxes) {
            if (overlaps(box, left, right, top, bottom)) return box;
          }
        }
      }
    }
    const reserveVisible = ({ left, right, top, bottom }: Box, background = false) => {
      if (right >= 0 && bottom >= 0 && left <= width && top <= height) {
        reserve({ left: Math.max(0, left), right: Math.min(width, right),
          top: Math.max(0, top), bottom: Math.min(height, bottom) }, background);
      }
    };
    for (const box of badgeBoxes) reserveVisible(box);
    const reserveNodes = (keep: boolean) => {
      for (const [id, point] of projected) {
        if (focusView && keep !== kept.has(id)) continue;
        const entry = groupRail ? records.get(id) : undefined;
        const background = entry?.node.role === "peer" && !isGroup(entry) && !kept.has(id) &&
          id !== focusedPerson && id !== chosen && id !== hovering && id !== focusing;
        reserveVisible(around(point, radius + 2), background);
      }
    };
    // While focused, member names may cover faded marks; everything else still avoids every mark.
    reserveNodes(true);
    function reserveDetails() {
      const focusedNavigator = groupRail && !gateway.hidden && activeIn(surface) === gateway;
      if (!focusedNavigator && preview.hidden && !mapLabel.textContent && !scalarText.length && !edgeText.length && !fanPositions.length) return;
      for (const point of fanPositions) reserveVisible(around(point, halfTarget + 2));
      const bounds = mapElementBounds();
      const reserveElement = (element: Element) => reserveVisible(bounds(element));
      if (focusedNavigator) {
        const { outlineStyle, outlineWidth, outlineOffset } = win.getComputedStyle(gateway);
        const padding = outlineStyle === "none" ? 0 : Math.max(0, parseFloat(outlineWidth) + parseFloat(outlineOffset));
        reserveVisible(bounds(gateway, padding));
      }
      if (!preview.hidden) reserveElement(preview);
      if (overflowCount && !fan.hidden) reserveElement(overflowCount);
      if (mapLabel.textContent && mapLabel.style.visibility !== "hidden") reserveElement(mapLabel);
      for (const text of scalarText) reserveElement(text);
      for (const text of edgeText) reserveElement(text);
      for (const button of memberButtons) {
        for (const accessory of button.querySelectorAll(":scope > :not(.gn-member-face, .gn-member-name), .gn-icon-badges > *")) {
          reserveElement(accessory);
        }
      }
    }
    const compactWidths = ringFan ? fanPositions.map((point, i) => {
      let width = 40;
      for (let j = 0; j < fanPositions.length; j++) {
        const other = fanPositions[j]!;
        if (i !== j && Math.abs(point.y - other.y) < 16) width = Math.min(width, Math.abs(point.x - other.x) - 1);
        // In focus view a name under a portrait must also clear a lower neighbour's portrait.
        const face = fanPositions.length > 16 ? 24 : 28, drop = other.y - point.y;
        if (focusView && i !== j && drop > 1 && drop < 16 + face) width = Math.min(width, 2 * Math.abs(point.x - other.x) - face - 1);
      }
      return Math.max(1, width);
    }) : [];
    const externalCaptions = memberCaptions.map((caption, i) =>
      (!ringFan || (caption && caption.width > (compactWidths[i] ?? 0))) ? caption : undefined);
    if (compoundCaptions || bandCaptions.length || recordCaptions.length) {
      reserveDetails();
      for (const { label } of priorityCaptions) label.classList.remove("gn-caption-group-compact");
      measureWrappedCaptions(width, [
        groupCaption,
        ...countCaptions.filter(({ id }) => visible.has(id)),
        ...externalCaptions.filter((caption, i) => caption && fanPositions[i] !== undefined),
        ...recordCaptions.filter(({ id }) => visible.has(id)),
      ].filter((caption) => caption !== undefined));
    }
    function ownsBox(owner: NetworkPoint, left: number, right: number, top: number, bottom: number) {
      // The squared-distance difference is linear; its worst corner decides ownership for the entire block.
      for (const point of projected.values()) {
        if (point === owner) continue;
        const x = point.x >= owner.x ? right : left;
        const y = point.y >= owner.y ? bottom : top;
        if ((point.x - x) ** 2 + (point.y - y) ** 2 <= (owner.x - x) ** 2 + (owner.y - y) ** 2) return false;
      }
      return true;
    }
    function place({ label, width: preferredWidth, height: estimatedHeight, leader }: Caption,
      point: NetworkPoint | undefined, r: number, placement: CaptionPlacement = "compound", outward?: NetworkPoint,
      requireOwner = false, scan = false) {
      const compound = placement === "compound" || placement === "anchored";
      if (placement !== "nearby") leader?.setAttribute("visibility", "hidden");
      if (!point || width < (compound ? Math.min(preferredWidth, 48) : preferredWidth) + 12) {
        label.hidden = true;
        return;
      }
      const fit = (labelWidth: number) => {
        const labelHeight = compound ? (scan ? compactHeights : wrappedHeights).get(label)?.get(labelWidth) : estimatedHeight;
        if (labelHeight === undefined) return false;
        const half = labelWidth / 2;
        // Nearby candidates interleave four sweeps; consecutive slots on a side often hit the same box.
        const blockers: (Box | undefined)[] = [];
        const accept = (x: number, y: number, side?: number) => {
          const left = x - half - 3, right = x + half + 3, top = y - 1, bottom = y + labelHeight + 1;
          if (left < 2 || right > width - 2 || top < 2 || bottom > height - 2) return false;
          const last = side === undefined ? undefined : blockers[side];
          if (last && overlaps(last, left, right, top, bottom)) return false;
          const blocked = obstruction(left, right, top, bottom);
          if (blocked) {
            if (side !== undefined) blockers[side] = blocked;
            return false;
          }
          if (requireOwner && !ownsBox(point, x - half, x + half, y, y + labelHeight)) return false;
          position(label, { x, y });
          reserve({ left, right, top, bottom });
          if (compound) label.style.width = `${labelWidth}px`;
          if (leader && (placement === "nearby" || placement === "compound")) {
            const endX = clamp(point.x, x - half, x + half);
            const endY = clamp(point.y, y, y + labelHeight);
            const dx = endX - point.x, dy = endY - point.y;
            const fraction = r / Math.hypot(dx, dy);
            leader.setAttribute("x1", String(point.x + dx * fraction));
            leader.setAttribute("y1", String(point.y + dy * fraction));
            leader.setAttribute("x2", String(endX));
            leader.setAttribute("y2", String(endY));
            leader.removeAttribute("visibility");
          }
          return true;
        };
        if (findCaptionPosition(point, r, width, height, labelWidth, labelHeight, placement, accept, outward)) return true;
        if (!scan) return false;
        // For a shortened group name, try the nearest free slot beyond the local leader search.
        let best: NetworkPoint | undefined, bestDistance = Infinity;
        for (let y = 3; y <= height - labelHeight - 3; y += 6) {
          for (let x = half + 5; x <= width - half - 5; x += 6) {
            const distance = (x - point.x) ** 2 + (y + labelHeight / 2 - point.y) ** 2;
            if (distance < bestDistance && !obstruction(x - half - 3, x + half + 3, y - 1, y + labelHeight + 1)) {
              best = { x, y };
              bestDistance = distance;
            }
          }
        }
        return Boolean(best && accept(best.x, best.y));
      };
      label.hidden = !(compound ? captionWidths(preferredWidth, width).some(fit) : fit(preferredWidth));
    }
    if (groupCaption && paintedGroup) place(groupCaption, visible.get(paintedGroup), radius, focusView ? "anchored" : "compound");
    const hub = focusView && paintedGroup ? visible.get(paintedGroup) : undefined;
    memberCaptions.forEach((caption, i) => {
      const point = externalCaptions[i] ? fanPositions[i] : undefined;
      if (!caption) return;
      if (!hub || !point) return place(caption, point, halfTarget);
      const length = Math.hypot(point.x - hub.x, point.y - hub.y) || 1;
      place(caption, point, halfTarget, "anchored", { x: (point.x - hub.x) / length, y: (point.y - hub.y) / length });
    });
    if (ringFan) memberButtons.forEach((item, i) => {
      const name = item.querySelector<HTMLElement>(".gn-member-name")!;
      name.hidden = compactWidths[i] === undefined || memberCaptions[i]?.label.hidden === false;
      if (!name.hidden) name.style.width = `${Math.min(compactWidths[i]!, memberCaptions[i]?.width ?? 40)}px`;
    });
    if (focusView) reserveNodes(false);
    if ((anchored || onRing) && fanPositions.length) reserveMemberNames();
    if (groupRail) {
      const displaced: RecordCaption[] = [];
      for (const caption of priorityCaptions) {
        place(caption, visible.get(caption.id), radius, "anchored", undefined, true);
        if (caption.label.hidden && visible.has(caption.id)) displaced.push(caption);
      }
      const compact = displaced.flatMap((caption) => {
        place(caption, visible.get(caption.id), radius);
        if (!caption.label.hidden) return [];
        caption.label.classList.add("gn-caption-group-compact");
        return [{ ...caption, width: Math.min(width < 360 ? 64 : 80, caption.width) }];
      });
      measureWrappedCaptions(width, compact, compactHeights);
      const placeCompact = (caption: RecordCaption) =>
        place(caption, visible.get(caption.id), radius, "compound", undefined, false, true);
      for (const caption of compact) placeCompact(caption);
      const remaining = compact.filter(({ label }) => label.hidden);
      if (remaining.length) {
        // Only passive peer dots yield space; never cover another group, badge, active mark, or roster control.
        const full = cells;
        cells = [];
        for (const box of priorityBoxes) indexBox(box);
        const first = priorityBoxes.length;
        for (const caption of remaining) placeCompact(caption);
        cells = full;
        for (const box of priorityBoxes.slice(first)) indexBox(box);
      }
      for (const caption of priorityCaptions) {
        caption.overflow.hidden = !visible.has(caption.id) || !caption.label.hidden;
        caption.label.classList.toggle("gn-caption-group", paintedGroup === caption.id);
      }
      groupRail.hidden = !priorityCaptions.some(({ overflow }) => !overflow.hidden);
    }
    if (onRing) placeRingPills();
    else if (!focusView) placeBands();
    for (const caption of countCaptions) place(caption, visible.get(caption.id), radius, focusView ? "anchored" : "compound");
    for (const caption of captions) {
      place(caption, groupCaption && caption.id === paintedGroup ? undefined : visible.get(caption.id), radius, "primary");
    }
    if (focusView && !onRing) {
      placeGutter();
    } else if (!focusView) {
      // Keep all existing primary placements before looking for space for displaced group titles.
      const displaced = fallbackCaptions.filter(({ id, label }) =>
        label.hidden && visible.has(id) && !(groupCaption && id === paintedGroup));
      if (displaced.length && !compoundCaptions) reserveDetails();
      for (const caption of displaced) place(caption, visible.get(caption.id), radius, "nearby");
    }
    for (const caption of recordCaptions) {
      if (caption.priority) continue;
      const point = visible.get(caption.id);
      caption.label.classList.toggle("gn-caption-group", paintedGroup === caption.id);
      place(caption, point, radius, "anchored", undefined, true);
      caption.overflow.hidden = !point || !caption.label.hidden;
      if (caption.overflow.hidden) caption.connector.setAttribute("visibility", "hidden");
    }
    const displacedRecords = recordCaptions.filter(({ overflow, priority }) => !priority && !overflow.hidden);
    if (bandOverflow) bandOverflow.hidden =
      !bandCaptions.some(({ overflow }) => overflow && !overflow.hidden) &&
      !displacedRecords.length;
    if (overflowLeaders && displacedRecords.length) {
      // Projected nodes are in map units; key entries are measured in the viewport.
      const mapToScreen = screenMatrix(mapLabel.ownerSVGElement);
      const leadersToScreen = screenMatrix(overflowLeaders);
      if (!mapToScreen || !leadersToScreen) {
        for (const { connector } of displacedRecords) connector.setAttribute("visibility", "hidden");
        return;
      }
      const screenToMap = mapToScreen.inverse();
      const screenToLeaders = leadersToScreen.inverse();
      const mapToLeaders = screenToLeaders.multiply(mapToScreen);
      overflowLeaders.style.setProperty("--gn-leader-opacity", String(clamp(4.4 / displacedRecords.length, .045, .55)));
      const entries = displacedRecords.map(({ overflow }) => overflow.getBoundingClientRect());
      for (const [index, { id, connector }] of displacedRecords.entries()) {
        const point = visible.get(id)!;
        const center = new win.DOMPoint(point.x, point.y).matrixTransform(mapToScreen);
        const { left, right, top, width } = entries[index]!;
        const inset = Math.min(4, width / 2);
        const destination = new win.DOMPoint(clamp(center.x, left + inset, right - inset), top);
        const inMap = destination.matrixTransform(screenToMap);
        const dx = inMap.x - point.x, dy = inMap.y - point.y;
        const length = Math.hypot(dx, dy);
        const offset = Math.min(radius, length) / (length || 1);
        const start = new win.DOMPoint(point.x + dx * offset, point.y + dy * offset).matrixTransform(mapToLeaders);
        const end = destination.matrixTransform(screenToLeaders);
        connector.setAttribute("x1", String(start.x));
        connector.setAttribute("y1", String(start.y));
        connector.setAttribute("x2", String(end.x));
        connector.setAttribute("y2", String(end.y));
        connector.removeAttribute("visibility");
      }
    }
    function placeRingPills() {
      let best: { caption: BandCaption; x: number; y: number; box: Box }[] = [];
      for (const degrees of [-60, -50, -70, -40, -80, -30]) {
        const angle = degrees * Math.PI / 180;
        const slots: typeof best = [];
        for (const caption of bandCaptions) {
          const { x, y } = projectPoint({ x: Math.cos(angle) * caption.radius, y: Math.sin(angle) * caption.radius });
          const halfWidth = caption.width / 2 + 2, halfHeight = caption.height / 2 + 2;
          const box = { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight };
          const { left, right, top, bottom } = box;
          if (left >= 2 && right <= width - 2 && top >= 2 && bottom <= height - 2 &&
            !obstruction(left, right, top, bottom) && !slots.some((slot) => intersects(box, slot.box))) {
            slots.push({ caption, x, y: y - caption.height / 2, box });
          }
        }
        if (slots.length > best.length) best = slots;
        if (best.length === bandCaptions.length) break;
      }
      for (const { label, overflow } of bandCaptions) {
        label.hidden = true;
        if (overflow) overflow.hidden = false;
      }
      for (const { caption: { label, overflow }, x, y, box } of best) {
        label.hidden = false;
        if (overflow) overflow.hidden = true;
        position(label, { x, y });
        reserve(box);
      }
    }
    function gutter({ radius: ring, width: labelWidth, height: labelHeight }: BandCaption, angle: number) {
      const point = projectPoint({ x: ring * Math.cos(angle), y: ring * Math.sin(angle) });
      // Across the ring line, else just outside or inside it, on the same angle.
      for (const y of [point.y - labelHeight / 2, point.y - labelHeight - 3, point.y + 3]) {
        const box = { left: point.x - labelWidth / 2 - 3, right: point.x + labelWidth / 2 + 3, top: y - 1, bottom: y + labelHeight + 1 };
        if (box.left >= 2 && box.right <= width - 2 && box.top >= 2 && box.bottom <= height - 2 &&
          !obstruction(box.left, box.right, box.top, box.bottom)) return { x: point.x, y, box };
      }
    }
    function placeGutter() {
      const unmeasured = bandCaptions.filter(({ clipped }) => clipped === undefined);
      for (const { label } of unmeasured) label.hidden = false;
      for (const caption of unmeasured) {
        const text = caption.label.firstElementChild!;
        // The initial draw can run before the map is attached.
        if (!text.clientHeight) continue;
        caption.clipped = text.scrollWidth > text.clientWidth || text.scrollHeight > text.clientHeight;
        caption.height = Math.max(caption.height, text.clientHeight);
      }
      if (!anchored && fanPositions.length) reserveMemberNames();
      // Band names share one angle: the top, or the nearest angle round the map where most names fit.
      const eligible = bandCaptions.filter(({ clipped }) => !clipped);
      const angles = Array.from({ length: 48 }, (_, i) => -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 24);
      let best = angles[0]!, fits = -1;
      for (const angle of angles) {
        if (fits === eligible.length) break;
        const count = eligible.filter((caption) => gutter(caption, angle)).length;
        if (count > fits) [best, fits] = [angle, count];
      }
      const nearest = angles.sort((a, b) => turn(a - best) - turn(b - best));
      for (const caption of bandCaptions) {
        // A name that misses the shared angle takes the free angle on its own ring closest to it.
        let slot;
        if (!caption.clipped) {
          for (const angle of nearest) {
            slot = gutter(caption, angle);
            if (slot) break;
          }
        }
        caption.label.hidden = !slot;
        if (caption.overflow) caption.overflow.hidden = Boolean(slot);
        if (!slot) continue;
        position(caption.label, slot);
        reserve(slot.box);
      }
    }
    function reserveMemberNames() {
      const bounds = mapElementBounds();
      for (const name of fan.querySelectorAll(".gn-member-name:not([hidden])")) {
        reserveVisible(bounds(name));
      }
    }
    function turn(angle: number) {
      const a = Math.abs(angle) % (2 * Math.PI);
      return Math.min(a, 2 * Math.PI - a);
    }
    function placeBands() {
      for (const caption of bandCaptions) {
        caption.label.hidden = true;
        const anchors = Array.from({ length: 72 }, (_, i) => {
          const angle = -Math.PI / 2 + ((i % 2 ? 1 : -1) * Math.ceil(i / 2)) * Math.PI / 36;
          return projectPoint({ x: caption.radius * Math.cos(angle), y: caption.radius * Math.sin(angle) });
        }).filter(({ x, y }) => x >= 0 && x <= width && y >= 0 && y <= height);
        for (const placement of ["primary", "nearby"] as const) {
          for (const point of anchors) {
            if (!caption.label.hidden) break;
            place(caption, point, 1, placement);
          }
        }
      }
    }
  }
  function updateCompoundLabels() {
    const all = [groupCaption, ...countCaptions, ...memberCaptions].filter((caption) => caption !== undefined);
    compoundLabels.replaceChildren(...all.map(({ label }) => label));
    leaders.replaceChildren(...[...all, ...fallbackCaptions, ...priorityCaptions].flatMap(({ leader }) => leader ? [leader] : []));
  }
  function paintBadges(radius: number) {
    badgeBoxes = [];
    if (!camera) return;
    const { width, height } = camera;
    let captionBoxes: Box[] | undefined;
    const gliding = badgeLayer.classList.contains("gn-count-pills-gliding");
    const svgCaptionBoxes = () => {
      const elements = mapLabel.textContent && mapLabel.style.visibility !== "hidden"
        ? [...scalarText, mapLabel] : scalarText;
      if (gliding || !elements.length) return [];
      const origin = surface.getBoundingClientRect();
      const x = origin.left + surface.clientLeft, y = origin.top + surface.clientTop;
      return elements.flatMap((element) => {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.right < x || rect.left > x + width ||
            rect.bottom < y || rect.top > y + height) return [];
        return [{ left: rect.left - x - 2, right: rect.right - x + 2,
          top: rect.top - y - 2, bottom: rect.bottom - y + 2 }];
      });
    };
    for (const entry of countPills) {
      const { id, pill, rim } = entry;
      const point = visible.get(id);
      const r = radius * rim;
      pill.hidden = !point || r < 12;
      if (pill.hidden || !point) continue;
      const size = entry.size ??= { width: pill.offsetWidth, height: pill.offsetHeight };
      const center = { x: point.x, y: point.y + r };
      const halfWidth = size.width / 2 + 1, halfHeight = size.height / 2 + 1;
      const box = { left: center.x - halfWidth, right: center.x + halfWidth,
        top: center.y - halfHeight, bottom: center.y + halfHeight };
      pill.hidden = box.left < 0 || box.right > width || box.top < 0 || box.bottom > height ||
        badgeBoxes.some((other) => intersects(box, other)) ||
        (captionBoxes ??= svgCaptionBoxes()).some((caption) => intersects(box, caption));
      if (pill.hidden) continue;
      position(pill, center);
      badgeBoxes.push(box);
    }
    const pillBoxes = badgeBoxes.slice();
    const size = Math.round(clamp(radius * 0.9, 14, 20));
    for (const { id, chips } of nodeBadges) {
      const point = visible.get(id);
      chips.hidden = !point;
      if (!point) continue;
      position(chips, point);
      const blockedByPills = pillBoxes.length ? ({ x, y }: NetworkPoint) =>
        pillBoxes.some((box) => intersects(box, around({ x: point.x + x, y: point.y + y }, size / 2 + 1))) : undefined;
      for (const { x, y } of placeNetworkIconBadges(chips, radius, size, blockedByPills)) {
        badgeBoxes.push(around({ x: point.x + x, y: point.y + y }, size / 2 + 1));
      }
    }
  }
  function hideGlidingLabels() {
    const revision = ++displayGlide;
    const motion = countPills.length || anchored || onRing || personLines ? offsetLayer.getAnimations() : [];
    badgeLayer.classList.toggle("gn-count-pills-gliding", countPills.length > 0 && motion.length > 0);
    const hideLabels = (anchored || onRing) && motion.length > 0;
    labels.classList.toggle("gn-labels-gliding", hideLabels);
    overflowLeaders?.classList.toggle("gn-labels-gliding", hideLabels);
    personLines?.classList.toggle("gn-labels-gliding", motion.length > 0);
    if (!motion.length) return;
    // Hide mark-bound labels at their destination until the rendered scene reaches it.
    void Promise.allSettled(motion.map((animation) => animation.finished)).then(() => {
      if (revision !== displayGlide || signal.aborted) return;
      badgeLayer.classList.remove("gn-count-pills-gliding");
      if (anchored || onRing || personLines || scalarText.length || mapLabel.textContent) draw(false, true);
      labels.classList.remove("gn-labels-gliding");
      overflowLeaders?.classList.remove("gn-labels-gliding");
      personLines?.classList.remove("gn-labels-gliding");
    });
  }
  function applyFocus(groupId: string | undefined) {
    for (const mark of focusMarks) mark.removeAttribute("data-network-focus");
    focusMarks = [];
    kept = new Set();
    const open = groupId !== undefined && roster.length > 0;
    surface.classList.toggle("gn-focus-view", open);
    if (!open) return;
    const members = new Set(roster.map(({ id }) => id));
    const keep = (mark: Element, value: string) => {
      mark.setAttribute("data-network-focus", value);
      focusMarks.push(mark);
    };
    for (const { node, mark } of records.values()) {
      const value = node.id === groupId ? "group" : members.has(node.id) || node.role === "center" ? "muted" : "";
      if (value) {
        kept.add(node.id);
        keep(mark, value);
      }
    }
    // Only the group and its relationships keep full emphasis; the owner, members' map marks and their links are muted.
    for (const { source, target, mark } of edgeMarks) {
      if (source === groupId || target === groupId) keep(mark, "group");
      else if (members.has(source) || members.has(target)) keep(mark, "muted");
    }
    for (const { id, chips } of nodeBadges) if (kept.has(id)) keep(chips, id === groupId ? "group" : "muted");
    for (const { id, pill } of countPills) if (kept.has(id)) keep(pill, id === groupId ? "group" : "muted");
  }
  function projectPoint({ x, y }: NetworkPoint) {
    const { width, height, scale, x: cx, y: cy } = camera!;
    return { x: (width / 2 + (x - cx) * scale) * display.scale + display.x,
      y: (height / 2 + (y - cy) * scale) * display.scale + display.y };
  }
  function project() {
    const { width, height } = camera!;
    projected = new Map();
    visible = new Map();
    for (const { node, x, y } of records.values()) {
      const point = projectPoint({ x, y });
      projected.set(node.id, point);
      if (point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height) visible.set(node.id, point);
    }
  }
  function reportNodeFocus() {
    if (!onNodeFocus) return;
    const target = activeIn(surface);
    const member = target === preview ? previewMember : focusedMember;
    const id = target === gateway ? navigation : !root.contains(target) ? undefined
      : member !== undefined && records.has(member) ? member
      : target === preview ? previewFor : focusing;
    if (id !== reportedFocus) onNodeFocus(reportedFocus = id);
  }
  function setPersonFocus(id?: string) {
    if (id === focusedPerson) return;
    focusedPerson = id;
    for (const mark of suppressedEdges) mark.removeAttribute("data-network-focus-suppressed");
    suppressedEdges = [];
    if (id !== undefined) for (const { source, target, mark } of edgeMarks) {
      if (source !== id && target !== id) continue;
      mark.setAttribute("data-network-focus-suppressed", "");
      suppressedEdges.push(mark);
    }
    surface.classList.toggle("gn-person-focus-active", id !== undefined);
    overflowLeaders?.classList.toggle("gn-person-focus-active", id !== undefined);
  }
  function isPerson(id: string | undefined): id is string {
    const entry = id === undefined ? undefined : records.get(id);
    return entry?.node.role === "peer" && !isGroup(entry);
  }
  function drawPersonFocus(source: string | undefined, radius: number) {
    if (!personLines || !directCenter) return;
    const start = source === undefined ? undefined : visible.get(source);
    if (!start || !isPerson(source)) {
      setPersonFocus();
      personLines.replaceChildren();
      return;
    }
    setPersonFocus(source);
    const targets = new Set(personGroups.get(source));
    const center = directCenter(source);
    if (center !== undefined) targets.add(center);
    personLines.replaceChildren(...[...targets].flatMap((target) => {
      const end = visible.get(target);
      if (!end) return [];
      const dx = end.x - start.x, dy = end.y - start.y;
      const distance = Math.hypot(dx, dy);
      if (distance <= 2 * radius) return [];
      const inset = radius / distance;
      return [svgEl(doc, "line", { class: target === center ? "gn-edge-line gn-person-center-line" : "gn-edge-line",
        "data-network-focus-source": source, "data-network-focus-target": target,
        x1: start.x + dx * inset, y1: start.y + dy * inset, x2: end.x - dx * inset, y2: end.y - dy * inset })];
    }));
  }
  function draw(rosterChanged = false, cameraChanged = false, keepCaptions = false) {
    if (!camera || root.hidden) return;
    if (overflowLeaders) emphasizeConnector();
    const { width, height } = camera;
    const unproject = (point: NetworkPoint) =>
      ({ x: (point.x - display.x) / display.scale, y: (point.y - display.y) / display.scale });
    const committed = !selectionDismissed ? chosen : undefined;
    const onBaseMap = (id: string) => {
      const point = projected.get(id);
      return point && contains({ left: 0, right: width, top: 0, bottom: height },
        unproject(point));
    };
    const groupId = [focusing, hovering, committed].find((id) => id !== undefined &&
      (ringFan ? onBaseMap(id) || ((focusing === id || hovering === id) &&
        Boolean(records.get(id)?.style?.group?.members.length)) : visible.has(id)) && records.get(id)?.style?.group);
    const record = groupId === undefined ? undefined : records.get(groupId);
      const group = record?.style?.group;
      let baseAnchor: NetworkPoint | undefined;
      let hub: NetworkPoint | undefined;
      let geometry: ReturnType<typeof layoutMemberRings> | undefined;
      if (ringFan) {
        const point = groupId === undefined ? undefined : projected.get(groupId);
        const size = Math.min(group?.members.length ?? 0, memberRingCap);
        let nextDisplay = { x: 0, y: 0, scale: 1 };
        mapLabel.style.visibility = point && size ? "hidden" : "";
        if (point && size) {
          baseAnchor = unproject(point);
          const zoom = stationary ? 1 : Math.min(1, 18 / camera.radius);
          const overflowInset = (group?.members.length ?? 0) > memberRingCap ? 24 : 0;
          // A stationary ring centers inside the map near its group; the scene does not move to make room.
          if (stationary) {
            const fitKey = `${size}/${width}/${height}/${overflowInset}`;
            if (fitKey !== hubKey) {
              hubKey = fitKey;
              hubInsets = layoutMemberRings(size, width, height - overflowInset);
            }
          }
          // Member targets clear the owner and members' own map marks, which stay emphasized.
          const members = new Set(group?.members.map(({ id }) => id));
          const clearance = Math.round(camera.radius * zoom) + halfTarget + 6;
          let insets = hubInsets;
          // Keep-outs can grow a ring; a stationary center is re-clamped to the grown ring's insets.
          for (let pass = 0; pass < 3; pass++) {
            if (stationary) hub = {
              x: clamp(point.x, insets!.insetX, width - insets!.insetX),
              y: clamp(point.y, insets!.insetY + overflowInset, height - insets!.insetY),
            };
            const center = hub ?? baseAnchor;
            const avoid = !focusView ? [] : [...records.values()].flatMap(({ node }) => {
              const point = (node.id !== groupId || hub) && (node.role === "center" || members.has(node.id) || node.id === groupId) &&
                projected.get(node.id);
              if (!point) return [];
              const base = unproject(point);
              return [{ x: Math.round((base.x - center.x) * zoom), y: Math.round((base.y - center.y) * zoom), r: clearance }];
            });
            const key = `${size}/${width}/${height}/${overflowInset}/${avoid.map(({ x, y }) => `${x},${y}`)}/${clearance}`;
            if (key !== ringKey) {
              ringKey = key;
              ringGeometry = layoutMemberRings(size, width, height - overflowInset, avoid);
            }
            if (!stationary || (ringGeometry!.insetX <= insets!.insetX && ringGeometry!.insetY <= insets!.insetY)) break;
            insets = { insetX: Math.max(insets!.insetX, ringGeometry!.insetX), insetY: Math.max(insets!.insetY, ringGeometry!.insetY) };
          }
          geometry = ringGeometry!;
          if (!hub) nextDisplay = {
            x: clamp(baseAnchor.x, geometry.insetX, width - geometry.insetX) - baseAnchor.x * zoom,
            y: clamp(baseAnchor.y, geometry.insetY + overflowInset, height - geometry.insetY) - baseAnchor.y * zoom,
            scale: zoom,
          };
        }
        if (nextDisplay.x !== display.x || nextDisplay.y !== display.y || nextDisplay.scale !== display.scale) {
          display = nextDisplay;
          if (focusView) {
            // The scene glides to and from the fitted ring; the overlay is placed at its destination at once.
            offsetLayer.classList.toggle("gn-display-glide", glide());
            offsetLayer.style.transform = `translate(${display.x}px, ${display.y}px) scale(${display.scale})`;
            hideGlidingLabels();
          } else offsetLayer.setAttribute("transform", `translate(${display.x} ${display.y}) scale(${display.scale})`);
          project();
          cameraChanged = true;
        }
      }
      const radius = camera.radius * display.scale;
    const available = groups.filter((id) => visible.has(id));
    navigation = groupId && visible.has(groupId) ? groupId
      : navigation && available.includes(navigation) ? navigation : available[0];
    if (!navigation && activeIn(surface) === gateway) surface.focus({ preventScroll: true });
    gateway.hidden = !navigation;
    if (navigation) {
      const { node, style, accessibleLabel } = records.get(navigation)!;
      gateway.setAttribute("aria-label", `Preview group: ${accessibleLabel ?? `${node.label} [${node.id}]`}. Left and right arrows choose a group.`);
      const countDescription = anchored && style?.showLabel !== false ? networkNodeCaption(style, true) :
        style?.group?.countPill?.accessibleLabel || (style?.group?.showCountCaption && style.group.countText);
      if (countDescription) gateway.setAttribute("aria-description", countDescription);
      else gateway.removeAttribute("aria-description");
      gateway.setAttribute("aria-expanded", String(groupId === navigation && Boolean(group?.members.length)));
      if (ringFan) gateway.setAttribute("aria-pressed", String(committed === navigation));
      position(gateway, visible.get(navigation)!);
    }
    if (paintedGroup !== groupId || rosterChanged) {
      const hadMemberFocus = fan.contains(activeIn(surface));
      for (const mark of markedContext) mark.removeAttribute("data-network-group-context");
      markedContext = [];
      const related = group?.relatedNodeIds && new Set(group.relatedNodeIds);
      if (related && groupId) for (const { node, mark } of records.values()) {
        if (node.id !== groupId) {
          mark.setAttribute("data-network-group-context", related.has(node.id) ? "related" : "other");
          markedContext.push(mark);
        }
      }
      if (paintedGroup !== groupId) rosterIndex = 0;
      paintedGroup = groupId;
      roster = group?.members ?? [];
      groupCaption = !anchored && ringFan && roster.length && record && record.style?.showLabel !== false
        ? makeCaption(record.style?.label || record.node.label, "nearby-node") : undefined;
      groupCaption?.label.classList.add("gn-caption-group");
      rosterIndex = Math.min(rosterIndex, Math.max(0, rosterSize() - 1));
      renderMembers();
      if (focusView) applyFocus(groupId);
      if (hadMemberFocus) {
        focusing = focusedMember = undefined;
        surface.focus({ preventScroll: true });
      }
    }
    bridge = undefined;
    let fanPositions: NetworkPoint[] = [];
    let controls: { top: number; bottom: number } | undefined;
    fan.hidden = !groupId || !roster.length;
    if (stationary) surface.classList.toggle("gn-preview-fade", glide());
    const anchor = groupId === undefined ? undefined : visible.get(groupId);
    if (anchor && record) {
      fan.setAttribute("aria-label", `Members of ${record.accessibleLabel ?? record.node.label}`);
      if (!fan.hidden) {
        const items = pager ? [...memberButtons, pager] : memberButtons;
        const ringCenter = hub ?? anchor;
        const points = geometry ? geometry.points.map(({ x, y }) => ({ x: ringCenter.x + x, y: ringCenter.y + y }))
          : fanPoints(anchor, items.length, width, height, Math.min(radius, Math.min(height, width) * 0.22),
            [...visible.values()]);
        fanPositions = points;
        const all = [anchor, ...(baseAnchor ? [baseAnchor] : []), ...points];
        controls = { top: Math.min(...points.map((p) => p.y)) - 28, bottom: Math.max(...points.map((p) => p.y)) + 28 };
        bridge = { left: Math.min(...all.map((p) => p.x)) - 28, right: Math.max(...all.map((p) => p.x)) + 28,
          top: Math.min(anchor.y - 28, controls.top), bottom: Math.max(anchor.y + 28, controls.bottom) };
        items.forEach((item, i) => position(item, points[i]!));
        if (geometry && focusView) {
          // Connectors run from the group disc's edge to the edge of each member portrait.
          const face = memberButtons.length > 16 ? 24 : 28;
          ringLayer.replaceChildren(...points.map((point, i) => {
            const center = { x: point.x, y: point.y + 6 - face / 2 };
            const length = Math.hypot(center.x - anchor.x, center.y - anchor.y) || 1;
            const ux = (center.x - anchor.x) / length, uy = (center.y - anchor.y) / length;
            const end = Math.max(radius + 2, length - face / 2 - 1);
            return svgEl(doc, "line", { class: "gn-member-connector", "data-network-member": roster[i]!.id,
              x1: anchor.x + ux * (radius + 2), y1: anchor.y + uy * (radius + 2), x2: anchor.x + ux * end, y2: anchor.y + uy * end });
          }));
          if (overflowCount) position(overflowCount, { x: width / 2, y: 12 });
        } else if (geometry) {
          ringLayer.replaceChildren(...geometry.rings.map(({ x, y }) =>
            svgEl(doc, "ellipse", { cx: anchor.x, cy: anchor.y, rx: x, ry: y })));
          if (overflowCount) position(overflowCount, { x: width / 2, y: 12 });
        }
      }
    }
    const memberId = focusedMember ?? pointedMember;
    if (personLines) {
      const pointed = pointedMember ?? pointedPeer;
      const visiblePerson = [focusedMember, focusing, pointed].find((id) => isPerson(id) && visible.has(id));
      drawPersonFocus(visiblePerson ?? focusedMember ?? focusing ?? pointed ?? hovering ?? committed, radius);
    }
    const member = groupId && memberId ? roster.find(({ id }) => id === memberId) : undefined;
    const interactionId = groupId ?? focusing ?? hovering ?? committed;
    const active = interactionId !== undefined && (readableLabels || group) ? records.get(interactionId) : undefined;
    const point = active && visible.get(active.node.id);
    const wasHidden = preview.hidden;
    const scalarPills = !readableLabels && countPills.length > 0;
    if (rosterChanged || cameraChanged || scalarPills) paintBadges(radius);
    const needsCaptions = (!keepCaptions || scalarPills) && (compoundCaptions || rosterChanged || cameraChanged || scalarPills ||
      onRing || ((fallbackCaptions.length > 0 || anchored) && (point !== undefined || !wasHidden)));
    previewFor = point ? interactionId : undefined;
    previewMember = point ? member?.id : undefined;
    const reading = activeIn(surface) === preview;
    preview.hidden = !point || Boolean(geometry);
    if (preview.hidden || !point || !active) {
      if (needsCaptions) paintCaptions(radius, fanPositions);
      if (reading) surface.focus({ preventScroll: true });
      reportNodeFocus();
      return;
    }
    const headline = member?.label ?? active.node.label;
    const countText = member ? member.badge : group?.countText;
    const contentChanged = name.textContent !== headline || count.textContent !== (countText ?? "");
    if (name.textContent !== headline) name.textContent = headline;
    count.hidden = !countText;
    if (count.textContent !== (countText ?? "")) count.textContent = countText ?? "";
    const previewWidth = Math.min(width - 16, 248);
    const previewOffset = Math.min(radius + 12, height * .28);
    const below = Math.max(point.y + previewOffset, (bridge?.bottom ?? 0) - 4);
    const above = Math.min(point.y - previewOffset, (bridge?.top ?? height) + 4);
    let placeAbove = below > height * .65 && above >= height * .32 || point.y >= height * .55;
    let y = placeAbove ? clamp(above, height * .32, height - 8) : clamp(below, 8, height * .65);
    if (wasHidden || contentChanged || previewSize?.width !== width || previewSize.height !== height) {
      preview.style.maxHeight = "";
      preview.scrollTop = 0;
      const overflow = preview.scrollHeight > preview.clientHeight + 1;
      previewSize = { width, height, panelHeight: preview.offsetHeight };
      preview.toggleAttribute("data-network-preview-scroll", overflow);
      preview.tabIndex = overflow ? 0 : -1;
      preview.setAttribute("aria-hidden", String(!overflow));
    }
    const overflow = preview.hasAttribute("data-network-preview-scroll");
    let maxHeight = "";
    if (bridge && controls) {
      const panelHeight = previewSize.panelHeight;
      const overlapsControls = placeAbove ? y > controls.top && y - panelHeight < controls.bottom
        : y < controls.bottom && y + panelHeight > controls.top;
      if (overlapsControls) {
        const minimum = overflow ? 32 : panelHeight;
        // Prefer clearance from the anchor too, but never paint behind a member target when a strip fits.
        const strip = Math.max(bridge.top - 8, height - 8 - bridge.bottom) >= minimum ? bridge : controls;
        const aboveFan = strip.top - 8;
        const belowFan = height - 8 - strip.bottom;
        const space = Math.max(aboveFan, belowFan);
        if (space >= minimum) {
          const fittedHeight = Math.min(space, panelHeight);
          placeAbove = aboveFan >= belowFan;
          y = placeAbove ? clamp(above, 8 + fittedHeight, strip.top) : clamp(below, strip.bottom, height - 8 - fittedHeight);
          if (overflow) maxHeight = `${fittedHeight}px`;
        }
      }
    }
    preview.style.maxHeight = maxHeight;
    preview.classList.toggle("gn-preview-above", placeAbove);
    position(preview, { x: clamp(point.x, 8 + previewWidth / 2, width - 8 - previewWidth / 2), y });
    if (needsCaptions) paintCaptions(radius, fanPositions);
    if (!overflow && reading) surface.focus({ preventScroll: true });
    reportNodeFocus();
  }
  function renderMembers() {
    // Chromium fires focusout synchronously when a focused button is removed.
    replacingMembers = true;
    try {
      fan.replaceChildren();
    } finally {
      replacingMembers = false;
    }
    const first = firstMember();
    const page = roster.slice(first, ringFan ? rosterSize() : first + pageSize);
    memberCaptions = page.map(({ caption, label }) => {
      const text = hasCaption(caption) ? caption : ringFan ? label : undefined;
      return text ? makeCaption(text, "member") : undefined;
    });
    updateCompoundLabels();
    if (ringFan) {
      fan.append(ringLayer);
      fan.style.setProperty("--gn-portrait-size", `${page.length > 16 ? 24 : 28}px`);
    }
    memberButtons = page.map((member, index) => {
      const item = el(doc, "button", "gn-member");
      item.type = "button";
      item.dataset.networkMember = member.id;
      item.tabIndex = first + index === rosterIndex ? 0 : -1;
      const names = networkBadgeNames(member.badges);
      item.setAttribute("aria-label", member.accessibleLabel?.trim() ||
        `${member.label} [${member.id}]${member.badge ? `, ${member.badge}` : ""}${names ? `, ${names}` : ""}`);
      const face = el(doc, "span", "gn-member-face", networkInitials(member.label));
      face.setAttribute("aria-hidden", "true");
      const avatar = member.avatar;
      if (isNetworkAvatar(avatar)) {
        const image = el(doc, "img");
        image.alt = "";
        image.hidden = true;
        image.addEventListener("load", () => { image.hidden = false; }, { once: true });
        image.addEventListener("error", () => image.remove(), { once: true });
        image.src = avatar;
        face.append(image);
      }
      item.append(face);
      if (ringFan) {
        item.title = member.accessibleLabel?.trim() || member.label;
        const label = el(doc, "span", "gn-member-name", hasCaption(member.caption) ? member.caption : member.label);
        label.setAttribute("aria-hidden", "true");
        item.append(label);
      }
      const badges = networkIconBadges(member.badges);
      if (badges.length) {
        const chips = networkIconBadgeChips(doc, badges);
        placeNetworkIconBadges(chips, halfTarget, 16);
        item.append(chips);
      } else if (member.badge) item.append(el(doc, "span", "gn-member-badge", member.badge));
      fan.append(item);
      return item;
    });
    pager = undefined;
    overflowCount = undefined;
    if (ringFan && roster.length > memberRingCap) {
      overflowCount = el(doc, "span", "gn-fan-overflow", `+${roster.length - memberRingCap} more members`);
      overflowCount.setAttribute("role", "status");
      fan.append(overflowCount);
    } else if (!ringFan && roster.length > pageSize) {
      pager = el(doc, "button", "gn-member-page", `${1 + first / pageSize}/${Math.ceil(roster.length / pageSize)}`);
      pager.type = "button";
      pager.setAttribute("aria-label", "Next member page");
      fan.append(pager);
    }
  }
  function focusMember(index: number) {
    const before = firstMember();
    rosterIndex = index;
    const localIndex = index - firstMember();
    if (before !== firstMember()) {
      renderMembers();
      draw();
    } else {
      memberButtons.forEach((item, i) => { item.tabIndex = i === localIndex ? 0 : -1; });
    }
    memberButtons[localIndex]?.focus({ preventScroll: true });
  }
  function pointer(targetId: string | undefined, event: PointerEvent) {
    if (root.hidden || event.pointerType === "touch" || event.buttons) return;
    if (targetId !== suppressed) suppressed = undefined;
    const member = event.target instanceof win.Element
      ? event.target.closest<HTMLElement>("[data-network-member]")?.dataset.networkMember : undefined;
    const peer = personLines && !member && targetId !== suppressed && isPerson(targetId) ? targetId : undefined;
    const rect = surface.getBoundingClientRect();
    const left = rect.left + surface.clientLeft;
    const top = rect.top + surface.clientTop;
    const x = event.clientX - left;
    const y = event.clientY - top;
    if (hoverOrigin && Math.hypot(hoverOrigin.x - event.clientX, hoverOrigin.y - event.clientY) > 6) hoverOrigin = undefined;
    if (!member && !peer && !pointedPeer && previewFor && preview.hasAttribute("data-network-preview-scroll")) {
      const button = pointedMember && pointedMember === previewMember
        ? memberButtons.find((item) => item.dataset.networkMember === pointedMember) : undefined;
      const group = !targetId && hovering === previewFor ? visible.get(hovering) : undefined;
      const from = button?.getBoundingClientRect() ?? (group && around({ x: group.x + left, y: group.y + top }, 0));
      if (from) {
        const box = preview.getBoundingClientRect();
        if (contains({ left: Math.min(from.left, box.left), right: Math.max(from.right, box.right),
          top: Math.min(from.top, box.top), bottom: Math.max(from.bottom, box.bottom) },
        { x: event.clientX, y: event.clientY })) return;
      }
    }
    const next = member || (hovering === paintedGroup && bridge && contains(bridge,
      { x, y }))
      ? hovering : targetId === suppressed ? undefined : targetId;
    if (stationary && next !== undefined && next !== hovering && records.get(next)?.style?.group?.members.length) {
      if (intended !== next) {
        cancelIntent();
        intended = next;
        hoverOrigin = { x: event.clientX, y: event.clientY, id: next };
        intentTimer = win.setTimeout(() => {
          const id = intended;
          intentTimer = intended = undefined;
          if (id === undefined || root.hidden) return;
          hovering = id;
          draw();
        }, previewIntentMs);
      }
      // Leaving an open group closes it at once; the next one waits for intent.
      if (hovering !== undefined || pointedMember !== member || pointedPeer !== peer) {
        hovering = undefined;
        pointedMember = member;
        pointedPeer = peer;
        draw();
      }
      return;
    }
    if (intended !== undefined) cancelIntent();
    if (next === hovering && ((ringFan && !personLines) || (member === pointedMember && peer === pointedPeer))) return;
    if (ringFan && next !== hovering && next && records.get(next)?.style?.group?.members.length) {
      hoverOrigin = { x: event.clientX, y: event.clientY, id: next };
    }
    hovering = next;
    pointedMember = member;
    pointedPeer = peer;
    draw();
  }
  function leave() {
    cancelIntent();
    hoverOrigin = undefined;
    if (!hovering && !pointedMember && !pointedPeer && !suppressed) return;
    hovering = pointedMember = pointedPeer = suppressed = undefined;
    draw();
  }
  function dismiss() {
    cancelIntent();
    if (root.hidden) return false;
    if (!hovering && !focusing && (selectionDismissed || !chosen) && !pointedMember && !pointedPeer) return false;
    suppressed = pointedPeer ?? hovering;
    hoverOrigin = undefined;
    hovering = focusing = pointedMember = pointedPeer = focusedMember = undefined;
    selectionDismissed = true;
    if (root.contains(activeIn(surface))) surface.focus({ preventScroll: true });
    draw();
    return true;
  }
  gateway.addEventListener("click", () => { if (navigation) commit(navigation); }, { signal });
  gateway.addEventListener("keydown", (event) => {
    if (!navigation || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    const available = groups.filter((id) => visible.has(id));
    const i = available.indexOf(navigation);
    if (i === -1) return;
    event.preventDefault();
    event.stopPropagation();
    focusing = available[(i + available.length + (event.key === "ArrowLeft" ? -1 : 1)) % available.length];
    // An arrow press is fresh input even when the navigator stays on the same group.
    reportedFocus = undefined;
    draw();
  }, { signal });
  fan.addEventListener("click", (event) => {
    const button = event.target instanceof win.Element ? event.target.closest("button") : null;
    if (fan.hidden || !button || button.parentElement !== fan) return;
    const first = firstMember();
    if (button === pager) {
      focusMember((first + pageSize) % roster.length);
      return;
    }
    const index = memberButtons.indexOf(button);
    const member = index >= 0 ? roster[first + index] : undefined;
    const entry = paintedGroup && records.get(paintedGroup);
    if (entry && member) activate?.(entry.node, member);
  }, { signal });
  fan.addEventListener("keydown", (event) => {
    const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1
      : event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : 0;
    const size = rosterSize();
    if (!delta || !size) return;
    event.preventDefault();
    event.stopPropagation();
    focusMember((rosterIndex + size + delta) % size);
  }, { signal });
  for (const type of ["pointerdown", "pointercancel", "wheel"] as const) {
    preview.addEventListener(type, (event) => event.stopPropagation(), { signal });
  }
  preview.addEventListener("keydown", (event) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", " "].includes(event.key)) {
      event.stopPropagation();
    }
  }, { signal });
  root.addEventListener("focusin", (event) => {
    const target = event.target;
    focusing = target === gateway ? navigation : target === preview ? previewFor : paintedGroup;
    focusedMember = target === preview ? previewMember
      : target instanceof win.HTMLElement ? target.dataset.networkMember : undefined;
    draw();
  }, { signal });
  root.addEventListener("focusout", (event) => {
    if (replacingMembers || (event.relatedTarget instanceof win.Node && root.contains(event.relatedTarget))) return;
    focusing = focusedMember = undefined;
    draw();
  }, { signal });
  return {
    pointer, leave, dismiss,
    pinAt(event: MouseEvent) {
      if (!hoverOrigin || hoverOrigin.id !== hovering ||
        Math.hypot(hoverOrigin.x - event.clientX, hoverOrigin.y - event.clientY) > 6) return false;
      const { id } = hoverOrigin;
      hoverOrigin = undefined;
      commit(id);
      return true;
    },
    get interactive() { return readableLabels || groups.length > 0; },
    replace(next: readonly RecordMark<N>[], bands: readonly { radius: number; label: string; key: string; id: string }[], edges: readonly EdgeMark[] = []) {
      if (root.contains(activeIn(surface))) surface.focus({ preventScroll: true });
      cancelIntent();
      hovering = focusing = suppressed = pointedMember = pointedPeer = focusedMember = undefined;
      keyPointer = emphasizedConnector = undefined;
      hoverOrigin = undefined;
      setPersonFocus();
      records = new Map(next.map((entry) => [entry.node.id, entry]));
      edgeMarks = edges;
      if (personLines) {
        personGroups.clear();
        const groupIds = new Set(next.filter((entry) => entry.node.role !== "center" && isGroup(entry)).map(({ node }) => node.id));
        const link = (person: string, group: string) => {
          const targets = personGroups.get(person) ?? new Set<string>();
          targets.add(group);
          personGroups.set(person, targets);
        };
        for (const { node, style } of next) if (style?.group && groupIds.has(node.id)) {
          for (const { id } of style.group.members) link(id, node.id);
          for (const id of style.group.relatedNodeIds ?? []) link(id, node.id);
        }
        for (const { source, target } of edges) {
          if (groupIds.has(target)) link(source, target);
          if (groupIds.has(source)) link(target, source);
        }
      }
      groups = next.filter(({ style }) => style?.group).map(({ node }) => node.id);
      surface.classList.toggle("gn-room-for-rings", ringFan &&
        next.some(({ style }) => (style?.group?.members.length ?? 0) > 16));
      bandCaptions = bands.map(({ radius, label, key, id }) => {
        const caption = makeCaption(label);
        caption.label.classList.add("gn-caption-band");
        const overflow = bandOverflow && (onRing || focusView)
          ? el(doc, "li", onRing ? "gn-band-pill" : "", onRing ? label : `${key}: ${label}`) : undefined;
        if (overflow) overflow.hidden = true;
        if (onRing || packed) {
          caption.label.dataset.networkBandLabel = id;
          if (overflow) overflow.dataset.networkBandLabel = id;
        }
        if (onRing) {
          caption.label.classList.add("gn-band-pill");
          const width = textWidth(label) + 14;
          caption.label.style.width = `${width}px`;
          return { ...caption, width, height: 21, radius, overflow };
        }
        return { ...caption, radius, overflow };
      });
      const ordered = readableLabels ? next.filter(({ style }) => style?.showLabel !== false)
        .sort((a, b) => roles[a.node.role] - roles[b.node.role]) : [];
      recordCaptions = anchored ? ordered.map((entry) => {
        const { node, style } = entry;
        const text = style?.label || node.label;
        const priority = priorityGroups && isGroup(entry) && hasCaption(text);
        const secondary = networkNodeCaption(style);
        const caption = makeCaption(text, priority ? "nearby-node" : undefined);
        const { label } = caption;
        label.classList.add("gn-caption-record");
        if (priority) label.classList.add("gn-caption-priority-group");
        const overflow = el(doc, "li", "gn-record-overflow");
        overflow.append(el(doc, "span", "", text));
        if (secondary) {
          label.append(el(doc, "span", "gn-record-secondary", secondary));
          overflow.append(el(doc, "span", "gn-record-secondary", secondary));
        }
        overflow.hidden = true;
        label.dataset.networkLabelNode = overflow.dataset.networkLabelNode = node.id;
        const connector = svgEl(doc, "line", { "data-network-label-for": node.id, visibility: "hidden" });
        return { ...caption, width: Math.min(164, Math.max(textWidth(text), secondary ? textWidth(secondary) : 0)),
          id: node.id, overflow, connector, priority };
      }) : [];
      priorityCaptions = recordCaptions.filter(({ priority }) => priority);
      groupRail?.replaceChildren(...priorityCaptions.map(({ overflow }) => overflow));
      if (bandOverflow) {
        bandOverflow.hidden = true;
        bandOverflow.replaceChildren(...bandCaptions.flatMap(({ overflow }) => overflow ? [overflow] : []),
          ...recordCaptions.filter(({ priority }) => !priority).map(({ overflow }) => overflow));
      }
      overflowLeaders?.replaceChildren(...recordCaptions.filter(({ priority }) => !priority).map(({ connector }) => connector));
      countCaptions = next.flatMap(({ node, style }) =>
        (!anchored || style?.showLabel === false) && style?.group?.showCountCaption && hasCaption(style.group.countText)
          ? [{ id: node.id, ...makeCaption(style.group.countText, "count") }] : []);
      compoundCaptions = ringFan || countCaptions.length > 0 ||
        next.some(({ style }) => style?.group?.members.some(({ caption }) => hasCaption(caption)));
      captions = anchored ? [] : ordered.map(({ node, style }) => ({ id: node.id, ...makeCaption(style?.label || node.label,
        node.role === "thread" || style?.group ? "nearby-node" : undefined) }));
      fallbackCaptions = captions.filter(({ leader }) => leader !== undefined);
      if (packed) {
        for (const { label } of [...captions, ...recordCaptions]) label.setAttribute("aria-hidden", "true");
      }
      labels.replaceChildren(...[...bandCaptions, ...captions, ...recordCaptions].map(({ label }) => label));
      nodeBadges = next.flatMap(({ node, style }) => {
        const badges = networkIconBadges(style?.badges);
        if (!badges.length) return [];
        const chips = networkIconBadgeChips(doc, badges);
        chips.hidden = true;
        chips.dataset.networkBadges = node.id;
        return [{ id: node.id, chips }];
      });
      countPills = next.flatMap(({ node, style, mark }) => {
        const text = style?.group?.countPill?.text;
        if ((anchored && style?.showLabel !== false) || !hasCaption(text)) return [];
        const pill = el(doc, "span", "gn-count-pill");
        const people = svgEl(doc, "svg", { viewBox: "0 0 24 24" });
        people.append(
          svgEl(doc, "circle", { cx: 9, cy: 7, r: 3 }),
          svgEl(doc, "path", { d: "M2 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 4a3 3 0 0 1 0 6m2 4a4 4 0 0 1 4 4v2" }),
        );
        pill.append(people, el(doc, "span", "", text.trim()));
        pill.hidden = true;
        pill.dataset.networkCountPill = node.id;
        return [{ id: node.id, pill, rim: mark.querySelector(".gn-node-shape")?.localName === "rect" ? Math.SQRT1_2 : 1 }];
      });
      scalarText = compoundCaptions || fallbackCaptions.length || countPills.length || anchored || onRing ? next.flatMap(({ mark, style }) => style
        ? [...mark.querySelectorAll<SVGElement>(".gn-mark-text:not(.gn-portrait-initials)")] : []) : [];
      edgeText = anchored || onRing ? edges.flatMap(({ mark }) =>
        [...mark.querySelectorAll<SVGElement>(".gn-mark-text")]) : [];
      badgeLayer.replaceChildren(...nodeBadges.map(({ chips }) => chips), ...countPills.map(({ pill }) => pill));
      badgeBoxes = [];
      updateCompoundLabels();
    },
    canKeepCaptions(id: string) {
      return !anchored && !onRing && paintedGroup === undefined && focusing === undefined && pointedMember === undefined &&
        (chosen === undefined || !records.get(chosen)?.style?.group) && !records.get(id)?.style?.group;
    },
    drawSelection() {
      // A mouse usually previews the same person before the click.
      if (previewFor !== chosen) draw(false, false, true);
    },
    select(id: string | undefined, reveal = false) {
      if (id !== chosen || reveal) {
        cancelIntent();
        hovering = pointedMember = pointedPeer = undefined;
        if (focusing && (focusing !== id || reveal)) {
          const hadOtherMemberFocus = focusing !== id && fan.contains(activeIn(surface));
          focusing = focusedMember = undefined;
          if (hadOtherMemberFocus) surface.focus({ preventScroll: true });
        }
      }
      chosen = id;
      selectionDismissed = false;
    },
    view(next: Camera, selected: string | undefined, enabled: boolean, refreshed = false) {
      const restorePriorityLabels = Boolean(groupRail && root.hidden);
      root.hidden = !enabled || (!readableLabels && !groups.length && !nodeBadges.length && !paintBandLabels && !personLines);
      if (root.hidden) {
        setPersonFocus();
        pointedPeer = undefined;
        cancelIntent();
        if (bandOverflow) bandOverflow.hidden = true;
        if (groupRail) groupRail.hidden = true;
        for (const { connector } of recordCaptions) connector.setAttribute("visibility", "hidden");
        if (focusView && paintedGroup !== undefined) {
          roster = [];
          applyFocus(paintedGroup = undefined);
        }
        return;
      }
      const changed = camera?.x !== next.x || camera.y !== next.y || camera.scale !== next.scale ||
        camera.width !== next.width || camera.height !== next.height || camera.radius !== next.radius;
      if (personLines && changed) {
        if (isPerson(hovering)) hovering = undefined;
        pointedMember = pointedPeer = undefined;
      }
      camera = next;
      chosen = selected;
      if (changed || refreshed) project();
      draw(refreshed || restorePriorityLabels, changed);
    },
  };
}
