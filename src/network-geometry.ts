import type { NetworkPoint } from "./network.js";

export function networkEdgeGeometry(
  { source, target, control }: { readonly source: NetworkPoint; readonly target: NetworkPoint; readonly control: NetworkPoint },
  radius: number,
) {
  const clip = (point: NetworkPoint, toward: NetworkPoint, opposite: NetworkPoint) => {
    let length = Math.hypot(toward.x - point.x, toward.y - point.y);
    if (length <= radius) {
      toward = opposite;
      length = Math.hypot(toward.x - point.x, toward.y - point.y);
    }
    return {
      x: point.x + (toward.x - point.x) / length * radius,
      y: point.y + (toward.y - point.y) / length * radius,
    };
  };
  const start = clip(source, control, target);
  const end = clip(target, control, source);
  const tangent = end.x === control.x && end.y === control.y ? start : control;
  const angle = Math.atan2(end.y - tangent.y, end.x - tangent.x) * 180 / Math.PI;
  return {
    path: `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`,
    arrow: `M ${-radius * 0.7} ${-radius * 0.32} L 0 0 L ${-radius * 0.7} ${radius * 0.32}`,
    transform: `translate(${end.x} ${end.y}) rotate(${angle})`,
  };
}
