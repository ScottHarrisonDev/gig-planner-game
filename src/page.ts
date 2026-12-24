/**
 * The HTML around the Venue: the header, the tray and the result cards. It shows the
 * Gig's snapshot and holds no game rules.
 */
import { hasEnded, type GigSnapshot, type Phase, type ScoreSnapshot, type VenueConfiguration } from "./gig";
import {
  barriersLeftLabel,
  formatPoints,
  formatSetTime,
  PHASE_TITLES,
  PLANNING_HINT,
  scoreLines,
  SEVERITY_BLOCKS,
  SEVERITY_CRITICAL_PERCENT,
  severityBlocksLit,
  severityPercent,
} from "./format";
import { venueScale } from "./layout";

/** A Barrier icon for the tray's allowance. */
const BARRIER_ICON =
  '<svg width="30" height="18" viewBox="0 0 15 9"><path d="M0 0h15v2H0zM0 2h1v7H0zM14 2h1v7h-1zM4 2h1v5H4zM7 2h1v5H7zM10 2h1v5h-1zM1 6h13v1H1z"/></svg>';

export interface Page {
  /** The box the Venue's canvas goes in; result cards lie over it. */
  readonly venue: HTMLElement;
  /** Shows a snapshot, with the refusal to show in place of the hint ("" for none). */
  update(snapshot: GigSnapshot, refusal: string): void;
  /** Sizes the Venue's box for a canvas of this many pixels, to fit between header and tray. */
  fit(canvas: { width: number; height: number }): void;
}

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`index.html is missing #${id}`);
  return found;
}

/** Sets an element's text only when it changes, since this runs every frame. */
function setText(target: HTMLElement, text: string): void {
  if (target.textContent !== text) target.textContent = text;
}

export function createPage(venue: VenueConfiguration): Page {
  const el = {
    title: element("title", HTMLElement),
    time: element("time", HTMLElement),
    venue: element("venue", HTMLElement),
    panel: element("panel", HTMLElement),
    tray: element("tray", HTMLElement),
    planning: element("planning", HTMLElement),
    running: element("running", HTMLElement),
    barriersLeft: element("barriers-left", HTMLElement),
    slots: element("slots", HTMLElement),
    hint: element("hint", HTMLElement),
    severity: element("severity", HTMLElement),
    bar: element("bar", HTMLElement),
    enjoyment: element("enjoyment", HTMLElement),
    attendees: element("attendees", HTMLElement),
    openDoors: element("open-doors", HTMLButtonElement),
    heat: element("heat", HTMLButtonElement),
    again: element("again", HTMLElement),
  };
  const header = document.querySelector("header");
  if (!header) throw new Error("index.html is missing its header");
  el.slots.innerHTML = BARRIER_ICON.repeat(venue.barrierAllowance);
  const slots = [...el.slots.children];
  el.bar.innerHTML = "<i></i>".repeat(SEVERITY_BLOCKS);
  const blocks = [...el.bar.children];

  // When the focused button is hidden as the Phase changes (Open Doors, Hide heat), focus
  // would fall back to the page; hand it to the tray's next button instead.
  let trayHadFocus = false;
  el.tray.addEventListener("focusin", () => {
    trayHadFocus = true;
  });
  el.tray.addEventListener("focusout", (event) => {
    if (event.relatedTarget) trayHadFocus = false;
  });
  const keepFocusInTray = (): void => {
    const active = document.activeElement;
    // The browser may not yet have moved focus off a button that was just hidden.
    const lost = !active || active === document.body || (active instanceof HTMLElement && active.offsetParent === null);
    if (!trayHadFocus || !lost) return;
    const next = [...el.tray.querySelectorAll("button")].find((button) => button.offsetParent !== null);
    next?.focus();
  };

  /** The Phase the result card was last drawn for, so it is built once per Gig end. */
  let panelPhase: Phase | null = null;
  let lastCanvas: { width: number; height: number } | null = null;

  const fit = (canvas: { width: number; height: number }): void => {
    lastCanvas = canvas;
    const room = {
      width: window.innerWidth,
      height: window.innerHeight - header.offsetHeight - el.tray.offsetHeight,
    };
    const scale = venueScale(room, canvas, window.devicePixelRatio || 1);
    el.venue.style.width = `${canvas.width * scale}px`;
    el.venue.style.height = `${canvas.height * scale}px`;
    // On a wide screen the column grows with the Venue, so header and tray line up with it.
    document.documentElement.style.setProperty("--app-width", `${Math.max(390, canvas.width * scale)}px`);
  };
  window.addEventListener("resize", () => {
    if (lastCanvas) fit(lastCanvas);
  });

  const update = (snapshot: GigSnapshot, refusal: string): void => {
    const { phase } = snapshot;
    const planning = phase === "Planning";
    const ended = hasEnded(phase);

    setText(el.title, PHASE_TITLES[phase]);
    setText(el.time, formatSetTime(phase, snapshot.setRemaining));
    el.time.hidden = phase === "Complete";

    el.planning.hidden = !planning;
    el.running.hidden = planning;
    el.openDoors.hidden = !planning;
    el.heat.hidden = phase !== "Running";
    el.again.hidden = !ended;

    setText(el.barriersLeft, barriersLeftLabel(snapshot.barriersRemaining));
    slots.forEach((slot, i) => slot.classList.toggle("on", i < snapshot.barriersRemaining));
    setText(el.hint, refusal || PLANNING_HINT);
    el.hint.classList.toggle("error", refusal !== "");

    const percent = severityPercent(snapshot.totalSeverity, venue.maxSeverity);
    setText(el.severity, `Severity ${percent}%`);
    const lit = severityBlocksLit(snapshot.totalSeverity, venue.maxSeverity);
    blocks.forEach((block, i) => block.classList.toggle("on", i < lit));
    el.bar.classList.toggle("critical", percent >= SEVERITY_CRITICAL_PERCENT);
    setText(el.enjoyment, formatPoints(snapshot.enjoyment));
    setText(el.attendees, `${snapshot.attendees.length}/${venue.capacity}`);

    if (panelPhase === phase) return;
    panelPhase = phase;
    keepFocusInTray();
    el.panel.hidden = !ended;
    if (phase === "Shutdown") el.panel.innerHTML = shutdownCard();
    else if (snapshot.score) el.panel.innerHTML = scoreCard(snapshot.score, venue);
    else el.panel.innerHTML = "";
  };

  return { venue: el.venue, update, fit };
}

function shutdownCard(): string {
  return `<div class="card lost"><h2>Shutdown</h2><p>The Crushes reached maximum Severity, so the Gig was closed early.</p></div>`;
}

/** A completed Gig's Score, large, with its breakdown and the total. */
function scoreCard(score: ScoreSnapshot, venue: VenueConfiguration): string {
  const lines = scoreLines(score, venue.maxSeverity)
    .map(({ label, points, penalty }) => `<dt>${label}</dt><dd${penalty ? ' class="less"' : ""}>${points}</dd>`)
    .join("");
  return `<div class="card"><h2>Gig complete</h2><div class="score">${formatPoints(score.total)}</div><dl>${lines}<dt class="total">Score</dt><dd class="total">${formatPoints(score.total)}</dd></dl></div>`;
}
