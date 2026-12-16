import { motionEasing, motionTiming, type MotionController } from "./motion.js";
import { svgEl } from "./dom.js";

export function bindDataMotion(motion: MotionController) {
  const active = new Set<Animation>();
  const cleanup = new Set<() => void>();
  const stop = () => {
    for (const animation of active) animation.cancel();
    active.clear();
    for (const release of cleanup) release();
    cleanup.clear();
  };
  const enabled = () => motion.enabled("dataChanges") && motion.level() === "full";
  motion.observe("dataChanges", () => { if (!enabled()) stop(); });
  return {
    enabled, stop, running: () => active.size > 0,
    animate(node: Element, frames: Keyframe[], release?: () => void) {
      const animation = node.animate(frames, {
        duration: motionTiming.change, easing: motionEasing.move, fill: "backwards",
      });
      active.add(animation);
      if (release) cleanup.add(release);
      animation.onfinish = () => {
        active.delete(animation);
        if (release && cleanup.delete(release)) release();
      };
      return animation;
    },
  };
}

type Mark = readonly [key: string, node: HTMLElement | SVGElement, scaleOnly?: true];

export function bindDataFlip(motion: MotionController, marks: () => Iterable<Mark>, clip?: HTMLElement, scene?: SVGGElement) {
  const effect = bindDataMotion(motion);
  type Sample = { box: DOMRect; opacity: string; scale: string; rest: boolean;
    ghost?: { label: string | null; className: string };
    svg?: { mark: SVGElement; matrix: DOMMatrix } };
  const view = clip?.ownerDocument.defaultView;
  const visible = (box: DOMRect, bounds: DOMRect | undefined) => !bounds ||
    (box.right > bounds.left && box.left < bounds.right && box.bottom > bounds.top && box.top < bounds.bottom);
  return {
    ...effect,
    capture(leaves?: (key: string) => boolean) {
      if (!effect.enabled()) return;
      const bounds = clip?.getBoundingClientRect();
      const prior = new Map<string, Sample>();
      const running = effect.running();
      for (const [key, node, scaleOnly] of marks()) {
        const box = node.getBoundingClientRect();
        if (!visible(box, bounds)) continue;
        // Trace-dimmed marks keep their resting opacity in FLIPs and exit copies.
        const traced = !running && !scaleOnly && node.closest("[data-lineage-trace]") !== null;
        const style = running || scaleOnly || traced ? node.ownerDocument.defaultView!.getComputedStyle(node) : undefined;
        const sample: Sample = { box, opacity: style?.opacity ?? "1", scale: scaleOnly ? style!.scale : "none", rest: !running };
        // Playback hides future records; their exit copies must stay hidden too.
        if (!scaleOnly && clip && view && node instanceof view.HTMLElement && prior.size < 60 &&
            !node.closest("[data-gt-playback-future]")) {
          sample.ghost = { label: node.textContent, className: node.className };
        }
        if (scene && leaves?.(key) && "getScreenCTM" in node && typeof node.getScreenCTM === "function") {
          const matrix = node.getScreenCTM();
          if (matrix) {
            const mark = node.cloneNode(true) as SVGElement;
            mark.removeAttribute("transform");
            for (const { name } of [...mark.attributes]) {
              if (/^(data-|aria-|tabindex$|role$)/.test(name)) mark.removeAttribute(name);
            }
            sample.svg = { mark, matrix };
          }
        }
        prior.set(key, sample);
      }
      return prior;
    },
    play(prior: Map<string, Sample> | undefined) {
      effect.stop();
      if (!prior || !effect.enabled()) return;
      const bounds = clip?.getBoundingClientRect();
      const next = Array.from(marks(), ([key, node, scaleOnly]) => ({
        key, node, scaleOnly, box: node.getBoundingClientRect(),
      }));
      for (const { key, node, scaleOnly, box } of next) {
        const before = prior.get(key);
        prior.delete(key);
        if (!scaleOnly && !visible(box, bounds)) continue;
        if (scaleOnly) {
          const to = node.ownerDocument.defaultView!.getComputedStyle(node).scale;
          const from = before?.scale ?? "0";
          if (from !== to) effect.animate(node, [{ scale: from }, { scale: to }]);
          continue;
        }
        if (!before) {
          effect.animate(node, [{ opacity: 0 }, {}]);
          continue;
        }
        let dx = before.box.left - box.left, dy = before.box.top - box.top;
        if ("getScreenCTM" in node && typeof node.getScreenCTM === "function") {
          const matrix = node.getScreenCTM();
          if (matrix && matrix.a && matrix.d) {
            dx /= matrix.a;
            dy /= matrix.d;
          }
        }
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && (before.rest || before.opacity === "1")) continue;
        effect.animate(node, [{ translate: `${dx}px ${dy}px`, opacity: before.opacity }, { translate: "0px 0px" }]);
      }
      if (scene && [...prior.values()].some(({ svg }) => svg)) {
        const inverse = scene.getScreenCTM()?.inverse();
        if (inverse) {
          const exits = svgEl(scene.ownerDocument, "g", { "aria-hidden": "true", inert: "" });
          exits.style.pointerEvents = "none";
          for (const { svg, opacity } of prior.values()) {
            if (!svg) continue;
            svg.mark.style.transform = inverse.multiply(svg.matrix).toString();
            svg.mark.style.opacity = opacity;
            svg.mark.style.pointerEvents = "none";
            exits.append(svg.mark);
          }
          scene.append(exits);
          effect.animate(exits, [{ opacity: 1 }, { opacity: 0 }], () => exits.remove());
        }
      }
      if (!clip || !bounds || ![...prior.values()].some(({ ghost }) => ghost)) return false;
      const overlay = clip.ownerDocument.createElement("div");
      overlay.inert = true;
      overlay.setAttribute("aria-hidden", "true");
      Object.assign(overlay.style, { position: "fixed", left: `${bounds.left}px`, top: `${bounds.top}px`,
        width: `${bounds.width}px`, height: `${bounds.height}px`, overflow: "hidden", pointerEvents: "none", zIndex: "2" });
      for (const { ghost, box, opacity } of prior.values()) {
        if (!ghost) continue;
        const label = clip.ownerDocument.createElement("span");
        label.className = ghost.className;
        label.textContent = ghost.label;
        Object.assign(label.style, { position: "absolute", boxSizing: "border-box", overflow: "hidden", margin: "0",
          left: `${box.left - bounds.left}px`, top: `${box.top - bounds.top}px`, width: `${box.width}px`,
          height: `${box.height}px`, opacity, transform: "none", pointerEvents: "none" });
        overlay.append(label);
      }
      clip.after(overlay);
      effect.animate(overlay, [{ opacity: 1 }, { opacity: 0 }], () => overlay.remove());
      return true;
    },
  };
}
