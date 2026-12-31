import { activeIn, button, el, svgEl } from "./dom.js";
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
  readonly setLifespanCutoff: (cutoff?: number) => void;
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

/** Where the playback controls live in the chart. */
export interface PlaybackPlacement {
  /** Header row that receives the Play toggle. */
  readonly header: HTMLElement;
  /** Header control the Play toggle precedes. */
  readonly before: HTMLElement;
  /** Set false to keep the Play toggle out of the header. */
  readonly button: boolean;
  /** Positioned plot frame that the strip overlays. */
  readonly frame: HTMLElement;
  readonly viewport: HTMLElement;
  /** Receives the Playback steps section, or undefined when it is removed. */
  readonly steps: (section: HTMLElement | undefined) => void;
  /** Focus target when the strip disappears while it holds focus. */
  readonly fallbackFocus: () => HTMLElement;
}

export function bindTimelinePlayback<N extends GraphNode, E extends GraphEdge>(
  win: Window, root: HTMLElement, place: PlaybackPlacement, surface: HTMLElement, svg: SVGSVGElement,
  settings: MotionController, edgeName: (edge: E) => string, nodeLabel: (node: N) => string,
  stopTransition: () => void,
) {
  type Controls = ReturnType<typeof mountControls>;
  type Entry = { day: number; target: HTMLElement | SVGElement };
  type Step = { day: number; precision: Precision; captions: string[]; arrivals: string[] };
  let controls: Controls | undefined;
  let model: Timeline<N, E> | undefined;
  let domain: TimeDomain | undefined;
  let available = false;
  let plot: PlaybackPlot | undefined;
  let cameraOffset = 0;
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
    const toggleState = () => playing ? pause() : play();
    // The header toggle keeps the stable name "Play history"; aria-pressed carries play/pause.
    const toggle = button(doc, "", toggleState, signal);
    const glyph = el(doc, "span", "gt-playback-icon", "\u25b6\ufe0e");
    glyph.setAttribute("aria-hidden", "true");
    toggle.append(glyph, el(doc, "span", "gt-playback-text", "Play"));
    toggle.className = "gt-playback-toggle";
    toggle.setAttribute("aria-label", "Play history");
    toggle.setAttribute("aria-pressed", "false");
    toggle.dataset.gtState = "paused";
    if (place.button) place.header.insertBefore(toggle, place.before);

    // The strip overlays the bottom edge of the plot frame, so showing it never moves layout.
    const strip = el(doc, "div", "gt-playback");
    strip.setAttribute("role", "group");
    strip.setAttribute("aria-label", "Timeline playback");
    strip.hidden = true;
    const bar = el(doc, "div", "gt-playback-controls");
    const resume = button(doc, "", toggleState, signal);
    resume.className = "gt-playback-pause";
    const resumeGlyph = el(doc, "span", "gt-playback-icon", "\u275a\u275a");
    resumeGlyph.setAttribute("aria-hidden", "true");
    const resumeText = el(doc, "span", "gt-playback-text", "Pause");
    resume.append(resumeGlyph, resumeText);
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
    bar.append(resume, reset, rateLabel, scrub, date);
    strip.append(bar);
    // The live region stays outside the strip so announcements survive it hiding.
    place.frame.append(strip, caption);

    const steps = el(doc, "section", "gt-playback-steps");
    steps.setAttribute("aria-label", "Playback steps");
    const list = el(doc, "ol");
    steps.append(el(doc, "h4", "", "Playback steps"), list);
    place.steps(steps);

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
      const path = event.composedPath();
      if (!path.includes(strip) && !path.includes(toggle)) pause();
    };
    for (const type of ["pointerdown", "wheel", "keydown", "click"]) {
      root.addEventListener(type, interrupt, { signal, capture: true, passive: true });
    }
    return { strip, toggle, glyph, resume, resumeGlyph, resumeText, scrub, date, caption, steps, list, cursor, cursorDate,
      clip, rect, id, dispose: () => {
        abort.abort();
        toggle.remove();
        strip.remove();
        caption.remove();
        steps.remove();
        place.steps(undefined);
        cursor.remove();
        clip.remove();
      } };
  }

  function label(value: number, unit: Precision = precision) {
    return formatCalendarDay(value, unit);
  }

  function updateControls() {
    if (!controls) return;
    const hidden = !available || time === undefined;
    if (controls.strip.hidden !== hidden) {
      const focused = controls.strip.contains(activeIn(controls.strip));
      controls.strip.hidden = hidden;
      if (hidden && focused) {
        (controls.toggle.isConnected && !controls.toggle.hidden ? controls.toggle : place.fallbackFocus())
          .focus({ preventScroll: true });
      }
    }
    controls.toggle.hidden = !available;
    controls.steps.hidden = !available;
    const state = playing ? "playing" : "paused";
    if (controls.toggle.dataset.gtState !== state) {
      controls.toggle.dataset.gtState = state;
      controls.toggle.setAttribute("aria-pressed", String(playing));
      controls.glyph.textContent = playing ? "\u275a\u275a" : "\u25b6\ufe0e";
      controls.resumeGlyph.textContent = playing ? "\u275a\u275a" : "\u25b6\ufe0e";
      controls.resumeText.textContent = playing ? "Pause" : "Resume";
    }
    if (!domain) return;
    const value = time ?? domain.start;
    const text = label(value);
    controls.scrub.value = String(value);
    controls.scrub.setAttribute("aria-valuetext", text);
    if (controls.date.textContent !== text) {
      controls.date.textContent = text;
      controls.cursorDate.textContent = text;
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
      // Include the retained past while keeping the clip finite at sub-day scales.
      const past = Math.min(4, Math.max(0, domain.start - (model?.extent?.start ?? domain.start)) /
        (domain.end - domain.start));
      const origin = -cameraOffset - past * length;
      const axis = vertical ? "Y" : "X";
      controls.rect.style.transform = `translate${axis}(${origin}px) scale${axis}(${past + amount})`;
      controls.cursor.style.transform = `${vertical ? "translateY" : "translateX"}(${inset + amount * length}px)`;
      plot.setLifespanCutoff(amount * length - cameraOffset);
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
    plot?.setLifespanCutoff();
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

  // Browsers can miss the media-query change event, so each tick re-reads the live level and
  // pauses on a change before painting, matching sync().
  function levelChanged() {
    const level = settings.level();
    if (level === motionLevel) return false;
    motionLevel = level;
    pause();
    return true;
  }

  function schedule() {
    if (settings.level() === "reduced") {
      const day = steps[after(steps, time!)]?.day ?? domain!.end;
      const delay = Math.max(500, duration / Math.max(1, steps.length)) / speed;
      timer = win.setTimeout(() => {
        timer = undefined;
        if (levelChanged()) return;
        advance(day, win.performance.now());
        if (playing) schedule();
      }, delay);
    } else {
      frame = win.requestAnimationFrame((now) => {
        frame = undefined;
        if (!domain || levelChanged()) return;
        advance(Math.min(domain.end, from + Math.max(0, now - origin) / duration * speed * (domain.end - domain.start)), now);
        if (playing) schedule();
      });
    }
  }

  function play(): boolean {
    if (!controls || !available || !domain) return false;
    if (playing) return true;
    if (time === undefined || time >= domain.end) seek(domain.start);
    if (captionTimer !== undefined) win.clearTimeout(captionTimer);
    captionTimer = undefined;
    stopTransition();
    playing = true;
    motionLevel = settings.level();
    from = time!;
    origin = win.performance.now();
    updateControls();
    schedule();
    return true;
  }

  function seek(day: number): boolean {
    if (!Number.isFinite(day)) throw new RangeError("Playback date must be a finite UTC epoch day.");
    if (!controls || !available || !domain) return false;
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
      if (target.classList.contains("gt-lifespan-name")) continue;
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
    translateCursor(offset: number) {
      if (!controls || !plot) return;
      controls.cursor.style.translate = !offset ? "" : plot.vertical ? `0 ${offset}px` : `${offset}px 0`;
    },
    commitPan(span: TimeDomain, offset: number) {
      if (!controls || !model || !plot || !available) return;
      this.refresh(model, span, plot, true, offset);
    },
    refreshTargets() {
      if (time === undefined || !active()) return;
      indexTargets();
      paint(time);
    },
    /** Shows the start of a moving pan as the paused playback date, until the next refresh. */
    previewStart(start: number) {
      if (!controls || time !== undefined || !domain) return;
      const text = label(start);
      if (controls.date.textContent !== text) {
        controls.date.textContent = text;
        controls.cursorDate.textContent = text;
      }
    },
    sync(enabled: boolean) {
      const nextLevel = settings.level();
      if (motionLevel !== nextLevel) pause();
      motionLevel = nextLevel;
      const compact = enabled && settings.enabled("compactPlayback");
      controls?.strip.toggleAttribute("data-compact", compact);
      controls?.toggle.toggleAttribute("data-compact", compact);
      if (enabled === Boolean(controls)) return false;
      if (enabled) {
        controls = mountControls();
        controls.strip.toggleAttribute("data-compact", compact);
        controls.toggle.toggleAttribute("data-compact", compact);
        updateControls();
      } else {
        stop();
        controls?.dispose();
        controls = model = domain = plot = undefined;
        available = false;
        entries = [];
        steps = [];
        dates.clear();
      }
      return true;
    },
    refresh(nextModel: Timeline<N, E>, span: TimeDomain, nextPlot: PlaybackPlot, calendar: boolean, offset = 0) {
      if (!controls) return;
      const changed = model !== nextModel || domain?.start !== span.start || domain.end !== span.end;
      available = calendar && Boolean(nextModel.extent);
      const clientBox = () => {
        const { clientLeft, clientTop, clientWidth, clientHeight } = place.viewport;
        return { frame: place.frame.getBoundingClientRect(), box: place.viewport.getBoundingClientRect(),
          clientLeft, clientTop, clientWidth, clientHeight };
      };
      // Read the frame before restyling the controls so a repaint pays for one layout, not two.
      // Showing the header toggle can move the frame, so that case reads after it.
      const early = available && !controls.toggle.hidden ? clientBox() : undefined;
      if (!available || model !== nextModel) stop();
      else if (changed) {
        if (time !== undefined && (time < span.start || time > span.end)) stop();
        halt(false);
        clearCaption();
      }
      if (available && changed) refreshSteps(nextModel, span);
      plot = nextPlot;
      cameraOffset = offset;
      if (!available) {
        model = domain = undefined;
        entries = [];
        visible = 0;
        updateControls();
        return;
      }
      model = nextModel;
      domain = span;
      indexTargets();
      // Keep the strip inside the frame's client box, clear of the lane scrollbar.
      const { frame, box, clientLeft, clientTop, clientWidth, clientHeight } = early ?? clientBox();
      const { style } = controls.strip;
      style.left = `${Math.max(0, box.left + clientLeft - frame.left)}px`;
      style.right = `${Math.max(0, frame.right - (box.left + clientLeft + clientWidth))}px`;
      style.bottom = `${Math.max(0, frame.bottom - (box.top + clientTop + clientHeight))}px`;
      controls.caption.style.left = style.left;
      controls.caption.style.right = style.right;
      controls.caption.style.bottom = `calc(${style.bottom} + 44px)`;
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
