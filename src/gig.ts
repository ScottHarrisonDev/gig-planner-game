/**
 * The headless Gig simulation. It holds every game rule and has no p5.js dependency.
 *
 * Coordinates are measured in grid cells: x grows to the right and y grows downwards,
 * so the Stage sits at the top of the Venue (small y) and the Entrance at the bottom.
 */

import { computeFlowField, type FlowField } from "./flow-field";

export interface Cell {
  readonly column: number;
  readonly row: number;
}

export interface CellRegion {
  readonly column: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
}

export interface VenueConfiguration {
  /** Size of the Venue's grid. The Floor is every cell that is not part of the Stage. */
  readonly floor: { readonly columns: number; readonly rows: number };
  readonly stage: CellRegion;
  readonly entrance: Cell;
  /** The total number of Attendees who will arrive during the Gig. */
  readonly capacity: number;
  /** Seconds between one Attendee arriving and the next. */
  readonly arrivalInterval: number;
  /** Length of the Set in seconds. */
  readonly setLength: number;
  /** Walking speed of an Attendee, in cells per second. */
  readonly attendeeSpeed: number;
  /** Radius of an Attendee, in cells. */
  readonly attendeeRadius: number;
  /**
   * How far two Attendees may be squashed together, as a fraction of their diameter:
   * their centres never come closer than `2 × attendeeRadius × (1 − maxCompression)`.
   */
  readonly maxCompression: number;
  /**
   * How quickly squashed Attendees spring back apart, per second. Higher values make
   * the Crowd stiffer, so it compresses less under the same push.
   */
  readonly separationRate: number;
  /** How many Barrier segments the player may place during the Planning Phase. */
  readonly barrierAllowance: number;
}

export type Phase = "Planning" | "Running" | "Complete";

export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface AttendeeSnapshot {
  /** Stable identifier: Attendees are numbered from 0 in order of arrival. */
  readonly id: number;
  /** Centre of the Attendee, in cells. */
  readonly position: Position;
  /**
   * How squashed the Attendee is by their neighbours, from 0 (nobody pressing on them)
   * to 1 (squashed as far as `maxCompression` allows).
   */
  readonly compression: number;
}

/** The outcome of a planning call: accepted, or refused with the reason why. */
export type PlanningResult = { readonly accepted: true } | { readonly accepted: false; readonly reason: PlanningRefusal };

export type PlanningRefusal =
  /** Every Barrier segment in the allowance has already been placed. */
  | "no-segments-left"
  /** The cell already holds a Barrier, or is the Entrance. */
  | "cell-occupied"
  /** The cell is not on the Floor: it is outside the Venue or part of the Stage. */
  | "out-of-bounds"
  /** There is no Barrier on the cell to remove. */
  | "no-barrier"
  /** The doors have opened, so the Barriers are locked. */
  | "not-planning"
  /** The Barrier would leave no way from the Entrance to the front of the Floor. */
  | "seals-entrance";

export interface GigSnapshot {
  readonly phase: Phase;
  /** Seconds of the Set played so far. */
  readonly setElapsed: number;
  /** Seconds of the Set still to play. */
  readonly setRemaining: number;
  /** Every Attendee who has arrived so far, in order of arrival. */
  readonly attendees: readonly AttendeeSnapshot[];
  /** The cell of every Barrier placed, in row then column order. */
  readonly barriers: readonly Cell[];
  /** How many more Barrier segments the player may place. */
  readonly barrierSegmentsRemaining: number;
}

export interface Gig {
  /** Places a Barrier segment on a Floor cell during the Planning Phase. */
  placeBarrier(cell: Cell): PlanningResult;
  /** Removes the Barrier on a cell during the Planning Phase, giving its segment back. */
  removeBarrier(cell: Cell): PlanningResult;
  /** Ends the Planning Phase: the Entrance opens and the Set starts. */
  openDoors(): void;
  /** Advances the simulation by `dt` seconds. Does nothing unless the Gig is Running. */
  step(dt: number): void;
  snapshot(): GigSnapshot;
}

/**
 * Tolerance for comparing accumulated times, so that summing many fixed timesteps
 * (for example ten steps of 0.1) lands exactly on the time they add up to.
 */
const TIME_EPSILON = 1e-9;

/**
 * Most passes of the hard no-overlap rule per step. Pushing one pair apart can squash
 * another, so the rule repeats until nobody is too close or this limit is reached.
 */
const MAX_SEPARATION_PASSES = 32;

/**
 * The hard no-overlap rule pushes squashed Attendees this far (in cells) beyond the
 * closest they may be, so that repeated passes settle comfortably inside the limit.
 */
const SEPARATION_SLACK = 1e-3;

/** Most passes per push of stepping an Attendee out of obstacles, which can sit side by side. */
const MAX_OBSTACLE_PASSES = 4;

/** How far (in cells) an Attendee may sit inside an obstacle before being stepped out, to absorb rounding. */
const OBSTACLE_TOLERANCE = 1e-9;

/**
 * The fractional part of the golden ratio. Multiples of it spread evenly without
 * repeating, so it gives each Attendee a fixed but well-spread arrival nudge and
 * fallback push direction without any randomness.
 */
const GOLDEN_RATIO_FRACTION = 0.6180339887498949;

interface Attendee {
  readonly id: number;
  x: number;
  y: number;
  compression: number;
}

export function createGig(venue: VenueConfiguration): Gig {
  let phase: Phase = "Planning";
  let setElapsed = 0;
  const attendees: Attendee[] = [];
  /** Barriers keyed by `cellKey`, so each cell holds at most one. */
  const barriers = new Map<string, Cell>();
  /** Everything Attendees cannot enter: the Stage and, once the doors open, every Barrier. */
  let obstacles: CellRegion[] = [venue.stage];
  /**
   * The way to the front of the Floor around the Barriers. It starts with no Barriers
   * and is worked out again for the final layout when the Planning Phase ends.
   */
  let flowField: FlowField = flowFieldAround(barriers);

  const diameter = 2 * venue.attendeeRadius;
  /** The closest two Attendees' centres may ever be. */
  const closestApproach = diameter * (1 - venue.maxCompression);
  /** The most two Attendees may overlap: how far they can be squashed together. */
  const maxOverlap = diameter - closestApproach;

  /**
   * Admits every Attendee whose arrival time has been reached, up to Capacity. An
   * Attendee who is due waits outside until there is room for them at the Entrance.
   */
  function admitArrivals(): void {
    while (
      attendees.length < venue.capacity &&
      attendees.length * venue.arrivalInterval <= setElapsed + TIME_EPSILON
    ) {
      const arrival = arrivalPoint(attendees.length);
      if (attendees.some((other) => distanceBetween(other, arrival) < diameter)) return;
      attendees.push({ id: attendees.length, ...arrival, compression: 0 });
    }
  }

  /**
   * Where the Attendee with this id comes in: the middle of the Entrance cell, nudged
   * sideways by a fixed per-Attendee amount so that arrivals don't line up exactly.
   */
  function arrivalPoint(id: number): Position {
    const fraction = (id * GOLDEN_RATIO_FRACTION) % 1;
    const nudge = (fraction < 0.5 ? fraction : fraction - 1) * Math.max(0, 1 - diameter);
    return { x: venue.entrance.column + 0.5 + nudge, y: venue.entrance.row + 0.5 };
  }

  /**
   * Moves every Attendee at a constant speed towards the Stage. Away from the front of
   * the Floor they follow the flow field around the Barriers, heading for the middle of
   * the next cell on the way. At the front they head straight for the nearest point of
   * the Stage, stopping when their edge touches it so they never step onto it. Nobody
   * walks closer to another Attendee than the most they may be squashed.
   */
  function walkTowardsStage(dt: number): void {
    const { stage, attendeeRadius, attendeeSpeed } = venue;
    for (const attendee of attendees) {
      const next = flowField.nextCell(cellOf(attendee));
      let target: Position;
      /** How far the Attendee may go before reaching where they are heading. */
      let roomAhead: number;
      if (next) {
        // Following the flow field: head for the middle of the next cell and walk on through it.
        target = { x: next.column + 0.5, y: next.row + 0.5 };
        roomAhead = Infinity;
      } else {
        // At the front of the Floor: head for the Stage and stop when touching its edge.
        target = nearestPointInRegion(attendee, stage);
        roomAhead = distanceBetween(attendee, target) - attendeeRadius;
      }
      const distance = distanceBetween(attendee, target);
      if (roomAhead <= 0 || distance === 0) continue;

      const heading = { x: (target.x - attendee.x) / distance, y: (target.y - attendee.y) / distance };
      const travel = Math.min(attendeeSpeed * dt, roomAhead, roomToWalk(attendee, heading));
      attendee.x += heading.x * travel;
      attendee.y += heading.y * travel;
      keepOnFloor(attendee);
    }
  }

  /** How far an Attendee can walk along `heading` before coming closer than `closestApproach` to anyone. */
  function roomToWalk(walker: Attendee, heading: Position): number {
    let room = Infinity;
    for (const other of attendees) {
      if (other === walker) continue;
      room = Math.min(room, distanceUntilWithin(walker, heading, other, closestApproach));
    }
    return room;
  }

  /**
   * Pushes overlapping Attendees apart. Overlap springs back gradually, so a pushing
   * Crowd stays squashed, but no two Attendees are ever closer than `closestApproach`.
   */
  function separateCrowd(dt: number): void {
    const springBack = 1 - Math.exp(-venue.separationRate * dt);
    pushOverlappingPairsApart((overlap) => overlap * springBack);
    for (let pass = 0; pass < MAX_SEPARATION_PASSES; pass++) {
      const pushed = pushOverlappingPairsApart((overlap) => overlap - maxOverlap + SEPARATION_SLACK);
      if (!pushed) return;
    }
  }

  /**
   * Calls `visit` for every pair of Attendees who overlap, each pair once, in a fixed
   * order, with how far they overlap and the distance between their centres.
   */
  function forEachOverlappingPair(
    visit: (a: Attendee, b: Attendee, overlap: number, distance: number) => void,
  ): void {
    for (let i = 0; i < attendees.length; i++) {
      const a = attendees[i]!;
      for (let j = i + 1; j < attendees.length; j++) {
        const b = attendees[j]!;
        const distance = distanceBetween(a, b);
        const overlap = diameter - distance;
        if (overlap > 0) visit(a, b, overlap, distance);
      }
    }
  }

  /**
   * Moves each pair of overlapping Attendees apart along the line between them by the
   * (positive) amount `correction` returns, keeping both on the Floor. Returns whether
   * anyone was moved.
   */
  function pushOverlappingPairsApart(correction: (overlap: number) => number): boolean {
    let pushed = false;
    forEachOverlappingPair((a, b, overlap, distance) => {
      const push = correction(overlap);
      if (push <= 0) return;
      pushed = true;

      const direction = separationDirection(a, b, distance);
      a.x -= (direction.x * push) / 2;
      a.y -= (direction.y * push) / 2;
      b.x += (direction.x * push) / 2;
      b.y += (direction.y * push) / 2;
      keepOnFloor(a);
      keepOnFloor(b);
    });
    return pushed;
  }

  /**
   * Moves an Attendee back inside the Venue and out of any solid obstacle (the Stage or
   * a Barrier) that walking or a push has put them into. Stepping out of one obstacle
   * can put them into a neighbouring one, so this repeats until they are clear.
   */
  function keepOnFloor(attendee: Attendee): void {
    const { attendeeRadius: radius, floor } = venue;
    attendee.x = clamp(attendee.x, radius, floor.columns - radius);
    attendee.y = clamp(attendee.y, radius, floor.rows - radius);

    for (let pass = 0; pass < MAX_OBSTACLE_PASSES; pass++) {
      let moved = false;
      for (const obstacle of obstacles) moved = stepOutOf(attendee, obstacle) || moved;
      if (!moved) return;
    }
  }

  /** Moves an Attendee the shortest way out of an obstacle they overlap. Returns whether they moved. */
  function stepOutOf(attendee: Attendee, obstacle: CellRegion): boolean {
    const { attendeeRadius: radius, floor } = venue;
    const nearest = nearestPointInRegion(attendee, obstacle);
    const distance = distanceBetween(attendee, nearest);
    if (distance >= radius - OBSTACLE_TOLERANCE) return false;
    if (distance > 0) {
      attendee.x = nearest.x + ((attendee.x - nearest.x) / distance) * radius;
      attendee.y = nearest.y + ((attendee.y - nearest.y) / distance) * radius;
      return true;
    }
    // The centre is inside the obstacle itself: step out over its nearest edge.
    const exits = [
      { x: obstacle.column - radius, y: attendee.y },
      { x: obstacle.column + obstacle.columns + radius, y: attendee.y },
      { x: attendee.x, y: obstacle.row - radius },
      { x: attendee.x, y: obstacle.row + obstacle.rows + radius },
    ].filter((exit) => exit.x >= radius && exit.x <= floor.columns - radius && exit.y >= radius && exit.y <= floor.rows - radius);
    // With no exit inside the Venue there is nowhere better to go, so stay put.
    const exit = exits.reduce(
      (best, candidate) =>
        distanceBetween(attendee, candidate) < distanceBetween(attendee, best) ? candidate : best,
      exits[0] ?? attendee,
    );
    attendee.x = exit.x;
    attendee.y = exit.y;
    return exits.length > 0;
  }

  /** Records how squashed each Attendee is by the neighbour pressing hardest on them. */
  function measureCompression(): void {
    for (const attendee of attendees) attendee.compression = 0;
    forEachOverlappingPair((a, b, overlap) => {
      const compression = Math.min(1, overlap / maxOverlap);
      a.compression = Math.max(a.compression, compression);
      b.compression = Math.max(b.compression, compression);
    });
  }

  /** Every Barrier's cell in row then column order, so the result never depends on placement order. */
  function barrierCells(): Cell[] {
    return [...barriers.values()].sort((a, b) => a.row - b.row || a.column - b.column);
  }

  /** The flow field to the front of the Floor for a given set of Barriers. */
  function flowFieldAround(barrierSet: ReadonlyMap<string, Cell>): FlowField {
    const { floor, stage } = venue;
    const isWalkable = (cell: Cell) => isFloorCell(cell) && !barrierSet.has(cellKey(cell));
    return computeFlowField({
      columns: floor.columns,
      rows: floor.rows,
      isWalkable,
      isFront: (cell) =>
        [
          { column: cell.column, row: cell.row - 1 },
          { column: cell.column, row: cell.row + 1 },
          { column: cell.column - 1, row: cell.row },
          { column: cell.column + 1, row: cell.row },
        ].some((neighbour) => regionContains(stage, neighbour)),
    });
  }

  /** Whether a cell is a whole grid cell inside the Venue and not part of the Stage. */
  function isFloorCell({ column, row }: Cell): boolean {
    const { floor, stage } = venue;
    const inVenue =
      Number.isInteger(column) && Number.isInteger(row) &&
      column >= 0 && column < floor.columns && row >= 0 && row < floor.rows;
    return inVenue && !regionContains(stage, { column, row });
  }

  return {
    placeBarrier(cell) {
      if (phase !== "Planning") return refused("not-planning");
      if (!isFloorCell(cell)) return refused("out-of-bounds");
      if (barriers.has(cellKey(cell)) || sameCell(cell, venue.entrance)) return refused("cell-occupied");
      if (barriers.size >= venue.barrierAllowance) return refused("no-segments-left");
      const barrier = { column: cell.column, row: cell.row };
      const withBarrier = new Map(barriers).set(cellKey(barrier), barrier);
      if (!flowFieldAround(withBarrier).reachesFront(venue.entrance)) return refused("seals-entrance");
      barriers.set(cellKey(barrier), barrier);
      return { accepted: true };
    },

    removeBarrier(cell) {
      if (phase !== "Planning") return refused("not-planning");
      if (!barriers.delete(cellKey(cell))) return refused("no-barrier");
      return { accepted: true };
    },

    openDoors() {
      if (phase !== "Planning") return;
      phase = "Running";
      obstacles = [venue.stage, ...barrierCells().map((cell) => ({ ...cell, columns: 1, rows: 1 }))];
      flowField = flowFieldAround(barriers);
      admitArrivals();
    },

    step(dt) {
      if (phase !== "Running") return;

      // Only simulate the part of this step that falls inside the Set.
      const simulated = Math.min(dt, venue.setLength - setElapsed);
      setElapsed += simulated;
      walkTowardsStage(simulated);
      separateCrowd(simulated);

      if (setElapsed >= venue.setLength - TIME_EPSILON) {
        setElapsed = venue.setLength;
        phase = "Complete";
      } else {
        admitArrivals();
      }
      measureCompression();
    },

    snapshot() {
      return {
        phase,
        setElapsed,
        setRemaining: venue.setLength - setElapsed,
        barriers: barrierCells(),
        barrierSegmentsRemaining: venue.barrierAllowance - barriers.size,
        attendees: attendees.map(({ id, x, y, compression }) => ({ id, position: { x, y }, compression })),
      };
    },
  };
}

function refused(reason: PlanningRefusal): PlanningResult {
  return { accepted: false, reason };
}

/** The grid cell a point lies in. */
function cellOf(point: Position): Cell {
  return { column: Math.floor(point.x), row: Math.floor(point.y) };
}

function regionContains(region: CellRegion, cell: Cell): boolean {
  return (
    cell.column >= region.column && cell.column < region.column + region.columns &&
    cell.row >= region.row && cell.row < region.row + region.rows
  );
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.column === b.column && a.row === b.row;
}

function cellKey(cell: Cell): string {
  return `${cell.column},${cell.row}`;
}

/**
 * How far a point can travel from `from` along the unit vector `heading` before it comes
 * within `limit` of `other`. Infinity if it never does; 0 if it is already that close and
 * the move would bring it closer still.
 */
function distanceUntilWithin(from: Position, heading: Position, other: Position, limit: number): number {
  const wx = from.x - other.x;
  const wy = from.y - other.y;
  const approach = wx * heading.x + wy * heading.y;
  if (approach >= 0) return Infinity; // moving away from `other`
  const discriminant = approach * approach - (wx * wx + wy * wy - limit * limit);
  if (discriminant < 0) return Infinity; // passes by without coming that close
  return Math.max(0, -approach - Math.sqrt(discriminant));
}

/** The unit direction from `a` to `b`, with a fixed fallback when they sit exactly on top of each other. */
function separationDirection(a: Attendee, b: Attendee, distance: number): Position {
  if (distance > 0) return { x: (b.x - a.x) / distance, y: (b.y - a.y) / distance };
  const angle = (a.id + b.id) * GOLDEN_RATIO_FRACTION * 2 * Math.PI;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

function distanceBetween(a: Position, b: Position): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function nearestPointInRegion(point: Position, region: CellRegion): Position {
  return {
    x: clamp(point.x, region.column, region.column + region.columns),
    y: clamp(point.y, region.row, region.row + region.rows),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
