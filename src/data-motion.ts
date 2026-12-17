import { motionEasing, motionTiming, type MotionCapability, type MotionController } from "./motion.js";
import { svgEl } from "./dom.js";

/** M4 keyed motion; stories reuse it under their own key and orientation timing. */
export function bindDataMotion(motion: MotionController, capability: MotionCapability = "dataChanges",
  duration: number = motionTiming.change) {
  const active = new Set<Animation>();
  const cleanup = new Set<() => void>();
  const pending = new Set<() => void>();
  const stop = () => {
    for (const cancel of pending) cancel();
    pending.clear();
    for (const animation of active) animation.cancel();
    active.clear();
    for (const release of cleanup) release();
    cleanup.clear();
  };
  const enabled = () => motion.enabled(capability) && motion.level() === "full";
  motion.observe(capability, () => { if (!enabled()) stop(); });
  return {
    enabled, stop, running: () => active.size > 0 || pending.size > 0,
    /**
     * Run start two frames later, after a frame with no work of ours, so a render frame that overran vsync
     * can recover before animation setup lands. Cancel undoes any interim state if stopped first.
     */
    later(win: Pick<Window, "requestAnimationFrame" | "cancelAnimationFrame">, start: () => void, cancel: () => void) {
      const abort = () => {
        win.cancelAnimationFrame(frame);
        cancel();
      };
      let frame = win.requestAnimationFrame(() => {
        frame = win.requestAnimationFrame(() => {
          pending.delete(abort);
          start();
        });
      });
      pending.add(abort);
    },
    animate(node: Element, frames: Keyframe[], release?: () => void) {
      const animation = node.animate(frames, {
        duration, easing: motionEasing.move, fill: "backwards",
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

/**
 * deferStart holds each mark's first keyframe inline, and exit copies at full opacity, for the update frame and
 * the frame after it, then starts the animations, so animation setup and layer creation stay out of the frame
 * that renders the change and out of the frame it may overrun into.
 */
export function bindDataFlip(motion: MotionController, marks: () => Iterable<Mark>, clip?: HTMLElement, scene?: SVGGElement,
  { deferStart = false, capability = "dataChanges" as MotionCapability, duration = motionTiming.change as number } = {}) {
  const effect = bindDataMotion(motion, capability, duration);
  type Sample = { box: DOMRect; opacity: string; scale: string; rest: boolean;
    ghost?: { label: string | null; className: string };
    svg?: { mark: SVGElement; matrix: DOMMatrix } };
  const view = clip?.ownerDocument.defaultView;
  // Marks this FLIP is holding or animating; only they need computed values when it is interrupted.
  const moving = new Set<Element>();
  const visible = (box: DOMRect, bounds: DOMRect | undefined) => !bounds ||
    (box.right > bounds.left && box.left < bounds.right && box.bottom > bounds.top && box.top < bounds.bottom);
  return {
    ...effect,
    capture(leaves?: (key: string) => boolean) {
      if (!effect.enabled()) return;
      const bounds = clip?.getBoundingClientRect();
      const prior = new Map<string, Sample>();
      const flipping = effect.running();
      for (const [key, node, scaleOnly] of marks()) {
        const box = node.getBoundingClientRect();
        if (!visible(box, bounds)) continue;
        const running = flipping && moving.has(node);
        // Trace- and story-dimmed marks keep their resting opacity in FLIPs and exit copies.
        const traced = !running && !scaleOnly && node.closest("[data-lineage-trace], [data-gt-story-step]") !== null;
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
      moving.clear();
      if (!prior || !effect.enabled()) return;
      const bounds = clip?.getBoundingClientRect();
      const next = Array.from(marks(), ([key, node, scaleOnly]) => ({
        key, node, scaleOnly, box: node.getBoundingClientRect(),
      }));
      const held: { node: HTMLElement | SVGElement; frames: Keyframe[]; opacity: string; translate: string;
        transition: string }[] = [];
      const start = (node: HTMLElement | SVGElement, frames: Keyframe[]) => {
        moving.add(node);
        if (!deferStart) {
          effect.animate(node, frames);
          return;
        }
        const first = frames[0] ?? {};
        held.push({ node, frames, opacity: node.style.opacity, translate: node.style.translate,
          transition: node.style.transition });
        // Feedback CSS transitions would otherwise ease the held value in instead of showing it.
        node.style.transition = "none";
        if (first.opacity !== undefined) node.style.opacity = String(first.opacity);
        if (first.translate !== undefined) node.style.translate = String(first.translate);
      };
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
          start(node, [{ opacity: 0 }, {}]);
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
        start(node, [{ translate: `${dx}px ${dy}px`, opacity: before.opacity }, { translate: "0px 0px" }]);
      }
      // Exit copies show at full opacity in the update frame; with deferStart their fades (and layers) start later too.
      const fades: Element[] = [];
      const fadeOut = (node: Element) => effect.animate(node, [{ opacity: 1 }, { opacity: 0 }], () => node.remove());
      const fade = (node: Element) => { if (deferStart) fades.push(node); else fadeOut(node); };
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
          fade(exits);
        }
      }
      const ghosts = [...prior.values()].some(({ ghost }) => ghost);
      if (clip && bounds && ghosts) {
        const overlay = clip.ownerDocument.createElement("div");
        overlay.inert = true;
        overlay.setAttribute("aria-hidden", "true");
        Object.assign(overlay.style, { position: "fixed", left: `${bounds.left}px`, top: `${bounds.top}px`,
          width: `${bounds.width}px`, height: `${bounds.height}px`, overflow: "hidden", pointerEvents: "none", zIndex: "2",
          // Ghosts have fixed boxes; containment keeps their style and layout out of the update frame's tree.
          contain: "strict" });
        for (const { ghost, box, opacity } of prior.values()) {
          if (!ghost) continue;
          const label = clip.ownerDocument.createElement("span");
          label.className = ghost.className;
          label.textContent = ghost.label;
          Object.assign(label.style, { position: "absolute", boxSizing: "border-box", overflow: "hidden", margin: "0",
            left: `${box.left - bounds.left}px`, top: `${box.top - bounds.top}px`, width: `${box.width}px`,
            height: `${box.height}px`, opacity, transform: "none", pointerEvents: "none", contain: "strict" });
          overlay.append(label);
        }
        clip.after(overlay);
        fade(overlay);
      }
      const win = (held[0]?.node ?? fades[0])?.ownerDocument.defaultView;
      if (win) {
        effect.later(win, () => {
          for (const { node, frames, opacity, translate, transition } of held) {
            node.style.opacity = opacity;
            node.style.translate = translate;
            // Keep transitions off until the animation ends so none runs beneath it.
            effect.animate(node, frames, () => { node.style.transition = transition; });
          }
          fades.forEach(fadeOut);
        }, () => {
          for (const { node, opacity, translate, transition } of held) {
            node.style.opacity = opacity;
            node.style.translate = translate;
            node.style.transition = transition;
            for (const animation of node.getAnimations()) {
              if ("transitionProperty" in animation) animation.cancel();
            }
          }
          for (const node of fades) node.remove();
        });
      }
      return Boolean(clip && bounds && ghosts);
    },
  };
}
