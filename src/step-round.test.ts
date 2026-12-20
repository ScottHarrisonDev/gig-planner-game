import { describe, expect, it } from "vitest";
import type { Cell } from "./gig";
import { chooseWayRound, type Occupant, type StepRoundSurroundings } from "./step-round";

/**
 * An open Floor 7 columns wide and 8 rows deep, with its front row (row 0) up against the
 * Stage, so a cell's distance to the front is its row: diagonal steps are no shorter here
 * than straight ones, which is all stepping round needs.
 */
function floor(occupants: Record<string, Occupant>, overrides: Partial<StepRoundSurroundings> = {}): StepRoundSurroundings {
  return {
    isOpenFloor: ({ column, row }) => column >= 0 && column < 7 && row >= 0 && row < 8,
    distanceToFront: ({ row }) => row,
    occupant: (cell) => occupants[key(cell)] ?? "nobody",
    random: () => 0,
    ...overrides,
  };
}

function key({ column, row }: Cell): string {
  return `${column},${row}`;
}

const HERE: Cell = { column: 3, row: 4 };
const AHEAD: Cell = { column: 3, row: 3 };

describe("stepping round someone who isn't moving", () => {
  it("steps diagonally ahead round someone Settled in the cell ahead", () => {
    const choice = chooseWayRound(HERE, AHEAD, null, floor({ "3,3": "still" }));

    expect(choice).toEqual({ cell: { column: 2, row: 3 }, side: "left" });
  });

  it("steps round someone walking but stuck themselves, as round someone Settled", () => {
    // `still` covers both: the Gig counts a walking Attendee who is blocked as not moving.
    const surroundings = floor({ "3,3": "still", "2,3": "still" });

    expect(chooseWayRound(HERE, AHEAD, null, surroundings)?.cell).toEqual({ column: 4, row: 3 });
  });

  it("keeps on walking behind someone who is still moving", () => {
    expect(chooseWayRound(HERE, AHEAD, null, floor({ "3,3": "moving" }))).toBeUndefined();
  });

  it("does not step round when nobody is in the way", () => {
    expect(chooseWayRound(HERE, AHEAD, null, floor({}))).toBeUndefined();
  });

  it("steps sideways when both cells diagonally ahead are taken", () => {
    const surroundings = floor({ "3,3": "still", "2,3": "still", "4,3": "moving", "2,4": "still" });

    expect(chooseWayRound(HERE, AHEAD, null, surroundings)).toEqual({ cell: { column: 4, row: 4 }, side: "right" });
  });

  it("is boxed in, and steps nowhere, with no free cell diagonally ahead or beside", () => {
    const surroundings = floor({ "3,3": "still", "2,3": "still", "4,3": "still", "2,4": "moving", "4,4": "still" });

    expect(chooseWayRound(HERE, AHEAD, null, surroundings)).toBeUndefined();
  });

  it("never steps into a cell that is not open Floor", () => {
    const barrier = new Set(["2,3", "4,3", "2,4"]);
    const surroundings = floor({ "3,3": "still" }, {
      isOpenFloor: (cell) => cell.column >= 0 && cell.column < 7 && cell.row >= 0 && !barrier.has(key(cell)),
    });

    expect(chooseWayRound(HERE, AHEAD, null, surroundings)?.cell).toEqual({ column: 4, row: 4 });
  });

  it("never cuts the corner of something that is not open Floor to step diagonally", () => {
    // A Barrier beside them on the left: the cell diagonally ahead on the left is open,
    // but reaching it would cut the Barrier's corner. Everywhere else is taken.
    const surroundings = floor({ "3,3": "still", "4,3": "still", "4,4": "still" }, {
      isOpenFloor: (cell) => cell.column >= 0 && cell.column < 7 && cell.row >= 0 && key(cell) !== "2,4",
    });

    expect(chooseWayRound(HERE, AHEAD, null, surroundings)).toBeUndefined();
  });

  it("never steps back: diagonally only to a cell nearer the front, sideways only to one no further from it", () => {
    // Walking right along the front row into someone Settled: diagonally ahead is the Stage
    // or a row back, beside them is the Stage or a row back.
    const here = { column: 3, row: 0 };
    const surroundings = floor({ "4,0": "still" });

    expect(chooseWayRound(here, { column: 4, row: 0 }, null, surroundings)).toBeUndefined();
  });

  it("takes the side with more room", () => {
    // Someone stands two cells out on the left, so there is less room that way.
    const surroundings = floor({ "3,3": "still", "1,3": "moving" });

    expect(chooseWayRound(HERE, AHEAD, null, surroundings)?.side).toBe("right");
  });

  it("picks a side at random when both have the same room", () => {
    const sides = [0, 0.49, 0.51, 0.99].map(
      (draw) => chooseWayRound(HERE, AHEAD, null, floor({ "3,3": "still" }, { random: () => draw }))?.side,
    );

    expect(sides).toEqual(["left", "left", "right", "right"]);
  });

  it("keeps to the side taken before when stepping round again from the same cell, without a random pick", () => {
    const surroundings = floor({ "3,3": "still" }, {
      random: () => {
        throw new Error("no random pick expected");
      },
    });

    expect(chooseWayRound(HERE, AHEAD, { from: HERE, side: "right" }, surroundings)?.side).toBe("right");
  });

  it("never steps straight back into the cell they last stepped round out of", () => {
    // They stepped sideways out of (2, 4) into (3, 4), and now meet someone Settled again.
    const surroundings = floor({ "3,3": "still", "2,3": "still", "4,3": "still", "4,4": "still" });

    expect(chooseWayRound(HERE, AHEAD, { from: { column: 2, row: 4 }, side: "right" }, surroundings)).toBeUndefined();
  });

  it("steps round relative to a diagonal way ahead too", () => {
    // Heading up and to the right into (4, 3): diagonally either side of that is straight
    // up and straight right.
    const surroundings = floor({ "4,3": "still" });

    expect(chooseWayRound(HERE, { column: 4, row: 3 }, null, surroundings)?.cell).toEqual({ column: 3, row: 3 });
  });
});
