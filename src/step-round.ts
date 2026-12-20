/**
 * Stepping round someone who isn't moving. Internal to the Gig.
 *
 * An Attendee whose way ahead runs into a cell where someone stands who isn't moving
 * (Settled, or walking but blocked themselves) steps into a cell beside them instead, if
 * one is free: first one of the two diagonally ahead, either side of the cell they were
 * heading into, and failing those one of the two beside them, either side of the way
 * they were heading. It is local only: it doesn't route round anyone, it just finds the
 * next cell to step into.
 */

import type { Cell } from "./gig";

/** Who stands in a cell, as far as stepping round is concerned. */
export type Occupant =
  /** Nobody. */
  | "nobody"
  /** Someone walking who is getting somewhere. */
  | "moving"
  /** Someone Settled, or walking but blocked themselves. */
  | "still";

/** Which way round someone an Attendee steps, seen from the way they were heading. */
export type Side = "left" | "right";

/** What stepping round needs to know about the Floor and the Crowd. */
export interface StepRoundSurroundings {
  /** Whether a cell is Floor an Attendee can stand in, with no Barrier on it. */
  isOpenFloor(cell: Cell): boolean;
  /** How far a cell is from the front of the Floor, round the Barriers. */
  distanceToFront(cell: Cell): number;
  /** Who, other than the Attendee stepping round, stands in a cell. */
  occupant(cell: Cell): Occupant;
  /** A random number from 0 up to 1, for picking a side when nothing else decides. */
  random(): number;
}

/**
 * The last time an Attendee stepped round someone: the cell they stepped out of and the
 * side they took.
 */
export interface SteppedRound {
  readonly from: Cell;
  readonly side: Side;
}

/** A cell an Attendee steps round into, and which side that is. */
export interface WayRound {
  readonly cell: Cell;
  readonly side: Side;
}

/**
 * The eight ways out of a cell, going clockwise from straight up the Venue, so that moving
 * one place along the list turns 45° to the right and one place back 45° to the left.
 */
const COMPASS: readonly Cell[] = [
  { column: 0, row: -1 },
  { column: 1, row: -1 },
  { column: 1, row: 0 },
  { column: 1, row: 1 },
  { column: 0, row: 1 },
  { column: -1, row: 1 },
  { column: -1, row: 0 },
  { column: -1, row: -1 },
];

/** How many cells out from a cell they might step into an Attendee looks, to judge the room on that side. */
const ROOM_LOOKAHEAD = 3;

/** A cell that will do to step round into, with how much room there is beyond it. */
interface Option extends WayRound {
  readonly room: number;
}

/**
 * Where an Attendee standing in `here`, heading into the neighbouring cell `ahead`,
 * steps round to, if someone who isn't moving stands in `ahead`.
 *
 * A cell will do if it is open Floor with nobody in it, they can reach it without cutting
 * the corner of anything that isn't open Floor, and it doesn't take them back: one
 * diagonally ahead must be nearer the front than `here`, one beside them no further from
 * it, and never the cell they last stepped round out of (so they don't step to and fro).
 * Of two that will do, they take the side with more free cells running on beyond it; on
 * a tie, the side they took before if they are stepping round from the same cell again,
 * or else one at random.
 *
 * Undefined if nobody who isn't moving is in `ahead`, or no cell will do: they are boxed in.
 */
export function chooseWayRound(
  here: Cell,
  ahead: Cell,
  previous: SteppedRound | null,
  surroundings: StepRoundSurroundings,
): WayRound | undefined {
  if (surroundings.occupant(ahead) !== "still") return undefined;
  const facing = COMPASS.findIndex(
    (offset) => offset.column === ahead.column - here.column && offset.row === ahead.row - here.row,
  );
  if (facing < 0) return undefined;
  const keptSide = previous && sameCell(previous.from, here) ? previous.side : undefined;

  for (const turn of [1, 2]) {
    const options: Option[] = [];
    for (const side of ["left", "right"] as const) {
      const offset = turned(facing, side, turn);
      const cell = { column: here.column + offset.column, row: here.row + offset.row };
      if (!canStepInto(here, cell, turn, previous, surroundings)) continue;
      // Out from the cell, square to the way they were heading on that side.
      options.push({ cell, side, room: roomBeyond(cell, turned(facing, side, 2), surroundings) });
    }
    const [first, second] = options;
    if (!first) continue;
    if (!second) return wayRound(first);
    if (first.room !== second.room) return wayRound(first.room > second.room ? first : second);
    const side = keptSide ?? (surroundings.random() < 0.5 ? "left" : "right");
    return wayRound(side === first.side ? first : second);
  }
  return undefined;
}

/** Whether an Attendee in `here` can step round into a cell `turn` steps of 45° round from the way ahead (see `chooseWayRound`). */
function canStepInto(
  here: Cell,
  cell: Cell,
  turn: number,
  previous: SteppedRound | null,
  surroundings: StepRoundSurroundings,
): boolean {
  const { isOpenFloor, distanceToFront, occupant } = surroundings;
  if (!isOpenFloor(cell) || occupant(cell) !== "nobody") return false;
  if (previous && sameCell(cell, previous.from)) return false;
  const nearness = distanceToFront(here);
  const nearer = turn === 1 ? distanceToFront(cell) < nearness : distanceToFront(cell) <= nearness;
  if (!nearer) return false;
  const diagonal = cell.column !== here.column && cell.row !== here.row;
  return (
    !diagonal ||
    (isOpenFloor({ column: cell.column, row: here.row }) && isOpenFloor({ column: here.column, row: cell.row }))
  );
}

/** How many free cells (open Floor with nobody in it) run on from `cell` in the direction `outwards`, counting `cell`, up to `ROOM_LOOKAHEAD`. */
function roomBeyond(cell: Cell, outwards: Cell, { isOpenFloor, occupant }: StepRoundSurroundings): number {
  let room = 0;
  for (let reach = 0; reach < ROOM_LOOKAHEAD; reach++) {
    const next = { column: cell.column + outwards.column * reach, row: cell.row + outwards.row * reach };
    if (!isOpenFloor(next) || occupant(next) !== "nobody") break;
    room++;
  }
  return room;
}

/** The way out of a cell `turn` steps of 45° to one side of the way out `facing` (an index into `COMPASS`). */
function turned(facing: number, side: Side, turn: number): Cell {
  return COMPASS[(facing + (side === "right" ? turn : -turn) + COMPASS.length) % COMPASS.length]!;
}

function wayRound({ cell, side }: Option): WayRound {
  return { cell, side };
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.column === b.column && a.row === b.row;
}
