import { motionEffect, motionTiming, type MotionController } from "./motion.js";

const svgNs = "http://www.w3.org/2000/svg";
const passes = 3;
const travel = 70;
let glints = 0;

/**
 * M9: a glint runs into each ongoing body's end arrow when it first comes into view, three 1 s passes
 * (3 s in total), then stops for good for that body. Only transform and opacity animate.
 */
export function bindStillGoing(svg: SVGSVGElement, win: Window, motion: MotionController) {
  const doc = svg.ownerDocument;
  const shown = new Set<string>();
  let scan: (() => void) | undefined;
  const effect = motionEffect(() => {
    const running = new Set<Animation>();
    const shimmer = (tip: SVGGraphicsElement) => {
      const id = tip.getAttribute("data-gt-ongoing");
      if (!id || shown.has(id) || !tip.isConnected) return;
      shown.add(id);
      const box = tip.getBBox();
      const vertical = svg.closest("[data-orientation]")?.getAttribute("data-orientation") === "vertical";
      const gradientId = `gt-still-going-${++glints}`;
      const group = doc.createElementNS(svgNs, "g");
      group.setAttribute("class", tip.classList.contains("gt-view-pin") ? "gt-still-going gt-view-pin" : "gt-still-going");
      const pin = tip.getAttribute("style");
      if (pin) group.setAttribute("style", pin);
      group.setAttribute("aria-hidden", "true");
      const gradient = doc.createElementNS(svgNs, "linearGradient");
      gradient.id = gradientId;
      if (vertical) {
        gradient.setAttribute("x2", "0");
        gradient.setAttribute("y2", "1");
      }
      for (const [offset, opacity] of [["0", "0"], [".5", ".9"], ["1", "0"]] as const) {
        const stop = doc.createElementNS(svgNs, "stop");
        stop.setAttribute("offset", offset);
        stop.setAttribute("stop-opacity", opacity);
        gradient.append(stop);
      }
      const glint = doc.createElementNS(svgNs, "rect");
      const [width, height] = vertical ? [5, 26] : [26, 5];
      const x = vertical ? box.x + box.width / 2 - 2.5 : box.x + box.width - travel;
      const y = vertical ? box.y + box.height - travel : box.y + box.height / 2 - 2.5;
      for (const [name, value] of Object.entries({ x, y, width, height, rx: 2.5, fill: `url(#${gradientId})` })) {
        glint.setAttribute(name, String(value));
      }
      group.append(gradient, glint);
      tip.parentNode?.insertBefore(group, tip.nextSibling);
      const along = vertical ? "translateY" : "translateX";
      const animation = glint.animate([
        { transform: `${along}(0)`, opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { transform: `${along}(${travel - (vertical ? height : width)}px)`, opacity: 0 },
      ], { duration: motionTiming.stillGoing / passes, iterations: passes, easing: "ease-in-out" });
      running.add(animation);
      const release = () => {
        running.delete(animation);
        group.remove();
      };
      animation.finished.then(release, release);
    };
    const observer = new (win as Window & typeof globalThis).IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        shimmer(entry.target as SVGGraphicsElement);
      }
    });
    scan = () => {
      // A retained arrow may have moved since its last intersection was queued.
      observer.disconnect();
      observer.takeRecords();
      for (const tip of svg.querySelectorAll<SVGGraphicsElement>("[data-gt-ongoing]")) {
        const id = tip.getAttribute("data-gt-ongoing");
        if (id && !shown.has(id)) observer.observe(tip);
      }
    };
    scan();
    return () => {
      scan = undefined;
      observer.disconnect();
      for (const animation of running) animation.cancel();
    };
  });
  const sync = () => effect(motion.enabled("stillGoing") && motion.level() === "full");
  motion.observe("stillGoing", sync);
  return {
    /** Watch the arrows of a fresh paint; a body already cued is never cued again. */
    painted() { scan?.(); },
    destroy() { effect(false); },
  };
}
