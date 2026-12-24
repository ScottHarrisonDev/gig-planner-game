/**
 * Placing Barriers by press, slide and release. Pressing on the Floor shows a ghost of
 * what letting go would do, sliding moves it, and letting go places whatever tool is
 * chosen, or removes what is already there. Sliding off the Floor cancels the press. From
 * the keyboard, the arrow keys move the ghost and Enter or Space does what it shows. It
 * turns gestures and keys into planning calls and holds no game rules: the Gig decides
 * what is allowed.
 */
import {
  barrierCellsAt,
  type BarrierSize,
  type BarrierSnapshot,
  type Cell,
  type Gig,
  type GigSnapshot,
  type Placeable,
  type PlanningResult,
  type VenueConfiguration,
} from "./gig";
import { REFUSAL_MESSAGES } from "./format";

/** What letting go on a cell would do, shown during the Planning Phase. */
export interface Ghost {
  /** The cells the ghost covers: the new Barrier's, or the whole Barrier that would go. */
  readonly cells: readonly Cell[];
  readonly kind: "place" | "refused" | "remove";
  /** What would be placed, or what is there to remove. */
  readonly item: Placeable;
}

/** Every tool, in the order the tray shows them. */
export const TOOLS: readonly Placeable[] = ["barrier", "smallBarrier", "security"];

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
  /** What a press on open Floor places. A Barrier to start with. */
  tool: Placeable;
}

/** The size of Barrier a tool places. */
function barrierSizeOf(tool: Placeable): BarrierSize {
  return tool === "smallBarrier" ? "small" : "large";
}

/** The tool that places a Barrier of this size. */
function toolForBarrier(barrier: BarrierSnapshot): Placeable {
  return barrier.size === "small" ? "smallBarrier" : "barrier";
}

/** The Barrier covering a cell, if any. */
export function barrierCovering(snapshot: GigSnapshot, cell: Cell): BarrierSnapshot | undefined {
  return snapshot.barriers.find((barrier) =>
    barrier.cells.some((covered) => covered.column === cell.column && covered.row === cell.row),
  );
}

/** Whether Security stand on a cell. */
export function securityOn(snapshot: GigSnapshot, cell: Cell): boolean {
  return snapshot.security.some((post) => post.column === cell.column && post.row === cell.row);
}

/** The keys that move the keyboard's aim, as steps in columns and rows. */
const CURSOR_STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * Where the keyboard's aim goes when a key is pressed: one cell in the arrow's
 * direction, staying on the Floor. Null for any other key.
 */
export function moveCursor(cell: Cell, key: string, venue: VenueConfiguration): Cell | null {
  const step = CURSOR_STEPS[key];
  if (!step) return null;
  return {
    column: Math.max(0, Math.min(venue.floor.columns - 1, cell.column + step[0])),
    row: Math.max(0, Math.min(venue.floor.rows - 1, cell.row + step[1])),
  };
}

/** Where the keyboard's aim starts: the middle of the Floor's front half, where Barriers usually go. */
export function cursorStart(venue: VenueConfiguration): Cell {
  return { column: Math.floor(venue.floor.columns / 2), row: Math.floor(venue.floor.rows / 2) };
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
  let tool: Placeable = "barrier";
  /** The Phase, tool and layout the ghost was worked out for. */
  let aimedLayout = "";
  const layoutOf = (snapshot: GigSnapshot): string =>
    `${snapshot.phase} ${tool} ${snapshot.barriers.map(({ cells }) => `${cells[0]?.column},${cells[0]?.row}`).join(" ")}` +
    ` ${snapshot.security.map(({ column, row }) => `${column},${row}`).join(" ")}`;

  /** What placing the chosen tool on a cell would do, or does when `place` is set. */
  const placeTool = (cell: Cell, place: boolean): PlanningResult => {
    if (tool === "security") return place ? gig.placeSecurity(cell) : gig.canPlaceSecurity(cell);
    const size = barrierSizeOf(tool);
    return place ? gig.placeBarrier(cell, size) : gig.canPlaceBarrier(cell, size);
  };
  /** The cells the chosen tool would cover, placed on a cell. */
  const toolCells = (cell: Cell): Cell[] => (tool === "security" ? [cell] : barrierCellsAt(cell, barrierSizeOf(tool)));
  /** Removes whatever is placed on a cell, or places the chosen tool there. */
  const placeOrRemove = (cell: Cell): PlanningResult => {
    const snapshot = gig.snapshot();
    if (securityOn(snapshot, cell)) return gig.removeSecurity(cell);
    if (barrierCovering(snapshot, cell)) return gig.removeBarrier(cell);
    return placeTool(cell, true);
  };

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
    ghost = securityOn(snapshot, cell)
      ? { cells: [cell], kind: "remove", item: "security" }
      : existing
        ? { cells: existing.cells, kind: "remove", item: toolForBarrier(existing) }
        : { cells: toolCells(cell), kind: placeTool(cell, false).accepted ? "place" : "refused", item: tool };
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
        const result = placeOrRemove(cell);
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
    get tool() {
      return tool;
    },
    set tool(chosen) {
      tool = chosen;
      refusal = "";
    },
  };
}
