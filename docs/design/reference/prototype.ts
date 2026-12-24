/** Playable reference: the real Gig simulation with the Pixel club look around it. */
import { barrierCellsAt, createGig, hasEnded, type Cell, type PlanningRefusal } from "./gig";
import { clubVenue as venue } from "./venues";
import { artSize, CELL, createPixelClub, RIG_HEIGHT, type PixelClubOptions } from "./pixel-club-art";

const REFUSALS: Record<PlanningRefusal, string> = {
  "no-barriers-left": "No Barriers left: remove one to place it elsewhere.",
  "cell-occupied": "A Barrier can't overlap another Barrier or the Entrance.",
  "out-of-bounds": "Barriers must fit on the Floor.",
  "no-barrier": "There is no Barrier there to remove.",
  "not-planning": "The doors are open: Barriers are locked.",
  "seals-entrance": "That would cut the Entrance off from the front of the Floor.",
};
const HINT = "Tap the Floor to place a Barrier. Tap a Barrier to remove it.";
const STEP = 1 / 60;

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>("canvas");
const ctx = canvas.getContext("2d")!;
const size = artSize(venue);
canvas.width = size.width;
canvas.height = size.height;

const seed = Number(new URLSearchParams(location.search).get("seed")) || Math.floor(Math.random() * 2 ** 32);
const gig = createGig(venue, seed);
const drawClub = createPixelClub(venue);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let showHeat = true;
let ghost: PixelClubOptions["ghost"] = null;
let message = "";

/** The largest whole number of device pixels per art pixel that fits, so every art pixel is the same size. */
function fit(): void {
  const dpr = window.devicePixelRatio || 1;
  const room = Math.min(innerWidth / size.width, (innerHeight - document.querySelector("header")!.offsetHeight - el("tray").offsetHeight) / size.height);
  const whole = Math.max(1, Math.floor(room * dpr)) / dpr;
  // On a small, low-density screen that can waste a lot of room; then fill it and accept slightly uneven pixels.
  const scale = whole < room * 0.85 ? room : whole;
  const box = el("venue");
  box.style.width = `${size.width * scale}px`;
  box.style.height = `${size.height * scale}px`;
  document.documentElement.style.setProperty("--app-width", `${Math.max(390, size.width * scale)}px`);
}
addEventListener("resize", fit);
fit();

// ---- planning: press shows what will happen, sliding moves it, letting go does it
function cellAt(event: PointerEvent): Cell | null {
  const box = canvas.getBoundingClientRect();
  const x = ((event.clientX - box.left) / box.width) * size.width;
  const y = ((event.clientY - box.top) / box.height) * size.height - RIG_HEIGHT;
  const cell = { column: Math.floor(x / CELL), row: Math.floor(y / CELL) };
  return cell.column >= 0 && cell.column < venue.floor.columns && cell.row >= 0 && cell.row < venue.floor.rows ? cell : null;
}
const barrierAt = (cell: Cell) =>
  gig.snapshot().barriers.find(({ cells }) => cells.some((c) => c.column === cell.column && c.row === cell.row));
function aim(cell: Cell | null): void {
  if (!cell || gig.snapshot().phase !== "Planning") return void (ghost = null);
  const existing = barrierAt(cell);
  ghost = existing
    ? { cells: existing.cells, kind: "remove" }
    : { cells: barrierCellsAt(cell), kind: gig.canPlaceBarrier(cell).accepted ? "place" : "refused" };
}
canvas.addEventListener("pointerdown", (event) => { canvas.setPointerCapture(event.pointerId); aim(cellAt(event)); });
canvas.addEventListener("pointermove", (event) => aim(cellAt(event)));
canvas.addEventListener("pointercancel", () => aim(null));
canvas.addEventListener("pointerleave", () => aim(null));
canvas.addEventListener("pointerup", (event) => {
  const cell = cellAt(event);
  if (cell && gig.snapshot().phase === "Planning") {
    const result = barrierAt(cell) ? gig.removeBarrier(cell) : gig.placeBarrier(cell);
    message = result.accepted ? "" : REFUSALS[result.reason];
  }
  aim(event.pointerType === "mouse" ? cell : null);
});

el("open").addEventListener("click", () => { ghost = null; message = ""; gig.openDoors(); });
el("retry").addEventListener("click", () => gig.retry());
el("reset").addEventListener("click", () => gig.reset());
const toggleHeat = (): void => {
  showHeat = !showHeat;
  el("heat").textContent = showHeat ? "Hide heat" : "Show heat";
};
el("heat").addEventListener("click", toggleHeat);
addEventListener("keydown", (event) => { if (event.key.toLowerCase() === "d") toggleHeat(); });

// ---- the page around the Venue
el("slots").innerHTML = Array.from({ length: venue.barrierAllowance }, () =>
  '<svg width="30" height="18" viewBox="0 0 15 9"><path d="M0 0h15v2H0zM0 2h1v7H0zM14 2h1v7h-1zM4 2h1v5H4zM7 2h1v5H7zM10 2h1v5h-1zM1 6h13v1H1z"/></svg>').join("");
el("bar").innerHTML = "<i></i>".repeat(20);
const points = (n: number): string => Math.round(n).toLocaleString("en-GB");
const clock = (s: number): string => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, "0")}`;
const percent = (severity: number): number => Math.floor(Math.min(1, severity / venue.maxSeverity) * 100);
const TITLES = { Planning: "Plan the Floor", Running: "Gig running", Shutdown: "Gig over", Complete: "Gig over" };
let panelFor = "";

function drawPage(): void {
  const s = gig.snapshot();
  const planning = s.phase === "Planning";
  const ended = hasEnded(s.phase);
  el("title").textContent = TITLES[s.phase];
  el("time").textContent = planning ? `Set ${clock(s.setRemaining)}` : `${clock(s.setRemaining)} left`;
  el("time").hidden = s.phase === "Complete";
  el("planning").hidden = !planning;
  el("running").hidden = planning;
  el("open").hidden = !planning;
  el("heat").hidden = s.phase !== "Running";
  el("again").hidden = !ended;
  el("left").textContent = `${s.barriersRemaining} Barrier${s.barriersRemaining === 1 ? "" : "s"} left`;
  [...el("slots").children].forEach((slot, i) => slot.classList.toggle("on", i < s.barriersRemaining));
  el("hint").textContent = message || HINT;
  el("hint").classList.toggle("error", message !== "");
  const share = percent(s.totalSeverity);
  el("severity").textContent = `Severity ${share}%`;
  el("bar").classList.toggle("critical", share >= 75);
  [...el("bar").children].forEach((block, i) => block.classList.toggle("on", s.totalSeverity > 0 && i < Math.max(1, Math.floor(share / 5))));
  el("enjoyment").textContent = points(s.enjoyment);
  el("attendees").textContent = `${s.attendees.length}/${venue.capacity}`;

  if (panelFor === s.phase) return;
  panelFor = s.phase;
  el("panel").hidden = !ended;
  if (s.phase === "Shutdown") {
    el("panel").innerHTML = `<div class="card lost"><h2>Shutdown</h2><p>The Crushes reached maximum Severity, so the Gig was closed early.</p></div>`;
  } else if (s.score) {
    const worst = [...s.score.crushPenalties].filter(({ penalty }) => Math.round(penalty) > 0).sort((a, b) => b.penalty - a.penalty);
    const lines = worst.slice(0, 3).map((c) => `<dt>Crush ${c.crushId + 1}, Severity ${percent(c.severity)}%</dt><dd class="less">-${points(c.penalty)}</dd>`);
    const rest = worst.slice(3);
    if (rest.length) lines.push(`<dt>${rest.length} more Crush${rest.length === 1 ? "" : "es"}</dt><dd class="less">-${points(rest.reduce((n, c) => n + c.penalty, 0))}</dd>`);
    if (!worst.length) lines.push("<dt>No Crushes</dt><dd>-0</dd>");
    el("panel").innerHTML = `<div class="card"><h2>Gig complete</h2><div class="score">${points(s.score.total)}</div><dl><dt>Enjoyment</dt><dd>+${points(s.score.enjoyment)}</dd>${lines.join("")}<dt class="total">Score</dt><dd class="total">${points(s.score.total)}</dd></dl></div>`;
  }
}

let accumulator = 0;
let last = performance.now();
let paused = false;
function frame(now: number): void {
  accumulator += Math.min((now - last) / 1000, 0.25);
  last = now;
  if (paused) accumulator = 0;
  while (accumulator >= STEP) { gig.step(STEP); accumulator -= STEP; }
  if (!paused) paint(now / 1000);
  requestAnimationFrame(frame);
}
function paint(time: number): void {
  drawClub(ctx, gig.snapshot(), { time, still: reduced.matches, showHeat, ghost });
  drawPage();
}
requestAnimationFrame(frame);

// For taking the reference screenshots only.
Object.assign(window, { proto: { gig, venue, canvas, pause: () => (paused = true), paint, aim, say: (text: string) => (message = text) } });
