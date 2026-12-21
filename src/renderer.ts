import p5 from "p5";
import {
  areaBesideStage,
  barrierCellsAt,
  type BarrierSnapshot,
  type Cell,
  type Gig,
  type GigSnapshot,
  type Phase,
  type PlanningRefusal,
  type ScoreSnapshot,
  type VenueConfiguration,
} from "./gig";

/** Size of one grid cell on screen, in pixels. */
const CELL_SIZE = 20;
/** Height of the status bar under the Venue, in pixels: a status line and a message line. */
const STATUS_HEIGHT = 56;
/** The Gig always advances by this fixed timestep, however fast the browser draws. */
const FIXED_TIMESTEP = 1 / 60;
/** Cap on real time handled in one frame, so a stalled tab doesn't trigger a burst of steps. */
const MAX_FRAME_TIME = 0.25;

/** What the player is told when the Gig refuses a planning call. */
const REFUSAL_MESSAGES: Record<PlanningRefusal, string> = {
  "no-barriers-left": "No Barriers left: remove one to place it elsewhere.",
  "cell-occupied": "A Barrier can't overlap another Barrier or the Entrance.",
  "out-of-bounds": "Barriers must fit on the Floor.",
  "no-barrier": "There is no Barrier there to remove.",
  "not-planning": "The doors are open: Barriers are locked.",
  "seals-entrance": "That would cut the Entrance off from the front of the Floor.",
};

/** The Density at which a cell's overlay is fully coloured. */
const DENSITY_OVERLAY_FULL = 2;

/** Controls for the drawing that the page around it can use. */
export interface GigView {
  /** Shows or hides the Density overlay on the Floor. */
  toggleDensityOverlay(): void;
}

/**
 * A thin p5.js layer: it draws the Gig's snapshot, turns clicks on the Floor into
 * planning calls, and steps the Gig with a fixed-timestep accumulator. It holds no
 * game rules. Pressing D also toggles the Density overlay. `onPhaseChange` is called
 * with the Gig's Phase once at the start and again whenever it changes, so the page
 * around the drawing can update its buttons.
 */
export function renderGig(
  gig: Gig,
  venue: VenueConfiguration,
  container: HTMLElement,
  onPhaseChange: (phase: Phase) => void,
): GigView {
  let showDensity = false;
  const view: GigView = {
    toggleDensityOverlay() {
      showDensity = !showDensity;
    },
  };

  new p5((p: p5) => {
    let accumulator = 0;
    /** The reason the last planning call was refused, shown until the next call is accepted. */
    let message = "";
    /** The Phase last reported to `onPhaseChange`. */
    let reportedPhase: Phase | null = null;

    p.setup = () => {
      p.createCanvas(venue.floor.columns * CELL_SIZE, venue.floor.rows * CELL_SIZE + STATUS_HEIGHT);
    };

    p.keyPressed = () => {
      if (p.key === "d" || p.key === "D") view.toggleDensityOverlay();
    };

    /** The Venue cell under the mouse, or null when it is off the Venue, such as over the status bar. */
    const hoveredCell = (): Cell | null => {
      const cell = { column: Math.floor(p.mouseX / CELL_SIZE), row: Math.floor(p.mouseY / CELL_SIZE) };
      const inVenue =
        cell.column >= 0 && cell.column < venue.floor.columns && cell.row >= 0 && cell.row < venue.floor.rows;
      return inVenue ? cell : null;
    };

    /**
     * Whether a Barrier could go on the hovered cell, remembered for that cell until the
     * next click, so the Gig's check (which routes around every Barrier) isn't run each frame.
     */
    let preview: { cell: Cell; canPlace: boolean } | null = null;
    const canPlaceAt = (cell: Cell): boolean => {
      if (preview?.cell.column !== cell.column || preview.cell.row !== cell.row) {
        preview = { cell, canPlace: gig.canPlaceBarrier(cell).accepted };
      }
      return preview.canPlace;
    };

    p.mousePressed = () => {
      const cell = hoveredCell();
      if (!cell) return;
      const result = barrierCovering(gig.snapshot(), cell) ? gig.removeBarrier(cell) : gig.placeBarrier(cell);
      message = result.accepted ? "" : REFUSAL_MESSAGES[result.reason];
      preview = null;
    };

    p.draw = () => {
      accumulator += Math.min(p.deltaTime / 1000, MAX_FRAME_TIME);
      while (accumulator >= FIXED_TIMESTEP) {
        gig.step(FIXED_TIMESTEP);
        accumulator -= FIXED_TIMESTEP;
      }

      const snapshot = gig.snapshot();
      if (snapshot.phase !== reportedPhase) {
        reportedPhase = snapshot.phase;
        onPhaseChange(snapshot.phase);
      }
      if (snapshot.phase !== "Planning") message = "";
      p.background(17);
      drawFloor(p, venue, snapshot);
      drawAreaBesideStage(p, venue);
      drawStage(p, venue);
      drawEntrance(p, venue);
      drawBarriers(p, snapshot);
      const cell = hoveredCell();
      if (cell && snapshot.phase === "Planning") drawPlacementPreview(p, snapshot, cell, canPlaceAt(cell));
      if (showDensity) drawDensityOverlay(p, snapshot);
      drawAttendees(p, venue, snapshot);
      drawCrushes(p, venue, snapshot);
      if (snapshot.phase === "Shutdown") drawShutdown(p, venue);
      if (snapshot.score) drawScore(p, venue, snapshot.score);
      drawStatus(p, venue, snapshot, message);
    };
  }, container);

  return view;
}

/** Draws a heatmap over the Floor: the denser a cell, the more strongly it glows red. */
function drawDensityOverlay(p: p5, snapshot: GigSnapshot): void {
  p.noStroke();
  snapshot.density.forEach((cells, row) => {
    cells.forEach((density, column) => {
      if (density <= 0) return;
      const strength = Math.min(1, density / DENSITY_OVERLAY_FULL);
      p.fill(255, 40, 40, 30 + strength * 170);
      p.rect(column * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
    });
  });
}

/**
 * Highlights each Crush going on with a pulsing outline around its cells, and labels it
 * with its Severity as a share of the Venue's `maxSeverity`: how much of the way to a
 * Shutdown it has brought the Gig on its own, with a bar that fills as it grows.
 * A Crush that has died down for the moment has no cells, so it is not drawn.
 */
function drawCrushes(p: p5, venue: VenueConfiguration, snapshot: GigSnapshot): void {
  const pulse = 0.5 + 0.5 * Math.sin(p.millis() / 120);
  for (const { cells, severity } of snapshot.crushes) {
    if (cells.length === 0) continue;
    const share = severityShare(severity, venue);

    p.stroke(255, 60 + 120 * (1 - share), 40, 160 + 95 * pulse);
    p.strokeWeight(2);
    p.fill(255, 30, 30, 40 + 50 * pulse);
    for (const { column, row } of cells) p.rect(column * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);

    // The label sits centred over the Crush, just above its top row.
    const middle = (cells.reduce((sum, cell) => sum + cell.column, 0) / cells.length + 0.5) * CELL_SIZE;
    const top = Math.min(...cells.map((cell) => cell.row)) * CELL_SIZE;
    const barWidth = 2 * CELL_SIZE;
    const barTop = Math.max(0, top - 8);
    p.noStroke();
    p.fill(20, 20, 20, 220);
    p.rect(middle - barWidth / 2 - 1, barTop - 13, barWidth + 2, 20);
    p.fill(255, 70, 50);
    p.rect(middle - barWidth / 2, barTop + 2, barWidth * share, 4);
    p.fill(255);
    p.textSize(10);
    p.textAlign(p.CENTER, p.CENTER);
    p.text(formatSeverity(severity, venue), middle, barTop - 5);
  }
}

/**
 * A Severity as a share of the Venue's `maxSeverity`, from 0 to 1. For the total Severity
 * of all Crushes, it is how far the Gig has gone towards a Shutdown.
 */
function severityShare(severity: number, venue: VenueConfiguration): number {
  return Math.min(1, severity / venue.maxSeverity);
}

/** A Severity as a percentage of the Venue's `maxSeverity`. */
function formatSeverity(severity: number, venue: VenueConfiguration): string {
  return `${Math.floor(severityShare(severity, venue) * 100)}%`;
}

/** Darkens the Venue and says that the Gig was closed because its Crushes got too severe. */
function drawShutdown(p: p5, venue: VenueConfiguration): void {
  const width = venue.floor.columns * CELL_SIZE;
  const height = venue.floor.rows * CELL_SIZE;
  p.noStroke();
  p.fill(10, 0, 0, 170);
  p.rect(0, 0, width, height);
  p.fill(255, 70, 50);
  p.textAlign(p.CENTER, p.CENTER);
  p.textSize(36);
  p.text("SHUTDOWN", width / 2, height / 2 - 20);
  p.fill(240);
  p.textSize(14);
  p.text("The Crushes reached maximum Severity,\nso the Gig was closed early.", width / 2, height / 2 + 24);
}

/** The most Crushes listed one by one in the Score's breakdown; the rest are added up on one line. */
const MAX_CRUSHES_LISTED = 5;

/**
 * Darkens the Venue and shows a completed Gig's Score with its breakdown: the Crowd's
 * total Enjoyment, then the penalty for each Crush's final Severity, worst first.
 */
function drawScore(p: p5, venue: VenueConfiguration, score: ScoreSnapshot): void {
  const width = venue.floor.columns * CELL_SIZE;
  const height = venue.floor.rows * CELL_SIZE;
  const middle = width / 2;
  const left = middle - 150;
  const right = middle + 150;
  p.noStroke();
  p.fill(0, 10, 5, 190);
  p.rect(0, 0, width, height);

  let y = height / 2 - 140;
  p.textAlign(p.CENTER, p.CENTER);
  p.fill(110, 230, 140);
  p.textSize(30);
  p.text("GIG COMPLETE", middle, y);
  y += 44;
  p.fill(255);
  p.textSize(22);
  p.text(`Score ${formatPoints(score.total)}`, middle, y);

  const line = (label: string, points: string, colour: readonly [number, number, number]) => {
    y += 22;
    p.fill(...colour);
    p.textAlign(p.LEFT, p.CENTER);
    p.text(label, left, y);
    p.textAlign(p.RIGHT, p.CENTER);
    p.text(points, right, y);
  };
  y += 18;
  p.textSize(14);
  line("Crowd Enjoyment", `+${formatPoints(score.enjoyment)}`, [230, 230, 230]);

  const worstFirst = [...score.crushPenalties].sort((a, b) => b.penalty - a.penalty);
  const listed = worstFirst.slice(0, MAX_CRUSHES_LISTED);
  const rest = worstFirst.slice(MAX_CRUSHES_LISTED);
  p.textSize(12);
  if (worstFirst.length === 0) line("No Crushes", "-0", [160, 200, 170]);
  for (const { crushId, severity, penalty } of listed) {
    line(`Crush #${crushId + 1}: Severity ${formatSeverity(severity, venue)}`, `-${formatPoints(penalty)}`, [255, 140, 120]);
  }
  if (rest.length > 0) {
    const restPenalty = rest.reduce((sum, { penalty }) => sum + penalty, 0);
    line(`${rest.length} more Crush${rest.length === 1 ? "" : "es"}`, `-${formatPoints(restPenalty)}`, [255, 140, 120]);
  }

  y += 8;
  p.stroke(120);
  p.line(left, y, right, y);
  p.noStroke();
  p.textSize(14);
  line("Severity penalty", `-${formatPoints(score.severityPenalty)}`, [255, 140, 120]);
  line("Score", formatPoints(score.total), [255, 255, 255]);
}

/** Enjoyment and Score points, rounded to whole points. */
function formatPoints(points: number): string {
  return Math.round(points).toLocaleString("en-GB");
}

/** The Barrier covering a cell, if any. */
function barrierCovering(snapshot: GigSnapshot, cell: Cell): BarrierSnapshot | undefined {
  return snapshot.barriers.find((barrier) =>
    barrier.cells.some((covered) => covered.column === cell.column && covered.row === cell.row),
  );
}

/**
 * Outlines what a click on the hovered cell would do: over a Barrier, that whole Barrier,
 * which the click would remove; elsewhere, the three cells a new Barrier would cover,
 * tinted red when it can't go there.
 */
function drawPlacementPreview(p: p5, snapshot: GigSnapshot, cell: Cell, canPlace: boolean): void {
  const existing = barrierCovering(snapshot, cell);
  p.strokeWeight(2);
  if (existing) {
    p.stroke(255, 200, 80);
    p.noFill();
    drawCellsOutline(p, existing.cells);
    return;
  }
  if (canPlace) {
    p.stroke(230);
    p.fill(150, 160, 175, 110);
  } else {
    p.stroke(255, 70, 50);
    p.fill(255, 40, 40, 90);
  }
  drawCellsOutline(p, barrierCellsAt(cell));
}

/** Draws one rectangle around a run of cells along one row, given left to right. */
function drawCellsOutline(p: p5, cells: readonly Cell[]): void {
  const first = cells[0];
  if (!first) return;
  p.rect(first.column * CELL_SIZE, first.row * CELL_SIZE, cells.length * CELL_SIZE, CELL_SIZE);
}

/** Draws the Floor, with its grid during the Planning Phase so the player can see where Barriers go. */
function drawFloor(p: p5, venue: VenueConfiguration, snapshot: GigSnapshot): void {
  const { columns, rows } = venue.floor;
  p.noStroke();
  p.fill(38, 38, 46);
  p.rect(0, 0, columns * CELL_SIZE, rows * CELL_SIZE);
  if (snapshot.phase !== "Planning") return;

  p.stroke(52, 52, 62);
  p.strokeWeight(1);
  for (let column = 0; column <= columns; column++) {
    p.line(column * CELL_SIZE, 0, column * CELL_SIZE, rows * CELL_SIZE);
  }
  for (let row = 0; row <= rows; row++) {
    p.line(0, row * CELL_SIZE, columns * CELL_SIZE, row * CELL_SIZE);
  }
}

/**
 * Draws the area beside the Stage as outside the Floor, like the dark beyond the Venue's
 * walls, with a wall line along its edge, so the player sees nobody may stand there.
 */
function drawAreaBesideStage(p: p5, venue: VenueConfiguration): void {
  p.fill(17);
  p.stroke(90, 90, 104);
  p.strokeWeight(2);
  for (const { column, row, columns, rows } of areaBesideStage(venue)) {
    p.rect(column * CELL_SIZE, row * CELL_SIZE, columns * CELL_SIZE, rows * CELL_SIZE);
  }
}

function drawStage(p: p5, venue: VenueConfiguration): void {
  const { column, row, columns, rows } = venue.stage;
  p.noStroke();
  p.fill(120, 60, 160);
  p.rect(column * CELL_SIZE, row * CELL_SIZE, columns * CELL_SIZE, rows * CELL_SIZE);
  p.fill(240);
  p.textAlign(p.CENTER, p.CENTER);
  p.textSize(14);
  p.text("STAGE", (column + columns / 2) * CELL_SIZE, (row + rows / 2) * CELL_SIZE);
}

function drawEntrance(p: p5, venue: VenueConfiguration): void {
  const { column, row, columns } = venue.entrance;
  p.noStroke();
  p.fill(60, 170, 90);
  p.rect(column * CELL_SIZE, row * CELL_SIZE, columns * CELL_SIZE, CELL_SIZE);
  p.fill(240);
  p.textAlign(p.CENTER, p.CENTER);
  p.textSize(10);
  p.text("ENTRANCE", (column + columns / 2) * CELL_SIZE, (row + 0.5) * CELL_SIZE);
}

/** Colour of an Attendee with nobody pressing on them. */
const RELAXED_COLOUR = [240, 200, 80] as const;
/** Colour of an Attendee squashed as far as they can be. */
const SQUASHED_COLOUR = [230, 50, 40] as const;

function drawBarriers(p: p5, snapshot: GigSnapshot): void {
  p.stroke(20);
  p.strokeWeight(1);
  p.fill(150, 160, 175);
  for (const { cells } of snapshot.barriers) drawCellsOutline(p, cells);
}

/** How far a Dancing Attendee sways and bounces from where they stand, in pixels. */
const DANCE_REACH = 1.5;
/** How fast Dancing Attendees move on average, in radians per second. */
const DANCE_SPEED = 9;
/** How much each Attendee's own tempo may differ from `DANCE_SPEED`, either way, as a fraction of it. */
const DANCE_TEMPO_SPREAD = 0.15;
/** The golden angle in radians: stepping by it spreads Attendees' rhythms evenly. */
const GOLDEN_ANGLE = 2.399963;
/** The fractional part of the golden ratio: multiples of it spread evenly between 0 and 1. */
const GOLDEN_RATIO_FRACTION = 0.6180339887498949;

/**
 * Draws each Attendee as a circle that shrinks and turns from yellow to red as they
 * are compressed, so the player can see pressure building in the Crowd. Settled
 * Attendees Dance: they sway and bounce on the spot, each to their own rhythm. Dancing
 * is drawn only, and never feeds back into the Gig.
 */
function drawAttendees(p: p5, venue: VenueConfiguration, snapshot: GigSnapshot): void {
  const diameter = venue.attendeeRadius * 2 * CELL_SIZE;
  const time = p.millis() / 1000;
  p.stroke(20);
  p.strokeWeight(1);
  for (const { id, position, compression, settled } of snapshot.attendees) {
    p.fill(
      p.lerp(RELAXED_COLOUR[0], SQUASHED_COLOUR[0], compression),
      p.lerp(RELAXED_COLOUR[1], SQUASHED_COLOUR[1], compression),
      p.lerp(RELAXED_COLOUR[2], SQUASHED_COLOUR[2], compression),
    );
    const squashed = diameter * (1 - compression * venue.maxCompression);
    const dance = settled ? danceOffset(id, time) : { x: 0, y: 0 };
    p.circle(position.x * CELL_SIZE + dance.x, position.y * CELL_SIZE + dance.y, squashed);
  }
}

/** Where a Dancing Attendee is drawn relative to where they stand, at a given moment. */
function danceOffset(id: number, time: number): { x: number; y: number } {
  const phase = id * GOLDEN_ANGLE;
  const tempoFraction = (id * GOLDEN_RATIO_FRACTION) % 1;
  const tempo = DANCE_SPEED * (1 + (tempoFraction * 2 - 1) * DANCE_TEMPO_SPREAD);
  return {
    x: Math.sin(time * tempo + phase) * DANCE_REACH,
    y: Math.abs(Math.sin(time * tempo * 2 + phase)) * -DANCE_REACH,
  };
}

function drawStatus(p: p5, venue: VenueConfiguration, snapshot: GigSnapshot, message: string): void {
  const top = venue.floor.rows * CELL_SIZE;
  const statusLine = top + 18;
  p.noStroke();
  p.fill(230);
  p.textSize(14);
  p.textAlign(p.LEFT, p.CENTER);
  p.text(`${snapshot.phase}`, 10, statusLine);

  p.textAlign(p.CENTER, p.CENTER);
  const middle =
    snapshot.phase === "Planning"
      ? `Barriers left: ${snapshot.barriersRemaining}`
      : `Attendees ${snapshot.attendees.length}/${venue.capacity}  Enjoyment ${formatPoints(snapshot.enjoyment)}  Total Severity ${formatSeverity(snapshot.totalSeverity, venue)}`;
  p.text(middle, p.width / 2, statusLine);

  p.textAlign(p.RIGHT, p.CENTER);
  p.text(`Set ${formatTime(snapshot.setRemaining)}`, p.width - 10, statusLine);

  if (message) {
    p.fill(255, 140, 120);
    p.textSize(12);
    p.textAlign(p.CENTER, p.CENTER);
    p.text(message, p.width / 2, top + 40);
  }
}

function formatTime(seconds: number): string {
  const whole = Math.ceil(seconds);
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, "0")}`;
}
