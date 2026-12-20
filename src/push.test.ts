import { describe, expect, it } from "vitest";
import type { CellRegion, Position } from "./gig";
import { measurePush, type Pusher } from "./push";

const RADIUS = 0.4;
/** Centres this far apart are touching, as they would be in a packed Crowd. */
const TOUCHING = 2 * RADIUS;

const STAGE: CellRegion = { column: 0, row: 0, columns: 10, rows: 2 };
const LEFT = { x: -1, y: 0 };
const UP = { x: 0, y: -1 };

function walking(position: Position, heading: Position): Pusher {
  return { position, heading };
}

function settled(position: Position): Pusher {
  return { position, heading: null };
}

/** Positions in a line, touching one another, starting at `first` and going `step` each time. */
function line(first: Position, step: Position, count: number): Position[] {
  return Array.from({ length: count }, (_, index) => ({
    x: first.x + step.x * TOUCHING * index,
    y: first.y + step.y * TOUCHING * index,
  }));
}

describe("push along the way Attendees walk", () => {
  it("builds up against a Barrier that Attendees walk sideways into, most at the Barrier", () => {
    const barrier: CellRegion = { column: 0, row: 6, columns: 3, rows: 1 };
    // Four in a row, the first touching the Barrier's right-hand end, all walking left into it.
    const pushers = line({ x: 3 + RADIUS, y: 6.5 }, { x: 1, y: 0 }, 4).map((position) => walking(position, LEFT));

    const push = measurePush(pushers, { radius: RADIUS, obstacles: [STAGE, barrier] });

    expect(push).toEqual([3, 2, 1, 0].map((expected) => expect.closeTo(expected, 9)));
  });

  it("builds up nothing against a side wall that Attendees walk sideways into", () => {
    // The same row, the first touching the left wall of the Venue.
    const pushers = line({ x: RADIUS, y: 6.5 }, { x: 1, y: 0 }, 4).map((position) => walking(position, LEFT));

    const push = measurePush(pushers, { radius: RADIUS, obstacles: [STAGE] });

    expect(push).toEqual([0, 0, 0, 0]);
  });

  it("builds up most at the front of a deep Crowd pushing towards the Stage", () => {
    const pushers = line({ x: 4.5, y: 2 + RADIUS }, { x: 0, y: 1 }, 6).map((position) => walking(position, UP));

    const push = measurePush(pushers, { radius: RADIUS, obstacles: [STAGE] });

    expect(push).toEqual([5, 4, 3, 2, 1, 0].map((expected) => expect.closeTo(expected, 9)));
  });

  it("lets Settled Attendees pass push on without adding their own, the way it came to them", () => {
    const barrier: CellRegion = { column: 0, row: 6, columns: 3, rows: 1 };
    const [first, second, third, fourth] = line({ x: 3 + RADIUS, y: 6.5 }, { x: 1, y: 0 }, 4);
    // Two Settled against the Barrier, with two behind them walking left into them.
    const pushers = [settled(first!), settled(second!), walking(third!, LEFT), walking(fourth!, LEFT)];

    const push = measurePush(pushers, { radius: RADIUS, obstacles: [STAGE, barrier] });

    expect(push).toEqual([2, 2, 1, 0].map((expected) => expect.closeTo(expected, 9)));
  });

  it("does not pass push on a Settled Attendee towards the Stage when it reaches them going sideways", () => {
    // Settled in the front row, touching the Stage, with one walking straight into their side.
    const pushers = [settled({ x: 4.5, y: 2 + RADIUS }), walking({ x: 4.5 + TOUCHING, y: 2 + RADIUS }, LEFT)];

    const push = measurePush(pushers, { radius: RADIUS, obstacles: [STAGE] });

    expect(push).toEqual([0, 0]); // pressed on into open space beyond them, not into the Stage
  });

  it("squashes two Attendees who walk into each other", () => {
    const [left, right] = line({ x: 4.5, y: 6.5 }, { x: 1, y: 0 }, 2);
    const pushers = [walking(left!, { x: 1, y: 0 }), walking(right!, LEFT)];

    const push = measurePush(pushers, { radius: RADIUS, obstacles: [STAGE] });

    expect(push).toEqual([1, 1]);
  });

  it("squashes nobody in a Crowd walking along together into open space", () => {
    const pushers = line({ x: 4.5, y: 4 }, { x: 0, y: 1 }, 5).map((position) => walking(position, UP));

    const push = measurePush(pushers, { radius: RADIUS, obstacles: [STAGE] });

    expect(push).toEqual([0, 0, 0, 0, 0]);
  });

  it("squashes nobody in a Crowd where everyone has Settled", () => {
    const pushers = line({ x: 4.5, y: 2 + RADIUS }, { x: 0, y: 1 }, 5).map(settled);

    expect(measurePush(pushers, { radius: RADIUS, obstacles: [STAGE] })).toEqual([0, 0, 0, 0, 0]);
  });
});
