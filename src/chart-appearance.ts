import { motionEasing, motionEffect, motionTiming, type MotionController } from "./motion.js";

type EntranceMark = { node: Element; from: Keyframe; delay: number; duration: number };
const inputEvents = ["pointerdown", "pointerover", "focusin", "keydown", "wheel", "click"] as const;

export function chartEntrance(root: HTMLElement, motion: MotionController) {
  const animations = new Set<Animation>();
  const win = root.ownerDocument.defaultView;
  let frame: number | undefined;
  let release: (() => void) | undefined;
  const finish = () => {
    for (const event of inputEvents) root.removeEventListener(event, cancel, true);
    root.removeAttribute("data-graphiti-entrance");
    release?.();
    release = undefined;
  };
  function cancel() {
    if (frame !== undefined) {
      win?.cancelAnimationFrame(frame);
      frame = undefined;
      root.removeAttribute("data-graphiti-entrance-pending");
    }
    for (const animation of animations) {
      animation.onfinish = null;
      animation.cancel();
    }
    animations.clear();
    finish();
  }
  const enabled = () => motion.enabled("entrance") && motion.level() === "full";
  motion.observe("entrance", () => { if (!enabled()) cancel(); });
  return {
    enabled,
    cancel,
    play(build: (cleanup: (callback: () => void) => void) => readonly EntranceMark[], defer = false) {
      cancel();
      if (!enabled()) return;
      for (const event of inputEvents) root.addEventListener(event, cancel, { capture: true, passive: true });
      const start = () => {
        frame = undefined;
        root.removeAttribute("data-graphiti-entrance-pending");
        // Entrance-only transform references stay off the steady state and zoom morphs.
        root.setAttribute("data-graphiti-entrance", "");
        try {
          for (const { node, from, delay, duration } of build((callback) => { release = callback; })) {
            const animation = node.animate([{ ...from, offset: 0 }, { offset: 1 }], {
              duration, delay, easing: motionEasing.entrance, fill: "backwards",
            });
            animations.add(animation);
            animation.onfinish = () => {
              animations.delete(animation);
              if (!animations.size) finish();
            };
          }
        } catch (error) {
          cancel();
          throw error;
        }
        if (!animations.size) finish();
      };
      if (defer && win) {
        // Let the timeline's initial layout and paint finish before promoting animated marks.
        root.setAttribute("data-graphiti-entrance-pending", "");
        frame = win.requestAnimationFrame(() => { frame = win.requestAnimationFrame(start); });
      } else start();
    },
  };
}

export function entranceSequence(root: ParentNode, selector: string, from: Keyframe,
  start = 0, duration = 360, stagger = 240): EntranceMark[] {
  const nodes = [...root.querySelectorAll(selector)];
  const step = Math.min(motionTiming.stagger, stagger / Math.max(1, nodes.length - 1));
  return nodes.map((node, index) => ({ node, from, delay: start + index * step, duration }));
}

export function chartFeedback(root: HTMLElement, motion: MotionController, sync?: (enabled: boolean) => void) {
  motion.observe("feedback", () => {
    const enabled = motion.enabled("feedback");
    root.toggleAttribute("data-graphiti-feedback", enabled);
    root.toggleAttribute("data-graphiti-feedback-full", enabled && motion.level() === "full");
    sync?.(enabled);
  });
}

export function edgeFeedback(root: HTMLElement, motion: MotionController,
  identify: (target: EventTarget | null) => string | undefined,
  classify: (key: string) => Iterable<readonly [Element, boolean]>,
) {
  let clear = () => {};
  let hold = (_held: boolean) => {};
  const active = motionEffect(() => {
    let hover: string | undefined, focus: string | undefined, current: string | undefined;
    // While held, pointer boundary churn leaves the feedback as it is; a mouse resyncs on its next move and
    // a lifted touch clears once the hold ends.
    let held = false, stale = false, lifted = false;
    const marked = new Set<Element>();
    const reset = () => {
      for (const edge of marked) edge.removeAttribute("data-graphiti-edge-feedback");
      marked.clear();
      current = undefined;
    };
    const paint = () => {
      const next = hover ?? focus;
      if (next === current) return;
      reset();
      current = next;
      if (next === undefined) return;
      for (const [edge, linked] of classify(next)) {
        edge.setAttribute("data-graphiti-edge-feedback", linked ? "linked" : "muted");
        marked.add(edge);
      }
    };
    const point = (next: string | undefined) => {
      if (held) stale = true;
      else { stale = false; hover = next; paint(); }
    };
    const over = (e: PointerEvent) => { if (e.pointerType !== "touch") point(identify(e.target)); };
    const out = (e: PointerEvent) => { if (e.pointerType !== "touch") point(identify(e.relatedTarget)); };
    const press = (e: PointerEvent) => point(identify(e.target));
    const release = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      hover = undefined;
      if (held) lifted = true;
      else paint();
    };
    const move = (e: PointerEvent) => { if (stale && e.pointerType !== "touch") point(identify(e.target)); };
    const focusIn = (e: Event) => { focus = identify(e.target); paint(); };
    const focusOut = (e: FocusEvent) => { focus = identify(e.relatedTarget); paint(); };
    const input = new AbortController();
    const options = { signal: input.signal, passive: true };
    root.addEventListener("pointerover", over, options);
    root.addEventListener("pointerout", out, options);
    root.addEventListener("pointermove", move, options);
    root.addEventListener("pointerdown", press, options);
    root.addEventListener("pointerup", release, options);
    root.addEventListener("pointercancel", release, options);
    root.addEventListener("focusin", focusIn, options);
    root.addEventListener("focusout", focusOut, options);
    root.addEventListener("change", focusIn, options);
    clear = () => { hover = focus = undefined; reset(); };
    hold = (next) => {
      held = next;
      if (held || !lifted) return;
      lifted = false;
      paint();
    };
    focus = identify(root.ownerDocument.activeElement);
    paint();
    return () => { input.abort(); clear(); clear = () => {}; hold = () => {}; };
  });
  chartFeedback(root, motion, active);
  /** `hold` keeps feedback steady while a gesture moves marks under the pointer. */
  return { clear: () => clear(), hold: (held: boolean) => hold(held), destroy: () => active(false) };
}
