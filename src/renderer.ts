import p5 from "p5";
import type { Cell, Gig, GigSnapshot, PlanningRefusal, VenueConfiguration } from "./gig";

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
  "no-segments-left": "No Barrier segments left: remove one to place it elsewhere.",
  "cell-occupied": "That cell is already taken.",
  "out-of-bounds": "Barriers can only go on the Floor.",
  "no-barrier": "There is no Barrier there to remove.",
  "not-planning": "The doors are open: Barriers are locked.",
  "seals-entrance": "That would cut the Entrance off from the front of the Floor.",
};

/**
 * A thin p5.js layer: it draws the Gig's snapshot, turns clicks on the Floor into
 * planning calls, and steps the Gig with a fixed-timestep accumulator. It holds no
 * game rules.
 */
export function renderGig(gig: Gig, venue: VenueConfiguration, container: HTMLElement): p5 {
  return new p5((p: p5) => {
    let accumulator = 0;
    /** The reason the last planning call was refused, shown until the next call is accepted. */
    let message = "";

    p.setup = () => {
      p.createCanvas(venue.floor.columns * CELL_SIZE, venue.floor.rows * CELL_SIZE + STATUS_HEIGHT);
    };

    p.mousePressed = () => {
      const cell = { column: Math.floor(p.mouseX / CELL_SIZE), row: Math.floor(p.mouseY / CELL_SIZE) };
      if (cell.column < 0 || cell.column >= venue.floor.columns || cell.row < 0 || cell.row >= venue.floor.rows) {
        return; // a click outside the Venue, such as on the status bar
      }
      const result = hasBarrier(gig.snapshot(), cell) ? gig.removeBarrier(cell) : gig.placeBarrier(cell);
      message = result.accepted ? "" : REFUSAL_MESSAGES[result.reason];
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
      drawStage(p, venue);
      drawEntrance(p, venue);
      drawBarriers(p, snapshot);
      drawAttendees(p, venue, snapshot);
      drawStatus(p, venue, snapshot, message);
    };
  }, container);
}

function hasBarrier(snapshot: GigSnapshot, cell: Cell): boolean {
  return snapshot.barriers.some((barrier) => barrier.column === cell.column && barrier.row === cell.row);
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
  const { column, row } = venue.entrance;
  p.noStroke();
  p.fill(60, 170, 90);
  p.rect(column * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
}

/** Colour of an Attendee with nobody pressing on them. */
const RELAXED_COLOUR = [240, 200, 80] as const;
/** Colour of an Attendee squashed as far as they can be. */
const SQUASHED_COLOUR = [230, 50, 40] as const;

function drawBarriers(p: p5, snapshot: GigSnapshot): void {
  p.stroke(20);
  p.strokeWeight(1);
  p.fill(150, 160, 175);
  for (const { column, row } of snapshot.barriers) {
    p.rect(column * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
  }
}

/**
 * Draws each Attendee as a circle that shrinks and turns from yellow to red as they
 * are compressed, so the player can see pressure building in the Crowd.
 */
function drawAttendees(p: p5, venue: VenueConfiguration, snapshot: GigSnapshot): void {
  const diameter = venue.attendeeRadius * 2 * CELL_SIZE;
  p.stroke(20);
  p.strokeWeight(1);
  for (const { position, compression } of snapshot.attendees) {
    p.fill(
      p.lerp(RELAXED_COLOUR[0], SQUASHED_COLOUR[0], compression),
      p.lerp(RELAXED_COLOUR[1], SQUASHED_COLOUR[1], compression),
      p.lerp(RELAXED_COLOUR[2], SQUASHED_COLOUR[2], compression),
    );
    const squashed = diameter * (1 - compression * venue.maxCompression);
    p.circle(position.x * CELL_SIZE, position.y * CELL_SIZE, squashed);
  }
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
      ? `Barriers left ${snapshot.barrierSegmentsRemaining}`
      : `Attendees ${snapshot.attendees.length}/${venue.capacity}`;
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
