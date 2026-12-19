import { activeIn, el, svgEl } from "./dom.js";
import { layoutMemberRings, memberRingCap } from "./network-member-rings.js";
import { isNetworkAvatar, networkBadgeNames, networkIconBadgeChips, networkIconBadges, networkInitials, placeNetworkIconBadges,
  type NetworkMemberPresentation, type NetworkNodePresentation } from "./network-presentation.js";
import type { NetworkNode, NetworkPoint } from "./network.js";

type RecordMark<N> = NetworkPoint & { node: N; mark: SVGElement; style?: NetworkNodePresentation; accessibleLabel?: string };
type Camera = NetworkPoint & { scale: number; width: number; height: number; radius: number };
type Box = { left: number; right: number; top: number; bottom: number };
type Caption = { label: HTMLElement; width: number; height: number; leader: SVGLineElement | undefined };
type CaptionPlacement = "primary" | "nearby" | "compound";
const hasCaption = (text: unknown): text is string => typeof text === "string" && Boolean(text.trim());
function captionWidths(preferredWidth: number, width: number) {
  const wide = Math.min(preferredWidth, width - 12);
  return wide > 48 ? [wide, Math.max(48, Math.ceil(wide * 0.65))] : [wide];
}
const roles = { center: 0, thread: 1, peer: 2 };
const pageSize = 3;
const halfTarget = 22;
const cellSize = 48;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const around = ({ x, y }: NetworkPoint, r: number): Box => ({ left: x - r, right: x + r, top: y - r, bottom: y + r });
const contains = (box: Box, { x, y }: NetworkPoint) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
const intersects = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function findCaptionPosition(point: NetworkPoint, radius: number, width: number, height: number,
  labelWidth: number, labelHeight: number, placement: CaptionPlacement,
  accept: (x: number, y: number, side?: number) => boolean) {
  const half = labelWidth / 2;
  const center = clamp(point.x, half + 5, width - half - 5);
  const middle = point.y - labelHeight / 2;
  const below = point.y + radius + 3, above = point.y - radius - labelHeight - 3;
  const right = point.x + radius + 6 + half, left = point.x - radius - 6 - half;
  if (placement !== "nearby" &&
    (accept(center, below) || accept(center, above) || accept(right, middle) || accept(left, middle) ||
      accept(right, below) || accept(left, below) || accept(right, above) || accept(left, above))) {
    return true;
  }
  if (placement === "primary") return false;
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
  mapLabel: SVGTextElement, ringFan: boolean, offsetLayer: SVGGElement, paintBandLabels: boolean) {
  const doc = surface.ownerDocument;
  const win = doc.defaultView!;
  const root = el(doc, "div", "gn-overlay");
  const labels = el(doc, "div", "gn-captions");
  labels.setAttribute("aria-hidden", "true");
  // Names reach assistive technology through the node picker and member buttons.
  const badgeLayer = el(doc, "div", "gn-node-badges");
  badgeLayer.setAttribute("aria-hidden", "true");
  const leaders = svgEl(doc, "svg", { class: "gn-caption-leaders", "aria-hidden": "true" });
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
  root.hidden = gateway.hidden = fan.hidden = preview.hidden = true;
  surface.append(root);

  let measure: CanvasRenderingContext2D | null | undefined;
  let records = new Map<string, RecordMark<N>>();
  let nodeBadges: { id: string; chips: HTMLElement }[] = [];
  let badgeBoxes: Box[] = [];
  let captions: (Caption & { id: string })[] = [];
  let bandCaptions: (Caption & { radius: number })[] = [];
  let fallbackCaptions: typeof captions = [];
  let countCaptions: (Caption & { id: string })[] = [];
  let memberCaptions: (Caption | undefined)[] = [];
  let groupCaption: Caption | undefined;
  let scalarText: SVGElement[] = [];
  const wrappedHeights = new WeakMap<HTMLElement, Map<number, number>>();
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
  let focusedMember: string | undefined;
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
  const rosterSize = () => ringFan ? Math.min(roster.length, memberRingCap) : roster.length;
  const firstMember = () => ringFan ? 0 : Math.floor(rosterIndex / pageSize) * pageSize;

  function position(element: HTMLElement, { x, y }: NetworkPoint) {
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
  }
  function makeCaption(text: string, kind?: "member" | "count" | "nearby-node"): Caption {
    if (measure === undefined) {
      measure = doc.createElement("canvas").getContext("2d");
      if (measure) measure.font = "650 12px system-ui, sans-serif";
    }
    const label = el(doc, "span", kind === "member" || kind === "count" ? `gn-caption gn-caption-${kind}` : "gn-caption");
    label.append(el(doc, "span", "", text));
    const measured = Math.ceil((measure?.measureText(text).width ?? text.length * 8) + 3);
    const width = Math.min(kind === "member" ? 104 : kind === "count" ? 164 : 142, measured);
    label.style.width = `${width}px`;
    label.hidden = true;
    const leader = kind ? svgEl(doc, "line", { visibility: "hidden" }) : undefined;
    return { label, width, height: measured > width ? 30 : 15, leader };
  }
  function measureWrappedCaptions(width: number, entries: readonly Caption[]) {
    // Batch writes and reads once per new caption/width, not once per caption per camera step.
    for (const variant of [0, 1]) {
      const pending: { label: HTMLElement; width: number; heights: Map<number, number> }[] = [];
      for (const { label, width: preferredWidth } of entries) {
        if (width < Math.min(preferredWidth, 48) + 12) continue;
        const candidate = captionWidths(preferredWidth, width)[variant];
        if (candidate === undefined) continue;
        const heights = wrappedHeights.get(label) ?? new Map<number, number>();
        if (heights.has(candidate)) continue;
        wrappedHeights.set(label, heights);
        label.style.width = `${candidate}px`;
        label.hidden = false;
        pending.push({ label, width: candidate, heights });
      }
      for (const { label, width, heights } of pending) heights.set(width, label.offsetHeight);
    }
  }
  function paintCaptions(radius: number, fanPositions: readonly NetworkPoint[] = []) {
    if (!camera || (!captions.length && !compoundCaptions && !bandCaptions.length)) return;
    const { width, height } = camera;
    const columns = Math.floor(width / cellSize) + 1;
    const cells: (Box[] | undefined)[] = [];
    function reserve(box: Box) {
      const first = Math.floor(box.left / cellSize), last = Math.floor(box.right / cellSize);
      for (let row = Math.floor(box.top / cellSize); row <= Math.floor(box.bottom / cellSize); row++) {
        for (let cell = row * columns + first, end = row * columns + last; cell <= end; cell++) {
          (cells[cell] ??= []).push(box);
        }
      }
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
    const reserveVisible = ({ left, right, top, bottom }: Box) => {
      if (right >= 0 && bottom >= 0 && left <= width && top <= height) {
        reserve({ left: Math.max(0, left), right: Math.min(width, right),
          top: Math.max(0, top), bottom: Math.min(height, bottom) });
      }
    };
    for (const box of badgeBoxes) reserveVisible(box);
    for (const point of projected.values()) {
      reserveVisible(around(point, radius + 2));
    }
    function reserveDetails() {
      if (preview.hidden && !mapLabel.textContent && !scalarText.length && !fanPositions.length) return;
      for (const point of fanPositions) reserveVisible(around(point, halfTarget + 2));
      const origin = surface.getBoundingClientRect();
      const x = origin.left + surface.clientLeft, y = origin.top + surface.clientTop;
      const reserveElement = (element: Element) => {
        const rect = element.getBoundingClientRect();
        reserveVisible({ left: rect.left - x, right: rect.right - x, top: rect.top - y, bottom: rect.bottom - y });
      };
      if (!preview.hidden) reserveElement(preview);
      if (overflowCount && !fan.hidden) reserveElement(overflowCount);
      if (mapLabel.textContent && mapLabel.style.visibility !== "hidden") reserveElement(mapLabel);
      for (const text of scalarText) reserveElement(text);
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
      }
      return Math.max(1, width);
    }) : [];
    const externalCaptions = memberCaptions.map((caption, i) =>
      (!ringFan || (caption && caption.width > (compactWidths[i] ?? 0))) ? caption : undefined);
    if (compoundCaptions || bandCaptions.length) {
      reserveDetails();
      measureWrappedCaptions(width, [
        groupCaption,
        ...countCaptions.filter(({ id }) => visible.has(id)),
        ...externalCaptions.filter((caption, i) => caption && fanPositions[i] !== undefined),
      ].filter((caption) => caption !== undefined));
    }
    function place({ label, width: preferredWidth, height: estimatedHeight, leader }: Caption,
      point: NetworkPoint | undefined, r: number, placement: CaptionPlacement = "compound") {
      const compound = placement === "compound";
      if (placement !== "nearby") leader?.setAttribute("visibility", "hidden");
      if (!point || width < (compound ? Math.min(preferredWidth, 48) : preferredWidth) + 12) {
        label.hidden = true;
        return;
      }
      const fit = (labelWidth: number) => {
        const labelHeight = compound ? wrappedHeights.get(label)?.get(labelWidth) : estimatedHeight;
        if (labelHeight === undefined) return false;
        const half = labelWidth / 2;
        // Nearby candidates interleave four sweeps; consecutive slots on a side often hit the same box.
        const blockers: (Box | undefined)[] = [];
        return findCaptionPosition(point, r, width, height, labelWidth, labelHeight, placement, (x, y, side) => {
          const left = x - half - 3, right = x + half + 3, top = y - 1, bottom = y + labelHeight + 1;
          if (left < 2 || right > width - 2 || top < 2 || bottom > height - 2) return false;
          const last = side === undefined ? undefined : blockers[side];
          if (last && overlaps(last, left, right, top, bottom)) return false;
          const blocked = obstruction(left, right, top, bottom);
          if (blocked) {
            if (side !== undefined) blockers[side] = blocked;
            return false;
          }
          position(label, { x, y });
          reserve({ left, right, top, bottom });
          if (compound) label.style.width = `${labelWidth}px`;
          if (leader && placement !== "primary") {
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
        });
      };
      label.hidden = !(compound ? captionWidths(preferredWidth, width).some(fit) : fit(preferredWidth));
    }
    if (groupCaption && paintedGroup) place(groupCaption, visible.get(paintedGroup), radius);
    memberCaptions.forEach((caption, i) => {
      if (caption) place(caption, externalCaptions[i] ? fanPositions[i] : undefined, halfTarget);
    });
    if (ringFan) memberButtons.forEach((item, i) => {
      const name = item.querySelector<HTMLElement>(".gn-member-name")!;
      name.hidden = compactWidths[i] === undefined || memberCaptions[i]?.label.hidden === false;
      if (!name.hidden) name.style.width = `${Math.min(compactWidths[i]!, memberCaptions[i]?.width ?? 40)}px`;
    });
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
    for (const caption of countCaptions) place(caption, visible.get(caption.id), radius);
    for (const caption of captions) {
      place(caption, groupCaption && caption.id === paintedGroup ? undefined : visible.get(caption.id), radius, "primary");
    }
    // Keep all existing primary placements before looking for space for displaced group titles.
    const displaced = fallbackCaptions.filter(({ id, label }) =>
      label.hidden && visible.has(id) && !(groupCaption && id === paintedGroup));
    if (displaced.length && !compoundCaptions) reserveDetails();
    for (const caption of displaced) place(caption, visible.get(caption.id), radius, "nearby");
  }
  function updateCompoundLabels() {
    const all = [groupCaption, ...countCaptions, ...memberCaptions].filter((caption) => caption !== undefined);
    compoundLabels.replaceChildren(...all.map(({ label }) => label));
    leaders.replaceChildren(...[...all, ...fallbackCaptions].flatMap(({ leader }) => leader ? [leader] : []));
  }
  function paintBadges(radius: number) {
    badgeBoxes = [];
    if (!camera) return;
    const size = Math.round(clamp(radius * 0.9, 14, 20));
    for (const { id, chips } of nodeBadges) {
      const point = visible.get(id);
      chips.hidden = !point;
      if (!point) continue;
      position(chips, point);
      for (const { x, y } of placeNetworkIconBadges(chips, radius, size)) {
        badgeBoxes.push(around({ x: point.x + x, y: point.y + y }, size / 2 + 1));
      }
    }
  }
  function projectPoint({ x, y }: NetworkPoint) {
    const { width, height, scale, x: cx, y: cy } = camera!;
    return { x: (width / 2 + (x - cx) * scale) * display.scale + display.x,
      y: (height / 2 + (y - cy) * scale) * display.scale + display.y };
  }
  function project() {
    const { width, height, radius } = camera!;
    projected = new Map();
    visible = new Map();
    for (const { node, x, y } of records.values()) {
      const point = projectPoint({ x, y });
      projected.set(node.id, point);
      if (point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height) visible.set(node.id, point);
    }
    paintBadges(radius * display.scale);
  }
  function draw(rosterChanged = false, cameraChanged = false) {
    if (!camera || root.hidden) return;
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
      let geometry: ReturnType<typeof layoutMemberRings> | undefined;
      if (ringFan) {
        const point = groupId === undefined ? undefined : projected.get(groupId);
        const size = Math.min(group?.members.length ?? 0, memberRingCap);
        let nextDisplay = { x: 0, y: 0, scale: 1 };
        mapLabel.style.visibility = point && size ? "hidden" : "";
        if (point && size) {
          baseAnchor = unproject(point);
          const zoom = Math.min(1, 18 / camera.radius);
          const overflowInset = (group?.members.length ?? 0) > memberRingCap ? 24 : 0;
          const key = `${size}/${width}/${height}/${overflowInset}`;
          if (key !== ringKey) {
            ringKey = key;
            ringGeometry = layoutMemberRings(size, width, height - overflowInset);
          }
          geometry = ringGeometry!;
          nextDisplay = {
            x: clamp(baseAnchor.x, geometry.insetX, width - geometry.insetX) - baseAnchor.x * zoom,
            y: clamp(baseAnchor.y, geometry.insetY + overflowInset, height - geometry.insetY) - baseAnchor.y * zoom,
            scale: zoom,
          };
        }
        if (nextDisplay.x !== display.x || nextDisplay.y !== display.y || nextDisplay.scale !== display.scale) {
          display = nextDisplay;
          offsetLayer.setAttribute("transform", `translate(${display.x} ${display.y}) scale(${display.scale})`);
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
      const countDescription = style?.group?.showCountCaption && style.group.countText;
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
      groupCaption = ringFan && roster.length && record
        ? makeCaption(record.style?.label || record.node.label, "nearby-node") : undefined;
      rosterIndex = Math.min(rosterIndex, Math.max(0, rosterSize() - 1));
      renderMembers();
      if (hadMemberFocus) {
        focusing = focusedMember = undefined;
        surface.focus({ preventScroll: true });
      }
    }
    bridge = undefined;
    let fanPositions: NetworkPoint[] = [];
    let controls: { top: number; bottom: number } | undefined;
    fan.hidden = !groupId || !roster.length;
    const anchor = groupId === undefined ? undefined : visible.get(groupId);
    if (anchor && record) {
      fan.setAttribute("aria-label", `Members of ${record.accessibleLabel ?? record.node.label}`);
      if (!fan.hidden) {
        const items = pager ? [...memberButtons, pager] : memberButtons;
        const points = geometry ? geometry.points.map(({ x, y }) => ({ x: anchor.x + x, y: anchor.y + y }))
          : fanPoints(anchor, items.length, width, height, Math.min(radius, Math.min(height, width) * 0.22),
            [...visible.values()]);
        fanPositions = points;
        const all = [anchor, ...(baseAnchor ? [baseAnchor] : []), ...points];
        controls = { top: Math.min(...points.map((p) => p.y)) - 28, bottom: Math.max(...points.map((p) => p.y)) + 28 };
        bridge = { left: Math.min(...all.map((p) => p.x)) - 28, right: Math.max(...all.map((p) => p.x)) + 28,
          top: Math.min(anchor.y - 28, controls.top), bottom: Math.max(anchor.y + 28, controls.bottom) };
        items.forEach((item, i) => position(item, points[i]!));
        if (geometry) {
          ringLayer.replaceChildren(...geometry.rings.map(({ x, y }) =>
            svgEl(doc, "ellipse", { cx: anchor.x, cy: anchor.y, rx: x, ry: y })));
          if (overflowCount) position(overflowCount, { x: width / 2, y: 12 });
        }
      }
    }
    const memberId = focusedMember ?? pointedMember;
    const member = groupId && memberId ? roster.find(({ id }) => id === memberId) : undefined;
    const interactionId = groupId ?? focusing ?? hovering ?? committed;
    const active = interactionId !== undefined && (readableLabels || group) ? records.get(interactionId) : undefined;
    const point = active && visible.get(active.node.id);
    const wasHidden = preview.hidden;
    const needsCaptions = compoundCaptions || rosterChanged || cameraChanged ||
      (fallbackCaptions.length > 0 && (point !== undefined || !wasHidden));
    previewFor = point ? interactionId : undefined;
    previewMember = point ? member?.id : undefined;
    const reading = activeIn(surface) === preview;
    preview.hidden = !point || Boolean(geometry);
    if (preview.hidden || !point || !active) {
      if (needsCaptions) paintCaptions(radius, fanPositions);
      if (reading) surface.focus({ preventScroll: true });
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
    const rect = surface.getBoundingClientRect();
    const left = rect.left + surface.clientLeft;
    const top = rect.top + surface.clientTop;
    const x = event.clientX - left;
    const y = event.clientY - top;
    if (hoverOrigin && Math.hypot(hoverOrigin.x - event.clientX, hoverOrigin.y - event.clientY) > 6) hoverOrigin = undefined;
    if (!member && previewFor && preview.hasAttribute("data-network-preview-scroll")) {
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
    if (next === hovering && (ringFan || member === pointedMember)) return;
    if (ringFan && next !== hovering && next && records.get(next)?.style?.group?.members.length) {
      hoverOrigin = { x: event.clientX, y: event.clientY, id: next };
    }
    hovering = next;
    pointedMember = member;
    draw();
  }
  function leave() {
    hoverOrigin = undefined;
    if (!hovering && !pointedMember && !suppressed) return;
    hovering = pointedMember = suppressed = undefined;
    draw();
  }
  function dismiss() {
    if (root.hidden) return false;
    if (!hovering && !focusing && (selectionDismissed || !chosen) && !pointedMember) return false;
    suppressed = hovering;
    hoverOrigin = undefined;
    hovering = focusing = pointedMember = focusedMember = undefined;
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
    replace(next: readonly RecordMark<N>[], bands: readonly { radius: number; label: string }[]) {
      if (root.contains(activeIn(surface))) surface.focus({ preventScroll: true });
      hovering = focusing = suppressed = pointedMember = focusedMember = undefined;
      hoverOrigin = undefined;
      records = new Map(next.map((entry) => [entry.node.id, entry]));
      groups = next.filter(({ style }) => style?.group).map(({ node }) => node.id);
      surface.classList.toggle("gn-room-for-rings", ringFan &&
        next.some(({ style }) => (style?.group?.members.length ?? 0) > 16));
      bandCaptions = bands.map(({ radius, label }) => {
        const caption = makeCaption(label);
        caption.label.classList.add("gn-caption-band");
        return { ...caption, radius };
      });
      countCaptions = next.flatMap(({ node, style }) => style?.group?.showCountCaption && hasCaption(style.group.countText)
        ? [{ id: node.id, ...makeCaption(style.group.countText, "count") }] : []);
      compoundCaptions = ringFan || countCaptions.length > 0 ||
        next.some(({ style }) => style?.group?.members.some(({ caption }) => hasCaption(caption)));
      captions = readableLabels ? [...next].sort((a, b) => roles[a.node.role] - roles[b.node.role])
        .map(({ node, style }) => ({ id: node.id, ...makeCaption(style?.label || node.label,
          node.role === "thread" || style?.group ? "nearby-node" : undefined) })) : [];
      fallbackCaptions = captions.filter(({ leader }) => leader !== undefined);
      scalarText = compoundCaptions || fallbackCaptions.length ? next.flatMap(({ mark, style }) => style
        ? [...mark.querySelectorAll<SVGElement>(".gn-mark-text:not(.gn-portrait-initials)")] : []) : [];
      labels.replaceChildren(...[...bandCaptions, ...captions].map(({ label }) => label));
      nodeBadges = next.flatMap(({ node, style }) => {
        const badges = networkIconBadges(style?.badges);
        if (!badges.length) return [];
        const chips = networkIconBadgeChips(doc, badges);
        chips.hidden = true;
        chips.dataset.networkBadges = node.id;
        return [{ id: node.id, chips }];
      });
      badgeLayer.replaceChildren(...nodeBadges.map(({ chips }) => chips));
      badgeBoxes = [];
      updateCompoundLabels();
    },
    select(id: string | undefined, reveal = false) {
      if (id !== chosen || reveal) {
        hovering = pointedMember = undefined;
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
      root.hidden = !enabled || (!readableLabels && !groups.length && !nodeBadges.length && !paintBandLabels);
      if (root.hidden) return;
      const changed = camera?.x !== next.x || camera.y !== next.y || camera.scale !== next.scale ||
        camera.width !== next.width || camera.height !== next.height || camera.radius !== next.radius;
      camera = next;
      chosen = selected;
      if (changed || refreshed) project();
      draw(refreshed, changed);
    },
  };
}
