import { button, el } from "./dom.js";
import type { MotionController } from "./motion.js";
import type { Result } from "./validation.js";

/**
 * One host-defined story step. Charts narrow `view` and `selection` to their own state; a field
 * that is omitted keeps the chart's current value, and `selection: null` clears it.
 */
export interface StoryStep<View, Selection> {
  readonly title?: string;
  /** Announced politely and listed with the step. Plain text, never HTML. */
  readonly caption: string;
  readonly view?: View;
  readonly selection?: Selection | null;
  /** Record IDs kept prominent while everything else steps back. Omit for no emphasis. */
  readonly highlights?: readonly string[];
}

export interface StoryOptions {
  /**
   * One host element per step, in step order. A step starts when its element reaches the middle
   * band of the scroll root; scrolling back starts the earlier step again.
   */
  readonly triggers?: readonly Element[];
  /** Scroll container that holds the triggers. Default: the document viewport. */
  readonly scrollRoot?: Element | Document | null;
  /** Accessible name of the step list. Default `Story`. */
  readonly label?: string;
}

export interface StoryDiagnostic {
  readonly code: "invalid-story";
  readonly field: string;
  readonly id: null;
  readonly message: string;
}

export interface StoryHandle<Step> {
  /**
   * Replace the story and return to its unstarted state. Invalid steps return diagnostics and
   * leave the current story unchanged. Accepted while `stories` is off; nothing runs until it is on.
   */
  set(steps: readonly Step[], options?: StoryOptions): Result<undefined, StoryDiagnostic>;
  /** Show a step by index. Returns false if unavailable, including when the chart no longer accepts the step. */
  go(index: number): boolean;
  next(): boolean;
  previous(): boolean;
  /** Index of the shown step, or null before the first step and while stories are off. */
  current(): number | null;
  /** Remove the story and its list; the chart keeps the view it has reached. */
  clear(): void;
}

export type StoryReject = (field: string, message: string) => void;

export type StoryAdapter<Step> = {
  /** Check chart-specific fields of a step against the current chart; `earlier` are the steps before it. */
  check(step: Step, field: string, reject: StoryReject, earlier: readonly Step[]): void;
  /** Stop a running step transition at its current value. */
  interrupt(): void;
  /** Remove story-owned emphasis when the story ends or stories turn off. */
  release(): void;
} & ({
  /**
   * Show a step. `animate` is true only at motion level full; reduced motion jumps. The story
   * publishes the step before calling this, so synchronous observers already see it. Kept for the
   * timeline; new adapters use `tryShow` so a step that cannot be shown is never published.
   */
  show(step: Step, animate: boolean, earlier: readonly Step[]): void;
  tryShow?: never;
} | {
  /** Apply a step, refuse it, or return a notification to run after progress is published. */
  tryShow(step: Step, animate: boolean, earlier: readonly Step[], isCurrent: () => boolean): boolean | (() => void);
});

const stepKeys = new Set(["title", "caption", "view", "selection", "highlights"]);

export function validateStory<Step>(steps: unknown, options: unknown, check: StoryAdapter<Step>["check"]):
  Result<{ steps: readonly Step[]; options: StoryOptions }, StoryDiagnostic> {
  const diagnostics: StoryDiagnostic[] = [];
  const reject: StoryReject = (field, message) => diagnostics.push({ code: "invalid-story", field, id: null, message });
  if (!Array.isArray(steps)) {
    reject("steps", "Expected an array of story steps.");
    return { ok: false, diagnostics };
  }
  steps.forEach((step: unknown, index) => {
    const field = `steps[${index}]`;
    if (step === null || typeof step !== "object" || Array.isArray(step)) {
      reject(field, "Expected a story step object.");
      return;
    }
    for (const key of Object.keys(step)) if (!stepKeys.has(key)) reject(`${field}.${key}`, "Unknown story step field.");
    const { title, caption, highlights } = step as Record<string, unknown>;
    if (typeof caption !== "string" || !caption.trim()) reject(`${field}.caption`, "Expected a non-empty caption.");
    if (title !== undefined && (typeof title !== "string" || !title.trim())) reject(`${field}.title`, "Expected a non-empty title.");
    if (highlights !== undefined && (!Array.isArray(highlights) || highlights.some((id) => typeof id !== "string"))) {
      reject(`${field}.highlights`, "Expected an array of record IDs.");
    }
    check(step as Step, field, reject, steps.slice(0, index) as Step[]);
  });
  if (options !== undefined && (options === null || typeof options !== "object" || Array.isArray(options))) {
    reject("options", "Expected story options.");
    return { ok: false, diagnostics };
  }
  const { triggers, scrollRoot, label } = (options ?? {}) as Record<string, unknown>;
  if (triggers !== undefined) {
    if (!Array.isArray(triggers) || triggers.some((trigger) => !(trigger && typeof trigger === "object" &&
        (trigger as Node).nodeType === 1))) {
      reject("options.triggers", "Expected an array of elements.");
    } else if (triggers.length !== steps.length || new Set(triggers).size !== triggers.length) {
      reject("options.triggers", "Expected one distinct trigger element per step.");
    }
  }
  if (scrollRoot !== undefined && scrollRoot !== null && !(typeof scrollRoot === "object" &&
      [1, 9].includes((scrollRoot as Node).nodeType))) {
    reject("options.scrollRoot", "Expected an element or document.");
  }
  if (label !== undefined && (typeof label !== "string" || !label.trim())) reject("options.label", "Expected a non-empty label.");
  if (diagnostics.length) return { ok: false, diagnostics };
  return { ok: true, value: { steps: Object.freeze([...steps]) as readonly Step[], options: { ...(options ?? {}) } } };
}

/**
 * Shared M3 scroll-story controller. While `stories` is off (or motion level is off) it keeps only
 * the accepted steps: no list, live region, observer, listeners or emphasis.
 */
export function bindStory<Step extends StoryStep<unknown, unknown>>(
  root: HTMLElement, settings: MotionController, adapter: StoryAdapter<Step>, place: (panel: HTMLElement) => void,
  prefix: string,
) {
  const doc = root.ownerDocument;
  let steps: readonly Step[] = [];
  let options: StoryOptions = {};
  let index: number | null = null;
  let checkedProgress = 0;
  let navigation: symbol | undefined;
  let destroyed = false;
  let mounted: {
    panel: HTMLElement; buttons: HTMLButtonElement[]; previous: HTMLButtonElement; next: HTMLButtonElement;
    position: HTMLElement; caption: HTMLElement; dispose(): void;
  } | undefined;

  const text = (step: Step) => step.title ? `${step.title}: ${step.caption}` : step.caption;

  function mount() {
    const abort = new AbortController();
    const { signal } = abort;
    const panel = el(doc, "nav", `${prefix}-story`);
    panel.setAttribute("aria-label", options.label ?? "Story");
    const bar = el(doc, "div", `${prefix}-story-bar`);
    const previous = button(doc, "Previous step", () => { move(-1); }, signal);
    const next = button(doc, "Next step", () => { move(1); }, signal);
    const position = el(doc, "span", `${prefix}-story-position`);
    position.setAttribute("aria-hidden", "true");
    bar.append(previous, position, next);
    const caption = el(doc, "p", `${prefix}-story-caption`);
    caption.setAttribute("role", "status");
    caption.setAttribute("aria-live", "polite");
    caption.setAttribute("aria-atomic", "true");
    const details = el(doc, "details", `${prefix}-story-list`);
    const list = el(doc, "ol");
    const buttons = steps.map((step, at) => {
      const item = el(doc, "li");
      const control = button(doc, "", () => { go(at); }, signal);
      if (step.title) control.append(el(doc, "strong", "", step.title), " ");
      control.append(step.caption);
      item.append(control);
      list.append(item);
      return control;
    });
    details.append(el(doc, "summary", "", "Story steps"), list);
    panel.append(bar, caption, details);
    place(panel);
    // Reader input on the chart stops a step transition where it is; the story controls retarget instead.
    const interrupt = (event: Event) => {
      if (!event.composedPath().includes(panel)) adapter.interrupt();
    };
    for (const type of ["pointerdown", "wheel", "keydown"]) {
      root.addEventListener(type, interrupt, { signal, capture: true, passive: true });
    }
    let observer: IntersectionObserver | undefined;
    const triggers = options.triggers;
    const IO = doc.defaultView?.IntersectionObserver;
    if (triggers?.length && IO) {
      const order = new Map(triggers.map((trigger, at) => [trigger, at]));
      observer = new IO((entries) => {
        // Of the triggers crossing the middle band in this batch, the last in step order wins.
        let reached: number | undefined;
        for (const entry of entries) {
          const at = order.get(entry.target);
          if (entry.isIntersecting && at !== undefined && (reached === undefined || at > reached)) reached = at;
        }
        if (reached !== undefined) go(reached);
      }, { root: options.scrollRoot ?? null, rootMargin: "-45% 0px -45% 0px" });
      for (const trigger of triggers) observer.observe(trigger);
    }
    mounted = { panel, buttons, previous, next, position, caption, dispose() {
      observer?.disconnect();
      abort.abort();
      panel.remove();
    } };
    paintControls();
  }

  function paintControls() {
    if (!mounted) return;
    const { buttons, previous, next, position } = mounted;
    buttons.forEach((control, at) => {
      if (at === index) control.setAttribute("aria-current", "step");
      else control.removeAttribute("aria-current");
    });
    previous.disabled = index === null || index === 0;
    next.disabled = index === steps.length - 1;
    position.textContent = index === null ? `${steps.length} steps` : `Step ${index + 1} of ${steps.length}`;
  }

  function unmount() {
    if (!mounted) return;
    mounted.dispose();
    mounted = undefined;
    index = null;
    adapter.interrupt();
    adapter.release();
  }

  const enabled = () => !destroyed && settings.enabled("stories") && steps.length > 0;

  function sync() {
    if (enabled() === Boolean(mounted)) return;
    if (mounted) unmount();
    else mount();
  }

  function go(at: number): boolean {
    if (!mounted || !Number.isInteger(at) || at < 0 || at >= steps.length) return false;
    if (adapter.tryShow) {
      const panel = mounted;
      const step = steps[at]!;
      const progress = checkedProgress;
      const isCurrent = () => mounted === panel && checkedProgress === progress;
      const applied = adapter.tryShow(step, settings.level() === "full", steps.slice(0, at), isCurrent);
      if (!applied || !isCurrent()) return false;
      checkedProgress++;
      index = at;
      paintControls();
      if (panel.caption.textContent !== text(step)) panel.caption.textContent = text(step);
      if (typeof applied === "function") applied();
      return true;
    }
    if (at === index) return true;
    const step = steps[at]!;
    const panel = mounted;
    const previousNavigation = navigation;
    const attempt = Symbol();
    const shown = index;
    const shownCaption = panel.caption.textContent;
    navigation = attempt;
    index = at;
    paintControls();
    panel.caption.textContent = text(step);
    try {
      adapter.show(step, settings.level() === "full", steps.slice(0, at));
    } catch (error) {
      // A synchronous host callback can replace the story or navigate again before throwing.
      if (mounted === panel && navigation === attempt) {
        navigation = previousNavigation;
        index = shown;
        paintControls();
        panel.caption.textContent = shownCaption;
      }
      throw error;
    }
    return true;
  }

  function move(delta: number) {
    return go(index === null ? (delta > 0 ? 0 : steps.length - 1) : index + delta);
  }

  settings.observe("stories", sync);

  return {
    handle: {
      set(next: readonly Step[], nextOptions?: StoryOptions): Result<undefined, StoryDiagnostic> {
        if (destroyed) {
          return { ok: false, diagnostics: [{ code: "invalid-story", field: "steps", id: null,
            message: "Cannot update a destroyed chart." }] };
        }
        const result = validateStory<Step>(next, nextOptions, adapter.check);
        if (!result.ok) return result;
        unmount();
        ({ steps, options } = result.value);
        sync();
        return { ok: true, value: undefined };
      },
      go,
      next: () => move(1),
      previous: () => move(-1),
      current: () => mounted ? index : null,
      clear() {
        unmount();
        steps = [];
        options = {};
      },
    } satisfies StoryHandle<Step>,
    /** The shown step, for repaints that rebuild marks. */
    shown: (): Step | undefined => mounted && index !== null ? steps[index] : undefined,
    resetProgress() {
      checkedProgress++;
      if (!mounted || index === null) return;
      index = null;
      paintControls();
      mounted.caption.textContent = "";
    },
    destroy() {
      unmount();
      destroyed = true;
      steps = [];
    },
  };
}
