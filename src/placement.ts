/**
 * Placing Barriers by press, slide and release. Pressing on the Floor shows a ghost of
 * what letting go would do, sliding moves it, and letting go places or removes a
 * Barrier. Sliding off the Floor cancels the press. It turns pointer gestures into
 * planning calls and holds no game rules: the Gig decides what is allowed.
 */
import { barrierCellsAt, type BarrierSnapshot, type Cell, type Gig, type GigSnapshot } from "./gig";
import { REFUSAL_MESSAGES } from "./format";

/** What letting go on a cell would do, shown during the Planning Phase. */
export interface Ghost {
  /** The cells the ghost covers: the new Barrier's, or the whole Barrier that would go. */
  readonly cells: readonly Cell[];
  readonly kind: "place" | "refused" | "remove";
}

export interface PlacementInput {
  /** A pointer pressed on the canvas, over a Floor cell or not (null). */
  press(cell: Cell | null): void;
  /** A pointer moved, pressed or not (a mouse shows the ghost on hover too). */
  move(cell: Cell | null): void;
  /**
   * A pointer let go. Places or removes a Barrier if a press is still going on a Floor
   * cell. A mouse keeps showing the ghost where it is; a touch does not.
   */
  release(cell: Cell | null, keepGhost: boolean): void;
  /** The pointer left, or the browser cancelled the gesture: forget the press and the ghost. */
  cancel(): void;
  /** Forgets any refusal, such as when the doors open. */
  clearRefusal(): void;
  /** What letting go would do in this snapshot, or null when there is nothing to show. */
  ghostFor(snapshot: GigSnapshot): Ghost | null;
  /** The message for the last refused call, until the next accepted one; "" for none. */
  readonly refusal: string;
}

/** The Barrier covering a cell, if any. */
export function barrierCovering(snapshot: GigSnapshot, cell: Cell): BarrierSnapshot | undefined {
  return snapshot.barriers.find((barrier) =>
    barrier.cells.some((covered) => covered.column === cell.column && covered.row === cell.row),
  );
}

const sameCell = (a: Cell | null, b: Cell | null): boolean =>
  a === b || (a !== null && b !== null && a.column === b.column && a.row === b.row);

export function createPlacementInput(gig: Gig): PlacementInput {
  let pressed = false;
  /** A press slid off the Floor: no ghost, and letting go does nothing, until the pointer is let go. */
  let cancelled = false;
  let aimedAt: Cell | null = null;
  let ghost: Ghost | null = null;
  let refusal = "";
  /** The Phase and Barrier layout the ghost was worked out for. */
  let aimedLayout = "";
  const layoutOf = (snapshot: GigSnapshot): string =>
    `${snapshot.phase} ${snapshot.barriers.map(({ cells }) => `${cells[0]?.column},${cells[0]?.row}`).join(" ")}`;

  /**
   * Works out the ghost for a cell. The Gig's check routes around every Barrier, so it
   * runs only when the aim moves to another cell or after a call changes the layout.
   */
  const aim = (cell: Cell | null, force = false): void => {
    if (!force && sameCell(cell, aimedAt)) return;
    aimedAt = cell;
    const snapshot = gig.snapshot();
    aimedLayout = layoutOf(snapshot);
    if (!cell || snapshot.phase !== "Planning") {
      ghost = null;
      return;
    }
    const existing = barrierCovering(snapshot, cell);
    ghost = existing
      ? { cells: existing.cells, kind: "remove" }
      : { cells: barrierCellsAt(cell), kind: gig.canPlaceBarrier(cell).accepted ? "place" : "refused" };
  };

  return {
    press(cell) {
      pressed = cell !== null;
      cancelled = false;
      aim(cell);
    },
    move(cell) {
      // Sliding off the Floor cancels the press: letting go later does nothing.
      if (pressed && cell === null) {
        pressed = false;
        cancelled = true;
      }
      aim(cancelled ? null : cell);
    },
    release(cell, keepGhost) {
      if (pressed && cell && gig.snapshot().phase === "Planning") {
        const result = barrierCovering(gig.snapshot(), cell) ? gig.removeBarrier(cell) : gig.placeBarrier(cell);
        refusal = result.accepted ? "" : REFUSAL_MESSAGES[result.reason];
      }
      pressed = false;
      cancelled = false;
      aim(keepGhost ? cell : null, true);
    },
    cancel() {
      pressed = false;
      cancelled = false;
      aim(null);
    },
    clearRefusal() {
      refusal = "";
    },
    ghostFor(snapshot) {
      // The ghost belongs to the Planning Phase only.
      if (snapshot.phase !== "Planning") return null;
      // A Retry or Reset can change the layout under a resting mouse.
      if (layoutOf(snapshot) !== aimedLayout) aim(aimedAt, true);
      return ghost;
    },
    get refusal() {
      return refusal;
    },
  };
}
