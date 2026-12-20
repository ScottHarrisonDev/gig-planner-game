/**
 * A lookup of who stands near a point, so that checks between nearby Attendees never
 * compare every Attendee with every other one. Internal to the Gig and its push.
 *
 * Attendees are kept by index in buckets, one for each whole cell of a grid that starts
 * at the top-left corner of the Venue, so a query only looks through the buckets within
 * reach. Anyone placed outside the grid goes in the nearest bucket at its edge. It goes
 * by where each Attendee was last placed, so every move must be placed before the next
 * query.
 */

import type { Position } from "./gig";

export interface CrowdGrid {
  /** Puts the Attendee with this index where they now stand, moving them if they were elsewhere. */
  place(index: number, position: Position): void;
  /**
   * The indices of every Attendee within `reach` of `position`, in ascending order, so
   * callers visit them in the same order as a pass over the whole Crowd would. It may
   * include some a hair further away, never leaving out one within reach, so callers
   * still check the exact distance where it matters. With `after`, only indices greater
   * than it.
   */
  near(position: Position, reach: number, after?: number): number[];
}

/**
 * Widens every query by this much (in cells), so that rounding never leaves out an
 * Attendee lying exactly at the edge of the reach asked for. The query measures distance
 * more roughly than callers do, for speed, but far more finely than this.
 */
const REACH_PADDING = 1e-6;

/** Creates an empty lookup over a grid of `columns` × `rows` cells. */
export function createCrowdGrid(columns: number, rows: number): CrowdGrid {
  const buckets: number[][] = Array.from({ length: columns * rows }, () => []);
  /** The bucket each Attendee is in, and where they were placed, by index: kept apart as plain lists for speed. */
  const bucketOf: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  const columnOf = (x: number) => clamp(Math.floor(x), 0, columns - 1);
  const rowOf = (y: number) => clamp(Math.floor(y), 0, rows - 1);

  return {
    place(index, { x, y }) {
      xs[index] = x;
      ys[index] = y;
      const bucket = rowOf(y) * columns + columnOf(x);
      const previous = bucketOf[index];
      if (previous === bucket) return;
      if (previous !== undefined) {
        const members = buckets[previous]!;
        members.splice(members.indexOf(index), 1);
      }
      buckets[bucket]!.push(index);
      bucketOf[index] = bucket;
    },

    near({ x, y }, reach, after = -1) {
      const padded = reach + REACH_PADDING;
      const reachSquared = padded * padded;
      const found: number[] = [];
      const lastRow = rowOf(y + padded);
      const lastColumn = columnOf(x + padded);
      for (let row = rowOf(y - padded); row <= lastRow; row++) {
        for (let column = columnOf(x - padded); column <= lastColumn; column++) {
          for (const index of buckets[row * columns + column]!) {
            if (index <= after) continue;
            const dx = xs[index]! - x;
            const dy = ys[index]! - y;
            if (dx * dx + dy * dy <= reachSquared) insertInOrder(found, index);
          }
        }
      }
      return found;
    },
  };
}

/** Inserts a value into an ascending list, keeping it ascending: quick for the few found near a point. */
function insertInOrder(list: number[], value: number): void {
  let at = list.length;
  list.push(value);
  while (at > 0 && list[at - 1]! > value) {
    list[at] = list[at - 1]!;
    at--;
  }
  list[at] = value;
}

// Repeated from gig.ts on purpose, as push.ts explains: these loops are among the tightest.
function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
