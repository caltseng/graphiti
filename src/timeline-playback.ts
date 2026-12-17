import { button, el, svgEl } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import type { MotionController } from "./motion.js";
import type { NormalizedPlacement } from "./temporal.js";
import { actionKey, parseActionKey } from "./timeline-action.js";
import { formatCalendarDay } from "./timeline-calendar.js";
import type { TimeDomain, Timeline } from "./timeline.js";

type Precision = "year" | "month" | "day";
const finer: Record<Precision, number> = { year: 0, month: 1, day: 2 };

export interface TimelinePlaybackHandle {
  /** Begin or resume playback. Returns false if playback is unavailable. */
  play(): boolean;
  pause(): void;
  /** Pause and seek to a UTC epoch day, clamped to the visible span. */
  seek(day: number): boolean;
  /** Pause and restore the ordinary calendar. */
  stop(): void;
}

interface PlaybackPlot {
  readonly vertical: boolean;
  readonly length: number;
  readonly inset: number;
  readonly marks: SVGGElement | undefined;
}

const duration = 9000;
const captionDuration = 1100;
let nextClip = 0;

function startDay(placement: NormalizedPlacement): number | undefined {
  if (placement.kind === "unplaced") return undefined;
  if (placement.kind === "uncertain") return placement.window.firstDay;
  const date = placement.kind === "point" ? placement.date : placement.start;
  return date.anchorDay ?? date.firstDay;
}

function startPrecision(placement: Exclude<NormalizedPlacement, { kind: "unplaced" }>): Precision {
  return placement.kind === "point" ? placement.date.precision :
    placement.kind === "interval" ? placement.start.precision : placement.earliest.precision;
}

function after<T extends { day: number }>(items: readonly T[], day: number): number {
  let low = 0, high = items.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (items[mid]!.day <= day) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function bindTimelinePlayback<N extends GraphNode, E extends GraphEdge>(
  win: Window, root: HTMLElement, toolbar: HTMLElement, surface: HTMLElement, svg: SVGSVGElement,
  settings: MotionController, edgeName: (edge: E) => string, nodeLabel: (node: N) => string,
  stopTransition: () => void,
) {
  type Controls = ReturnType<typeof mountControls>;
  type Entry = { day: number; target: HTMLElement | SVGElement };
  type Step = { day: number; precision: Precision; captions: string[]; arrivals: string[] };
  let controls: Controls | undefined;
  let model: Timeline<N, E> | undefined;
  let domain: TimeDomain | undefined;
  let plot: PlaybackPlot | undefined;
  let time: number | undefined;
  let playing = false;
  let frame: number | undefined;
  let timer: number | undefined;
  let captionTimer: number | undefined;
  let captionUntil = 0;
  let speed = 1;
  let origin = 0, from = 0, lastDisplay = -Infinity;
  let motionLevel = settings.level();
  let steps: Step[] = [];
  let precision: Precision = "day";
  let dates = new Map<string, number>();
  let entries: Entry[] = [];
  let visible = 0;

  function mountControls() {
    const doc = root.ownerDocument;
    const abort = new AbortController();
    const { signal } = abort;
    const panel = el(doc, "div", "gt-playback");
    const bar = el(doc, "div", "gt-playback-controls");
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Timeline playback");
    const toggle = button(doc, "", () => playing ? pause() : play(), signal);
    const glyph = el(doc, "span", "gt-playback-icon", "\u25b6\ufe0e");
    glyph.setAttribute("aria-hidden", "true");
    toggle.append(glyph, el(doc, "span", "gt-playback-text", "Play history"));
    toggle.className = "gt-playback-toggle";
    toggle.setAttribute("aria-pressed", "false");
    toggle.dataset.gtState = "paused";
    const reset = button(doc, "", stop, signal);
    const square = el(doc, "span", "gt-playback-icon", "\u25a0\ufe0e");
    square.setAttribute("aria-hidden", "true");
    reset.append(square, el(doc, "span", "gt-playback-text", "Stop"));
    const rate = el(doc, "select");
    for (const speed of [0.5, 1, 2, 4]) {
      const option = el(doc, "option", "", `${speed}\u00d7`);
      option.value = String(speed);
      rate.append(option);
    }
    rate.value = String(speed);
    const rateLabel = el(doc, "label");
    rateLabel.append(el(doc, "span", "gt-playback-text", "Speed "), rate);
    const scrub = el(doc, "input");
    scrub.type = "range";
    scrub.step = "any";
    scrub.setAttribute("aria-label", "Playback date");
    const date = el(doc, "span", "gt-playback-date");
    date.setAttribute("aria-hidden", "true");
    const caption = el(doc, "div", "gt-playback-caption");
    caption.setAttribute("aria-live", "polite");
    caption.setAttribute("aria-atomic", "true");
    const details = el(doc, "details", "gt-playback-steps");
    const list = el(doc, "ol");
    details.append(el(doc, "summary", "", "Playback steps"), list);
    bar.append(toggle, reset, rateLabel, scrub, date);
    panel.append(bar, caption, details);
    toolbar.after(panel);

    const cursor = el(doc, "div", "gt-playback-cursor");
    const cursorDate = el(doc, "span");
    cursor.append(cursorDate);
    cursor.setAttribute("aria-hidden", "true");
    cursor.hidden = true;
    surface.append(cursor);
    const id = `gt-playback-clip-${++nextClip}`;
    const clip = svgEl(doc, "clipPath", { id });
    const rect = svgEl(doc, "rect");
    clip.append(rect);

    rate.addEventListener("change", () => {
      const resume = playing;
      pause();
      speed = Number(rate.value);
      if (resume) play();
    }, { signal });
    details.addEventListener("toggle", pause, { signal });
    scrub.addEventListener("pointerdown", pause, { signal });
    scrub.addEventListener("input", () => seek(Number(scrub.value)), { signal });
    scrub.addEventListener("keydown", (event) => {
      if (!domain || !["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", "Home", "End", "PageUp", "PageDown"].includes(event.key)) return;
      event.preventDefault();
      const delta = Math.max(1, (domain.end - domain.start) / (event.key.startsWith("Page") ? 10 : 100));
      const next = event.key === "Home" ? domain.start : event.key === "End" ? domain.end :
        (time ?? domain.start) + (["ArrowRight", "ArrowUp", "PageUp"].includes(event.key) ? delta : -delta);
      seek(next);
    }, { signal });
    const interrupt = (event: Event) => {
      if (!event.composedPath().includes(panel)) pause();
    };
    for (const type of ["pointerdown", "wheel", "keydown", "click"]) {
      root.addEventListener(type, interrupt, { signal, capture: true, passive: true });
    }
    return { panel, toggle, glyph, scrub, date, caption, list, cursor, cursorDate, clip, rect, id, dispose: () => {
      abort.abort();
      panel.remove();
      cursor.remove();
      clip.remove();
    } };
  }

  function label(value: number, unit: Precision = precision) {
    return formatCalendarDay(value, unit);
  }

  function updateControls() {
    if (!controls || !domain) return;
    const value = time ?? domain.start;
    const text = label(value);
    controls.scrub.value = String(value);
    controls.scrub.setAttribute("aria-valuetext", text);
    if (controls.date.textContent !== text) {
      controls.date.textContent = text;
      controls.cursorDate.textContent = text;
    }
    const state = playing ? "playing" : "paused";
    if (controls.toggle.dataset.gtState !== state) {
      controls.toggle.dataset.gtState = state;
      controls.toggle.setAttribute("aria-pressed", String(playing));
      controls.glyph.textContent = playing ? "\u275a\u275a" : "\u25b6\ufe0e";
    }
  }

  function clearCaption() {
    if (captionTimer !== undefined) win.clearTimeout(captionTimer);
    captionTimer = undefined;
    captionUntil = 0;
    if (controls?.caption.textContent) controls.caption.textContent = "";
  }

  function narrate(previous: number, day: number, now: number) {
    if (!controls) return;
    const first = after(steps, previous);
    const last = after(steps, day);
    if (first < last) {
      const crossed = steps.slice(first, last);
      controls.caption.textContent = crossed.map(({ day, precision, captions, arrivals }) =>
        `${label(day, precision)}: ${[...captions, ...arrivals].join("; ")}`).join(" \u00b7 ");
      captionUntil = now + captionDuration;
    } else if (captionUntil && now >= captionUntil) {
      clearCaption();
    }
  }

  function markFuture({ target }: Entry, future: boolean) {
    target.toggleAttribute("data-gt-playback-future", future);
  }

  function paint(day: number) {
    if (!controls || !plot || !domain) return;
    const amount = (day - domain.start) / (domain.end - domain.start);
    const { vertical, length, inset, marks } = plot;
    if (marks) {
      controls.rect.style.transform = vertical ? `scaleY(${amount})` : `scaleX(${amount})`;
      controls.cursor.style.transform = `${vertical ? "translateY" : "translateX"}(${inset + amount * length}px)`;
    }
    const next = after(entries, day);
    while (visible < next) markFuture(entries[visible++]!, false);
    while (visible > next) markFuture(entries[--visible]!, true);
  }

  const active = () => time !== undefined && domain !== undefined && time < domain.end;

  function halt(expireCaption: boolean) {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    if (timer !== undefined) win.clearTimeout(timer);
    frame = timer = undefined;
    if (playing) {
      playing = false;
      updateControls();
      if (expireCaption && captionUntil) {
        captionTimer = win.setTimeout(clearCaption, Math.max(0, captionUntil - win.performance.now()));
      }
    }
  }

  function pause() {
    halt(true);
  }

  function unmask() {
    for (let i = visible; i < entries.length; i++) markFuture(entries[i]!, false);
    visible = entries.length;
    plot?.marks?.removeAttribute("clip-path");
    if (controls) controls.cursor.hidden = true;
  }

  function stop() {
    halt(false);
    unmask();
    clearCaption();
    time = undefined;
    updateControls();
  }

  function mask() {
    if (!controls || !plot?.marks) return;
    const { marks, vertical, length } = plot;
    if (controls.clip.parentNode !== svg) svg.append(controls.clip);
    marks.setAttribute("clip-path", `url(#${controls.id})`);
    controls.rect.setAttribute("width", vertical ? svg.getAttribute("width")! : String(length));
    controls.rect.setAttribute("height", vertical ? String(length) : svg.getAttribute("height")!);
    controls.cursor.hidden = false;
  }

  function advance(day: number, now: number) {
    const previous = time!;
    time = day;
    paint(day);
    narrate(previous, day, now);
    if (now - lastDisplay >= 200 || day === domain!.end || settings.level() === "reduced") {
      lastDisplay = now;
      updateControls();
    }
    if (day === domain!.end) {
      pause();
      unmask();
    }
  }

  function schedule() {
    if (settings.level() === "reduced") {
      const day = steps[after(steps, time!)]?.day ?? domain!.end;
      const delay = Math.max(500, duration / Math.max(1, steps.length)) / speed;
      timer = win.setTimeout(() => {
        timer = undefined;
        advance(day, win.performance.now());
        if (playing) schedule();
      }, delay);
    } else {
      frame = win.requestAnimationFrame((now) => {
        frame = undefined;
        if (!domain) return;
        advance(Math.min(domain.end, from + Math.max(0, now - origin) / duration * speed * (domain.end - domain.start)), now);
        if (playing) schedule();
      });
    }
  }

  function play(): boolean {
    if (!controls || controls.panel.hidden || toolbar.parentElement?.hidden || !domain) return false;
    if (playing) return true;
    if (time === undefined || time >= domain.end) seek(domain.start);
    if (captionTimer !== undefined) win.clearTimeout(captionTimer);
    captionTimer = undefined;
    stopTransition();
    playing = true;
    from = time!;
    origin = win.performance.now();
    updateControls();
    schedule();
    return true;
  }

  function seek(day: number): boolean {
    if (!Number.isFinite(day)) throw new RangeError("Playback date must be a finite UTC epoch day.");
    if (!controls || controls.panel.hidden || toolbar.parentElement?.hidden || !domain) return false;
    halt(false);
    clearCaption();
    stopTransition();
    time = Math.max(domain.start, Math.min(domain.end, day));
    if (time < domain.end) {
      mask();
      paint(time);
    } else unmask();
    narrate(time - 1, time, win.performance.now());
    if (!controls.caption.textContent) controls.caption.textContent = label(time);
    captionTimer = win.setTimeout(clearCaption, captionDuration);
    updateControls();
    return true;
  }

  function refreshSteps(nextModel: Timeline<N, E>, span: TimeDomain) {
    const byDay = new Map<number, Step>();
    dates = new Map();
    let finest: Precision | undefined;
    function add(kind: "node" | "edge", id: string, placement: NormalizedPlacement, name: () => string) {
      const day = startDay(placement);
      if (day === undefined || placement.kind === "unplaced") return;
      const unit = startPrecision(placement);
      if (!finest || finer[unit] > finer[finest]) finest = unit;
      dates.set(actionKey(kind, id), day);
      if (day < span.start || day > span.end) return;
      let step = byDay.get(day);
      if (!step) byDay.set(day, step = { day, precision: unit, captions: [], arrivals: [] });
      else if (finer[unit] > finer[step.precision]) step.precision = unit;
      (kind === "edge" ? step.captions : step.arrivals).push(name());
    }
    for (const { record, placement } of nextModel.nodes) add("node", record.id, placement, () => nodeLabel(record));
    for (const { record, placement } of nextModel.edges) add("edge", record.id, placement, () => edgeName(record));
    precision = finest ?? "day";
    steps = [...byDay.values()].sort((a, b) => a.day - b.day);
    const list = controls!.list;
    const rows = root.ownerDocument.createDocumentFragment();
    for (const { day, precision, captions, arrivals } of steps) {
      rows.append(el(root.ownerDocument, "li", "", `${label(day, precision)}: ${[...captions, ...arrivals].join("; ")}`));
    }
    list.replaceChildren(rows);
  }

  function indexTargets() {
    for (let i = visible; i < entries.length; i++) markFuture(entries[i]!, false);
    entries = [];
    for (const target of surface.querySelectorAll<HTMLElement | SVGElement>("[data-gt-action], [data-route-ids]")) {
      const key = target.getAttribute("data-gt-action");
      const action = parseActionKey(key ?? (target.dataset.routeIds ? `["route",${target.dataset.routeIds}]` : undefined));
      if (!action) continue;
      let day = key ? dates.get(key) : undefined;
      if ("members" in action) {
        const kind = action.kind === "group" ? "node" : "edge";
        for (const id of action.kind === "stub" ? action.members.slice(0, 1) : action.members) {
          day = Math.min(day ?? Infinity, dates.get(actionKey(kind, id)) ?? Infinity);
        }
      }
      if (day !== undefined && Number.isFinite(day)) entries.push({ day, target });
    }
    entries.sort((a, b) => a.day - b.day);
    visible = entries.length;
  }

  return {
    handle: { play, pause, seek, stop } satisfies TimelinePlaybackHandle,
    active,
    refreshTargets() {
      if (time === undefined || !active()) return;
      indexTargets();
      paint(time);
    },
    sync(enabled: boolean) {
      const nextLevel = settings.level();
      if (motionLevel !== nextLevel) pause();
      motionLevel = nextLevel;
      controls?.panel.toggleAttribute("data-compact", enabled && settings.enabled("compactPlayback"));
      if (enabled === Boolean(controls)) return false;
      if (enabled) {
        controls = mountControls();
        controls.panel.toggleAttribute("data-compact", settings.enabled("compactPlayback"));
      } else {
        stop();
        const marks = plot?.marks;
        if (marks?.isConnected) {
          const children = root.ownerDocument.createDocumentFragment();
          while (marks.firstChild) children.append(marks.firstChild);
          marks.replaceWith(children);
        }
        controls?.dispose();
        controls = model = domain = plot = undefined;
        entries = [];
        steps = [];
        dates.clear();
      }
      return true;
    },
    refresh(nextModel: Timeline<N, E>, span: TimeDomain, nextPlot: PlaybackPlot, calendar: boolean) {
      if (!controls) return;
      const changed = model !== nextModel || domain?.start !== span.start || domain.end !== span.end;
      const available = calendar && Boolean(nextModel.extent);
      controls.panel.hidden = !available;
      if (!available || model !== nextModel) stop();
      else if (changed) {
        if (time !== undefined && (time < span.start || time > span.end)) stop();
        halt(false);
        clearCaption();
      }
      if (available && changed) refreshSteps(nextModel, span);
      plot = nextPlot;
      if (!available) {
        model = domain = undefined;
        entries = [];
        visible = 0;
        return;
      }
      model = nextModel;
      domain = span;
      indexTargets();
      controls.scrub.min = String(span.start);
      controls.scrub.max = String(span.end);
      if (time !== undefined && time < domain.end) {
        mask();
        paint(time);
      } else unmask();
      updateControls();
    },
  };
}
