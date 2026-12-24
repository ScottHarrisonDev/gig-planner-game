import { describe, expect, it } from "vitest";
import { createGig } from "./gig";
import { artSize, attendeeVariant, cellAtPoint, VARIANTS } from "./pixel-club-art";
import { clubVenue } from "./venues";

describe("artSize", () => {
  it("is 8 art pixels a cell plus a 12 pixel rig strip", () => {
    expect(artSize(clubVenue)).toEqual({ width: 192, height: 252 });
  });
});

describe("cellAtPoint", () => {
  // The canvas drawn at 2 CSS px per art pixel, 10 px from the left and 50 px down the page.
  const box = { left: 10, top: 50, width: 384, height: 504 };
  const point = (artX: number, artY: number) => ({ x: box.left + artX * 2, y: box.top + artY * 2 });

  it("finds the cell under a point on a scaled canvas", () => {
    expect(cellAtPoint(point(12 * 8 + 4, 12 + 15 * 8 + 4), box, clubVenue)).toEqual({ column: 12, row: 15 });
  });

  it("finds the top row just under the rig strip", () => {
    expect(cellAtPoint(point(1, 12), box, clubVenue)).toEqual({ column: 0, row: 0 });
  });

  it("finds the bottom-right cell", () => {
    expect(cellAtPoint(point(191.5, 251.5), box, clubVenue)).toEqual({ column: 23, row: 29 });
  });

  it("is null over the rig strip and off the canvas", () => {
    expect(cellAtPoint(point(50, 11.5), box, clubVenue)).toBeNull();
    expect(cellAtPoint(point(-1, 100), box, clubVenue)).toBeNull();
    expect(cellAtPoint(point(192, 100), box, clubVenue)).toBeNull();
    expect(cellAtPoint(point(50, 252), box, clubVenue)).toBeNull();
  });
});

describe("attendeeVariant", () => {
  it("gives each Attendee the same look on every Retry with the same seed", () => {
    const gig = createGig(clubVenue, 7);
    const looks = (): Map<string, number> => {
      gig.openDoors();
      for (let i = 0; i < 300; i++) gig.step(1 / 60);
      // Attendees are told apart by where they are after the same steps of the same Crowd.
      const seen = new Map(
        gig.snapshot().attendees.map(({ id, position }) => [`${position.x},${position.y}`, attendeeVariant(id)]),
      );
      while (gig.snapshot().phase === "Running") gig.step(1);
      gig.retry();
      return seen;
    };
    const first = looks();
    expect(first.size).toBeGreaterThan(0);
    expect(looks()).toEqual(first);
  });

  it("uses all the variants", () => {
    expect(new Set(Array.from({ length: 500 }, (_, id) => attendeeVariant(id))).size).toBe(VARIANTS);
  });
});
