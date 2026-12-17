import type { Result } from "./validation.js";

export type MotionLevel = "full" | "reduced" | "off";

export const motionDefaults = Object.freeze({
  entrance: true, feedback: true, dataChanges: true, trace: true, glide: true,
  stillGoing: false, playback: false, journeys: false, networkTime: false, stories: false,
  transitions: true, autoRotate: true, compactPlayback: false,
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
  feedback: 120, change: 220, drill: 360, entrance: 600, stagger: 40, maxStagger: 600,
  reduced: 100, sequence: 2000, stillGoing: 3000,
  /** M3 orientation move between story steps. */
  story: 650,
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

export interface GlidePoint { readonly x: number; readonly y: number; }
export interface GlideBounds { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number; }
export interface GlideTarget {
  /** Rest limits; a released or coasting point outside them bounces back. Use ±Infinity for none. */
  readonly bounds: GlideBounds;
  /** Rest point for a point inside the bounds, such as a round calendar unit. */
  settle?(point: GlidePoint): GlidePoint;
  paint(point: GlidePoint): void;
  done(point: GlidePoint): void;
}

export const glideTiming = Object.freeze({
  /** Velocity window and the pause after which a release no longer throws. */
  sample: 100, rest: 60, coast: 1200, settle: 220, wheelIdle: 260,
  /** Per-16.7 ms frame: friction inside the bounds, spring and damping outside, drag resistance past them. */
  friction: 0.94, spring: 0.18, damping: 0.62, resistance: 0.35, maxSpeed: 2.4,
});
const frameMs = 1000 / 60;

/** Inertial pan that coasts from a release, bounces softly back inside its bounds, then eases to rest. */
export function createGlide(win: Pick<Window, "requestAnimationFrame" | "cancelAnimationFrame" | "performance">) {
  const samples: { time: number; x: number; y: number }[] = [];
  let frame: number | undefined;
  let current: GlidePoint | undefined;
  const stop = () => {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
    const at = current;
    current = undefined;
    return at;
  };
  const inside = (value: number, min: number, max: number) => value >= min - 0.5 && value <= max + 0.5;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  return {
    get active() { return frame !== undefined; },
    track(point: GlidePoint) {
      const time = win.performance.now();
      samples.push({ time, ...point });
      while (samples.length > 2 && time - samples[0]!.time > glideTiming.sample) samples.shift();
    },
    reset() { samples.length = 0; },
    stop,
    /** Start from the released point; returns false when it is already at rest. */
    release(point: GlidePoint, target: GlideTarget): boolean {
      stop();
      const start = win.performance.now();
      const first = samples[0];
      const last = samples.at(-1);
      samples.length = 0;
      let vx = 0;
      let vy = 0;
      if (first && last && last.time > first.time && start - last.time < glideTiming.rest) {
        vx = (last.x - first.x) / (last.time - first.time);
        vy = (last.y - first.y) / (last.time - first.time);
        const speed = Math.hypot(vx, vy);
        if (speed > glideTiming.maxSpeed) {
          vx *= glideTiming.maxSpeed / speed;
          vy *= glideTiming.maxSpeed / speed;
        }
      }
      const { minX, maxX, minY, maxY } = target.bounds;
      // Once the point has been past an edge, it rests on that edge rather than on a round unit inside it,
      // so pulling back never hides the content's leading edge again.
      let edgeX: number | undefined;
      let edgeY: number | undefined;
      const touch = (at: GlidePoint) => {
        if (at.x < minX - 0.5 || at.x > maxX + 0.5) edgeX = at.x < minX ? minX : maxX;
        if (at.y < minY - 0.5 || at.y > maxY + 0.5) edgeY = at.y < minY ? minY : maxY;
      };
      const settleTo = (at: GlidePoint) => {
        const bounded = { x: clamp(at.x, minX, maxX), y: clamp(at.y, minY, maxY) };
        const rest = target.settle?.(bounded) ?? bounded;
        return { x: edgeX ?? clamp(rest.x, minX, maxX), y: edgeY ?? clamp(rest.y, minY, maxY) };
      };
      touch(point);
      const still = Math.hypot(vx, vy) < 0.05;
      const rest = settleTo(point);
      if (still && Math.abs(rest.x - point.x) < 0.5 && Math.abs(rest.y - point.y) < 0.5) return false;
      let { x, y } = point;
      let fx = still ? 0 : vx * frameMs;
      let fy = still ? 0 : vy * frameMs;
      let previous = start;
      const axis = (value: number, velocity: number, min: number, max: number) => {
        if (value > max || value < min) {
          const edge = value > max ? max : min;
          velocity = (velocity + (edge - value) * glideTiming.spring) * glideTiming.damping;
          const next = value + velocity;
          // Arrive on the edge instead of carrying the spring's speed inward past it, which would hide the
          // leading content again before easing back.
          if ((value > max && next <= max) || (value < min && next >= min)) return [edge, 0] as const;
          return [next, velocity] as const;
        }
        velocity *= glideTiming.friction;
        return [value + velocity, velocity] as const;
      };
      const finish = (at: GlidePoint) => {
        frame = undefined;
        current = undefined;
        target.paint(at);
        target.done(at);
      };
      const ease = (from: GlidePoint, time: number) => {
        const to = settleTo(from);
        // Show the resting point as a moving frame before settling, so what settles is what the reader last saw.
        if (Math.abs(to.x - from.x) < 0.5 && Math.abs(to.y - from.y) < 0.5) {
          frame = win.requestAnimationFrame(() => finish(to));
          return;
        }
        const tick = (now: number) => {
          const progress = Math.min(1, (now - time) / glideTiming.settle);
          const eased = 1 - (1 - progress) ** 3;
          // A missed frame can skip the whole tail of the ease. Paint the exact
          // destination while still moving, then retire it on the next frame.
          current = progress === 1 ? to : { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
          target.paint(current);
          frame = win.requestAnimationFrame(progress === 1 ? () => finish(to) : tick);
        };
        frame = win.requestAnimationFrame(tick);
      };
      const coast = (now: number) => {
        const steps = Math.min(4, Math.max(1, Math.round((now - previous) / frameMs)));
        previous = now;
        for (let step = 0; step < steps; step++) {
          [x, fx] = axis(x, fx, minX, maxX);
          [y, fy] = axis(y, fy, minY, maxY);
          touch({ x, y });
        }
        current = { x, y };
        target.paint(current);
        const resting = Math.abs(fx) < 0.3 && Math.abs(fy) < 0.3 && inside(x, minX, maxX) && inside(y, minY, maxY);
        if (resting || now - start > glideTiming.coast) ease(current, now);
        else frame = win.requestAnimationFrame(coast);
      };
      frame = win.requestAnimationFrame(coast);
      return true;
    },
  };
}

export type Glide = ReturnType<typeof createGlide>;

/** Nearest round scale (1, 1.5, 2, 3, 4, 5, 6 or 8 times a power of ten) within the limits, in log space. */
export function roundScale(value: number, min = 0, max = Infinity): number {
  if (!Number.isFinite(value) || value <= 0) return value;
  const power = 10 ** Math.floor(Math.log10(value));
  let best = value;
  let distance = Infinity;
  for (const step of [1, 1.5, 2, 3, 4, 5, 6, 8, 10]) {
    const candidate = Number((step * power).toPrecision(12));
    const gap = Math.abs(Math.log(candidate / value));
    if (candidate >= min && candidate <= max && gap < distance) {
      best = candidate;
      distance = gap;
    }
  }
  return best;
}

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
