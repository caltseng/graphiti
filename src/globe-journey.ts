import { activeIn, button } from "./dom.js";
import { adjustGlobeView, projectGlobeLeg, type GeoPoint, type GlobeView } from "./globe.js";
import { motionEffect, type MotionController } from "./motion.js";

export interface GlobeJourneyStop {
  readonly id: string;
  readonly label: string;
  readonly point: GeoPoint;
}

const legMs = 800;
const pulseMs = 550;
const secondPulseMs = 450;
const arrivalMs = pulseMs + secondPulseMs;

export function globeJourney(
  root: HTMLElement, motion: MotionController, getView: () => GlobeView,
  paint: (view: GlobeView, frame: boolean) => void, interrupt: () => void, restoreFocus: () => void,
) {
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  let stops: readonly GlobeJourneyStop[] = [];
  let arrived = -1;
  let destination = -1;
  let progress = 0;
  let age = 0;
  let speed = 1;
  let from: GlobeView;
  let to: GlobeView;
  let longitudeDelta: number;
  let touring = false;
  let destroyed = false;
  let playRevision = 0;
  let frame: number | undefined;
  let previous: number;
  let updateControls: (() => void) | undefined;

  const enabled = () => stops.length > 0 && motion.enabled("journeys");
  const full = () => enabled() && motion.level() === "full";
  const camera = (index: number) => adjustGlobeView({ ...stops[index]!.point, zoom: getView().zoom }, 0, 0);

  function pause() {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    frame = undefined;
  }

  function settle(index: number) {
    pause();
    arrived = index;
    destination = -1;
    progress = 0;
    age = 0;
    updateControls?.();
    paint(camera(index), false);
  }

  function start(index: number) {
    destination = index;
    arrived = Math.min(arrived, index - 1);
    from = getView();
    to = camera(index);
    longitudeDelta = adjustGlobeView({ ...from, longitude: to.longitude - from.longitude }, 0, 0).longitude;
    progress = 0;
    age = 0;
    resume();
  }

  function resume() {
    previous = win.performance.now();
    frame = win.requestAnimationFrame(tick);
    updateControls?.();
  }

  function tick(now: number) {
    frame = win.requestAnimationFrame(tick);
    age += Math.max(0, now - previous) * speed;
    previous = now;
    const elapsed = Math.min(1, age / legMs);
    progress = elapsed * elapsed * (3 - 2 * elapsed);
    if (elapsed < 1) {
      paint({ ...from, longitude: from.longitude + longitudeDelta * progress,
        latitude: from.latitude + (to.latitude - from.latitude) * progress }, true);
    } else if (arrived !== destination || age < legMs + arrivalMs) {
      if (arrived !== destination) {
        arrived = destination;
        updateControls?.();
      }
      paint(to, true);
    } else if (touring && destination + 1 < stops.length) {
      pause();
      start(destination + 1);
    } else {
      pause();
      arrived = destination;
      destination = -1;
      age = 0;
      updateControls?.();
      paint(to, true);
    }
  }

  function stop(redraw = true) {
    if (destination < 0) return;
    pause();
    destination = -1;
    progress = 0;
    age = 0;
    updateControls?.();
    if (redraw) paint(getView(), false);
  }

  function play(index?: number) {
    if (!stops.length) throw new RangeError("No globe journey configured");
    if (index !== undefined && (!Number.isInteger(index) || index < 0 || index >= stops.length)) {
      throw new RangeError(`Unknown globe journey stop index: ${index}`);
    }
    const revision = ++playRevision;
    interrupt();
    if (destroyed || revision !== playRevision) return;
    touring = index === undefined;
    if (!full()) return settle(index ?? stops.length - 1);
    arrived = -1;
    start(index ?? 0);
    paint(getView(), false);
  }

  const controls = motionEffect(() => {
    const panel = doc.createElement("section");
    panel.className = "graphiti-globe-journey";
    panel.setAttribute("aria-label", "Globe journey");
    const itinerary = doc.createElement("ol");
    itinerary.setAttribute("aria-label", "Great-circle itinerary");
    const status = doc.createElement("div");
    status.setAttribute("role", "status");
    const playback = button(doc, "Play journey");
    const toggle = button(doc, "Pause journey");
    const end = button(doc, "Stop journey");
    const rate = doc.createElement("select");
    rate.setAttribute("aria-label", "Journey speed");
    for (const value of [0.5, 1, 2, 4]) rate.add(new win.Option(`${value}x`, String(value)));
    rate.value = String(speed);
    const rows = stops.map(({ label }, index) => {
      const item = doc.createElement("li");
      const control = button(doc, label);
      control.value = String(index);
      item.append(control);
      itinerary.append(item);
      return control;
    });
    updateControls = () => {
      const active = frame !== undefined;
      toggle.textContent = destination >= 0 && !active ? "Resume journey" : "Pause journey";
      toggle.setAttribute("aria-disabled", String(destination < 0));
      end.setAttribute("aria-disabled", String(destination < 0));
      rows.forEach((row, i) => {
        row.setAttribute("aria-current", i === arrived ? "step" : "false");
        row.toggleAttribute("data-en-route", i === destination && arrived !== destination);
      });
      const text = arrived < 0 ? "" : `Stop ${arrived + 1} of ${stops.length}: ${stops[arrived]!.label}`;
      if (status.textContent !== text) status.textContent = text;
    };
    const events = new win.AbortController();
    const { signal } = events;
    playback.addEventListener("click", () => play(), { signal });
    toggle.addEventListener("click", () => {
      if (destination < 0) return;
      if (frame === undefined) resume();
      else {
        pause();
        updateControls?.();
      }
    }, { signal });
    end.addEventListener("click", () => stop(), { signal });
    itinerary.addEventListener("click", (event) => {
      if (event.target instanceof win.HTMLButtonElement) play(Number(event.target.value));
    }, { signal });
    rate.addEventListener("change", () => { speed = Number(rate.value); }, { signal });
    panel.append(playback, toggle, end, rate, itinerary, status);
    root.append(panel);
    updateControls();
    return () => {
      const focused = panel.contains(activeIn(panel));
      events.abort();
      panel.remove();
      updateControls = undefined;
      if (!destroyed && focused) restoreFocus();
    };
  });

  return {
    active: () => destination >= 0,
    play,
    stop,
    sync() {
      controls(enabled());
      if (destination >= 0 && !full()) settle(touring ? stops.length - 1 : destination);
    },
    replace(next: readonly GlobeJourneyStop[]) {
      pause();
      playRevision++;
      stops = next;
      arrived = destination = -1;
      progress = age = 0;
      controls(false);
      controls(enabled());
    },
    destroy() {
      destroyed = true;
      pause();
      controls(false);
    },
    paths(view: GlobeView) {
      const last = Math.max(arrived, destination);
      return stops.slice(1, last + 1).flatMap(({ point }, leg) =>
        projectGlobeLeg(stops[leg]!.point, point, view, leg + 1 === destination ? progress : 1));
    },
    marker() {
      const pulse = age - legMs;
      return { stop: stops[arrived], pulses: frame === undefined ? [] :
        [pulse / pulseMs, (pulse - secondPulseMs) / pulseMs].filter((value) => value >= 0 && value < 1) };
    },
  };
}
