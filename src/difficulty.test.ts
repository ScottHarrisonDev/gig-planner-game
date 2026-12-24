import { describe, expect, it } from "vitest";
import { createGig, type Cell, type GigSnapshot } from "./gig";
import { clubVenue } from "./venues";

/**
 * Difficulty targets for the club Venue (#20, #28), tuned in #32 and #33: with no Barriers, or only a few, the
 * Gig ends in a Shutdown; a well-planned layout of 7 gets through the Set. Each layout is
 * played over several seeds, since the Crowd differs from seed to seed.
 */

const SEEDS = [1, 2, 3, 4];

/** The browser steps the Gig 60 times for every second of the Set. */
const STEP = 1 / 60;

/** How many steps go by between looks at whether the Gig has ended: a snapshot is slow to take. */
const STEPS_BETWEEN_LOOKS = 30;

/** Long enough for several full Sets of 500 Attendees. */
const TIMEOUT = 120_000;

const played = new Map<string, GigSnapshot>();

/**
 * Plays the Gig on the club Venue with Barriers centred on `layout`, to its end. Each
 * layout and seed is played once, as a Set takes a few seconds to simulate.
 */
function play(layout: readonly Cell[], seed: number): GigSnapshot {
  const key = JSON.stringify([layout, seed]);
  const earlier = played.get(key);
  if (earlier) return earlier;
  const gig = createGig(clubVenue, seed);
  for (const cell of layout) expect(gig.placeBarrier(cell)).toEqual({ accepted: true });
  gig.openDoors();
  // Stepping a Gig that has ended changes nothing, so it can safely run on a little past its end.
  while (gig.snapshot().phase === "Running") for (let i = 0; i < STEPS_BETWEEN_LOOKS; i++) gig.step(STEP);
  played.set(key, gig.snapshot());
  return gig.snapshot();
}

/** A line of Barriers across the whole Floor at `row`, with gaps a column wide between them. */
function lineAcross(row: number): Cell[] {
  return [2, 6, 10, 14, 18, 22].map((column) => ({ column, row }));
}

/**
 * The recorded layout of 7 that gets through the Set: a line across row 10, people
 * Settling in the rows behind each Barrier, and one more Barrier just behind the middle gap.
 */
const LINE_AT_ROW_10: readonly Cell[] = [...lineAcross(10), { column: 12, row: 13 }];

/**
 * A line further back, across row 15, with one more Barrier in front of the middle gap.
 * Only the less eager are content to stand behind a Barrier this far back (#33): the keen
 * fans push on round it, and the Crowd held behind it drifts forward over the Set.
 */
const LINE_AT_ROW_15: readonly Cell[] = [...lineAcross(15), { column: 12, row: 11 }];

/** Three Barriers spread evenly across `row`, with wide gaps between them. */
function threeAcross(row: number): Cell[] {
  return [6, 12, 18].map((column) => ({ column, row }));
}

const THREE_BARRIER_LAYOUTS: Record<string, readonly Cell[]> = {
  "3 across row 8": threeAcross(8),
  "3 across row 5": threeAcross(5),
  "3 across row 10": threeAcross(10),
  "a T: one centred at row 5, one each side at row 9": [
    { column: 12, row: 5 },
    { column: 5, row: 9 },
    { column: 19, row: 9 },
  ],
};

describe("difficulty on the club Venue", () => {
  it.each(SEEDS)("ends in a Shutdown with no Barriers (seed %i)", (seed) => {
    expect(play([], seed).phase).toBe("Shutdown");
  }, TIMEOUT);

  describe.each(Object.entries(THREE_BARRIER_LAYOUTS))("with 3 Barriers, %s", (_, layout) => {
    it.each(SEEDS)("ends in a Shutdown (seed %i)", (seed) => {
      expect(play(layout, seed).phase).toBe("Shutdown");
    }, TIMEOUT);
  });

  it.each(SEEDS)("gets through the Set with the recorded layout of 7 Barriers (seed %i)", (seed) => {
    expect(LINE_AT_ROW_10).toHaveLength(7);
    expect(play(LINE_AT_ROW_10, seed).phase).toBe("Complete");
  }, TIMEOUT);

  it.each(SEEDS)(
    "scores less for holding the Crowd further back behind Barriers (seed %i)",
    (seed) => {
      const nearer = play(LINE_AT_ROW_10, seed);
      const furtherBack = play(LINE_AT_ROW_15, seed);

      // It gets through the Set, but the keen fans who push on round it cost Severity.
      expect(furtherBack.phase).toBe("Complete");
      expect(furtherBack.score!.total).toBeLessThan(nearer.score!.total);
    },
    TIMEOUT,
  );

  it.each(SEEDS)(
    "ends the Set with more of the Crowd in front of a line across row 15 than behind it (seed %i)",
    (seed) => {
      const { attendees } = play(LINE_AT_ROW_15, seed);
      const inFront = attendees.filter(({ position }) => position.y < 15).length;
      const behind = attendees.filter(({ position }) => position.y > 16).length;

      expect(inFront).toBeGreaterThan(behind);
    },
    TIMEOUT,
  );
});
