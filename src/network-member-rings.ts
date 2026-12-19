import type { NetworkPoint } from "./network.js";

export const memberRingCap = 40;
const inset = 23;
const spacing = 46;
type KeepOut = NetworkPoint & { r: number };

function ellipse(count: number, rx: number, ry: number, phase: number, avoid: readonly KeepOut[] = []) {
  // Distribute along the perimeter, not by angle: tall rings otherwise crowd at their ends.
  const samples = 360;
  const points = Array.from({ length: samples + 1 }, (_, i) =>
    ({ x: rx * Math.cos(i * Math.PI * 2 / samples), y: ry * Math.sin(i * Math.PI * 2 / samples) }));
  // Keep-outs (marks that stay emphasized) leave gaps in the ring; members share the remaining arc.
  const blocked = points.map((point) => avoid.some(({ x, y, r }) => Math.hypot(point.x - x, point.y - y) < r));
  const gap = blocked.some(Boolean) && !blocked.every(Boolean);
  const start = gap ? blocked.findIndex((value, i) => !value && blocked[(i + samples - 1) % samples]) : 0;
  const arc = [0];
  for (let step = 1; step <= samples; step++) {
    const a = (start + step - 1) % samples, b = (start + step) % samples;
    const free = !gap || (!blocked[a] && !blocked[b]);
    arc.push(arc[step - 1]! + (free ? Math.hypot(points[b]!.x - points[a]!.x, points[b]!.y - points[a]!.y) : 0));
  }
  let i = 1;
  const result = Array.from({ length: count }, (_, index) => {
    const distance = arc[samples]! * (index + (gap ? 0.5 : phase)) / count;
    while (i < samples && arc[i]! < distance) i++;
    const span = arc[i]! - arc[i - 1]!;
    const fraction = span ? (distance - arc[i - 1]!) / span : 0;
    const angle = ((start + i - 1 + fraction) % samples) * Math.PI * 2 / samples;
    return { x: rx * Math.cos(angle), y: ry * Math.sin(angle) };
  });
  return { points: result, length: arc[samples]!, gap };
}

export function layoutMemberRings(count: number, width: number, height: number, avoid: readonly KeepOut[] = []) {
  const counts = count <= 16 ? [count] : count <= 23 ? [6, count - 6] : [6, 13, count - 19];
  const limitX = Math.max(1, width / 2 - inset);
  const limitY = Math.max(1, height / 2 - inset);
  const squeeze = Math.max(0, Math.min(1, (157 - limitX) / 39));
  const radii = counts.length === 1 ? [Math.max(48, count * 8)]
    : counts.length === 2 ? [54, Math.max(106, counts[1]! * 8)] : [49 - 9 * squeeze, 103 - 4 * squeeze, 157];
  const max = radii.at(-1)!;
  const narrow = Math.max(0, 1 - limitX / max);
  const rings = radii.map((r, index) => ({
    x: Math.min(r, limitX * r / max),
    y: Math.min(limitY, r + (index + 1) * (counts.length === 3 ? 78 : 56) * narrow),
  }));
  const points: NetworkPoint[] = [];
  rings.forEach((ring, index) => {
    const count = counts[index]!;
    let placed = ellipse(count, ring.x, ring.y, 0, avoid);
    // A single ring grows, within the map, until the gap leaves members a full target apart.
    while (placed.gap && rings.length === 1 && placed.length / count < spacing && (ring.x < limitX || ring.y < limitY)) {
      ring.x = Math.min(limitX, ring.x + 4);
      ring.y = Math.min(limitY, ring.y + 4);
      placed = ellipse(count, ring.x, ring.y, 0, avoid);
    }
    let best = placed.points;
    if (!placed.gap) {
      let bestGap = -1;
      for (let step = 0; step < 12; step++) {
        const candidate = ellipse(count, ring.x, ring.y, (step + 3) % 12 / 12).points;
        let gap = Infinity;
        candidate.forEach((point, i) => {
          for (const other of [...points, ...candidate.slice(0, i)]) {
            gap = Math.min(gap, (point.x - other.x) ** 2 + (point.y - other.y) ** 2);
          }
        });
        if (gap > bestGap) {
          best = candidate;
          bestGap = gap;
        }
      }
    }
    points.push(...best);
  });
  const outer = rings.at(-1)!;
  return { points, rings, insetX: outer.x + inset, insetY: outer.y + inset };
}
