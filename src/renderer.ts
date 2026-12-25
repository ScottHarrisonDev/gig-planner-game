import p5 from "p5";
import type { Cell, Gig, VenueConfiguration } from "./gig";
import type { Page } from "./page";
import { createPlacementInput, cursorStart, moveCursor, TOOLS } from "./placement";
import { artSize, cellAtPoint, createPixelClub } from "./pixel-club-art";
import { createShake } from "./shake";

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
 * presses on the Floor into placing Barriers and deploying Security (see `placement.ts`), and steps the Gig with a fixed-timestep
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
    /** Read each frame, so a change in the system setting takes effect at once. */
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const shake = createShake();
    let canvasElement: HTMLCanvasElement | null = null;
    let shakeTransform = "";
    let accumulator = 0;
    /** The Phase of the last frame: a refusal is forgotten when the Phase changes. */
    let lastPhase = gig.snapshot().phase;
    page.onChooseTool((tool) => {
      input.tool = tool;
    });

    p.setup = () => {
      const canvas = p.createCanvas(size.width, size.height);
      p.pixelDensity(1);
      p.noSmooth();
      const element: HTMLCanvasElement = canvas.elt;
      canvasElement = element;
      // The canvas takes keys for placing Barriers, so screen readers pass them through.
      element.setAttribute("role", "application");
      element.tabIndex = 0;
      element.setAttribute(
        "aria-label",
        "The Venue from above: the Stage at the top, the Floor, and the Entrance at the bottom. " +
          "While planning, use the arrow keys to choose a cell and Enter to place or remove a Barrier. " +
          "Number keys choose what to place. During the Set, Enter sends Security to the chosen cell.",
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

      // From the keyboard, the arrow keys move the ghost and Enter or Space does what it shows.
      let cursor = cursorStart(venue);
      element.addEventListener("focus", () => {
        if (element.matches(":focus-visible")) input.move(cursor);
      });
      element.addEventListener("blur", () => input.cancel());
      element.addEventListener("keydown", (event) => {
        const { phase } = gig.snapshot();
        if (phase !== "Planning" && phase !== "Running") return;
        const moved = moveCursor(cursor, event.key, venue);
        const tool = phase === "Planning" ? TOOLS[Number(event.key) - 1] : undefined;
        if (tool) {
          input.tool = tool;
        } else if (moved) {
          cursor = moved;
          input.move(cursor);
        } else if (event.key === "Enter" || event.key === " ") {
          input.press(cursor);
          input.release(cursor, true);
        } else {
          return;
        }
        // Keep arrows and Space from scrolling or pressing anything else.
        event.preventDefault();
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
      if (snapshot.phase !== lastPhase) {
        lastPhase = snapshot.phase;
        input.clearRefusal();
      }
      drawClub(p.drawingContext as CanvasRenderingContext2D, snapshot, {
        time: p.millis() / 1000,
        still: reducedMotion.matches,
        showHeat,
        ghost: input.ghostFor(snapshot),
      });
      page.update(snapshot, input.refusal, input.tool);

      // Shake the whole Venue by whole art pixels while Severity climbs (see shake.ts).
      const offset = shake(snapshot, venue.maxSeverity, p.millis() / 1000, reducedMotion.matches);
      if (canvasElement) {
        const scale = canvasElement.clientWidth / size.width;
        const transform = offset.x || offset.y ? `translate(${offset.x * scale}px, ${offset.y * scale}px)` : "";
        if (transform !== shakeTransform) {
          shakeTransform = transform;
          canvasElement.style.transform = transform;
        }
      }
    };
  }, page.venue);

  return view;
}
