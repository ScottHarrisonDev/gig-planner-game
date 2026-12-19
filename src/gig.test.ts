import { describe, expect, it } from "vitest";
import { createGig, type VenueConfiguration } from "./gig";

/** A small Venue: a 10×12 Floor with the Stage across the top two rows and the Entrance at the bottom middle. */
function smallVenue(overrides: Partial<VenueConfiguration> = {}): VenueConfiguration {
  return {
    floor: { columns: 10, rows: 12 },
    stage: { column: 0, row: 0, columns: 10, rows: 2 },
    entrance: { column: 5, row: 11 },
    capacity: 5,
    arrivalInterval: 1,
    setLength: 60,
    attendeeSpeed: 2,
    attendeeRadius: 0.4,
    ...overrides,
  };
}

describe("Gig phases", () => {
  it("starts in the Planning Phase and runs once the doors open", () => {
    const gig = createGig(smallVenue());
    expect(gig.snapshot().phase).toBe("Planning");

    gig.openDoors();

    expect(gig.snapshot().phase).toBe("Running");
  });
});

/** Steps the Gig `count` times with a fixed timestep. */
function stepTimes(gig: { step(dt: number): void }, count: number, dt = 0.1): void {
  for (let i = 0; i < count; i++) gig.step(dt);
}

describe("the Set", () => {
  it("counts down while the Gig runs and completes the Gig when it ends", () => {
    const gig = createGig(smallVenue({ setLength: 2 }));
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
    const gig = createGig(smallVenue({ setLength: 2 }));

    stepTimes(gig, 30);

    expect(gig.snapshot().phase).toBe("Planning");
    expect(gig.snapshot().setElapsed).toBe(0);
    expect(gig.snapshot().setRemaining).toBe(2);
  });

  it("stops the clock once the Gig is Complete", () => {
    const gig = createGig(smallVenue({ setLength: 2 }));
    gig.openDoors();

    stepTimes(gig, 50);

    expect(gig.snapshot().phase).toBe("Complete");
    expect(gig.snapshot().setElapsed).toBe(2);
  });
});

describe("arrivals", () => {
  it("lets nobody in before the doors open", () => {
    const gig = createGig(smallVenue());

    stepTimes(gig, 30);

    expect(gig.snapshot().attendees).toHaveLength(0);
  });

  it("admits the first Attendee as the doors open, then one per arrival interval", () => {
    const gig = createGig(smallVenue({ capacity: 10, arrivalInterval: 1 }));

    gig.openDoors();
    expect(gig.snapshot().attendees).toHaveLength(1);

    stepTimes(gig, 5); // 0.5s
    expect(gig.snapshot().attendees).toHaveLength(1);

    stepTimes(gig, 5); // 1.0s
    expect(gig.snapshot().attendees).toHaveLength(2);

    stepTimes(gig, 25); // 3.5s
    expect(gig.snapshot().attendees).toHaveLength(4);
  });

  it("stops admitting Attendees once Capacity has arrived", () => {
    const gig = createGig(smallVenue({ capacity: 3, arrivalInterval: 1 }));
    gig.openDoors();

    stepTimes(gig, 100); // 10s

    expect(gig.snapshot().attendees).toHaveLength(3);
  });

  it("brings each Attendee in at the Entrance", () => {
    const gig = createGig(smallVenue({ entrance: { column: 5, row: 11 } }));

    gig.openDoors();

    const [attendee] = gig.snapshot().attendees;
    expect(attendee?.position).toEqual({ x: 5.5, y: 11.5 });
  });
});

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
    const gig = createGig(smallVenue({ capacity: 1, attendeeSpeed: 2 }));
    gig.openDoors();

    stepTimes(gig, 10); // 1s

    const [attendee] = gig.snapshot().attendees;
    expect(attendee?.position.x).toBeCloseTo(5.5);
    expect(attendee?.position.y).toBeCloseTo(9.5);
  });

  it("stops an Attendee at the Stage edge", () => {
    const venue = smallVenue({ capacity: 1, attendeeRadius: 0.4 });
    const gig = createGig(venue);
    gig.openDoors();

    stepTimes(gig, 100); // 10s, long enough to cross the Floor

    const [attendee] = gig.snapshot().attendees;
    expect(attendee?.position.x).toBeCloseTo(5.5);
    expect(attendee?.position.y).toBeCloseTo(2.4); // Stage edge at row 2, plus the radius
  });

  it("stops Attendees walking when the Set ends, even partway through a step", () => {
    const gig = createGig(smallVenue({ capacity: 1, attendeeSpeed: 2, setLength: 1 }));
    gig.openDoors();

    gig.step(1.5); // overshoots the end of the Set by half a second

    const [attendee] = gig.snapshot().attendees;
    expect(gig.snapshot().phase).toBe("Complete");
    expect(attendee?.position.y).toBeCloseTo(9.5); // 1s of walking, not 1.5s
  });

  it("heads for the nearest part of a Stage that does not span the Venue", () => {
    const stage = { column: 6, row: 0, columns: 4, rows: 2 };
    const gig = createGig(
      smallVenue({ stage, entrance: { column: 0, row: 11 }, capacity: 1, attendeeRadius: 0.4 }),
    );
    gig.openDoors();

    stepTimes(gig, 200);

    const [attendee] = gig.snapshot().attendees;
    expect(attendee).toBeDefined();
    expect(distanceToRegion(attendee!.position, stage)).toBeCloseTo(0.4);
  });

  it("never lets any Attendee onto the Stage", () => {
    const venue = smallVenue({ capacity: 20, arrivalInterval: 0.3, attendeeRadius: 0.4 });
    const gig = createGig(venue);
    gig.openDoors();

    for (let i = 0; i < 300; i++) {
      gig.step(0.1);
      for (const attendee of gig.snapshot().attendees) {
        expect(distanceToRegion(attendee.position, venue.stage)).toBeGreaterThanOrEqual(0.4 - 1e-9);
      }
    }
  });
});

describe("determinism", () => {
  it("produces identical snapshots for two runs of the same Venue", () => {
    const venue = smallVenue({ capacity: 15, arrivalInterval: 0.4, setLength: 12 });
    const first = createGig(venue);
    const second = createGig(venue);
    first.openDoors();
    second.openDoors();

    for (let i = 0; i < 150; i++) {
      first.step(1 / 60);
      second.step(1 / 60);
      expect(second.snapshot()).toEqual(first.snapshot());
    }
    expect(first.snapshot().attendees.length).toBeGreaterThan(1);
  });
});
