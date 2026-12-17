import { bindDataMotion } from "./data-motion.js";
import { svgEl } from "./dom.js";
import { motionTiming, type MotionController } from "./motion.js";

export type PieSector = { start: number; sweep: number; fill: string };
const mix = (a: number, b: number, progress: number) => a + (b - a) * progress;
const rotate = (angle: number): Keyframe => ({ transform: `rotate(${angle}rad)` });

export function bindPieDataMotion(marks: SVGGElement, key: string, motion: MotionController,
  capability: "dataChanges" | "transitions" = "dataChanges") {
  const drill = capability === "transitions";
  const effect = bindDataMotion(motion, capability, drill ? motionTiming.drill : motionTiming.change);
  const doc = marks.ownerDocument;
  let running: { clock: Animation; targets: Map<string, { from: PieSector; to: PieSector }>; from: number; to: number } | undefined;
  return {
    enabled: effect.enabled,
    stop: effect.stop,
    sample(sectors: ReadonlyMap<string, PieSector>, inner: number) {
      if (!running) return { sectors, inner };
      const progress = running.clock.effect?.getComputedTiming().progress ?? 0;
      return {
        sectors: new Map([...running.targets].map(([id, { from, to }]) => [id, {
          fill: to.fill, start: mix(from.start, to.start, progress), sweep: mix(from.sweep, to.sweep, progress),
        }])),
        inner: mix(running.from, running.to, progress),
      };
    },
    play(previous: ReadonlyMap<string, PieSector>, current: ReadonlyMap<string, PieSector>, oldInner: number, inner: number,
      count?: { tick: (progress: number) => void; finish: () => void }) {
      effect.stop();
      if (!effect.enabled() || (!previous.size && !current.size)) return;
      if (!count && oldInner === inner && previous.size === current.size && [...current].every(([id, item]) => {
        const old = previous.get(id);
        return old?.start === item.start && old.sweep === item.sweep && old.fill === item.fill;
      })) return;

      const layer = svgEl(doc, "g", { "pointer-events": "none" });
      if (drill) layer.classList.add("gp-drill-motion");
      const clip = (suffix: string, x: number) => {
        const id = `${key}-m4-${suffix}`;
        const mask = svgEl(doc, "clipPath", { id });
        mask.append(svgEl(doc, "rect", { x, y: -1.1, width: 1.1, height: 2.2 }));
        layer.append(mask);
        return `url(#${id})`;
      };
      const right = clip("right", 0), left = clip("left", -1.1);
      const hole = svgEl(doc, "mask", { id: `${key}-m4-hole`, x: -1.1, y: -1.1,
        width: 2.2, height: 2.2, maskUnits: "userSpaceOnUse" });
      const cut = svgEl(doc, "circle", { r: 1, fill: "black" });
      cut.style.transform = `scale(${inner})`;
      hole.append(svgEl(doc, "circle", { r: 1, fill: "white" }), cut);
      const disk = svgEl(doc, "g", { mask: `url(#${hole.id})` });
      layer.append(hole, disk);
      if (oldInner !== inner) effect.animate(cut, [{ transform: `scale(${oldInner})` },
        { transform: `scale(${inner})` }]);
      const targets = new Map<string, { from: PieSector; to: PieSector }>();
      for (const id of new Set([...previous.keys(), ...current.keys()])) {
        const old = previous.get(id), next = current.get(id);
        const from = old ?? { ...next!, sweep: 0 };
        const to = next ?? { ...from, start: from.start + from.sweep, sweep: 0 };
        targets.set(id, { from, to });
        // A rotating half plane intersects a fixed half plane to reveal up to 180 degrees.
        // Two halves support full rings without interpolating paths or measuring on each frame.
        for (const offset of [0, Math.PI]) {
          if (Math.max(from.sweep, to.sweep) <= offset) continue;
          const carrier = svgEl(doc, "g", { transform: `rotate(${(to.start + offset) * 180 / Math.PI})` });
          const fixed = svgEl(doc, "g", { "clip-path": right });
          const moving = svgEl(doc, "g");
          const shape = svgEl(doc, "circle", { r: 1, fill: to.fill });
          const clipped = svgEl(doc, "g", { "clip-path": left });
          clipped.append(shape);
          moving.append(clipped);
          fixed.append(moving);
          carrier.append(fixed);
          disk.append(carrier);
          effect.animate(carrier, [rotate(from.start + offset), rotate(to.start + offset)]);
          const angle = (sweep: number) => Math.min(Math.PI, Math.max(0, sweep - offset));
          const frames = [0, Math.PI].flatMap((bound) => {
            const at = (bound + offset - from.sweep) / (to.sweep - from.sweep);
            return at > 0 && at < 1 ? [{ ...rotate(bound), offset: at }] : [];
          }).sort((a, b) => a.offset - b.offset);
          moving.style.transform = `rotate(${angle(to.sweep)}rad)`;
          effect.animate(moving, [rotate(angle(from.sweep)), ...frames, rotate(angle(to.sweep))]);
          if (drill && from.fill !== to.fill && !from.fill.startsWith("url(") && !to.fill.startsWith("url(")) {
            effect.animate(shape, [{ fill: from.fill }, { fill: to.fill }]);
          }
        }
      }
      marks.after(layer);
      const win = doc.defaultView!;
      let frame: number | undefined;
      const clock = effect.animate(marks, [{ opacity: 0 }, { opacity: 0 }], () => {
        if (frame !== undefined) win.cancelAnimationFrame(frame);
        count?.finish();
        layer.remove();
        running = undefined;
      });
      running = { clock, targets, from: oldInner, to: inner };
      if (count) {
        const tick = () => {
          count.tick(clock.effect?.getComputedTiming().progress ?? 0);
          frame = win.requestAnimationFrame(tick);
        };
        tick();
      }
    },
  };
}
