import type { NetworkPoint } from "./network.js";

export const memberRingCap = 40;
const inset = 23;

function ellipse(count: number, rx: number, ry: number, phase: number) {
  // Distribute along the perimeter, not by angle: tall rings otherwise crowd at their ends.
  const samples = 360;
  const arc = [0];
  let last = { x: rx, y: 0 };
  for (let i = 1; i <= samples; i++) {
    const angle = i * Math.PI * 2 / samples;
    const point = { x: rx * Math.cos(angle), y: ry * Math.sin(angle) };
    arc.push(arc[i - 1]! + Math.hypot(point.x - last.x, point.y - last.y));
    last = point;
  }
  let i = 1;
  return Array.from({ length: count }, (_, index) => {
    const distance = arc[samples]! * (index + phase) / count;
    while (arc[i]! < distance) i++;
    const fraction = (distance - arc[i - 1]!) / (arc[i]! - arc[i - 1]!);
    const angle = (i - 1 + fraction) * Math.PI * 2 / samples;
    return { x: rx * Math.cos(angle), y: ry * Math.sin(angle) };
  });
}

export function layoutMemberRings(count: number, width: number, height: number) {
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
  rings.forEach(({ x, y }, ring) => {
    let best: NetworkPoint[] = [];
    let bestGap = -1;
    const count = counts[ring]!;
    for (let step = 0; step < 12; step++) {
      const candidate = ellipse(count, x, y, (step + 3) % 12 / 12);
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
    points.push(...best);
  });
  const outer = rings.at(-1)!;
  return { points, rings, insetX: outer.x + inset, insetY: outer.y + inset };
}
