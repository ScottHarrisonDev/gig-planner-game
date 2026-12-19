/**
 * The headless Gig simulation. It holds every game rule and has no p5.js dependency.
 *
 * Coordinates are measured in grid cells: x grows to the right and y grows downwards,
 * so the Stage sits at the top of the Venue (small y) and the Entrance at the bottom.
 */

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
}

export interface GigSnapshot {
  readonly phase: Phase;
  /** Seconds of the Set played so far. */
  readonly setElapsed: number;
  /** Seconds of the Set still to play. */
  readonly setRemaining: number;
  /** Every Attendee who has arrived so far, in order of arrival. */
  readonly attendees: readonly AttendeeSnapshot[];
}

export interface Gig {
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

interface Attendee {
  readonly id: number;
  x: number;
  y: number;
}

export function createGig(venue: VenueConfiguration): Gig {
  let phase: Phase = "Planning";
  let setElapsed = 0;
  const attendees: Attendee[] = [];

  /** Admits every Attendee whose arrival time has been reached, up to Capacity. */
  function admitArrivals(): void {
    while (
      attendees.length < venue.capacity &&
      attendees.length * venue.arrivalInterval <= setElapsed + TIME_EPSILON
    ) {
      attendees.push({
        id: attendees.length,
        x: venue.entrance.column + 0.5,
        y: venue.entrance.row + 0.5,
      });
    }
  }

  /**
   * Moves every Attendee straight towards the nearest point of the Stage at a constant
   * speed, stopping when their edge touches the Stage edge so they never step onto it.
   */
  function walkTowardsStage(dt: number): void {
    const { stage, attendeeRadius, attendeeSpeed } = venue;
    for (const attendee of attendees) {
      const target = nearestPointInRegion(attendee, stage);
      const dx = target.x - attendee.x;
      const dy = target.y - attendee.y;
      const distance = Math.hypot(dx, dy);
      const room = distance - attendeeRadius;
      if (room <= 0) continue;

      const travel = Math.min(attendeeSpeed * dt, room);
      attendee.x += (dx / distance) * travel;
      attendee.y += (dy / distance) * travel;
    }
  }

  return {
    openDoors() {
      if (phase !== "Planning") return;
      phase = "Running";
      admitArrivals();
    },

    step(dt) {
      if (phase !== "Running") return;

      // Only simulate the part of this step that falls inside the Set.
      const simulated = Math.min(dt, venue.setLength - setElapsed);
      setElapsed += simulated;
      walkTowardsStage(simulated);

      if (setElapsed >= venue.setLength - TIME_EPSILON) {
        setElapsed = venue.setLength;
        phase = "Complete";
        return;
      }
      admitArrivals();
    },

    snapshot() {
      return {
        phase,
        setElapsed,
        setRemaining: venue.setLength - setElapsed,
        attendees: attendees.map(({ id, x, y }) => ({ id, position: { x, y } })),
      };
    },
  };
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
