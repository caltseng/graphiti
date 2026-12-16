import type { Result } from "./validation.js";

export type MotionLevel = "full" | "reduced" | "off";

export const motionDefaults = Object.freeze({
  entrance: true, feedback: true, dataChanges: true, trace: true, glide: true,
  stillGoing: false, playback: false, journeys: false, networkTime: false, stories: false,
  transitions: true, autoRotate: true,
});
export type MotionCapability = keyof typeof motionDefaults;
export type MotionOptions = { readonly level?: MotionLevel } & {
  readonly [K in MotionCapability]?: boolean;
};
export interface MotionOption { readonly motion?: MotionOptions; }
export interface MotionDiagnostic {
  readonly code: "invalid-motion";
  readonly field: string;
  readonly id: null;
  readonly message: string;
}
export interface MotionHandle {
  /** Replace the configuration; omitted properties return to their mount defaults. */
  setMotion(options?: MotionOptions): Result<undefined, MotionDiagnostic>;
}

export const motionTiming = Object.freeze({
  feedback: 120, change: 220, drill: 210, entrance: 600, stagger: 40, maxStagger: 600,
  reduced: 100, sequence: 2000, stillGoing: 3000,
});
export const motionEasing = Object.freeze({
  entrance: "cubic-bezier(.2,.7,.2,1)", move: "ease-in-out", reduced: "linear", legacyTransition: "ease-out",
});

export function resolveMotionLevel(level: MotionLevel, prefersReduced: boolean): MotionLevel {
  return level === "full" && prefersReduced ? "reduced" : level;
}

export function validateMotion(options: unknown): Result<MotionOptions, MotionDiagnostic> {
  const diagnostics: MotionDiagnostic[] = [];
  function reject(field: string, message: string) {
    diagnostics.push({ code: "invalid-motion", field, id: null, message });
  }
  if (options === undefined) return { ok: true, value: {} };
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    reject("motion", "Expected a motion options object.");
    return { ok: false, diagnostics };
  }
  const value = { ...options };
  for (const [key, setting] of Object.entries(value)) {
    if (key === "level") {
      if (setting !== undefined && setting !== "full" && setting !== "reduced" && setting !== "off") {
        reject("motion.level", 'Expected "full", "reduced", or "off".');
      }
    } else if (!Object.hasOwn(motionDefaults, key)) {
      reject(`motion.${key}`, "Unknown motion capability.");
    } else if (setting !== undefined && typeof setting !== "boolean") {
      reject(`motion.${key}`, "Expected a boolean.");
    }
  }
  return diagnostics.length ? { ok: false, diagnostics } : { ok: true, value };
}

export class MotionOptionsError extends TypeError {
  constructor(readonly diagnostics: readonly MotionDiagnostic[]) {
    super(diagnostics.map(({ field, message }) => `${field}: ${message}`).join(" "));
    this.name = "MotionOptionsError";
  }
}

export function checkedMotion(options: MotionOptions | undefined): MotionOptions {
  const result = validateMotion(options);
  if (!result.ok) throw new MotionOptionsError(result.diagnostics);
  return result.value;
}

/** Call setup only while enabled, and release its resources when it is disabled. */
export function motionEffect(setup: () => () => void) {
  let cleanup: (() => void) | undefined;
  return (enabled: boolean) => {
    if (enabled && !cleanup) cleanup = setup();
    if (!enabled && cleanup) {
      const release = cleanup;
      cleanup = undefined;
      release();
    }
  };
}

export function createMotion(
  win: Pick<Window, "matchMedia"> | null, initial: MotionOptions, legacyLevel: MotionLevel = "full",
) {
  let options = initial;
  let disposed = false;
  let preference: MediaQueryList | undefined;
  const level = () => resolveMotionLevel(options.level ?? legacyLevel, preference?.matches ?? false);
  const observers: { wanted: () => boolean; update: () => void }[] = [];
  const changed = () => {
    for (const observer of observers) observer.update();
  };
  const syncPreference = motionEffect(() => {
    preference = win?.matchMedia("(prefers-reduced-motion: reduce)");
    preference?.addEventListener("change", changed);
    return () => {
      preference?.removeEventListener("change", changed);
      preference = undefined;
    };
  });
  const sync = () => {
    syncPreference(!disposed && (options.level ?? legacyLevel) === "full" && observers.some(({ wanted }) => wanted()));
    changed();
  };
  return {
    level,
    configured(key: MotionCapability) { return options[key]; },
    enabled(key: MotionCapability) {
      return !disposed && level() !== "off" && (options[key] ?? motionDefaults[key]);
    },
    observe(key: MotionCapability | undefined, update: () => void) {
      observers.push({ wanted: () => key === undefined || (options[key] ?? motionDefaults[key]), update });
      sync();
    },
    setMotion(next?: MotionOptions): Result<undefined, MotionDiagnostic> {
      const result = validateMotion(next);
      if (!result.ok) return result;
      if (disposed) return { ok: false, diagnostics: [
        { code: "invalid-motion", field: "motion", id: null, message: "Cannot update a destroyed chart." },
      ] };
      options = result.value;
      sync();
      return { ok: true, value: undefined };
    },
    destroy() {
      disposed = true;
      observers.length = 0;
      syncPreference(false);
    },
  };
}

export type MotionController = ReturnType<typeof createMotion>;

/** Retarget from the last painted sample; never queue a second animation. */
export function interruptibleAnimation(win: Pick<Window, "requestAnimationFrame" | "cancelAnimationFrame" | "performance">,
  initial: number, paint: (value: number) => void) {
  let value = initial;
  let frame: number | undefined;
  const stop = () => {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
  };
  return {
    stop,
    to(target: number, duration: number, ease: (progress: number) => number = (progress) => progress,
      done?: () => void) {
      stop();
      const from = value;
      const start = win.performance.now();
      const tick = (now: number) => {
        const progress = duration > 0 ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
        value = progress === 1 ? target : from + (target - from) * ease(progress);
        frame = progress < 1 ? win.requestAnimationFrame(tick) : undefined;
        paint(value);
        if (progress === 1) done?.();
      };
      if (duration > 0) frame = win.requestAnimationFrame(tick);
      else tick(start);
    },
  };
}
