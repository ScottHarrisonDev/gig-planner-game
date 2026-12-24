import p5 from "p5";
import {
  type Cell,
  type Gig,
  type GigSnapshot,
  type VenueConfiguration,
} from "./gig";
import type { Page } from "./page";
import { createPlacementInput } from "./placement";
import { artSize, CELL, cellAtPoint, createPixelClub, RIG_HEIGHT } from "./pixel-club-art";

/** Size of one grid cell on the canvas, in art pixels. */
const CELL_SIZE = CELL;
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
 * presses on the Floor into planning calls (see `placement.ts`), and steps the Gig with a fixed-timestep
 * accumulator. It holds no game rules. The Venue is drawn at art-pixel size and
 * enlarged by CSS. Every frame it hands the snapshot to the page, which shows the
 * header, the tray and the results.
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
    const size = artSize(venue);
    const drawClub = createPixelClub(venue);
    const input = createPlacementInput(gig);
    let accumulator = 0;

    p.setup = () => {
      const canvas = p.createCanvas(size.width, size.height);
      p.pixelDensity(1);
      p.noSmooth();
      const element: HTMLCanvasElement = canvas.elt;
      element.setAttribute("role", "img");
      element.setAttribute(
        "aria-label",
        "The Venue from above: the Stage at the top, the Floor, and the Entrance at the bottom",
      );
      const cellUnder = (event: PointerEvent): Cell | null =>
        cellAtPoint({ x: event.clientX, y: event.clientY }, element.getBoundingClientRect(), venue);
      element.addEventListener("pointerdown", (event) => {
        if (!event.isPrimary || event.button > 0) return;
        // Keep getting moves and the release even when the pointer leaves the canvas.
        element.setPointerCapture(event.pointerId);
        input.press(cellUnder(event));
      });
      element.addEventListener("pointermove", (event) => {
        if (event.isPrimary) input.move(cellUnder(event));
      });
      element.addEventListener("pointerup", (event) => {
        if (event.isPrimary) input.release(cellUnder(event), event.pointerType === "mouse");
      });
      element.addEventListener("pointercancel", () => input.cancel());
      element.addEventListener("pointerleave", (event) => {
        // A captured pointer leaves only once let go; a hovering mouse takes its ghost with it.
        if (!element.hasPointerCapture(event.pointerId)) input.cancel();
      });
      page.fit(size);
    };

    p.draw = () => {
      accumulator += Math.min(p.deltaTime / 1000, MAX_FRAME_TIME);
      while (accumulator >= FIXED_TIMESTEP) {
        gig.step(FIXED_TIMESTEP);
        accumulator -= FIXED_TIMESTEP;
      }

      const snapshot = gig.snapshot();
      if (snapshot.phase !== "Planning") input.clearRefusal();
      drawClub(p.drawingContext as CanvasRenderingContext2D, snapshot, {
        time: p.millis() / 1000,
        still: false,
        ghost: input.ghostFor(snapshot),
      });
      p.push();
      p.translate(0, RIG_HEIGHT);
      if (showDensity) drawDensityOverlay(p, snapshot);
      drawCrushes(p, venue, snapshot);
      p.pop();
      page.update(snapshot, input.refusal);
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
    p.strokeWeight(1);
    p.fill(255, 30, 30, 40 + 50 * pulse);
    for (const { column, row } of cells) p.rect(column * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);

    // The label sits centred over the Crush, just above its top row.
    const middle = (cells.reduce((sum, cell) => sum + cell.column, 0) / cells.length + 0.5) * CELL_SIZE;
    const top = Math.min(...cells.map((cell) => cell.row)) * CELL_SIZE;
    const barWidth = 2 * CELL_SIZE;
    const barTop = Math.max(5, top - 3);
    p.noStroke();
    p.fill(20, 20, 20, 220);
    p.rect(middle - barWidth / 2 - 1, barTop - 5, barWidth + 2, 7);
    p.fill(255, 70, 50);
    p.rect(middle - barWidth / 2, barTop + 1, barWidth * share, 1);
    p.fill(255);
    p.textSize(6);
    p.textAlign(p.CENTER, p.CENTER);
    p.text(formatSeverity(severity, venue), middle, barTop - 2);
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
