import p5 from "p5";
import type { Cell, Gig, VenueConfiguration } from "./gig";
import type { Page } from "./page";
import { createPlacementInput } from "./placement";
import { artSize, cellAtPoint, createPixelClub } from "./pixel-club-art";

/** The Gig always advances by this fixed timestep, however fast the browser draws. */
const FIXED_TIMESTEP = 1 / 60;
/** Cap on real time handled in one frame, so a stalled tab doesn't trigger a burst of steps. */
const MAX_FRAME_TIME = 0.25;

/** Controls for the drawing that the page around it can use. */
export interface GigView {
  /** Hides or shows the heat glow, and says whether it is now showing. */
  toggleHeat(): boolean;
}

/**
 * A thin p5.js layer: it draws the Gig's snapshot into the page's Venue box, turns
 * presses on the Floor into planning calls (see `placement.ts`), and steps the Gig with a fixed-timestep
 * accumulator. It holds no game rules. The Venue is drawn at art-pixel size and
 * enlarged by CSS. Every frame it hands the snapshot to the page, which shows the
 * header, the tray and the results.
 */
export function renderGig(gig: Gig, venue: VenueConfiguration, page: Page): GigView {
  let showHeat = true;
  const view: GigView = {
    toggleHeat() {
      showHeat = !showHeat;
      return showHeat;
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
        showHeat,
        ghost: input.ghostFor(snapshot),
      });
      page.update(snapshot, input.refusal);
    };
  }, page.venue);

  return view;
}
