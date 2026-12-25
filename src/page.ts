/**
 * The HTML around the Venue: the header, the tray and the result cards. It shows the
 * Gig's snapshot and holds no game rules.
 */
import { hasEnded, type GigSnapshot, type Phase, type Placeable, type ScoreSnapshot, type VenueConfiguration } from "./gig";
import {
  BUDGET_BLOCKS,
  budgetBlocksLit,
  budgetLeftLabel,
  formatMoney,
  formatPoints,
  formatSetTime,
  nearMissFor,
  nearMissSurvived,
  PHASE_TITLES,
  planningHint,
  scoreLines,
  securityHint,
  SEVERITY_BLOCKS,
  SEVERITY_CRITICAL_PERCENT,
  severityBlocksLit,
  severityPercent,
  TOOL_LABELS,
  TOOL_NAMES,
} from "./format";
import { venueScale } from "./layout";
import { TOOLS } from "./placement";

/** A small picture of each tool for its button in the tray, drawn in the button's text colour. */
const TOOL_ICONS: Record<Placeable, string> = {
  barrier:
    '<svg width="30" height="18" viewBox="0 0 15 9"><path d="M0 0h15v2H0zM0 2h1v7H0zM14 2h1v7h-1zM4 2h1v5H4zM7 2h1v5H7zM10 2h1v5h-1zM1 6h13v1H1z"/></svg>',
  smallBarrier:
    '<svg width="10" height="18" viewBox="0 0 5 9"><path d="M0 0h5v2H0zM0 2h1v7H0zM4 2h1v7H4zM2 2h1v5H2zM1 6h3v1H1z"/></svg>',
  security:
    '<svg width="14" height="18" viewBox="0 0 7 9"><path d="M2 0h3v1H2zM1 1h5v1H1zM2 2h3v1H2zM1 3h5v3H1zM0 4h1v2H0zM6 4h1v2H6zM1 6h2v3H1zM4 6h2v3H4z"/></svg>',
};

/** How long a near miss banner stays over the Venue. */
const NEAR_MISS_SHOWN_MS = 2600;

export interface Page {
  /** The box the Venue's canvas goes in; result cards lie over it. */
  readonly venue: HTMLElement;
  /** Shows a snapshot and the chosen tool, with the refusal to show in place of the hint ("" for none): planning's, or Security's during the Set. */
  update(snapshot: GigSnapshot, refusal: string, tool: Placeable): void;
  /** Calls `handler` with the tool whenever the player picks one in the tray. */
  onChooseTool(handler: (tool: Placeable) => void): void;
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
    budgetLeft: element("budget-left", HTMLElement),
    budgetBar: element("budget-bar", HTMLElement),
    tools: element("tools", HTMLElement),
    hint: element("hint", HTMLElement),
    securityHint: element("security-hint", HTMLElement),
    severity: element("severity", HTMLElement),
    bar: element("bar", HTMLElement),
    enjoyment: element("enjoyment", HTMLElement),
    attendees: element("attendees", HTMLElement),
    openDoors: element("open-doors", HTMLButtonElement),
    heat: element("heat", HTMLButtonElement),
    again: element("again", HTMLElement),
    alert: element("alert", HTMLElement),
  };
  const header = document.querySelector("header");
  if (!header) throw new Error("index.html is missing its header");
  el.budgetBar.innerHTML = "<i></i>".repeat(BUDGET_BLOCKS);
  const budgetBlocks = [...el.budgetBar.children];
  el.tools.innerHTML = TOOLS.map(
    (tool) =>
      `<button type="button" role="radio" data-tool="${tool}" aria-label="${TOOL_NAMES[tool]}, ${formatMoney(venue.prices[tool])}">${TOOL_ICONS[tool]}<span>${TOOL_LABELS[tool]}<small>${formatMoney(venue.prices[tool])}</small></span></button>`,
  ).join("");
  const toolButtons = [...el.tools.querySelectorAll<HTMLButtonElement>("button")];
  let chooseTool: (tool: Placeable) => void = () => {};
  for (const button of toolButtons) {
    button.addEventListener("click", () => chooseTool(button.dataset.tool as Placeable));
  }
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

  /** The near miss warning last shown this Set, as its percent (0 for none), and when its banner goes. */
  let nearMissShown = 0;
  let alertTimer: ReturnType<typeof setTimeout> | undefined;
  const hideAlert = (): void => {
    clearTimeout(alertTimer);
    el.alert.hidden = true;
    el.alert.innerHTML = "";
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

  const update = (snapshot: GigSnapshot, refusal: string, tool: Placeable): void => {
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

    setText(el.budgetLeft, budgetLeftLabel(snapshot.budgetRemaining));
    const budgetLit = budgetBlocksLit(snapshot.budgetRemaining, venue.budget);
    budgetBlocks.forEach((block, i) => block.classList.toggle("on", i < budgetLit));
    for (const button of toolButtons) {
      const checked = String(button.dataset.tool === tool);
      if (button.getAttribute("aria-checked") !== checked) button.setAttribute("aria-checked", checked);
    }
    setText(el.hint, (planning && refusal) || planningHint(tool));
    el.hint.classList.toggle("error", planning && refusal !== "");
    const running = phase === "Running";
    setText(el.securityHint, (running && refusal) || securityHint(snapshot.budgetRemaining, venue.prices.security));
    el.securityHint.classList.toggle("error", running && refusal !== "");
    el.securityHint.hidden = !running;

    const percent = severityPercent(snapshot.totalSeverity, venue.maxSeverity);
    setText(el.severity, `Severity ${percent}%`);
    const lit = severityBlocksLit(snapshot.totalSeverity, venue.maxSeverity);
    blocks.forEach((block, i) => block.classList.toggle("on", i < lit));
    el.bar.classList.toggle("critical", percent >= SEVERITY_CRITICAL_PERCENT);
    setText(el.enjoyment, formatPoints(snapshot.enjoyment));
    setText(el.attendees, `${snapshot.attendees.length}/${venue.capacity}`);

    // A banner over the Venue the first time Severity passes each near miss warning in a Set.
    const nearMiss = phase === "Running" ? nearMissFor(snapshot.totalSeverity, venue.maxSeverity) : null;
    if (phase !== "Running") {
      if (phase === "Planning") nearMissShown = 0;
      if (!el.alert.hidden) hideAlert();
    } else if (nearMiss && nearMiss.percent > nearMissShown) {
      nearMissShown = nearMiss.percent;
      clearTimeout(alertTimer);
      el.alert.innerHTML = `<strong>${nearMiss.title}</strong><span>${nearMiss.detail}</span>`;
      el.alert.hidden = false;
      alertTimer = setTimeout(hideAlert, NEAR_MISS_SHOWN_MS);
    }

    if (panelPhase === phase) return;
    panelPhase = phase;
    keepFocusInTray();
    el.panel.hidden = !ended;
    if (phase === "Shutdown") el.panel.innerHTML = shutdownCard();
    else if (snapshot.score) el.panel.innerHTML = scoreCard(snapshot.score, venue, snapshot.totalSeverity);
    else el.panel.innerHTML = "";
  };

  return {
    venue: el.venue,
    update,
    fit,
    onChooseTool(handler) {
      chooseTool = handler;
    },
  };
}

function shutdownCard(): string {
  return `<div class="card lost"><h2>Shutdown</h2><p>The Crushes reached maximum Severity, so the Gig was closed early.</p></div>`;
}

/** A completed Gig's Score, large, with its breakdown and the total, and a near miss line if it came close. */
function scoreCard(score: ScoreSnapshot, venue: VenueConfiguration, totalSeverity: number): string {
  const lines = scoreLines(score, venue.maxSeverity)
    .map(({ label, points, penalty }) => `<dt>${label}</dt><dd${penalty ? ' class="less"' : ""}>${points}</dd>`)
    .join("");
  const nearMiss = nearMissSurvived(totalSeverity, venue.maxSeverity);
  const tag = nearMiss ? `<p class="near-miss">${nearMiss}</p>` : "";
  return `<div class="card"><h2>Gig complete</h2>${tag}<div class="score">${formatPoints(score.total)}</div><dl>${lines}<dt class="total">Score</dt><dd class="total">${formatPoints(score.total)}</dd></dl></div>`;
}
