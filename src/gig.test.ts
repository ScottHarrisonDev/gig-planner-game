import { describe, expect, it } from "vitest";
import {
  createGig,
  type AttendeeSnapshot,
  type Cell,
  type EagernessConfiguration,
  type Gig,
  type VenueConfiguration,
} from "./gig";
import { clubVenue } from "./venues";

/** The seed most tests use, so every run of the suite meets the same Crowd. */
const SEED = 1;

/** A small Venue: a 10×12 Floor with the Stage across the top two rows and the Entrance at the bottom middle. */
function smallVenue(overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
  return {
    floor: { columns: 10, rows: 12 },
    stage: { column: 0, row: 0, columns: 10, rows: 2 },
    entrance: { column: 5, row: 11, columns: 1 },
    capacity: 5,
    arrivalWindow: 5,
    setLength: 60,
    attendeeSpeed: 2,
    attendeeRadius: 0.4,
    maxCompression: 0.3,
    separationRate: 20,
    crowdStiffness: 5,
    budget: 300,
    prices: { barrier: 100, smallBarrier: 40, security: 300 },
    eagerness: eagerness(),
    edgePreferenceShare: 0,
    edgeBandColumns: 2,
    frontZoneRows: 3,
    frontReachRows: 0, // nobody Settles against a front unless a test says so
    densityThreshold: 1000, // high enough that no Crush forms unless a test lowers it
    maxSeverity: 10,
    enjoyment: { fullRate: 1, fadeRows: 10, furthestBehindFraction: 1, inCrushFraction: 1 },
    penaltyPerSeverity: 1,
    ...overrides,
  };
}

/**
 * Eagerness that is the same for everyone unless a test says otherwise: base walking
 * speed, patience long enough that nobody Settles while blocked, and nobody minding a
 * packed Spot, so an Attendee Settles on reaching the Stage.
 */
function eagerness(overrides: Partial<EagernessConfiguration> = {}): EagernessConfiguration {
  return {
    draws: 1,
    speed: { least: 1, most: 1 },
    patience: { least: 1000, most: 1000 },
    crowdAversion: { least: 0, most: 0 }, // nobody minds a packed Spot unless a test says so
    ...overrides,
  };
}

/** The same patience, in seconds, for the least and the most eager. */
function patience(seconds: number): EagernessConfiguration["patience"] {
  return { least: seconds, most: seconds };
}

describe("Gig phases", () => {
  it("starts in the Planning Phase and runs once the doors open", () => {
    const gig = createGig(smallVenue(), SEED);
    expect(gig.snapshot().phase).toBe("Planning");

    gig.openDoors();

    expect(gig.snapshot().phase).toBe("Running");
  });
});

describe("the Planning Phase", () => {
  it("places a 3×1 Barrier centred on a cell, paying its price, and removes it from any of its cells, refunding it", () => {
    const gig = createGig(smallVenue({ budget: 300 }), SEED);
    expect(gig.snapshot().budgetRemaining).toBe(300);

    expect(gig.placeBarrier({ column: 4, row: 6 })).toEqual({ accepted: true });
    expect(gig.snapshot().barriers).toEqual([{ cells: row(6, 3, 4, 5), size: "large" }]);
    expect(gig.snapshot().budgetRemaining).toBe(200);

    for (const column of [3, 4, 5]) {
      expect(gig.removeBarrier({ column, row: 6 })).toEqual({ accepted: true });
      expect(gig.snapshot().barriers).toEqual([]);
      expect(gig.snapshot().budgetRemaining).toBe(300);
      gig.placeBarrier({ column: 4, row: 6 });
    }
  });

  it("refuses a Barrier the money left won't cover, even when some is left", () => {
    const gig = createGig(smallVenue({ budget: 250 }), SEED);
    gig.placeBarrier({ column: 1, row: 6 });
    gig.placeBarrier({ column: 4, row: 6 });

    expect(gig.placeBarrier({ column: 7, row: 6 })).toEqual({ accepted: false, reason: "over-budget" });
    expect(gig.snapshot().budgetRemaining).toBe(50);
  });

  it("refuses a Barrier once the budget is spent", () => {
    const gig = createGig(smallVenue({ budget: 200 }), SEED);
    gig.placeBarrier({ column: 1, row: 6 });
    gig.placeBarrier({ column: 4, row: 6 });

    expect(gig.placeBarrier({ column: 7, row: 6 })).toEqual({ accepted: false, reason: "over-budget" });
    expect(gig.snapshot().barriers).toHaveLength(2);
    expect(gig.snapshot().budgetRemaining).toBe(0);
  });

  it("places a Small Barrier on just one cell at its own price, refunding it when removed", () => {
    const gig = createGig(smallVenue({ budget: 300 }), SEED);

    expect(gig.placeBarrier({ column: 4, row: 6 }, "small")).toEqual({ accepted: true });
    expect(gig.snapshot().barriers).toEqual([{ cells: [{ column: 4, row: 6 }], size: "small" }]);
    expect(gig.snapshot().budgetRemaining).toBe(260);

    // Its neighbours are still free, and it fits against the side wall where a Barrier wouldn't.
    expect(gig.placeBarrier({ column: 5, row: 6 }, "small")).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 0, row: 6 }, "small")).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 4, row: 6 }, "small")).toEqual({ accepted: false, reason: "cell-occupied" });
    expect(gig.placeBarrier({ column: 4, row: 7 })).toEqual({ accepted: true });
    expect(gig.snapshot().budgetRemaining).toBe(80);

    expect(gig.removeBarrier({ column: 4, row: 6 })).toEqual({ accepted: true });
    expect(gig.snapshot().budgetRemaining).toBe(120);
  });

  it("refuses a Small Barrier the money left won't cover", () => {
    const gig = createGig(smallVenue({ budget: 130 }), SEED);
    gig.placeBarrier({ column: 4, row: 6 });

    expect(gig.canPlaceBarrier({ column: 8, row: 6 }, "small")).toEqual({ accepted: false, reason: "over-budget" });
    expect(gig.placeBarrier({ column: 8, row: 6 }, "small")).toEqual({ accepted: false, reason: "over-budget" });
  });

  it("refuses a Small Barrier that would close the last gap to the Entrance", () => {
    const gig = createGig(smallVenue({ entrance: { column: 2, row: 11, columns: 6 }, budget: 1000 }), SEED);
    // Row 10 covered from column 0 to 5 and from column 7 to 9, leaving only column 6 open.
    for (const column of [1, 4, 8]) gig.placeBarrier({ column, row: 10 });

    expect(gig.placeBarrier({ column: 6, row: 10 }, "small")).toEqual({ accepted: false, reason: "seals-entrance" });
  });

  it("refuses a Barrier that would overlap any cell of another Barrier", () => {
    const gig = createGig(smallVenue({ budget: 300 }), SEED);
    gig.placeBarrier({ column: 4, row: 6 });

    for (const column of [2, 3, 4, 5, 6]) {
      expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: false, reason: "cell-occupied" });
    }
    expect(gig.placeBarrier({ column: 7, row: 6 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 4, row: 7 })).toEqual({ accepted: true });
    expect(gig.snapshot().budgetRemaining).toBe(0);
  });

  it("refuses a Barrier that would cover any cell of the Entrance", () => {
    const gig = createGig(smallVenue({ entrance: { column: 3, row: 11, columns: 4 }, budget: 1000 }), SEED);

    for (const column of [2, 3, 5, 6, 7]) {
      expect(gig.placeBarrier({ column, row: 11 })).toEqual({ accepted: false, reason: "cell-occupied" });
    }
    expect(gig.placeBarrier({ column: 1, row: 11 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 8, row: 11 })).toEqual({ accepted: true });
  });

  it("refuses a Barrier that would reach past the edge of the Floor: outside the Venue or onto the Stage", () => {
    const gig = createGig(
      smallVenue({ floor: { columns: 10, rows: 12 }, stage: { column: 2, row: 0, columns: 6, rows: 2 } }), SEED
    );

    for (const cell of [
      { column: 0, row: 6 }, // the left cell is outside the Venue
      { column: 9, row: 6 }, // the right cell is outside the Venue
      { column: 4, row: 12 },
      { column: 4, row: -1 },
      { column: 4, row: 1 }, // on the Stage
      { column: 1, row: 1 }, // its right cell is on the Stage
      { column: 2.5, row: 6 },
    ]) {
      expect(gig.placeBarrier(cell)).toEqual({ accepted: false, reason: "out-of-bounds" });
    }
    expect(gig.snapshot().barriers).toEqual([]);
    expect(gig.placeBarrier({ column: 1, row: 6 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 8, row: 6 })).toEqual({ accepted: true });
  });

  it("refuses a Barrier that would cut the Entrance off from the front of the Floor, counting all three cells", () => {
    const gig = createGig(smallVenue({ entrance: { column: 2, row: 11, columns: 6 }, budget: 1000 }), SEED);
    // Row 10 covered from column 0 to 5 and from column 7 to 9, leaving only column 6 open.
    for (const column of [1, 4, 8]) expect(gig.placeBarrier({ column, row: 10 })).toEqual({ accepted: true });

    // A Barrier centred on column 5 has only its right-hand cell on column 6 of row 9, the
    // only way on from the gap; one centred on column 7 has only its left-hand cell there.
    expect(gig.placeBarrier({ column: 2, row: 9 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 5, row: 9 })).toEqual({ accepted: false, reason: "seals-entrance" });
    expect(gig.placeBarrier({ column: 7, row: 9 })).toEqual({ accepted: false, reason: "seals-entrance" });
    expect(gig.snapshot().budgetRemaining).toBe(600);
  });

  it("tells whether a Barrier could go on a cell without placing it", () => {
    const gig = createGig(smallVenue({ budget: 100 }), SEED);

    expect(gig.canPlaceBarrier({ column: 4, row: 6 })).toEqual({ accepted: true });
    expect(gig.canPlaceBarrier({ column: 0, row: 6 })).toEqual({ accepted: false, reason: "out-of-bounds" });
    expect(gig.snapshot().barriers).toEqual([]);

    gig.placeBarrier({ column: 4, row: 6 });
    expect(gig.canPlaceBarrier({ column: 4, row: 6 })).toEqual({ accepted: false, reason: "cell-occupied" });
    expect(gig.canPlaceBarrier({ column: 7, row: 8 })).toEqual({ accepted: false, reason: "over-budget" });
  });

  it("refuses to remove a Barrier from a cell that has none", () => {
    const gig = createGig(smallVenue(), SEED);
    gig.placeBarrier({ column: 4, row: 6 });

    expect(gig.removeBarrier({ column: 6, row: 6 })).toEqual({ accepted: false, reason: "no-barrier" });
    expect(gig.snapshot().budgetRemaining).toBe(200);
  });

  it("locks the Barriers once the doors open", () => {
    const gig = createGig(smallVenue(), SEED);
    gig.placeBarrier({ column: 4, row: 6 });
    gig.openDoors();

    expect(gig.placeBarrier({ column: 4, row: 8 })).toEqual({ accepted: false, reason: "not-planning" });
    expect(gig.canPlaceBarrier({ column: 4, row: 8 })).toEqual({ accepted: false, reason: "not-planning" });
    expect(gig.removeBarrier({ column: 4, row: 6 })).toEqual({ accepted: false, reason: "not-planning" });
    expect(gig.snapshot().barriers).toEqual([{ cells: row(6, 3, 4, 5), size: "large" }]);
  });
});

/** Cells along one row at the given columns. */
function row(rowIndex: number, ...columns: number[]): Cell[] {
  return columns.map((column) => ({ column, row: rowIndex }));
}

/** Steps the Gig `count` times with a fixed timestep. */
/** The cell a point (such as an Attendee's centre) lies in. */
function cellAt(position: { x: number; y: number }): Cell {
  return { column: Math.floor(position.x), row: Math.floor(position.y) };
}

function stepTimes(gig: { step(dt: number): void }, count: number, dt = 0.1): void {
  for (let i = 0; i < count; i++) gig.step(dt);
}

describe("the Set", () => {
  it("counts down while the Gig runs and completes the Gig when it ends", () => {
    const gig = createGig(smallVenue({ setLength: 2 }), SEED);
    gig.openDoors();

    stepTimes(gig, 5);
    expect(gig.snapshot().phase).toBe("Running");
    expect(gig.snapshot().setElapsed).toBeCloseTo(0.5);
    expect(gig.snapshot().setRemaining).toBeCloseTo(1.5);

    stepTimes(gig, 15);
    expect(gig.snapshot().phase).toBe("Complete");
    expect(gig.snapshot().setRemaining).toBe(0);
  });

  it("does not run before the doors open", () => {
    const gig = createGig(smallVenue({ setLength: 2 }), SEED);

    stepTimes(gig, 30);

    expect(gig.snapshot().phase).toBe("Planning");
    expect(gig.snapshot().setElapsed).toBe(0);
    expect(gig.snapshot().setRemaining).toBe(2);
  });

  it("stops the clock once the Gig is Complete", () => {
    const gig = createGig(smallVenue({ setLength: 2 }), SEED);
    gig.openDoors();

    stepTimes(gig, 50);

    expect(gig.snapshot().phase).toBe("Complete");
    expect(gig.snapshot().setElapsed).toBe(2);
  });
});

describe("arrivals", () => {
  it("lets nobody in before the doors open", () => {
    const gig = createGig(smallVenue(), SEED);

    stepTimes(gig, 30);

    expect(gig.snapshot().attendees).toHaveLength(0);
  });

  it("admits the first Attendee as the Entrance opens", () => {
    const gig = createGig(smallVenue({ capacity: 10, arrivalWindow: 10 }), SEED);

    gig.openDoors();

    expect(gig.snapshot().attendees).toHaveLength(1);
  });

  it("admits the nth of N Attendees at window × (1 − √(1 − n/N))", () => {
    // 4 Attendees over 8s arrive at 0s, 8(1 − √0.75) ≈ 1.07s, 8(1 − √0.5) ≈ 2.34s and 8(1 − √0.25) = 4s.
    const gig = createGig(smallVenue({ capacity: 4, arrivalWindow: 8 }), SEED);
    gig.openDoors();

    stepTimes(gig, 10); // 1.0s
    expect(gig.snapshot().attendees).toHaveLength(1);
    stepTimes(gig, 1); // 1.1s
    expect(gig.snapshot().attendees).toHaveLength(2);
    stepTimes(gig, 12); // 2.3s
    expect(gig.snapshot().attendees).toHaveLength(2);
    stepTimes(gig, 1); // 2.4s
    expect(gig.snapshot().attendees).toHaveLength(3);
    stepTimes(gig, 15); // 3.9s
    expect(gig.snapshot().attendees).toHaveLength(3);
    stepTimes(gig, 1); // 4.0s
    expect(gig.snapshot().attendees).toHaveLength(4);
  });

  /** A Venue with an Entrance wide enough that nobody waits outside for room to arrive. */
  function roomyVenue(overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
    return smallVenue({
      floor: { columns: 30, rows: 40 },
      stage: { column: 0, row: 0, columns: 30, rows: 2 },
      entrance: { column: 1, row: 39, columns: 28 },
      capacity: 200,
      arrivalWindow: 30,
      ...overrides,
    });
  }

  it("admits more Attendees in the first third of the arrival window than in the last third", () => {
    const venue = roomyVenue();
    const { arrivalWindow, capacity } = venue;

    const times = arrivalTimes(venue, SEED);

    const firstThird = times.filter((time) => time <= arrivalWindow / 3).length;
    const lastThird = times.filter((time) => time > (2 * arrivalWindow) / 3).length;
    expect(firstThird).toBeGreaterThan(lastThird);
    // Half are due by window × (1 − √½), about 29% of the way through.
    const halfDue = arrivalWindow * (1 - Math.SQRT1_2);
    expect(times.filter((time) => time <= halfDue + 0.1).length).toBeGreaterThanOrEqual(capacity / 2);
  });

  it("has every Attendee in by the end of the arrival window, given room at the Entrance", () => {
    const venue = roomyVenue();

    const times = arrivalTimes(venue, SEED);

    expect(times).toHaveLength(venue.capacity);
    expect(Math.max(...times)).toBeLessThanOrEqual(venue.arrivalWindow);
  });

  it("brings the club Venue's 500 Attendees in over an arrival window of about a minute", () => {
    expect(clubVenue.capacity).toBe(500);
    expect(clubVenue.arrivalWindow).toBe(60);
  });

  it("stops admitting Attendees once Capacity has arrived", () => {
    const gig = createGig(smallVenue({ capacity: 3, arrivalWindow: 3 }), SEED);
    gig.openDoors();

    stepTimes(gig, 100); // 10s

    expect(gig.snapshot().attendees).toHaveLength(3);
  });

  it("brings each Attendee in at the Entrance", () => {
    const gig = createGig(smallVenue({ entrance: { column: 5, row: 11, columns: 1 }, attendeeRadius: 0.4 }), SEED);

    gig.openDoors();

    const [attendee] = gig.snapshot().attendees;
    expect(attendee?.position.y).toBe(11.5);
    expect(attendee?.position.x).toBeGreaterThanOrEqual(5.4);
    expect(attendee?.position.x).toBeLessThanOrEqual(5.6);
  });

  it("brings Attendees in across the whole width of a wide Entrance", () => {
    const entrance = { column: 1, row: 11, columns: 8 };
    const arrivals = arrivalPoints(smallVenue({ entrance, capacity: 40, arrivalWindow: 20 }), SEED);

    expect(arrivals).toHaveLength(40);
    for (const { x, y } of arrivals) {
      expect(y).toBe(11.5);
      expect(x).toBeGreaterThanOrEqual(entrance.column);
      expect(x).toBeLessThanOrEqual(entrance.column + entrance.columns);
    }
    // Every quarter of the Entrance gets some arrivals, not just the middle.
    for (let quarter = 0; quarter < 4; quarter++) {
      const from = entrance.column + quarter * 2;
      expect(arrivals.some(({ x }) => x >= from && x < from + 2)).toBe(true);
    }
  });

  it("brings Attendees in at different points for different seeds", () => {
    const venue = smallVenue({ entrance: { column: 1, row: 11, columns: 8 }, capacity: 10 });

    expect(arrivalPoints(venue, 1)).not.toEqual(arrivalPoints(venue, 2));
    expect(arrivalPoints(venue, 1)).toEqual(arrivalPoints(venue, 1));
  });
});

/** Runs a Gig with no Barriers until everyone has arrived, returning where each Attendee came in, in order of arrival. */
function arrivalPoints(venue: VenueConfiguration, seed: number): { x: number; y: number }[] {
  const gig = createGig(venue, seed);
  const arrivals: { x: number; y: number }[] = [];
  const record = () => {
    for (const attendee of gig.snapshot().attendees.slice(arrivals.length)) arrivals.push(attendee.position);
  };
  gig.openDoors();
  record();
  while (gig.snapshot().phase === "Running" && arrivals.length < venue.capacity) {
    gig.step(0.1);
    record();
  }
  return arrivals;
}

/** Runs a Gig with no Barriers until the Set ends, returning when each Attendee came in, in order of arrival. */
function arrivalTimes(venue: VenueConfiguration, seed: number): number[] {
  const gig = createGig(venue, seed);
  const times: number[] = [];
  const record = () => {
    const { attendees, setElapsed } = gig.snapshot();
    while (times.length < attendees.length) times.push(setElapsed);
  };
  gig.openDoors();
  record();
  while (gig.snapshot().phase === "Running" && times.length < venue.capacity) {
    gig.step(0.1);
    record();
  }
  return times;
}

/** Distance from a point to the nearest point of a cell region (0 if the point is inside it). */
function distanceToRegion(
  position: { x: number; y: number },
  region: { column: number; row: number; columns: number; rows: number },
): number {
  const dx = Math.max(region.column - position.x, 0, position.x - (region.column + region.columns));
  const dy = Math.max(region.row - position.y, 0, position.y - (region.row + region.rows));
  return Math.hypot(dx, dy);
}

describe("walking to the Stage", () => {
  it("walks an Attendee straight towards the Stage at a constant speed", () => {
    // An Attendee as wide as the one-cell Entrance always comes in at its middle.
    const gig = createGig(smallVenue({ capacity: 1, attendeeSpeed: 2, attendeeRadius: 0.5 }), SEED);
    gig.openDoors();

    stepTimes(gig, 10); // 1s

    const [attendee] = gig.snapshot().attendees;
    expect(attendee?.position.x).toBeCloseTo(5.5);
    expect(attendee?.position.y).toBeCloseTo(9.5);
  });

  it("stops an Attendee at the Stage edge", () => {
    const venue = smallVenue({ capacity: 1, attendeeRadius: 0.4 });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    stepTimes(gig, 100); // 10s, long enough to cross the Floor

    const [attendee] = gig.snapshot().attendees;
    expect(attendee?.position.x).toBeCloseTo(5.5);
    expect(attendee?.position.y).toBeCloseTo(2.4); // Stage edge at row 2, plus the radius
  });

  it("stops Attendees walking when the Set ends, even partway through a step", () => {
    const gig = createGig(smallVenue({ capacity: 1, attendeeSpeed: 2, setLength: 1, attendeeRadius: 0.5 }), SEED);
    gig.openDoors();

    gig.step(1.5); // overshoots the end of the Set by half a second

    const [attendee] = gig.snapshot().attendees;
    expect(gig.snapshot().phase).toBe("Complete");
    expect(attendee?.position.y).toBeCloseTo(9.5); // 1s of walking, not 1.5s
  });

  it("heads for the nearest part of a Stage that does not span the Venue", () => {
    const stage = { column: 6, row: 0, columns: 4, rows: 2 };
    const gig = createGig(
      smallVenue({ stage, entrance: { column: 0, row: 11, columns: 1 }, capacity: 1, attendeeRadius: 0.4 }), SEED
    );
    gig.openDoors();

    stepTimes(gig, 200);

    const [attendee] = gig.snapshot().attendees;
    expect(attendee).toBeDefined();
    expect(distanceToRegion(attendee!.position, stage)).toBeCloseTo(0.4);
  });

  it("never lets any Attendee onto the Stage", () => {
    const venue = smallVenue({ capacity: 20, arrivalWindow: 6, attendeeRadius: 0.4 });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    for (let i = 0; i < 300; i++) {
      gig.step(0.1);
      for (const attendee of gig.snapshot().attendees) {
        expect(distanceToRegion(attendee.position, venue.stage)).toBeGreaterThanOrEqual(0.4 - 1e-9);
      }
    }
  });
});

/** Every pair of items, each pair once. */
function pairs<T>(items: readonly T[]): [T, T][] {
  const result: [T, T][] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) result.push([items[i]!, items[j]!]);
  }
  return result;
}

describe("the soft-body Crowd", () => {
  it("never lets Attendees overlap beyond the allowed compression", () => {
    const venue = smallVenue({ capacity: 40, arrivalWindow: 8, attendeeRadius: 0.4, maxCompression: 0.3 });
    const gig = createGig(venue, SEED);
    gig.openDoors();
    const closest = 2 * 0.4 * (1 - 0.3);

    for (let i = 0; i < 400; i++) {
      gig.step(0.1);
      for (const [a, b] of pairs(gig.snapshot().attendees)) {
        const distance = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y);
        expect(distance).toBeGreaterThanOrEqual(closest - 1e-9);
      }
    }
    expect(gig.snapshot().attendees).toHaveLength(40);
  });

  it("squashes Attendees who are pushed against the Stage by the Crowd behind them", () => {
    const venue = smallVenue({
      floor: { columns: 4, rows: 12 },
      stage: { column: 0, row: 0, columns: 4, rows: 2 },
      entrance: { column: 2, row: 11, columns: 1 },
      capacity: 30,
      arrivalWindow: 6,
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    stepTimes(gig, 200); // 20s: everyone has arrived and packed in against the Stage

    const { attendees } = gig.snapshot();
    const frontRow = attendees.filter((attendee) => attendee.position.y < 3);
    expect(frontRow.length).toBeGreaterThan(0);
    for (const attendee of frontRow) expect(attendee.compression).toBeGreaterThan(0);
  });

  it("leaves Attendees with space around them uncompressed", () => {
    const gig = createGig(smallVenue({ capacity: 5, arrivalWindow: 5, attendeeSpeed: 2 }), SEED);
    gig.openDoors();

    for (let i = 0; i < 40; i++) {
      gig.step(0.1);
      for (const attendee of gig.snapshot().attendees) expect(attendee.compression).toBe(0);
    }
    expect(gig.snapshot().attendees).toHaveLength(5);
  });
});

describe("Barriers", () => {
  it("never lets an Attendee pass through a Barrier", () => {
    const venue = smallVenue({ capacity: 30, arrivalWindow: 6, attendeeRadius: 0.4, budget: 200 });
    const gig = createGig(venue, SEED);
    // Two Barriers side by side across columns 2 to 7.
    for (const column of [3, 6]) expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: true });
    const barrierLine = gig.snapshot().barriers.flatMap((barrier) => barrier.cells);
    gig.openDoors();

    let closestToBarrier = Infinity;
    for (let i = 0; i < 300; i++) {
      gig.step(0.1);
      for (const attendee of gig.snapshot().attendees) {
        for (const cell of barrierLine) {
          const distance = distanceToRegion(attendee.position, { ...cell, columns: 1, rows: 1 });
          expect(distance).toBeGreaterThanOrEqual(0.4 - 1e-9);
          closestToBarrier = Math.min(closestToBarrier, distance);
        }
      }
    }
    expect(closestToBarrier).toBeCloseTo(0.4); // the Crowd really was held up against the Barriers
  });

  it("sends the Crowd round a Small Barrier straight in its way, never through it, all the way to the Stage", () => {
    const venue = smallVenue({ capacity: 20, arrivalWindow: 4, attendeeRadius: 0.4 });
    const gig = createGig(venue, SEED);
    // Straight up from the one-cell Entrance at column 5.
    expect(gig.placeBarrier({ column: 5, row: 8 }, "small")).toEqual({ accepted: true });
    gig.openDoors();

    for (let i = 0; i < 300; i++) {
      gig.step(0.1);
      for (const attendee of gig.snapshot().attendees) {
        const distance = distanceToRegion(attendee.position, { column: 5, row: 8, columns: 1, rows: 1 });
        expect(distance).toBeGreaterThanOrEqual(0.4 - 1e-9);
      }
    }
    const attendees = gig.snapshot().attendees;
    expect(attendees).toHaveLength(20);
    expect(attendees.filter(({ position }) => position.y < 4)).toHaveLength(20);
  });

  it("never lets an Attendee through a Barrier while the Crowd squeezes through a one-cell gap", () => {
    const venue = smallVenue({ capacity: 40, arrivalWindow: 8, attendeeRadius: 0.4, budget: 300 });
    const gig = createGig(venue, SEED);
    // A line across row 6 with a gap only at column 6, so the Crowd queues and presses against its edges.
    for (const column of [1, 4, 8]) expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: true });
    const barrierLine = gig.snapshot().barriers.flatMap((barrier) => barrier.cells);
    gig.openDoors();

    let closestToBarrier = Infinity;
    for (let i = 0; i < 300; i++) {
      gig.step(0.1);
      for (const attendee of gig.snapshot().attendees) {
        for (const cell of barrierLine) {
          const distance = distanceToRegion(attendee.position, { ...cell, columns: 1, rows: 1 });
          expect(distance).toBeGreaterThanOrEqual(0.4 - 1e-9);
          closestToBarrier = Math.min(closestToBarrier, distance);
        }
      }
    }
    // The Crowd really was pressed up against the Barriers: someone came within a tenth of a cell of touching one.
    expect(closestToBarrier).toBeLessThan(0.5);
    const throughTheGap = gig.snapshot().attendees.filter((attendee) => attendee.position.y < 6);
    expect(throughTheGap.length).toBeGreaterThan(0);
  });
});

describe("routing around Barriers", () => {
  it("routes Attendees through a gap in a line of Barriers to the Stage edge", () => {
    const venue = smallVenue({
      capacity: 3,
      arrivalWindow: 3,
      budget: 300,
      // Minding a taken Spot enough to pick a free one along the Stage rather than queue.
      eagerness: eagerness({ crowdAversion: { least: 0.5, most: 0.5 } }),
    });
    const gig = createGig(venue, SEED);
    // A line across row 6 with a gap only at column 0, away from the Entrance at column 5.
    for (const column of [2, 5, 8]) expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: true });
    gig.openDoors();

    stepTimes(gig, 300); // 30s

    const { attendees } = gig.snapshot();
    expect(attendees).toHaveLength(3);
    for (const attendee of attendees) {
      expect(distanceToRegion(attendee.position, venue.stage)).toBeLessThan(0.45);
    }
  });

  it("refuses a Barrier that would cut the Entrance off from the front of the Floor", () => {
    const gig = createGig(smallVenue({ budget: 1000 }), SEED);
    // Row 6 covered from column 0 to 8, leaving the way up only at column 9.
    for (const column of [1, 4, 7]) expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: true });

    expect(gig.placeBarrier({ column: 8, row: 5 })).toEqual({ accepted: false, reason: "seals-entrance" });
    expect(gig.snapshot().barriers).toHaveLength(3);
    expect(gig.snapshot().budgetRemaining).toBe(700);
  });

  it("allows Barriers that seal off a pocket nobody needs to reach", () => {
    const gig = createGig(smallVenue({ budget: 300 }), SEED);

    // Encloses columns 0 to 2 of row 5 against the left side of the Venue.
    expect(gig.placeBarrier({ column: 1, row: 4 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 4, row: 5 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 1, row: 6 })).toEqual({ accepted: true });
  });
});

describe("Eagerness and Settling", () => {
  it("Settles a blocked Attendee once they have been blocked for as long as their patience lasts", () => {
    // A single-file Venue. The first Attendee walks from row 11.5 to the Stage edge at 2.4
    // at 2 cells/s in about 4.55s and Settles there, in the front row everyone wants. The
    // second, arriving 1s later, is blocked behind them from about 5.27s, short of the front.
    const gig = createGig(
      smallVenue({
        floor: { columns: 1, rows: 12 },
        stage: { column: 0, row: 0, columns: 1, rows: 2 },
        entrance: { column: 0, row: 11, columns: 1 },
        capacity: 2,
        attendeeSpeed: 2,
        eagerness: eagerness({ patience: patience(2) }),
      }),
      SEED,
    );
    gig.openDoors();

    stepTimes(gig, 65); // 6.5s: the second blocked for about 1.2s
    expect(gig.snapshot().attendees.map((attendee) => attendee.settled)).toEqual([true, false]);

    stepTimes(gig, 15); // 8s: blocked for about 2.7s
    expect(gig.snapshot().attendees.map((attendee) => attendee.settled)).toEqual([true, true]);
  });

  it("keeps an Attendee who still has room to move walking, however little Eagerness they have", () => {
    const venue = smallVenue({
      capacity: 1,
      attendeeSpeed: 2,
      eagerness: eagerness({ patience: patience(0.15) }),
      budget: 300,
    });
    const gig = createGig(venue, SEED);
    // A long walk around a line of Barriers, with only a gap at the far side.
    for (const column of [2, 5, 8]) expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: true });
    gig.openDoors();

    let reachedStageEdge = false;
    for (let i = 0; i < 200 && !reachedStageEdge; i++) {
      gig.step(0.1);
      const [attendee] = gig.snapshot().attendees;
      reachedStageEdge = distanceToRegion(attendee!.position, venue.stage) < 0.4 + 1e-6;
      // Reaching the Stage edge, the front row they want, is what Settles them.
      expect(attendee?.settled).toBe(reachedStageEdge);
    }
    expect(reachedStageEdge).toBe(true);
  });

  it("stops a Settled Crowd pushing forward, so it stops squashing itself against the Stage", () => {
    const venue = smallVenue({
      floor: { columns: 4, rows: 12 },
      stage: { column: 0, row: 0, columns: 4, rows: 2 },
      entrance: { column: 2, row: 11, columns: 1 },
      capacity: 30,
      arrivalWindow: 6,
      eagerness: eagerness({ patience: patience(1) }),
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    stepTimes(gig, 550); // 55s: everyone has arrived, packed in, run out of Eagerness and relaxed

    const { attendees } = gig.snapshot();
    expect(attendees).toHaveLength(30);
    for (const attendee of attendees) {
      expect(attendee.settled).toBe(true);
      expect(attendee.compression).toBeLessThan(0.05);
    }
  });
});

describe("Settling against a front", () => {
  /**
   * The single-file Venue from "Settles a blocked Attendee…": the first Attendee Settles
   * at the Stage edge in row 2 and the second is blocked behind them in row 3 from about
   * 5.27s, with the Stage two rows straight ahead.
   */
  function singleFileVenue(
    frontReachRows: number,
    patienceSeconds: number,
    overrides: Partial<VenueConfiguration> = {},
  ): VenueConfiguration {
    return smallVenue({
      floor: { columns: 1, rows: 12 },
      stage: { column: 0, row: 0, columns: 1, rows: 2 },
      entrance: { column: 0, row: 11, columns: 1 },
      capacity: 2,
      attendeeSpeed: 2,
      frontReachRows,
      eagerness: eagerness({ patience: patience(patienceSeconds) }),
      ...overrides,
    });
  }

  /**
   * Settings under which only the full Enjoyment rate will do for anyone to be content at
   * a front, with a Front Zone taking in the three rows of Floor in front of the Stage.
   */
  const ONLY_THE_FULL_RATE_WILL_DO: Partial<VenueConfiguration> = {
    frontZoneRows: 5,
    enjoyment: { fullRate: 1, fadeRows: 2, furthestBehindFraction: 0.2, inCrushFraction: 1 },
    eagerness: eagerness({ patience: patience(1000), frontContentment: { least: 1, most: 1 } }),
  };

  it("counts the Stage as a front for everyone, however eager", () => {
    const gig = createGig(singleFileVenue(2, 1000, ONLY_THE_FULL_RATE_WILL_DO), SEED);
    gig.openDoors();

    stepTimes(gig, 55); // 5.5s: the second just blocked
    expect(gig.snapshot().attendees.map((attendee) => attendee.settled)).toEqual([true, true]);
  });

  it("Settles a blocked Attendee at once when the Stage is within reach straight ahead", () => {
    const gig = createGig(singleFileVenue(2, 1000), SEED);
    gig.openDoors();

    stepTimes(gig, 55); // 5.5s: the second just blocked
    expect(gig.snapshot().attendees.map((attendee) => attendee.settled)).toEqual([true, true]);
  });

  it("keeps a blocked Attendee with only Floor and other Attendees within reach going until their patience runs out", () => {
    // Reaching one row, the second sees only the first, Settled in row 2.
    const gig = createGig(singleFileVenue(1, 2), SEED);
    gig.openDoors();

    stepTimes(gig, 65); // 6.5s: blocked for about 1.2s
    expect(gig.snapshot().attendees.map((attendee) => attendee.settled)).toEqual([true, false]);

    stepTimes(gig, 15); // 8s: blocked for about 2.7s
    expect(gig.snapshot().attendees.map((attendee) => attendee.settled)).toEqual([true, true]);
  });

  it("counts the area beside the Stage as a front", () => {
    // The Stage covers only column 0. Everyone wants its front cell (0, 2); the second
    // Attendee is boxed in beside it at (1, 2), under the off-limits area beside the Stage.
    const venue = (frontReachRows: number, overrides: Partial<VenueConfiguration> = {}) =>
      smallVenue({
        floor: { columns: 2, rows: 12 },
        stage: { column: 0, row: 0, columns: 1, rows: 2 },
        entrance: { column: 1, row: 11, columns: 1 },
        capacity: 2,
        arrivalWindow: 4,
        attendeeSpeed: 2,
        frontReachRows,
        ...overrides,
      });
    const settledAfter = (frontReachRows: number, overrides: Partial<VenueConfiguration> = {}) => {
      const gig = createGig(venue(frontReachRows, overrides), SEED);
      gig.openDoors();
      stepTimes(gig, 150);
      return gig.snapshot().attendees.map((attendee) => attendee.settled);
    };

    expect(settledAfter(1)).toEqual([true, true]);
    expect(settledAfter(0)).toEqual([true, false]);
    // However eager they are.
    expect(settledAfter(1, ONLY_THE_FULL_RATE_WILL_DO)).toEqual([true, true]);
  });

  it("doesn't Settle an Attendee who isn't blocked just because a front is near", () => {
    // The walk around a line of Barriers from "keeps an Attendee who still has room…",
    // with the Barriers straight ahead for much of it.
    const venue = smallVenue({
      capacity: 1,
      attendeeSpeed: 2,
      frontReachRows: 4,
      eagerness: eagerness({ patience: patience(0.15) }),
    });
    const gig = createGig(venue, SEED);
    for (const column of [2, 5, 8]) expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: true });
    gig.openDoors();

    let reachedStageEdge = false;
    for (let i = 0; i < 200 && !reachedStageEdge; i++) {
      gig.step(0.1);
      const [attendee] = gig.snapshot().attendees;
      reachedStageEdge = distanceToRegion(attendee!.position, venue.stage) < 0.4 + 1e-6;
      expect(attendee?.settled).toBe(reachedStageEdge);
    }
    expect(reachedStageEdge).toBe(true);
  });

  /**
   * A Crowd piling up behind a Barrier in the middle of a 7-wide Venue (cells 2–4 of
   * row 5). Nobody minds a packed Spot, so everyone's Spot is in the front row, and
   * patience is long enough that nobody Settles from running out of it.
   */
  function barrierVenue(frontReachRows: number, overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
    return smallVenue({
      floor: { columns: 7, rows: 14 },
      stage: { column: 0, row: 0, columns: 7, rows: 2 },
      entrance: { column: 3, row: 13, columns: 1 },
      capacity: 120, // more than fit in front of the Barrier
      arrivalWindow: 12,
      setLength: 40,
      frontReachRows,
      ...overrides,
    });
  }
  const BARRIER = { column: 3, row: 5 };

  /**
   * The cell each Attendee stood in when they Settled, and where those still walking
   * stand, played out to the end of the Set.
   */
  function cellsSettledIn(venue: VenueConfiguration): { settledIn: Cell[]; stillWalking: Cell[] } {
    const { settledIn, stillWalking } = whoSettledWhere(venue);
    return { settledIn: settledIn.map(({ cell }) => cell), stillWalking: stillWalking.map(({ cell }) => cell) };
  }

  /** An Attendee's Eagerness and a cell they stood in. */
  interface EagerIn {
    readonly cell: Cell;
    readonly eagerness: number;
  }

  /**
   * Like `cellsSettledIn`, with each Attendee's Eagerness: the cell each Attendee stood in
   * when they Settled, and where those still walking stand at the end of the Set.
   */
  function whoSettledWhere(venue: VenueConfiguration): { settledIn: EagerIn[]; stillWalking: EagerIn[] } {
    const gig = createGig(venue, SEED);
    gig.placeBarrier(BARRIER);
    gig.openDoors();
    const settledIn = new Map<number, EagerIn>();
    while (gig.snapshot().phase === "Running") {
      gig.step(0.1);
      for (const { id, settled, position, eagerness } of gig.snapshot().attendees) {
        if (settled && !settledIn.has(id)) settledIn.set(id, { cell: cellAt(position), eagerness });
      }
    }
    const stillWalking = gig
      .snapshot()
      .attendees.filter(({ settled }) => !settled)
      .map(({ position, eagerness }) => ({ cell: cellAt(position), eagerness }));
    return { settledIn: [...settledIn.values()], stillWalking };
  }

  /** Whether a cell is in the two rows straight behind `BARRIER`. */
  const justBehindBarrier = ({ column, row }: Cell) =>
    column >= BARRIER.column - 1 && column <= BARRIER.column + 1 && row > BARRIER.row && row <= BARRIER.row + 2;

  /**
   * Enjoyment that fades fast behind the Front Zone: from 2 cells behind it on, the rate
   * is a fifth of the full rate.
   */
  const FAST_FADE = { fullRate: 1, fadeRows: 2, furthestBehindFraction: 0.2, inCrushFraction: 1 };

  /**
   * The Crowd piling up behind the Barrier, with Enjoyment that fades fast behind a Front
   * Zone `frontZoneRows` deep, and Eagerness spread evenly, setting how content each
   * Attendee is to stand against a front from `least` to `most` of the full rate.
   */
  function contentmentVenue(frontZoneRows: number, least: number, most: number): VenueConfiguration {
    return barrierVenue(2, {
      frontZoneRows,
      enjoyment: FAST_FADE,
      eagerness: eagerness({ draws: 1, frontContentment: { least, most } }),
    });
  }

  it("Settles a blocked Attendee against a Barrier in the Front Zone at once, however eager", () => {
    // The Front Zone reaches back past the rows behind the Barrier. Everyone needs at least
    // half the full rate, and the eager nearly all of it, which they would get nowhere
    // behind the Front Zone.
    const { settledIn } = whoSettledWhere(contentmentVenue(9, 0.5, 1));

    const behind = settledIn.filter(({ cell }) => justBehindBarrier(cell));
    expect(behind.some(({ eagerness }) => eagerness > 0.7)).toBe(true);
    expect(behind.some(({ eagerness }) => eagerness < 0.5)).toBe(true);
  });

  it("Settles only the less eager against a Barrier far behind the Front Zone; the eager keep pushing", () => {
    // Behind the Barrier (rows 6–7) the rate is a fifth of the full rate, which is enough
    // only for an Attendee with an Eagerness up to 0.2.
    const { settledIn, stillWalking } = whoSettledWhere(contentmentVenue(3, 0, 1));

    const settledBehind = settledIn.filter(({ cell }) => justBehindBarrier(cell));
    expect(settledBehind.length).toBeGreaterThan(0);
    for (const { eagerness } of settledBehind) expect(eagerness).toBeLessThanOrEqual(0.2);
    expect(stillWalking.some(({ cell, eagerness }) => justBehindBarrier(cell) && eagerness > 0.2)).toBe(true);
  });

  it("Settles everyone against a front, however far back, when nobody needs any Enjoyment to be content", () => {
    // As before contentment existed: a contentment of 0 for everyone.
    const { settledIn } = whoSettledWhere(contentmentVenue(3, 0, 0));

    const settledBehind = settledIn.filter(({ cell }) => justBehindBarrier(cell));
    expect(settledBehind.some(({ eagerness }) => eagerness > 0.5)).toBe(true);
  });

  it("Settles blocked Attendees against a Barrier within reach, but not one further ahead", () => {
    const { settledIn, stillWalking } = cellsSettledIn(barrierVenue(2));
    const behindBarrier = (cell: Cell) => cell.column >= 2 && cell.column <= 4 && cell.row > BARRIER.row;

    // Some Settle in the two rows behind the Barrier…
    expect(settledIn.filter((cell) => behindBarrier(cell) && cell.row <= BARRIER.row + 2).length).toBeGreaterThan(0);
    // …and everyone who Settles away from the front row has the Stage or a Barrier within two rows ahead.
    for (const cell of settledIn.filter(({ row }) => row > 2)) {
      expect(cell.row <= 3 || (behindBarrier(cell) && cell.row <= BARRIER.row + 2)).toBe(true);
    }
    // Some are still stuck behind them at the end, with the Barrier further than two rows ahead.
    expect(stillWalking.filter((cell) => behindBarrier(cell) && cell.row > BARRIER.row + 2).length).toBeGreaterThan(0);
  });

  it("Settles nobody away from their Spot against a front when frontReachRows is 0", () => {
    const { settledIn } = cellsSettledIn(barrierVenue(0));

    expect(settledIn.every(({ row }) => row === 2)).toBe(true);
  });

  it("plays out the same way every time for a seed, including after a Retry", () => {
    const venue = barrierVenue(2);
    const play = (gig: Gig) => {
      gig.openDoors();
      const snapshots = [];
      while (gig.snapshot().phase === "Running") {
        gig.step(0.1);
        snapshots.push(gig.snapshot());
      }
      return snapshots;
    };
    const first = createGig(venue, SEED);
    const second = createGig(venue, SEED);
    first.placeBarrier(BARRIER);
    second.placeBarrier(BARRIER);

    const played = play(first);
    expect(play(second)).toEqual(played);
    first.retry();
    expect(play(first)).toEqual(played);
  });
});

describe("drifting forward", () => {
  /** Drifting as most tests here use it: a look ahead every second, at half walking speed, into any cell less packed than one Attendee. */
  const DRIFT = { interval: 1, speedFraction: 0.5, roomBelow: 1 };

  /**
   * With this seed, in the Venues below, a very slow Attendee arrives first and a fast,
   * impatient one just after. The fast one catches the slow one up, is held up behind them
   * and Settles there, mid-Floor, while the slow one walks on and leaves open Floor ahead.
   */
  const SLOW_LEADER_SEED = 3;

  /** A Venue 16 rows deep, a single file wide unless a test says otherwise, for a slow leader and a fast follower. */
  function slowLeaderVenue(overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
    return smallVenue({
      floor: { columns: 1, rows: 16 },
      stage: { column: 0, row: 0, columns: 1, rows: 2 },
      entrance: { column: 0, row: 15, columns: 1 },
      capacity: 2,
      arrivalWindow: 3,
      attendeeSpeed: 2,
      eagerness: eagerness({ speed: { least: 0.05, most: 2 }, patience: patience(0.3) }),
      ...overrides,
    });
  }

  /** The fast follower as the Set goes on, sampled every step of 0.1s from when they Settle. */
  interface Follower {
    readonly settledAt: Cell;
    readonly samples: readonly AttendeeSnapshot[];
  }

  /** Plays the whole Set and follows the fast follower from when they Settle. */
  function followTheFollower(venue: VenueConfiguration, barriers: readonly Cell[] = []): Follower {
    const gig = createGig(venue, SLOW_LEADER_SEED);
    for (const barrier of barriers) expect(gig.placeBarrier(barrier)).toEqual({ accepted: true });
    gig.openDoors();
    const samples: AttendeeSnapshot[] = [];
    while (gig.snapshot().phase === "Running") {
      gig.step(0.1);
      const follower = gig.snapshot().attendees[1];
      if (follower?.settled || samples.length > 0) samples.push(follower!);
    }
    const [leader, follower] = gig.snapshot().attendees;
    expect(leader!.eagerness).toBeLessThan(0.1);
    expect(follower!.eagerness).toBeGreaterThan(0.5);
    expect(samples.length).toBeGreaterThan(0);
    return { settledAt: cellAt(samples[0]!.position), samples };
  }

  /**
   * Checks that an Attendee stays where they Settled, give or take the little the Crowd
   * jostles them as they come to a stop: never as much as a tenth of a cell.
   */
  function expectStaysPut(samples: readonly { readonly position: { x: number; y: number } }[]): void {
    const [first] = samples;
    for (const { position } of samples) {
      expect(Math.hypot(position.x - first!.position.x, position.y - first!.position.y)).toBeLessThan(0.1);
    }
  }

  it("lets a Settled Attendee drift forward into open space over the Set, staying Settled", () => {
    const { settledAt, samples } = followTheFollower(slowLeaderVenue({ drift: DRIFT }));

    expect(settledAt.row).toBeGreaterThanOrEqual(12);
    for (const sample of samples) expect(sample.settled).toBe(true);
    // Right behind the slow leader, who has reached the Stage, with their Spot moved there.
    const last = samples[samples.length - 1]!;
    expect(cellAt(last.position)).toEqual({ column: 0, row: 3 });
    expect(last.spot).toEqual({ column: 0, row: 3 });
  });

  it("drifts slowly: never faster than the Venue's fraction of the Attendee's walking speed", () => {
    const { samples } = followTheFollower(slowLeaderVenue({ drift: DRIFT }));

    const walkingSpeed = 2 * (0.05 + (2 - 0.05) * samples[0]!.eagerness);
    for (let i = 1; i < samples.length; i++) {
      const moved = Math.hypot(
        samples[i]!.position.x - samples[i - 1]!.position.x,
        samples[i]!.position.y - samples[i - 1]!.position.y,
      );
      expect(moved).toBeLessThanOrEqual(DRIFT.speedFraction * walkingSpeed * 0.1 + 1e-9);
    }
  });

  it("moves nobody who has Settled when drifting is turned off", () => {
    for (const venue of [slowLeaderVenue(), slowLeaderVenue({ drift: { ...DRIFT, interval: 0 } })]) {
      const { settledAt, samples } = followTheFollower(venue);

      expect(settledAt.row).toBeGreaterThanOrEqual(12);
      expectStaysPut(samples);
    }
  });

  it("leaves a Settled Attendee with no open space ahead where they are", () => {
    // The single file from "Settling against a front": the second Settles at once behind the
    // first, who is at the Stage, so the only cell ahead of them is full.
    const gig = createGig(
      smallVenue({
        floor: { columns: 1, rows: 12 },
        stage: { column: 0, row: 0, columns: 1, rows: 2 },
        entrance: { column: 0, row: 11, columns: 1 },
        capacity: 2,
        attendeeSpeed: 2,
        frontReachRows: 2,
        drift: DRIFT,
      }),
      SEED,
    );
    gig.openDoors();
    stepTimes(gig, 60);
    const samples: AttendeeSnapshot[] = [];
    for (let i = 0; i < 500; i++) {
      gig.step(0.1);
      const [first, second] = gig.snapshot().attendees;
      expect([first!.settled, second!.settled]).toEqual([true, true]);
      samples.push(second!);
    }
    expectStaysPut(samples);
  });

  it("goes diagonally round the end of a Barrier, never through it", () => {
    // Five columns wide, with a Barrier across columns 1–3 of row 10 and the Entrance at
    // column 3: the follower Settles straight behind the Barrier's end.
    const venue = slowLeaderVenue({
      floor: { columns: 5, rows: 16 },
      stage: { column: 0, row: 0, columns: 5, rows: 2 },
      entrance: { column: 3, row: 15, columns: 1 },
      drift: DRIFT,
    });
    const barrier = { column: 2, row: 10 };
    const { settledAt, samples } = followTheFollower(venue, [barrier]);

    expect(settledAt).toEqual({ column: 3, row: 11 });
    const last = samples[samples.length - 1]!;
    expect(last.position.y).toBeLessThan(barrier.row);
    for (const sample of samples) {
      expect(sample.settled).toBe(true);
      expect(distanceToRegion(sample.position, { column: 1, row: 10, columns: 3, rows: 1 })).toBeGreaterThanOrEqual(
        venue.attendeeRadius - 1e-9,
      );
    }
  });

  it("lets an Attendee with an Edge Preference drift only along their wall band, within the Front Zone", () => {
    // Both arrive by the right-hand wall, in the band of one column; everyone has an Edge Preference.
    const edgeVenue = (frontZoneRows: number) =>
      slowLeaderVenue({
        floor: { columns: 5, rows: 16 },
        stage: { column: 0, row: 0, columns: 5, rows: 2 },
        entrance: { column: 4, row: 15, columns: 1 },
        edgePreferenceShare: 1,
        edgeBandColumns: 1,
        frontZoneRows,
        drift: DRIFT,
      });

    // With the whole Venue in the Front Zone, they drift up the wall, every Spot in the band.
    const throughout = followTheFollower(edgeVenue(16));
    expect(throughout.samples[0]!.edgePreference).toBe(true);
    expect(throughout.settledAt.row).toBeGreaterThanOrEqual(12);
    expect(throughout.samples[throughout.samples.length - 1]!.position.y).toBeLessThan(6);
    for (const { spot } of throughout.samples) expect(spot!.column).toBe(4);

    // Settled behind a Front Zone of 8 rows, they have nowhere to drift to.
    const behind = followTheFollower(edgeVenue(8));
    expect(behind.settledAt.row).toBeGreaterThanOrEqual(12);
    expectStaysPut(behind.samples);
  });

  /**
   * A Crowd held up behind a line of Barriers across row 9, with gaps a column wide at
   * columns 0, 4, 8 and 12, and open Floor in front of it. Patience runs out, so everyone
   * has Settled well before the end of the Set.
   */
  function lineVenue(drift: VenueConfiguration["drift"]): VenueConfiguration {
    return smallVenue({
      floor: { columns: 13, rows: 18 },
      stage: { column: 0, row: 0, columns: 13, rows: 2 },
      entrance: { column: 4, row: 17, columns: 5 },
      capacity: 100,
      arrivalWindow: 15,
      setLength: 60,
      attendeeRadius: 0.35,
      frontZoneRows: 5,
      frontReachRows: 2,
      eagerness: eagerness({
        draws: 3,
        speed: { least: 0.6, most: 1.4 },
        patience: { least: 3, most: 8 },
        crowdAversion: { least: 0.5, most: 0.05 },
      }),
      drift,
    });
  }
  const LINE = [2, 6, 10].map((column) => ({ column, row: 9 }));

  /** Plays the line Venue to the end of the Set, calling `afterStep` after every step. */
  function playLine(drift: VenueConfiguration["drift"], afterStep: (gig: Gig) => void = () => {}): Gig {
    const gig = createGig(lineVenue(drift), SEED);
    for (const barrier of LINE) expect(gig.placeBarrier(barrier)).toEqual({ accepted: true });
    gig.openDoors();
    while (gig.snapshot().phase === "Running") {
      gig.step(0.1);
      afterStep(gig);
    }
    return gig;
  }

  /** Drifting that counts a cell as open with up to two Attendees' worth of packing in and around it. */
  const LOOSE_DRIFT = { ...DRIFT, roomBelow: 2 };

  it("lets a Crowd held up behind a line of Barriers work its way round to the open Floor in front", () => {
    const inFront = (gig: Gig) => gig.snapshot().attendees.filter(({ position }) => position.y < 9).length;

    expect(inFront(playLine(LOOSE_DRIFT))).toBeGreaterThan(inFront(playLine(undefined)) + 5);
  });

  it("adds no Compression: a Settled Crowd drifting forward squashes nobody", () => {
    let everyoneSettled = false;
    let movesWhileSettled = 0;
    const spots = new Map<number, string>();
    playLine(LOOSE_DRIFT, (gig) => {
      const { attendees } = gig.snapshot();
      everyoneSettled ||= attendees.length === 100 && attendees.every(({ settled }) => settled);
      if (!everyoneSettled) return;
      for (const attendee of attendees) {
        expect(attendee.compression).toBe(0);
        const spot = JSON.stringify(attendee.spot);
        if (spots.has(attendee.id) && spots.get(attendee.id) !== spot) movesWhileSettled++;
        spots.set(attendee.id, spot);
      }
    });

    expect(everyoneSettled).toBe(true);
    expect(movesWhileSettled).toBeGreaterThan(5);
  });
});

describe("stepping round Attendees who aren't moving", () => {
  /**
   * A Venue `columns` wide with the Stage across the top two rows and a one-cell Entrance
   * at `entranceColumn`. Attendees arrive over a second apart and nobody minds a packed Spot, so
   * everyone heads for the front cell straight ahead of the Entrance, the first to arrive
   * Settles in it, and everyone after meets them there.
   */
  const QUEUE_CAPACITY = 5;

  function queueVenue(
    columns: number,
    entranceColumn: number,
    overrides: Partial<VenueConfiguration> = {},
  ): VenueConfiguration {
    return smallVenue({
      floor: { columns, rows: 12 },
      stage: { column: 0, row: 0, columns, rows: 2 },
      entrance: { column: entranceColumn, row: 11, columns: 1 },
      attendeeSpeed: 2,
      ...overrides,
      // Twice Capacity, so the first two are over a second apart and later arrivals further.
      arrivalWindow: 2 * (overrides.capacity ?? QUEUE_CAPACITY),
      capacity: overrides.capacity ?? QUEUE_CAPACITY,
    });
  }

  /** The cell each Attendee is standing in, by arrival order. */
  function cellsStoodIn(gig: Gig): Cell[] {
    return gig.snapshot().attendees.map(({ position }) => ({
      column: Math.floor(position.x),
      row: Math.floor(position.y),
    }));
  }

  it("steps round a Settled Attendee into open space beside them and keeps advancing instead of Settling behind them", () => {
    const gig = createGig(queueVenue(3, 1, { capacity: 2, eagerness: eagerness({ patience: patience(1) }) }), SEED);
    gig.openDoors();

    stepTimes(gig, 150);

    const { attendees } = gig.snapshot();
    expect(attendees.every((attendee) => attendee.settled)).toBe(true);
    // Both in the front row, side by side, not one behind the other in row 3.
    expect(cellsStoodIn(gig).map(({ row }) => row)).toEqual([2, 2]);
  });

  it("still Settles an Attendee who is boxed in, with nobody moving ahead and no free cell diagonally ahead or beside", () => {
    // A single-file Venue with the cell ahead held by someone Settled and walls either side.
    const gig = createGig(queueVenue(1, 0, { capacity: 2, eagerness: eagerness({ patience: patience(2) }) }), SEED);
    gig.openDoors();

    stepTimes(gig, 120);

    expect(gig.snapshot().attendees.map((attendee) => attendee.settled)).toEqual([true, true]);
    expect(cellsStoodIn(gig)).toEqual([{ column: 0, row: 2 }, { column: 0, row: 3 }]);
  });

  /**
   * Which way the second Attendee steps round the first, Settled in front of the
   * Entrance: the side of the Entrance's column they are first seen on.
   */
  function sideSteppedRound(venue: VenueConfiguration, seed: number): "left" | "right" | undefined {
    const gig = createGig(venue, seed);
    gig.openDoors();
    const middle = venue.entrance.column + 0.5;
    for (let i = 0; i < 150; i++) {
      gig.step(0.1);
      const second = gig.snapshot().attendees[1];
      if (second && Math.abs(second.position.x - middle) > 0.5) return second.position.x < middle ? "left" : "right";
    }
    return undefined;
  }

  it("steps round both sides in a symmetrical setup, picking at random", () => {
    const venue = queueVenue(3, 1, { capacity: 2, eagerness: eagerness({ patience: patience(1) }) });
    const sides = Array.from({ length: 12 }, (_, index) => sideSteppedRound(venue, index + 1));

    expect(new Set(sides)).toEqual(new Set(["left", "right"]));
  });

  it("steps round on the side with more room", () => {
    // The first Settles in column 1 of four: one free cell to their left, two to their right.
    const venue = queueVenue(4, 1, { capacity: 2, eagerness: eagerness({ patience: patience(1) }) });
    const sides = Array.from({ length: 12 }, (_, index) => sideSteppedRound(venue, index + 1));

    expect(sides.every((side) => side === "right")).toBe(true);
  });

  it("steps round the same way every time for a seed", () => {
    const venue = queueVenue(5, 2, { capacity: 12, setLength: 30, eagerness: eagerness({ patience: patience(3) }) });

    expectIdenticalGigs(createGig(venue, SEED), createGig(venue, SEED));
  });
});

describe("going round a Barrier", () => {
  /**
   * An 11-column Venue, symmetrical about the middle of column 5, with the Entrance there
   * and the Stage across the top. Attendees arrive one at a time, so each meets a Barrier alone.
   */
  function symmetricalVenue(overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
    return smallVenue({
      floor: { columns: 11, rows: 12 },
      stage: { column: 0, row: 0, columns: 11, rows: 2 },
      entrance: { column: 5, row: 11, columns: 1 },
      capacity: 30,
      arrivalWindow: 30,
      setLength: 40,
      // Nobody minds a packed Spot, so everyone wants the same front Spot and the side
      // they take round the Barrier depends only on the way there.
      eagerness: eagerness({ crowdAversion: { least: 0, most: 0 } }),
      ...overrides,
    });
  }

  /**
   * Runs a Gig with one Barrier centred on column `centre` of row 6 and reports which way
   * round it each Attendee went, by which side of it they were on as they came level with
   * its top. Also checks nobody, once clear of the Barrier's middle on one side while
   * below its top, is ever seen clear of it on the other side before getting past it.
   */
  function sidesTaken(venue: VenueConfiguration, centre: number, seed = SEED): ("left" | "right")[] {
    const gig = createGig(venue, seed);
    expect(gig.placeBarrier({ column: centre, row: 6 })).toEqual({ accepted: true });
    gig.openDoors();
    const middle = centre + 0.5;
    const sides = new Map<number, "left" | "right">();
    const committed = new Map<number, "left" | "right">();
    runWhileRunning(gig, () => {
      for (const { id, position } of gig.snapshot().attendees) {
        if (sides.has(id)) continue;
        const side = position.x < middle ? "left" : "right";
        if (position.y < 6) {
          sides.set(id, side);
        } else if (position.y < 8 && Math.abs(position.x - middle) > 1) {
          const before = committed.get(id);
          if (before) expect(side).toBe(before); // never switches sides on the way round
          committed.set(id, side);
        }
      }
    });
    return [...sides.entries()].sort(([a], [b]) => a - b).map(([, side]) => side);
  }

  it("sends Attendees both ways round a centred Barrier in roughly equal numbers", () => {
    const sides = sidesTaken(symmetricalVenue(), 5);

    expect(sides).toHaveLength(30);
    const left = sides.filter((side) => side === "left").length;
    expect(left).toBeGreaterThanOrEqual(9);
    expect(left).toBeLessThanOrEqual(21);
  });

  it("sends everyone round the clearly shorter side of an off-centre Barrier", () => {
    // The Barrier covers columns 3 to 5: right of the Entrance is one cell to step round, left is three.
    const sides = sidesTaken(symmetricalVenue(), 4);

    expect(sides).toHaveLength(30);
    expect(sides.every((side) => side === "right")).toBe(true);
  });

  it("chooses the same sides for the same seed, and other sides for another seed", () => {
    const venue = symmetricalVenue();

    expect(sidesTaken(venue, 5)).toEqual(sidesTaken(venue, 5));
    expect(sidesTaken(venue, 5, SEED + 1)).not.toEqual(sidesTaken(venue, 5));
  });
});

describe("Eagerness that varies by Attendee", () => {
  /** Eagerness spread across the Crowd as in a real Venue, scaled to the small Venue's Floor. */
  const varied = (overrides: Partial<EagernessConfiguration> = {}) =>
    eagerness({ draws: 3, speed: { least: 0.6, most: 1.4 }, ...overrides });

  it("varies Eagerness from Attendee to Attendee, the same way every time for a seed", () => {
    const venue = smallVenue({
      entrance: { column: 1, row: 11, columns: 8 },
      capacity: 20,
      arrivalWindow: 4,
      eagerness: varied(),
    });
    const eagernessOf = (seed: number) => {
      const gig = createGig(venue, seed);
      gig.openDoors();
      stepTimes(gig, 50);
      return gig.snapshot().attendees.map((attendee) => attendee.eagerness);
    };

    const values = eagernessOf(SEED);
    expect(values).toHaveLength(20);
    for (const value of values) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(new Set(values).size).toBe(20);
    expect(eagernessOf(SEED)).toEqual(values);
    expect(eagernessOf(SEED + 1)).not.toEqual(values);
  });

  it("bunches Eagerness towards the middle when it is averaged over several draws", () => {
    const venue = smallVenue({
      floor: { columns: 20, rows: 30 },
      stage: { column: 0, row: 0, columns: 20, rows: 2 },
      entrance: { column: 1, row: 29, columns: 18 },
      capacity: 100,
      arrivalWindow: 10,
      eagerness: varied({ draws: 4 }),
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();
    stepTimes(gig, 150);

    const values = gig.snapshot().attendees.map((attendee) => attendee.eagerness);
    expect(values).toHaveLength(100);
    const middle = values.filter((value) => value > 0.25 && value < 0.75).length;
    // An even spread would put half in the middle half; averaging four draws puts about 87% there.
    expect(middle / values.length).toBeGreaterThan(0.7);
  });

  it("walks a more eager Attendee faster than a less eager one", () => {
    // Arrivals far enough apart that nobody gets in anyone's way on the first steps up the Floor.
    const venue = smallVenue({ capacity: 8, arrivalWindow: 24, setLength: 30, eagerness: varied() });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    const speeds = new Map<number, { eagerness: number; speed: number }>();
    const lastSeen = new Map<number, { x: number; y: number }>();
    runWhileRunning(gig, () => {
      for (const { id, position, eagerness } of gig.snapshot().attendees) {
        const before = lastSeen.get(id);
        if (before && !speeds.has(id)) {
          speeds.set(id, { eagerness, speed: Math.hypot(position.x - before.x, position.y - before.y) / 0.1 });
        }
        lastSeen.set(id, position);
      }
    });

    const sortedByEagerness = [...speeds.values()].sort((a, b) => a.eagerness - b.eagerness);
    expect(sortedByEagerness).toHaveLength(8);
    for (let i = 1; i < sortedByEagerness.length; i++) {
      expect(sortedByEagerness[i]!.speed).toBeGreaterThan(sortedByEagerness[i - 1]!.speed);
    }
    for (const { speed } of sortedByEagerness) {
      expect(speed).toBeGreaterThanOrEqual(0.6 * venue.attendeeSpeed - 1e-9);
      expect(speed).toBeLessThanOrEqual(1.4 * venue.attendeeSpeed + 1e-9);
    }
  });

  it("heads Attendees of every Eagerness for the front row on an open Floor", () => {
    // Patience so short that an Attendee blocked for even a few steps would Settle at once,
    // wherever they were. Alone on the Floor, each walks all the way up to the front row.
    const venue = smallVenue({ capacity: 1, eagerness: varied({ draws: 1, patience: patience(0.3) }) });
    const loners = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
      const gig = createGig(venue, seed);
      gig.openDoors();
      stepTimes(gig, 100);
      return gig.snapshot().attendees[0]!;
    });

    expect(loners.some((attendee) => attendee.eagerness < 0.3)).toBe(true);
    expect(loners.some((attendee) => attendee.eagerness > 0.7)).toBe(true);
    for (const attendee of loners) {
      expect(attendee.settled).toBe(true);
      expect(attendee.spot!.row).toBe(2);
    }
  });

  it("fills the front rows before the rows behind them, whatever each Attendee's Eagerness", () => {
    const venue = smallVenue({
      floor: { columns: 17, rows: 14 },
      stage: { column: 0, row: 0, columns: 17, rows: 2 },
      entrance: { column: 2, row: 13, columns: 13 },
      capacity: 40,
      arrivalWindow: 12,
      eagerness: varied({ draws: 1, patience: { least: 4, most: 10 }, crowdAversion: { least: 0.5, most: 0.05 } }),
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();
    stepTimes(gig, 450);

    const { attendees } = gig.snapshot();
    expect(attendees).toHaveLength(40);
    expect(attendees.every((attendee) => attendee.settled)).toBe(true);
    const inRow = (row: number) => attendees.filter((attendee) => Math.floor(attendee.position.y) === row);
    // The front row is all but full, and each row behind holds fewer than the one in front.
    expect(inRow(2).length).toBeGreaterThanOrEqual(14);
    for (let row = 3; row < 13; row++) expect(inRow(row).length).toBeLessThanOrEqual(inRow(row - 1).length);
    // The least eager are not left at the back: some of them made the front row too.
    expect(inRow(2).some((attendee) => attendee.eagerness < 0.3)).toBe(true);
  });

  it("puts the less eager off a packed area more than the eager", () => {
    // Everyone walks at the same speed and has the same patience, so only how much a
    // packed Spot puts each of them off tells apart the Spots they choose.
    const venue = smallVenue({
      entrance: { column: 1, row: 11, columns: 8 },
      capacity: 30,
      arrivalWindow: 9,
      eagerness: eagerness({ draws: 1, patience: patience(4), crowdAversion: { least: 4, most: 0 } }),
    });
    const crowds = [1, 2, 3].map((seed) => {
      const gig = createGig(venue, seed);
      gig.openDoors();
      stepTimes(gig, 400);
      return gig.snapshot().attendees;
    });

    for (const attendees of crowds) {
      expect(attendees.every((attendee) => attendee.settled)).toBe(true);
      const sortedByEagerness = [...attendees].sort((a, b) => a.eagerness - b.eagerness);
      const averageSpotRow = (group: typeof attendees) => group.reduce((sum, attendee) => sum + attendee.spot!.row, 0) / group.length;
      const half = sortedByEagerness.length / 2;
      expect(averageSpotRow(sortedByEagerness.slice(half))).toBeLessThan(averageSpotRow(sortedByEagerness.slice(0, half)) - 0.5);
    }
  });

  it("gives the more eager more patience when blocked", () => {
    // A corridor one cell wide: the first Attendee in walks up to the Stage, and everyone
    // after is blocked behind whoever came before, until their patience runs out.
    const venue = smallVenue({
      floor: { columns: 1, rows: 16 },
      stage: { column: 0, row: 0, columns: 1, rows: 2 },
      entrance: { column: 0, row: 15, columns: 1 },
      capacity: 8,
      arrivalWindow: 16,
      eagerness: eagerness({ draws: 1, patience: { least: 1, most: 20 } }),
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();
    const arrivedAt = new Map<number, number>();
    const settledAt = new Map<number, number>();
    while (gig.snapshot().phase === "Running") {
      gig.step(0.1);
      const { attendees, setElapsed } = gig.snapshot();
      for (const { id, settled } of attendees) {
        if (!arrivedAt.has(id)) arrivedAt.set(id, setElapsed);
        if (settled && !settledAt.has(id)) settledAt.set(id, setElapsed);
      }
    }

    // How long after arriving each blocked Attendee Settled. Some walk a little further
    // than others before they are blocked, so only Eagerness that clearly differs counts.
    const blocked = gig.snapshot().attendees.slice(1);
    expect(blocked).toHaveLength(7);
    const waited = ({ id }: (typeof blocked)[number]) => settledAt.get(id)! - arrivedAt.get(id)!;
    for (const keener of blocked) {
      for (const other of blocked) {
        if (keener.eagerness - other.eagerness > 0.1) expect(waited(keener)).toBeGreaterThan(waited(other));
      }
    }
  });
});

describe("Spots", () => {
  /** A wide, open Venue with the Entrance one cell wide in the middle of the back wall. */
  function openVenue(overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
    return smallVenue({
      floor: { columns: 17, rows: 14 },
      stage: { column: 0, row: 0, columns: 17, rows: 2 },
      entrance: { column: 8, row: 13, columns: 1 },
      capacity: 30,
      arrivalWindow: 15,
      setLength: 60,
      eagerness: eagerness({
        draws: 3,
        speed: { least: 0.6, most: 1.4 },
        patience: { least: 3, most: 8 },
        crowdAversion: { least: 2, most: 0.5 },
      }),
      ...overrides,
    });
  }

  it("spreads Attendees into open space on an open Floor rather than stacking them in front of the Entrance", () => {
    const gig = createGig(openVenue(), SEED);
    gig.openDoors();
    stepTimes(gig, 450);

    const { attendees } = gig.snapshot();
    expect(attendees).toHaveLength(30);
    expect(attendees.every((attendee) => attendee.settled)).toBe(true);
    const columns = attendees.map((attendee) => Math.floor(attendee.position.x));
    expect(new Set(columns).size).toBeGreaterThanOrEqual(9);
    // Within a column of the Entrance's, where a single file would stand.
    const inFrontOfEntrance = columns.filter((column) => Math.abs(column - 8) <= 1).length;
    expect(inFrontOfEntrance).toBeLessThanOrEqual(12);
  });

  it("routes Attendees round Barriers to Spots on the far side, never through them", () => {
    // A line across row 7 with a gap only at column 0; everyone wants to be in front of it.
    const venue = openVenue({
      capacity: 12,
      budget: 600,
      eagerness: eagerness({ crowdAversion: { least: 1, most: 1 } }),
    });
    const gig = createGig(venue, SEED);
    for (const column of [2, 5, 8, 11, 14]) expect(gig.placeBarrier({ column, row: 7 })).toEqual({ accepted: true });
    const barrierCells = gig.snapshot().barriers.flatMap((barrier) => barrier.cells);
    gig.openDoors();

    for (let i = 0; i < 500; i++) {
      gig.step(0.1);
      for (const { position } of gig.snapshot().attendees) {
        for (const cell of barrierCells) {
          expect(distanceToRegion(position, { ...cell, columns: 1, rows: 1 })).toBeGreaterThanOrEqual(0.4 - 1e-9);
        }
      }
    }
    const { attendees } = gig.snapshot();
    expect(attendees).toHaveLength(12);
    for (const attendee of attendees) {
      expect(attendee.settled).toBe(true);
      expect(attendee.spot!.row).toBeLessThan(7);
      expect(attendee.position.y).toBeLessThan(7);
    }
  });

  it("chooses another Spot when someone else fills the one an Attendee was heading for", () => {
    // Two Attendees who both want the front cell straight ahead of the Entrance and mind
    // it being taken. The first gets there and Settles; the second must go elsewhere.
    const venue = openVenue({
      capacity: 2,
      arrivalWindow: 4, // the second arrives about a second after the first
      eagerness: eagerness({ crowdAversion: { least: 2, most: 2 } }),
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    const secondSpots: Cell[] = [];
    for (let i = 0; i < 150; i++) {
      gig.step(0.1);
      const spot = gig.snapshot().attendees[1]?.spot;
      if (spot && !secondSpots.some((seen) => seen.column === spot.column && seen.row === spot.row)) secondSpots.push(spot);
    }

    const [first, second] = gig.snapshot().attendees;
    expect(first!.settled).toBe(true);
    expect(second!.settled).toBe(true);
    expect(secondSpots[0]).toEqual(first!.spot); // it was heading for the first one's Spot...
    expect(second!.spot).not.toEqual(first!.spot); // ...and went elsewhere once it was filled
    // Settled in its new Spot, not stuck behind the first one.
    expect(Math.floor(second!.position.x)).toBe(second!.spot!.column);
    expect(Math.floor(second!.position.y)).toBe(second!.spot!.row);
  });

  it("still packs eager Attendees in near the Stage, so a no-Barrier, high-Capacity Gig can end in a Shutdown", () => {
    // A Crowd who all want the front row, varying in speed, patience and how much a
    // packed Spot puts them off, but none minding it much.
    const venue = wideVenue({
      eagerness: eagerness({
        draws: 3,
        speed: { least: 0.6, most: 1.4 },
        patience: { least: 12, most: 20 },
        crowdAversion: { least: 0.1, most: 0.01 },
      }),
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    runWhileRunning(gig, () => {});

    expect(gig.snapshot().phase).toBe("Shutdown");
  });

  it("chooses the same Spots the same way every time for a seed", () => {
    const venue = openVenue({ setLength: 20 });

    expectIdenticalGigs(createGig(venue, SEED), createGig(venue, SEED));
  });
});

describe("Edge Preference", () => {
  /** An open Venue whose Crowd is spread in Eagerness, with the given share preferring an edge. */
  function edgeVenue(edgePreferenceShare: number, overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
    return smallVenue({
      floor: { columns: 17, rows: 14 },
      stage: { column: 0, row: 0, columns: 17, rows: 2 },
      entrance: { column: 2, row: 13, columns: 13 },
      capacity: 10,
      arrivalWindow: 10,
      edgePreferenceShare,
      // Patience that runs out, as in a real Venue, so two who want the same cell by the
      // wall Settle side by side instead of jostling for it all Set.
      eagerness: eagerness({ draws: 1, patience: { least: 3, most: 8 }, crowdAversion: { least: 0.5, most: 0.5 } }),
      ...overrides,
    });
  }

  /** The Attendees once the whole Capacity has arrived and had time to reach their Spots. */
  function settledCrowd(venue: VenueConfiguration, seed = SEED) {
    const gig = createGig(venue, seed);
    gig.openDoors();
    stepTimes(gig, 450);
    return gig.snapshot().attendees;
  }

  it("gives roughly the configured share of Attendees an Edge Preference", () => {
    // Every Attendee in at once along a wide Entrance; who has an Edge Preference is
    // decided as they arrive, so the Set need be no longer than that.
    const shareWithPreference = (share: number) => {
      const attendees = settledCrowd(edgeVenue(share, { capacity: 100, arrivalWindow: 10, setLength: 12 }));
      expect(attendees).toHaveLength(100);
      return attendees.filter((attendee) => attendee.edgePreference).length / attendees.length;
    };

    expect(shareWithPreference(0)).toBe(0);
    const share = shareWithPreference(0.2);
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.3);
    expect(shareWithPreference(1)).toBe(1);
  });

  it("gives Edge Preference independently of Eagerness", () => {
    // Several seeds' Crowds together, so one Crowd's luck of the draw cannot decide it.
    const venue = edgeVenue(0.5, { capacity: 100, arrivalWindow: 10, setLength: 12 });
    const attendees = [1, 2, 3, 4].flatMap((seed) => settledCrowd(venue, seed));
    const averageEagerness = (group: typeof attendees) =>
      group.reduce((sum, attendee) => sum + attendee.eagerness, 0) / group.length;

    const preferring = attendees.filter((attendee) => attendee.edgePreference);
    const notPreferring = attendees.filter((attendee) => !attendee.edgePreference);
    expect(Math.abs(averageEagerness(preferring) - averageEagerness(notPreferring))).toBeLessThan(0.1);
  });

  it("gives about 1 in 20 Attendees an Edge Preference at the club Venue's share", () => {
    expect(clubVenue.edgePreferenceShare).toBe(0.05);
    // Several seeds' Crowds together, so one Crowd's luck of the draw cannot decide it.
    const venue = edgeVenue(clubVenue.edgePreferenceShare, { capacity: 100, arrivalWindow: 10, setLength: 12 });
    const attendees = [1, 2, 3, 4, 5].flatMap((seed) => settledCrowd(venue, seed));
    const share = attendees.filter((attendee) => attendee.edgePreference).length / attendees.length;

    expect(share).toBeGreaterThan(0.025);
    expect(share).toBeLessThan(0.075);
  });

  /** How many columns lie between a cell and the nearer side wall of a Venue: 0 beside one. */
  function columnsFromSideWall(venue: VenueConfiguration, { column }: Cell): number {
    return Math.min(column, venue.floor.columns - 1 - column);
  }

  /** An Edge Preference Venue whose Front Zone takes in the four rows of Floor in front of its two-row Stage. */
  function frontZoneVenue(edgePreferenceShare: number, overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
    return edgeVenue(edgePreferenceShare, { frontZoneRows: 6, edgeBandColumns: 2, ...overrides });
  }

  /**
   * Whether an Attendee stands within a Venue's wall band and inside its Front Zone,
   * allowing for their body being jostled up to its radius past the edge of their Spot.
   */
  function standsInBandInFrontZone(venue: VenueConfiguration, { position }: { position: { x: number; y: number } }): boolean {
    const fromSideWall = Math.min(position.x, venue.floor.columns - position.x);
    return (
      fromSideWall < venue.edgeBandColumns + venue.attendeeRadius && position.y < venue.frontZoneRows + venue.attendeeRadius
    );
  }

  it("Settles Attendees with an Edge Preference within the band beside a side wall and inside the Front Zone", () => {
    const venue = frontZoneVenue(0.5, { capacity: 16 });
    const attendees = settledCrowd(venue);

    expect(attendees).toHaveLength(16);
    expect(attendees.every((attendee) => attendee.settled)).toBe(true);
    const preferring = attendees.filter((attendee) => attendee.edgePreference);
    const notPreferring = attendees.filter((attendee) => !attendee.edgePreference);
    expect(preferring.length).toBeGreaterThan(0);
    expect(notPreferring.length).toBeGreaterThan(0);
    for (const attendee of preferring) {
      expect(columnsFromSideWall(venue, attendee.spot!)).toBeLessThan(venue.edgeBandColumns);
      expect(attendee.spot!.row).toBeLessThan(venue.frontZoneRows);
      expect(standsInBandInFrontZone(venue, attendee)).toBe(true);
    }
    const fromSideWall = (attendee: (typeof attendees)[number]) => columnsFromSideWall(venue, cellAt(attendee.position));
    expect(notPreferring.filter((attendee) => fromSideWall(attendee) < 2).length).toBeLessThan(notPreferring.length / 2);
  });

  it("takes a Spot further back along the wall once the front of the band is packed, still inside the Front Zone", () => {
    // Everyone prefers the one column beside each wall and minds a packed Spot a lot,
    // arriving one by one, so the first take the front of the band and those after them
    // have to drop back along the wall.
    const venue = frontZoneVenue(1, {
      capacity: 6,
      arrivalWindow: 18,
      edgeBandColumns: 1,
      eagerness: eagerness({ patience: patience(5), crowdAversion: { least: 5, most: 5 } }),
    });
    const attendees = settledCrowd(venue);

    expect(attendees).toHaveLength(6);
    const frontOfBand = venue.stage.row + venue.stage.rows;
    expect(attendees[0]!.spot!.row).toBe(frontOfBand);
    expect(attendees[attendees.length - 1]!.spot!.row).toBeGreaterThan(frontOfBand);
    for (const attendee of attendees) {
      expect(attendee.settled).toBe(true);
      expect(columnsFromSideWall(venue, attendee.spot!)).toBe(0);
      expect(attendee.spot!.row).toBeLessThan(venue.frontZoneRows);
      expect(standsInBandInFrontZone(venue, attendee)).toBe(true);
    }
  });

  it("earns Attendees with an Edge Preference the full rate at their Spot beside the wall, even back along it", () => {
    // The same Venue as above: the first take the front of the band, those after them drop
    // back along the wall, all inside the Front Zone.
    const fullRate = 3;
    const venue = frontZoneVenue(1, {
      capacity: 6,
      arrivalWindow: 18,
      edgeBandColumns: 1,
      eagerness: eagerness({ patience: patience(5), crowdAversion: { least: 5, most: 5 } }),
      enjoyment: { fullRate, fadeRows: 4, furthestBehindFraction: 0.2, inCrushFraction: 1 },
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();
    stepTimes(gig, 450);
    const before = new Map(gig.snapshot().attendees.map(({ id, enjoyment }) => [id, enjoyment]));
    gig.step(0.1);
    const { attendees } = gig.snapshot();

    const frontOfBand = venue.stage.row + venue.stage.rows;
    expect(attendees.some((attendee) => attendee.spot!.row > frontOfBand)).toBe(true);
    for (const { id, settled, edgePreference, position, enjoyment } of attendees) {
      expect(settled && edgePreference).toBe(true);
      if (position.y < venue.frontZoneRows) expect((enjoyment - before.get(id)!) / 0.1).toBeCloseTo(fullRate);
    }
  });

  it("never lets an Attendee with an Edge Preference choose a Spot outside the wall band or behind the Front Zone", () => {
    // More Attendees who prefer an edge than the band has room for, who mind a packed Spot
    // so much that, left to it, they would rather stand in the open further back.
    const venue = frontZoneVenue(1, {
      capacity: 40,
      arrivalWindow: 12,
      setLength: 30,
      eagerness: eagerness({ patience: patience(3), crowdAversion: { least: 4, most: 4 } }),
    });
    const gig = createGig(venue, SEED);
    gig.openDoors();
    let spotsChosen = 0;

    runWhileRunning(gig, () => {
      for (const { spot } of gig.snapshot().attendees) {
        if (!spot) continue;
        spotsChosen++;
        expect(columnsFromSideWall(venue, spot)).toBeLessThan(venue.edgeBandColumns);
        expect(spot.row).toBeLessThan(venue.frontZoneRows);
      }
    });
    expect(spotsChosen).toBeGreaterThan(0);
  });

  it("gives the same Attendees an Edge Preference, and plays out the same way, every time for a seed", () => {
    const venue = edgeVenue(0.5, { capacity: 30, arrivalWindow: 9, setLength: 20 });
    const preferences = (seed: number) => settledCrowd(venue, seed).map((attendee) => attendee.edgePreference);

    expect(preferences(SEED)).toEqual(preferences(SEED));
    expect(preferences(SEED + 1)).not.toEqual(preferences(SEED));
    expectIdenticalGigs(createGig(venue, SEED), createGig(venue, SEED));
  });
});

/** A narrow, deep Venue that a pushing Crowd fills many rows deep in front of the Stage. */
function deepCrowdVenue(overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
  return smallVenue({
    floor: { columns: 6, rows: 16 },
    stage: { column: 0, row: 0, columns: 6, rows: 2 },
    entrance: { column: 3, row: 15, columns: 1 },
    capacity: 70,
    arrivalWindow: 7,
    ...overrides,
  });
}

/** The total Density of the rows from `first` to `last`, inclusive. */
function rowsTotal(density: readonly (readonly number[])[], first: number, last: number): number {
  let total = 0;
  for (let row = first; row <= last; row++) for (const cell of density[row] ?? []) total += cell;
  return total;
}

describe("pressure and Density", () => {
  it("shows Density for every cell of the Venue: none where nobody is squashed, some where the Crowd is packed in", () => {
    const venue = smallVenue({
      floor: { columns: 4, rows: 12 },
      stage: { column: 0, row: 0, columns: 4, rows: 2 },
      entrance: { column: 2, row: 11, columns: 1 },
      capacity: 30,
      arrivalWindow: 6,
    });
    const gig = createGig(venue, SEED);
    expect(gig.snapshot().density).toHaveLength(12);
    for (const row of gig.snapshot().density) expect(row).toEqual([0, 0, 0, 0]);
    gig.openDoors();

    stepTimes(gig, 200); // 20s: everyone has arrived and is pushing towards the Stage

    const { density } = gig.snapshot();
    expect(density).toHaveLength(12);
    for (const row of density) expect(row).toHaveLength(4);
    expect(density[0]).toEqual([0, 0, 0, 0]); // the Stage
    expect(Math.max(...density[2]!)).toBeGreaterThan(0); // the front of the Floor
    expect(density[11]).toEqual([0, 0, 0, 0]); // the back of the Floor, behind the Crowd
  });

  it("builds Density towards the front of a deep, unbroken Crowd", () => {
    const gig = createGig(deepCrowdVenue(), SEED);
    gig.openDoors();

    stepTimes(gig, 400); // 40s: everyone has arrived, a Crowd many rows deep, all still pushing

    const { density, attendees } = gig.snapshot();
    const rearRow = Math.max(...attendees.map((attendee) => Math.floor(attendee.position.y)));
    expect(rearRow).toBeGreaterThanOrEqual(6); // the Crowd really is deep
    // The rear row is ragged, so compare the front with the packed rows just ahead of it.
    expect(rowsTotal(density, 2, 3)).toBeGreaterThan(1.2 * rowsTotal(density, rearRow - 2, rearRow - 1));
  });

  it("lowers Density in front of a Barrier row placed across the Crowd, which absorbs the push from behind", () => {
    // A Crowd deep enough that plenty of it is still behind the Barriers once the front is full.
    const venue = deepCrowdVenue({ capacity: 100, budget: 200 });
    const open = createGig(venue, SEED);
    const withBarriers = createGig(venue, SEED);
    // Two staggered Barriers across the Crowd's middle with a gap at the right-hand side, so people still get through.
    expect(withBarriers.placeBarrier({ column: 1, row: 5 })).toEqual({ accepted: true });
    expect(withBarriers.placeBarrier({ column: 3, row: 6 })).toEqual({ accepted: true });
    for (const gig of [open, withBarriers]) {
      gig.openDoors();
      stepTimes(gig, 500); // 50s: everyone has arrived and is pushing
    }

    const frontWithBarriers = rowsTotal(withBarriers.snapshot().density, 2, 4);
    const frontOpen = rowsTotal(open.snapshot().density, 2, 4);
    expect(frontWithBarriers).toBeLessThan(0.8 * frontOpen);
  });

  it("builds no Density in a Crowd where everyone has Settled and nobody is pushing", () => {
    const gig = createGig(deepCrowdVenue({ capacity: 40, arrivalWindow: 16, eagerness: eagerness({ patience: patience(1) }) }), SEED);
    gig.openDoors();

    let everyoneSettled = false;
    let densityWhilePushing = 0;
    for (let i = 0; i < 550; i++) {
      gig.step(0.1);
      const { attendees, density } = gig.snapshot();
      const total = rowsTotal(density, 0, density.length - 1);
      const nowSettled = attendees.length === 40 && attendees.every((attendee) => attendee.settled);
      if (nowSettled) expect(total).toBe(0);
      else densityWhilePushing = Math.max(densityWhilePushing, total);
      everyoneSettled ||= nowSettled;
    }
    expect(densityWhilePushing).toBeGreaterThan(0); // the Crowd did build Density while it pushed
    expect(everyoneSettled).toBe(true);
  });
});

describe("Crush, Severity and Shutdown", () => {
  it("forms a Crush near the Stage with no Barriers, a high Capacity and a long Set, and ends the Gig in a Shutdown", () => {
    const venue = wideVenue();
    const gig = createGig(venue, SEED);
    gig.openDoors();

    runWhileRunning(gig, () => {});

    const snapshot = gig.snapshot();
    expect(snapshot.phase).toBe("Shutdown");
    expect(snapshot.setRemaining).toBeGreaterThan(0); // closed early
    expect(totalSeverity(snapshot.crushes)).toBeGreaterThanOrEqual(venue.maxSeverity);
    // Near the Stage: the Crushes still going on are within the front few rows of the
    // Floor, where the Crowd piles up.
    const crushCells = snapshot.crushes.flatMap((crush) => crush.cells);
    expect(crushCells.length).toBeGreaterThan(0);
    for (const cell of crushCells) expect(cell.row).toBeLessThan(venue.stage.rows + 3);
  });

  it("completes the Gig without a Shutdown when Barriers spread the Crowd along the Stage", () => {
    const venue = wideVenue();
    const gig = createGig(venue, SEED);
    // Two Barriers across the way up from the Entrance, and three nearer the Stage that
    // split what is left of the Crowd into four streams.
    for (const column of [5, 11]) expect(gig.placeBarrier({ column, row: 10 })).toEqual({ accepted: true });
    for (const column of [2, 8, 14]) expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: true });
    gig.openDoors();

    runWhileRunning(gig, () => {});

    const snapshot = gig.snapshot();
    expect(snapshot.phase).toBe("Complete");
    expect(snapshot.setRemaining).toBe(0);
    expect(totalSeverity(snapshot.crushes)).toBeLessThan(venue.maxSeverity);
  });

  it("grows each Crush's Severity by how far each of its cells is over the threshold, every second", () => {
    const venue = wideVenue({ maxSeverity: Infinity });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    let previous = new Map<number, number>();
    let comparedCrushes = 0;
    let sawFurtherOverGrowFaster = false;
    runWhileRunning(gig, () => {
      const { density, crushes } = gig.snapshot();
      const ids = new Set(crushes.map((crush) => crush.id));
      const merged = [...previous.keys()].some((id) => !ids.has(id));
      const growths: { excess: number; growth: number }[] = [];
      for (const { id, cells, severity } of crushes) {
        // A Crush that formed this step, even a piece split off another, starts from 0.
        const before = previous.get(id) ?? 0;
        const excess = cells.reduce((sum, { column, row }) => sum + density[row]![column]! - venue.densityThreshold, 0);
        if (merged && previous.has(id)) continue; // may have taken on another's Severity
        expect(severity - before).toBeCloseTo(excess * RUN_STEP, 9);
        if (cells.length > 0) growths.push({ excess, growth: severity - before });
        comparedCrushes++;
      }
      for (const [a, b] of pairs(growths)) {
        if (a.excess > b.excess) sawFurtherOverGrowFaster ||= a.growth > b.growth;
        if (b.excess > a.excess) sawFurtherOverGrowFaster ||= b.growth > a.growth;
      }
      previous = new Map(crushes.map((crush) => [crush.id, crush.severity]));
    });
    expect(comparedCrushes).toBeGreaterThan(50);
    expect(sawFurtherOverGrowFaster).toBe(true);
  });

  it("keeps the total Severity the same however Crushes split or merge", () => {
    const venue = wideVenue({ maxSeverity: Infinity });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    let previousTotal = 0;
    let previousIds = new Set<number>();
    let splitsOrMerges = 0;
    runWhileRunning(gig, () => {
      const { density, crushes } = gig.snapshot();
      const excess = crushes
        .flatMap((crush) => crush.cells)
        .reduce((sum, { column, row }) => sum + density[row]![column]! - venue.densityThreshold, 0);
      const total = totalSeverity(crushes);
      expect(gig.snapshot().totalSeverity).toBe(total);
      expect(total - previousTotal).toBeCloseTo(excess * RUN_STEP, 9);

      const ids = new Set(crushes.map((crush) => crush.id));
      const lost = [...previousIds].some((id) => !ids.has(id));
      const formedBeside = previousIds.size > 0 && [...ids].some((id) => !previousIds.has(id));
      if (lost || formedBeside) splitsOrMerges++;
      previousTotal = total;
      previousIds = ids;
    });
    expect(splitsOrMerges).toBeGreaterThan(0);
  });

  it("Shuts the Gig down when the total Severity of all Crushes reaches maxSeverity, even when no single Crush has", () => {
    // Play the Gig through once with no limit, to find a moment when several Crushes
    // together have more Severity than the worst of them.
    const unlimited = createGig(wideVenue({ maxSeverity: Infinity }), SEED);
    unlimited.openDoors();
    let limit: number | undefined;
    let previousTotal = 0;
    let steps = 0;
    let stepsToLimit = 0;
    runWhileRunning(unlimited, () => {
      steps++;
      const { crushes } = unlimited.snapshot();
      const total = totalSeverity(crushes);
      const worst = Math.max(0, ...crushes.map((crush) => crush.severity));
      if (limit === undefined && total > previousTotal && total > worst * 1.5) {
        limit = total;
        stepsToLimit = steps;
      }
      previousTotal = total;
    });
    expect(limit).toBeDefined();

    const venue = wideVenue({ maxSeverity: limit! });
    const gig = createGig(venue, SEED);
    gig.openDoors();
    steps = 0;
    runWhileRunning(gig, () => steps++);

    const { phase, crushes } = gig.snapshot();
    expect(phase).toBe("Shutdown");
    expect(steps).toBe(stepsToLimit);
    expect(totalSeverity(crushes)).toBeGreaterThanOrEqual(venue.maxSeverity);
    for (const crush of crushes) expect(crush.severity).toBeLessThan(venue.maxSeverity);
  });

  it("never lowers a Crush's Severity, and grows it while the Crush goes on", () => {
    const gig = createGig(wideVenue({ maxSeverity: 1000 }), SEED); // no Shutdown, so Crushes can keep going
    gig.openDoors();

    let previous = new Map<number, number>();
    let worstSoFar = 0;
    runWhileRunning(gig, () => {
      const { crushes } = gig.snapshot();
      const worst = Math.max(0, ...crushes.map((crush) => crush.severity));
      expect(worst).toBeGreaterThanOrEqual(worstSoFar);
      worstSoFar = worst;
      for (const { id, severity, cells } of crushes) {
        const before = previous.get(id);
        if (before === undefined) continue;
        if (cells.length > 0) expect(severity).toBeGreaterThan(before);
        else expect(severity).toBe(before);
      }
      previous = new Map(crushes.map((crush) => [crush.id, crush.severity]));
    });
    expect(worstSoFar).toBeGreaterThan(5); // a Crush kept its identity across 50 or more steps
  });

  it("reports each separate area over the Density threshold as its own Crush", () => {
    const venue = wideVenue({ maxSeverity: 1000 });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    let mostAtOnce = 0;
    runWhileRunning(gig, () => {
      const { density, crushes } = gig.snapshot();
      const current = crushes.filter((crush) => crush.cells.length > 0);
      mostAtOnce = Math.max(mostAtOnce, current.length);

      // Every cell over the threshold is in exactly one current Crush, and no other cell is.
      const overThreshold = density.flatMap((cells, row) =>
        cells.flatMap((value, column) => (value > venue.densityThreshold ? [`${column},${row}`] : [])),
      );
      const crushCells = current.flatMap((crush) => crush.cells.map(({ column, row }) => `${column},${row}`));
      expect([...crushCells].sort()).toEqual([...overThreshold].sort());

      // Each Crush is one connected area, and no two Crushes touch.
      for (const crush of current) expect(isConnected(crush.cells)).toBe(true);
      for (const [a, b] of pairs(current)) {
        expect(a.cells.some((cell) => b.cells.some((other) => sharesSide(cell, other)))).toBe(false);
      }
    });
    expect(mostAtOnce).toBeGreaterThanOrEqual(2);
  });

  it("stops the simulation once the Gig has been Shut down", () => {
    const gig = createGig(wideVenue(), SEED);
    gig.openDoors();
    runWhileRunning(gig, () => {});
    const atShutdown = gig.snapshot();
    expect(atShutdown.phase).toBe("Shutdown");

    stepTimes(gig, 50);

    expect(gig.snapshot()).toEqual(atShutdown);
  });
});

describe("Enjoyment and Score", () => {
  it("earns an Attendee less Enjoyment while behind the Front Zone, and the full rate once in it", () => {
    const gig = createGig(
      smallVenue({
        capacity: 1,
        enjoyment: { fullRate: 10, fadeRows: 4, furthestBehindFraction: 0.2, inCrushFraction: 0.5 },
      }),
      SEED,
    );
    gig.openDoors();

    // A lone Attendee comes in at the back row and walks up to a Spot in the front row,
    // where they stay.
    let earnedBefore = 0;
    const rates: number[] = [];
    for (let i = 0; i < 80; i++) {
      gig.step(0.1);
      const [attendee] = gig.snapshot().attendees;
      if (!attendee) continue;
      const rate = (attendee.enjoyment - earnedBefore) / 0.1;
      earnedBefore = attendee.enjoyment;
      rates.push(rate);
      expect(rate).toBeLessThanOrEqual(10 + 1e-9);
    }
    const [attendee] = gig.snapshot().attendees;
    expect(attendee!.settled).toBe(true);
    expect(rates[0]).toBeLessThan(10); // at the back, behind the Front Zone
    expect(rates.at(-1)).toBeCloseTo(10); // at their Spot
  });

  it("earns the full rate anywhere in the Front Zone, less a few rows behind it and least far behind", () => {
    const enjoyment = { fullRate: 10, fadeRows: 4, furthestBehindFraction: 0.2, inCrushFraction: 1 };
    const furthestBehindRate = enjoyment.fullRate * enjoyment.furthestBehindFraction;
    // The Stage takes rows 0 and 1, so row 2 is the front row of the Floor, and the Front
    // Zone runs back to row 5. Everyone wants the front, but it fills up, so
    // those who come later Settle where they are blocked, through the Front Zone and
    // behind it.
    const frontZoneRows = 6;
    const gig = createGig(
      smallVenue({
        floor: { columns: 10, rows: 20 },
        entrance: { column: 5, row: 19, columns: 1 },
        capacity: 180,
        arrivalWindow: 36,
        setLength: 120,
        eagerness: eagerness({ patience: patience(1) }),
        frontZoneRows,
        enjoyment,
      }),
      SEED,
    );
    gig.openDoors();
    stepTimes(gig, 800);
    const before = new Map(gig.snapshot().attendees.map(({ id, enjoyment }) => [id, enjoyment]));
    gig.step(0.1);
    const { attendees } = gig.snapshot();
    const rateOf = ({ id, enjoyment }: (typeof attendees)[number]) => (enjoyment - before.get(id)!) / 0.1;

    const settled = attendees.filter(({ settled }) => settled);
    const inFrontRow = settled.filter(({ position }) => position.y < 3);
    const deeperInFrontZone = settled.filter(({ position }) => position.y > 3.5 && position.y < frontZoneRows);
    const fewRowsBehind = settled.filter(({ position }) => position.y > frontZoneRows + 1 && position.y < frontZoneRows + 3);
    const farBehind = settled.filter(({ position }) => position.y > frontZoneRows + enjoyment.fadeRows);
    for (const group of [inFrontRow, deeperInFrontZone, fewRowsBehind, farBehind]) expect(group.length).toBeGreaterThan(0);

    for (const attendee of [...inFrontRow, ...deeperInFrontZone]) expect(rateOf(attendee)).toBeCloseTo(enjoyment.fullRate);
    for (const attendee of fewRowsBehind) {
      expect(rateOf(attendee)).toBeLessThan(enjoyment.fullRate);
      expect(rateOf(attendee)).toBeGreaterThan(furthestBehindRate + 1e-6);
    }
    for (const attendee of farBehind) expect(rateOf(attendee)).toBeCloseTo(furthestBehindRate);
  });

  it("earns an Attendee in a Crush less Enjoyment than one at the same spot outside a Crush", () => {
    // With the same Enjoyment everywhere on the Floor, only being in a Crush makes a difference.
    const venue = wideVenue({ maxSeverity: 1000, enjoyment: { fullRate: 2, fadeRows: 10, furthestBehindFraction: 1, inCrushFraction: 0.25 } });
    const gig = createGig(venue, SEED);
    gig.openDoors();

    let before = new Map<number, number>();
    let seenInCrush = 0;
    let seenOutside = 0;
    runWhileRunning(gig, () => {
      const { attendees, crushes } = gig.snapshot();
      const crushCells = new Set(crushes.flatMap((crush) => crush.cells.map(({ column, row }) => `${column},${row}`)));
      for (const { id, position, enjoyment } of attendees) {
        const earned = before.get(id);
        if (earned === undefined) continue;
        const inCrush = crushCells.has(`${Math.floor(position.x)},${Math.floor(position.y)}`);
        expect((enjoyment - earned) / 0.1).toBeCloseTo(inCrush ? 0.5 : 2);
        if (inCrush) seenInCrush++;
        else seenOutside++;
      }
      before = new Map(attendees.map(({ id, enjoyment }) => [id, enjoyment]));
    });
    expect(seenInCrush).toBeGreaterThan(0);
    expect(seenOutside).toBeGreaterThan(0);
  });

  it("totals the Enjoyment of the whole Crowd", () => {
    const gig = createGig(wideVenue({ maxSeverity: 1000 }), SEED);
    gig.openDoors();
    stepTimes(gig, 200);

    const { attendees, enjoyment } = gig.snapshot();
    expect(enjoyment).toBeGreaterThan(0);
    expect(enjoyment).toBeCloseTo(attendees.reduce((sum, attendee) => sum + attendee.enjoyment, 0));
  });

  it("scores a completed Gig as the total Enjoyment minus a penalty for each Crush's final Severity", () => {
    const venue = wideVenue({ maxSeverity: 1000, setLength: 40, penaltyPerSeverity: 3 });
    const gig = createGig(venue, SEED);
    gig.openDoors();
    expect(gig.snapshot().score).toBeNull();

    runWhileRunning(gig, () => {
      const { phase, score } = gig.snapshot();
      if (phase === "Running") expect(score).toBeNull(); // no Score until the Set ends
    });

    const { phase, enjoyment, crushes, score } = gig.snapshot();
    expect(phase).toBe("Complete");
    expect(crushes.length).toBeGreaterThan(0);
    expect(score?.enjoyment).toBe(enjoyment);
    expect(score?.crushPenalties).toEqual(
      crushes.map(({ id, severity }) => ({ crushId: id, severity, penalty: severity * 3 })),
    );
    const totalPenalty = crushes.reduce((sum, { severity }) => sum + severity * 3, 0);
    expect(score?.severityPenalty).toBeCloseTo(totalPenalty);
    expect(score?.total).toBeCloseTo(enjoyment - totalPenalty);
  });

  it("gives a Gig that ends in a Shutdown no Score", () => {
    const gig = createGig(wideVenue(), SEED);
    gig.openDoors();
    runWhileRunning(gig, () => {});

    expect(gig.snapshot().phase).toBe("Shutdown");
    expect(gig.snapshot().score).toBeNull();
  });
});

describe("determinism", () => {
  it("produces identical snapshots for two runs of the same Venue and Barrier layout", () => {
    const venue = smallVenue({
      entrance: { column: 2, row: 11, columns: 6 },
      capacity: 40,
      arrivalWindow: 8,
      setLength: 30,
      budget: 200,
    });
    const first = createGig(venue, SEED);
    const second = createGig(venue, SEED);
    for (const gig of [first, second]) {
      for (const column of [2, 7]) expect(gig.placeBarrier({ column, row: 6 })).toEqual({ accepted: true });
    }
    first.openDoors();
    second.openDoors();

    for (let i = 0; i < 900; i++) {
      first.step(1 / 60);
      second.step(1 / 60);
      expect(second.snapshot()).toEqual(first.snapshot());
    }
    expect(first.snapshot().attendees.length).toBeGreaterThan(1);
    expect(first.snapshot().attendees.some((attendee) => attendee.compression > 0)).toBe(true);
  });
});

describe("performance", () => {
  /** The browser steps the Gig 60 times for every second of the Set. */
  const STEP = 1 / 60;
  /**
   * The most a whole Set may take to simulate, as a share of the Set's own length: a small
   * part of the time each frame has, leaving the rest for drawing it, with room to spare
   * on a slower or busier machine than the one this was measured on.
   */
  const SHARE_OF_REAL_TIME = 0.15;

  it("simulates a whole Set on the club Venue with 500 Attendees in a small share of the Set's length", () => {
    const venue: VenueConfiguration = {
      ...clubVenue,
      // Never Shut down, so the whole Set is played however packed the Crowd gets.
      maxSeverity: Infinity,
    };
    const gig = createGig(venue, SEED);
    for (const column of [6, 12, 18]) gig.placeBarrier({ column, row: 8 });
    gig.openDoors();

    const started = performance.now();
    while (gig.snapshot().phase === "Running") gig.step(STEP);
    const seconds = (performance.now() - started) / 1000;

    expect(gig.snapshot().phase).toBe("Complete");
    expect(gig.snapshot().attendees).toHaveLength(500);
    expect(seconds).toBeLessThan(venue.setLength * SHARE_OF_REAL_TIME);
  }, 120_000);

  it("plays a 500-Attendee Set on the club Venue out identically after a Retry", () => {
    const venue: VenueConfiguration = { ...clubVenue, maxSeverity: Infinity };
    const gig = createGig(venue, SEED);
    for (const column of [6, 12, 18]) gig.placeBarrier({ column, row: 8 });
    /** Plays the Set through, keeping a snapshot every second of it. */
    const play = () => {
      gig.openDoors();
      const snapshots = [];
      for (let step = 1; gig.snapshot().phase === "Running"; step++) {
        gig.step(STEP);
        if (step % 60 === 0) snapshots.push(gig.snapshot());
      }
      snapshots.push(gig.snapshot());
      return snapshots;
    };

    const first = play();
    gig.retry();

    expect(play()).toEqual(first);
  }, 120_000);
});

/**
 * A wide Venue with the Entrance in the middle at the back. With no Barriers a large,
 * eager Crowd walks straight up from the Entrance and piles up deep in the middle of the
 * Stage front, hard enough to cause a Crush that ends in a Shutdown.
 */
function wideVenue(overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
  return smallVenue({
    floor: { columns: 16, rows: 16 },
    stage: { column: 0, row: 0, columns: 16, rows: 2 },
    entrance: { column: 8, row: 15, columns: 1 },
    capacity: 150,
    arrivalWindow: 15,
    setLength: 90,
    budget: 1200,
    // Minding a packed Spot just enough to spread along the Stage.
    eagerness: eagerness({ patience: patience(12), crowdAversion: { least: 0.05, most: 0.05 } }),
    // Low enough that the open Floor's Crowd, pushing towards Spots along the Stage, still
    // ends up in a Crush there, even though Attendees step round anyone not moving and
    // Settle once boxed in, which spreads the Crowd and eases the push.
    densityThreshold: 1.6,
    // Total Severity: an empty layout reaches about 15 over the Set, the spread-out layout
    // about 3.5.
    maxSeverity: 6,
    ...overrides,
  });
}

/** The Severity of every Crush, added up. */
function totalSeverity(crushes: readonly { readonly severity: number }[]): number {
  return crushes.reduce((sum, { severity }) => sum + severity, 0);
}

/** How long each step of `runWhileRunning` is, in seconds. */
const RUN_STEP = 0.1;

/** Steps the Gig `RUN_STEP` at a time while it is Running, calling `afterStep` after each step. */
function runWhileRunning(gig: Gig, afterStep: () => void): void {
  while (gig.snapshot().phase === "Running") {
    gig.step(RUN_STEP);
    afterStep();
  }
}

/** Whether two cells sit side by side (not diagonally). */
function sharesSide(a: Cell, b: Cell): boolean {
  return Math.abs(a.column - b.column) + Math.abs(a.row - b.row) === 1;
}

/** Whether every cell can be reached from the first by stepping between cells that share a side. */
function isConnected(cells: readonly Cell[]): boolean {
  const reached = new Set<Cell>(cells.slice(0, 1));
  for (let grew = true; grew; ) {
    grew = false;
    for (const cell of cells) {
      if (!reached.has(cell) && [...reached].some((other) => sharesSide(cell, other))) {
        reached.add(cell);
        grew = true;
      }
    }
  }
  return reached.size === cells.length;
}

describe("Security", () => {
  /** A small Venue whose doors have just opened, with room in the budget for Security. */
  function running(overrides: Partial<VenueConfiguration> = {}): Gig {
    const gig = createGig(smallVenue({ budget: 700, ...overrides }), SEED);
    gig.openDoors();
    return gig;
  }

  it("is deployed only while the Set is running, not in the Planning Phase or after the Gig ends", () => {
    const gig = createGig(wideVenue(), SEED);
    expect(gig.canDeploySecurity({ column: 4, row: 6 })).toEqual({ accepted: false, reason: "not-running" });
    expect(gig.deploySecurity({ column: 4, row: 6 })).toEqual({ accepted: false, reason: "not-running" });

    gig.openDoors();
    runWhileRunning(gig, () => {});

    expect(gig.deploySecurity({ column: 4, row: 6 })).toEqual({ accepted: false, reason: "not-running" });
  });

  it("deploys Security to one Floor cell for their price, and they reach it after the arrival delay", () => {
    const gig = running({ security: { radius: 1, pushShare: 0.3, settleBlocked: false, arrivalDelay: 2 } });
    gig.step(1);

    expect(gig.deploySecurity({ column: 4, row: 6 })).toEqual({ accepted: true });
    expect(gig.snapshot().security).toEqual([{ cell: { column: 4, row: 6 }, arrivesIn: 2 }]);
    expect(gig.snapshot().budgetRemaining).toBe(400);

    gig.step(1.5);
    expect(gig.snapshot().security[0]?.arrivesIn).toBeCloseTo(0.5);
    gig.step(1);
    expect(gig.snapshot().security[0]?.arrivesIn).toBe(0);
  });

  it("refuses Security the money left won't cover", () => {
    const gig = createGig(smallVenue({ budget: 350 }), SEED);
    gig.placeBarrier({ column: 4, row: 6 });
    gig.openDoors();

    expect(gig.canDeploySecurity({ column: 4, row: 8 })).toEqual({ accepted: false, reason: "over-budget" });
    expect(gig.deploySecurity({ column: 4, row: 8 })).toEqual({ accepted: false, reason: "over-budget" });
  });

  it("keeps Security off Barriers, other Security and the Entrance", () => {
    const gig = createGig(smallVenue({ budget: 2000 }), SEED);
    gig.placeBarrier({ column: 4, row: 6 });
    gig.openDoors();
    gig.deploySecurity({ column: 4, row: 8 });

    for (const column of [3, 4, 5]) {
      expect(gig.deploySecurity({ column, row: 6 })).toEqual({ accepted: false, reason: "cell-occupied" });
    }
    expect(gig.deploySecurity({ column: 4, row: 8 })).toEqual({ accepted: false, reason: "cell-occupied" });
    expect(gig.deploySecurity({ column: 5, row: 11 })).toEqual({ accepted: false, reason: "cell-occupied" });
  });

  it("refuses Security off the Floor", () => {
    const gig = running({ budget: 2000 });

    for (const cell of [{ column: -1, row: 6 }, { column: 10, row: 6 }, { column: 4, row: 1 }, { column: 4, row: 12 }, { column: 2.5, row: 6 }]) {
      expect(gig.deploySecurity(cell)).toEqual({ accepted: false, reason: "out-of-bounds" });
    }
  });

  it("belongs to one Set: a Retry keeps the Barriers but sends Security home and refunds them", () => {
    const gig = createGig(wideVenue({ budget: 1200 }), SEED);
    gig.placeBarrier({ column: 3, row: 10 });
    gig.openDoors();
    gig.deploySecurity({ column: 8, row: 6 });
    expect(gig.snapshot().budgetRemaining).toBe(800);
    runWhileRunning(gig, () => {});

    gig.retry();

    expect(gig.snapshot().security).toEqual([]);
    expect(gig.snapshot().barriers).toHaveLength(1);
    expect(gig.snapshot().budgetRemaining).toBe(1100);
  });

  it("never blocks the way: the Crowd walks through a Security's cell", () => {
    // Straight up from the one-cell Entrance at column 5.
    const gig = running({ capacity: 10, security: { radius: 1, pushShare: 0.3, settleBlocked: false } });
    gig.deploySecurity({ column: 5, row: 8 });

    let passedThrough = false;
    for (let i = 0; i < 100; i++) {
      gig.step(0.1);
      for (const { position } of gig.snapshot().attendees) {
        if (Math.floor(position.x) === 5 && Math.floor(position.y) === 8) passedThrough = true;
      }
    }
    expect(passedThrough).toBe(true);
  });

  /** Total Severity over a whole Set on the wide Venue, with Security sent to the front as the doors open. */
  function severityWithSecurity(security: VenueConfiguration["security"], posts: readonly Cell[]): number {
    const gig = createGig(wideVenue({ maxSeverity: 1e9, budget: 1e9, ...(security ? { security } : {}) }), SEED);
    gig.openDoors();
    for (const post of posts) expect(gig.deploySecurity(post)).toEqual({ accepted: true });
    runWhileRunning(gig, () => {});
    return gig.snapshot().totalSeverity;
  }

  const FRONT_POSTS = [{ column: 3, row: 3 }, { column: 8, row: 3 }, { column: 13, row: 3 }];

  it("calms the Crowd near them, so it pushes less and Crushes stay milder", () => {
    const calm = { radius: 3, pushShare: 0.33, settleBlocked: true };
    const without = severityWithSecurity(calm, []);
    const withSecurity = severityWithSecurity(calm, FRONT_POSTS);

    expect(without).toBeGreaterThan(6);
    expect(withSecurity).toBeLessThan(without / 2);
  });

  it("calms the Crowd even only by having them push less, without Settling anyone", () => {
    const pushLess = { radius: 3, pushShare: 0.33, settleBlocked: false };
    expect(severityWithSecurity(pushLess, FRONT_POSTS)).toBeLessThan(severityWithSecurity(pushLess, []));
  });

  it("calms nobody until they reach their cell", () => {
    const neverArrive = { radius: 3, pushShare: 0.33, settleBlocked: true, arrivalDelay: 1000 };
    expect(severityWithSecurity(neverArrive, FRONT_POSTS)).toBe(severityWithSecurity(neverArrive, []));
  });

  it("changes nothing where the Venue gives Security nothing to do", () => {
    expect(severityWithSecurity(undefined, FRONT_POSTS)).toBe(severityWithSecurity(undefined, []));
  });
});

describe("retry and reset", () => {
  /** A Gig with two Barriers placed that has been played through to a Shutdown. */
  function playedToShutdown(): Gig {
    const gig = createGig(wideVenue(), SEED);
    gig.placeBarrier({ column: 2, row: 12 });
    gig.placeBarrier({ column: 13, row: 12 });
    gig.openDoors();
    runWhileRunning(gig, () => {});
    expect(gig.snapshot().phase).toBe("Shutdown");
    return gig;
  }

  it("retry returns to the Planning Phase with the same Barriers and the same money left, and nothing else left over", () => {
    const gig = playedToShutdown();

    gig.retry();

    const snapshot = gig.snapshot();
    expect(snapshot.phase).toBe("Planning");
    expect(snapshot.barriers).toEqual([{ cells: row(12, 1, 2, 3), size: "large" }, { cells: row(12, 12, 13, 14), size: "large" }]);
    expect(snapshot.budgetRemaining).toBe(1000);
    expect(snapshot.attendees).toEqual([]);
    expect(snapshot.crushes).toEqual([]);
    expect(snapshot.enjoyment).toBe(0);
    expect(snapshot.setElapsed).toBe(0);
    expect(snapshot.score).toBeNull();
  });

  it("reset returns to the Planning Phase with no Barriers and the full budget, and nothing else left over", () => {
    const gig = playedToShutdown();

    gig.reset();

    const snapshot = gig.snapshot();
    expect(snapshot.phase).toBe("Planning");
    expect(snapshot.barriers).toEqual([]);
    expect(snapshot.budgetRemaining).toBe(1200);
    expect(snapshot.attendees).toEqual([]);
    expect(snapshot.crushes).toEqual([]);
    expect(snapshot.enjoyment).toBe(0);
    expect(snapshot.setElapsed).toBe(0);
  });

  it("lets the player plan again after a retry or reset", () => {
    const gig = playedToShutdown();
    gig.retry();

    expect(gig.removeBarrier({ column: 2, row: 12 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 5, row: 9 })).toEqual({ accepted: true });

    const other = playedToShutdown();
    other.reset();
    expect(other.placeBarrier({ column: 5, row: 9 })).toEqual({ accepted: true });
  });

  it("can be used after a Complete Gig too", () => {
    const venue = smallVenue({ setLength: 2 });
    const gig = createGig(venue, SEED);
    gig.placeBarrier({ column: 4, row: 6 });
    gig.openDoors();
    runWhileRunning(gig, () => {});
    expect(gig.snapshot().phase).toBe("Complete");

    gig.retry();

    expect(gig.snapshot().phase).toBe("Planning");
    expect(gig.snapshot().barriers).toEqual([{ cells: row(6, 3, 4, 5), size: "large" }]);
  });

  it("does nothing until the Gig has ended", () => {
    const gig = createGig(smallVenue(), SEED);
    gig.placeBarrier({ column: 4, row: 6 });
    gig.reset();
    expect(gig.snapshot().barriers).toEqual([{ cells: row(6, 3, 4, 5), size: "large" }]);

    gig.openDoors();
    stepTimes(gig, 10);
    const running = gig.snapshot();
    gig.retry();
    gig.reset();
    expect(gig.snapshot()).toEqual(running);
  });

  it("plays the next Gig out identically to a fresh Gig with the same layout, after a retry", () => {
    const venue = wideVenue();
    const layout = [{ column: 2, row: 12 }, { column: 13, row: 12 }];
    const retried = playedToShutdown();
    retried.retry();
    const fresh = createGig(venue, SEED);
    for (const cell of layout) fresh.placeBarrier(cell);

    expectIdenticalGigs(retried, fresh);
  });

  it("brings the same Crowd in through a wide Entrance in the same way after a retry or reset", () => {
    const venue = smallVenue({ entrance: { column: 1, row: 11, columns: 8 }, capacity: 20, arrivalWindow: 4, setLength: 5 });
    const played = () => {
      const gig = createGig(venue, SEED);
      gig.openDoors();
      runWhileRunning(gig, () => {});
      return gig;
    };
    const retried = played();
    retried.retry();
    expectIdenticalGigs(retried, createGig(venue, SEED));

    const resetGig = played();
    resetGig.reset();
    expectIdenticalGigs(resetGig, createGig(venue, SEED));
  });

  it("plays the next Gig out identically to a fresh Gig with the same layout, after a reset", () => {
    const venue = wideVenue();
    const layout = [{ column: 4, row: 9 }];
    const resetGig = playedToShutdown();
    resetGig.reset();
    const fresh = createGig(venue, SEED);
    for (const gig of [resetGig, fresh]) {
      for (const cell of layout) gig.placeBarrier(cell);
    }

    expectIdenticalGigs(resetGig, fresh);
  });
});

/** Opens both Gigs' doors and steps them together to the end, checking every snapshot matches. */
function expectIdenticalGigs(first: Gig, second: Gig): void {
  expect(first.snapshot()).toEqual(second.snapshot());
  first.openDoors();
  second.openDoors();
  while (first.snapshot().phase === "Running") {
    first.step(0.1);
    second.step(0.1);
    expect(first.snapshot()).toEqual(second.snapshot());
  }
  expect(first.snapshot().attendees.length).toBeGreaterThan(1);
}

describe("the club Venue", () => {
  it("has a Front Zone of the front 30% of its rows", () => {
    expect(clubVenue.frontZoneRows).toBe(0.3 * clubVenue.floor.rows);
  });

  it("lets blocked Attendees Settle against a front up to 2 rows ahead", () => {
    expect(clubVenue.frontReachRows).toBe(2);
  });
});

describe("the area beside the Stage", () => {
  /** The club Venue's area beside the Stage: rows 0–2, columns 0–3 and 20–23. */
  const besideClubStage = (cell: Cell) => cell.row < 3 && (cell.column < 4 || cell.column >= 20);

  it("is off-limits on the club Venue: no Attendee ever stands there or chooses a Spot there, over several seeds", () => {
    for (const seed of [1, 2, 3]) {
      const gig = createGig({ ...clubVenue, maxSeverity: 1e9 }, seed);
      gig.openDoors();
      // 30s at 1/30 s: through the rush of arrivals, when the Crowd packs in hardest.
      for (let step = 1; step <= 900; step++) {
        gig.step(1 / 30);
        if (step % 30 !== 0) continue;
        for (const attendee of gig.snapshot().attendees) {
          const { x, y } = attendee.position;
          expect(besideClubStage({ column: Math.floor(x), row: Math.floor(y) })).toBe(false);
          // Not even partly in it: kept a radius clear of it, as of the Stage.
          for (const area of [
            { column: 0, row: 0, columns: 4, rows: 3 },
            { column: 20, row: 0, columns: 4, rows: 3 },
          ]) {
            expect(distanceToRegion(attendee.position, area)).toBeGreaterThanOrEqual(clubVenue.attendeeRadius - 1e-9);
          }
          if (attendee.spot) expect(besideClubStage(attendee.spot)).toBe(false);
        }
      }
      expect(gig.snapshot().attendees.length).toBeGreaterThan(300);
    }
  });

  it("refuses a Barrier that would cover any cell beside the Stage", () => {
    const gig = createGig(clubVenue, SEED);

    for (const cell of [
      { column: 2, row: 2 },
      { column: 21, row: 2 },
      { column: 1, row: 0 },
      { column: 22, row: 1 },
    ]) {
      expect(gig.canPlaceBarrier(cell)).toEqual({ accepted: false, reason: "out-of-bounds" });
    }
    expect(gig.placeBarrier({ column: 2, row: 3 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 21, row: 3 })).toEqual({ accepted: true });
  });

  it("is not a way to the front: Barriers covering the whole row in front of the Stage cut the Entrance off", () => {
    // The Stage covers columns 2–7 of rows 0–1, with the area beside it at columns 0–1 and 8–9.
    const gig = createGig(
      smallVenue({ stage: { column: 2, row: 0, columns: 6, rows: 2 }, budget: 300 }), SEED
    );

    expect(gig.placeBarrier({ column: 3, row: 2 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 6, row: 2 })).toEqual({ accepted: false, reason: "seals-entrance" });
  });

  it("routes Attendees round Barriers without cutting through the area beside the Stage", () => {
    // The Stage covers columns 3–6 of rows 0–1. A Barrier in front of each side of it leaves
    // a way to the front only through the middle, and beside the Stage is no short cut.
    const venue = smallVenue({
      stage: { column: 3, row: 0, columns: 4, rows: 2 },
      entrance: { column: 1, row: 11, columns: 1 },
      capacity: 6,
      arrivalWindow: 3,
      budget: 300,
      eagerness: eagerness({ crowdAversion: { least: 0.5, most: 0.5 } }),
    });
    const gig = createGig(venue, SEED);
    expect(gig.placeBarrier({ column: 2, row: 3 })).toEqual({ accepted: true });
    expect(gig.placeBarrier({ column: 7, row: 3 })).toEqual({ accepted: true });
    gig.openDoors();

    for (let i = 0; i < 300; i++) {
      gig.step(0.1);
      for (const attendee of gig.snapshot().attendees) expect(attendee.position.y).toBeGreaterThanOrEqual(2 + 0.4 - 1e-9);
    }
    const { attendees } = gig.snapshot();
    expect(attendees).toHaveLength(6);
    for (const attendee of attendees) expect(attendee.spot!.row).toBeGreaterThanOrEqual(2);
  });

  /** The Spot the club Venue's only Attendee, who has an Edge Preference, first chooses. */
  function firstEdgeSpot(seed: number, overrides: Partial<VenueConfiguration> = {}): Cell | null | undefined {
    const gig = createGig({ ...clubVenue, capacity: 1, edgePreferenceShare: 1, ...overrides }, seed);
    gig.openDoors();
    gig.step(1 / 30);
    const [attendee] = gig.snapshot().attendees;
    expect(attendee?.edgePreference).toBe(true);
    return attendee?.spot;
  }

  it("gives an Edge Preference Attendee their best Spot by a side wall in the row in front of the Stage", () => {
    for (const seed of [1, 2, 3, 4]) {
      // The club Venue's own band, two columns in from each side wall.
      expect([{ column: 1, row: 3 }, { column: 22, row: 3 }]).toContainEqual(firstEdgeSpot(seed));
    }
  });

  it("never gives an Edge Preference Attendee a Spot beside the Stage, even with a band reaching up to it", () => {
    for (const seed of [1, 2, 3, 4]) {
      // A wall band four columns wide reaches right up to the sides of the Stage, where the
      // nearest cells to it would be beside the Stage if they were Floor.
      // The cell in front of the Stage's corner, in the row in front of it, on either side.
      expect([{ column: 3, row: 3 }, { column: 20, row: 3 }]).toContainEqual(firstEdgeSpot(seed, { edgeBandColumns: 4 }));
    }
  });
});
