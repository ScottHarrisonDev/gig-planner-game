import p5 from "p5";
import {
  areaBesideStage,
  barrierCellsAt,
  type BarrierSnapshot,
  type Cell,
  type Gig,
  type GigSnapshot,
  type VenueConfiguration,
} from "./gig";
import { REFUSAL_MESSAGES } from "./format";
import type { Page } from "./page";

/** Size of one grid cell on screen, in pixels. */
const CELL_SIZE = 20;
/** The Gig always advances by this fixed timestep, however fast the browser draws. */
const FIXED_TIMESTEP = 1 / 60;
/** Cap on real time handled in one frame, so a stalled tab doesn't trigger a burst of steps. */
const MAX_FRAME_TIME = 0.25;

/** The Density at which a cell's overlay is fully coloured. */
const DENSITY_OVERLAY_FULL = 2;

/** Controls for the drawing that the page around it can use. */
export interface GigView {
  /** Shows or hides the Density overlay on the Floor, and says whether it is now showing. */
  toggleDensityOverlay(): boolean;
}

/**
 * A thin p5.js layer: it draws the Gig's snapshot into the page's Venue box, turns
 * clicks on the Floor into planning calls, and steps the Gig with a fixed-timestep
 * accumulator. It holds no game rules. Every frame it hands the snapshot to the page,
 * which shows the header, the tray and the results.
 */
export function renderGig(gig: Gig, venue: VenueConfiguration, page: Page): GigView {
  let showDensity = false;
  const view: GigView = {
    toggleDensityOverlay() {
      showDensity = !showDensity;
      return showDensity;
    },
  };

  new p5((p: p5) => {
    let accumulator = 0;
    /** The reason the last planning call was refused, shown until the next call is accepted. */
    let message = "";

    p.setup = () => {
      const size = { width: venue.floor.columns * CELL_SIZE, height: venue.floor.rows * CELL_SIZE };
      const canvas = p.createCanvas(size.width, size.height);
      canvas.elt.setAttribute("role", "img");
      canvas.elt.setAttribute(
        "aria-label",
        "The Venue from above: the Stage at the top, the Floor, and the Entrance at the bottom",
      );
      page.fit(size);
    };

    /** The Venue cell under the mouse, or null when it is off the Venue. */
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
      page.update(snapshot, message);
    };
  }, page.venue);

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
