import { describe, expect, it } from "vitest";
import { createGig, type Cell, type GigSnapshot } from "./gig";
import {
  artSize,
  attendeeVariant,
  beamsLit,
  calmRingPixels,
  CELL,
  cellAtPoint,
  HEAT_BLOCK,
  heatColour,
  heatRatio,
  placeCrushTags,
  RIG_HEIGHT,
  TAG_HEIGHT,
  VARIANTS,
} from "./pixel-club-art";
import { clubVenue } from "./venues";

describe("calmRingPixels", () => {
  it("dashes a ring of whole pixels the given number of cells out from the middle of the cell", () => {
    const pixels = calmRingPixels({ column: 12, row: 5 }, 3);
    const cx = 12.5 * CELL;
    const cy = RIG_HEIGHT + 5.5 * CELL;
    expect(pixels.length).toBeGreaterThan(50);
    for (const { x, y } of pixels) {
      expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
      expect(Math.abs(Math.hypot(x - cx, y - cy) - 3 * CELL)).toBeLessThanOrEqual(1);
    }
    expect(new Set(pixels.map(({ x, y }) => `${x},${y}`)).size).toBe(pixels.length);
    // Dashed, so well short of a full ring's worth of pixels.
    expect(pixels.length).toBeLessThan(2 * Math.PI * 3 * CELL * 0.7);
  });
});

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

describe("the heat glow", () => {
  const ORANGE = "#ff6a1f";
  const { columns, rows } = clubVenue.floor;
  const { width, height } = artSize(clubVenue);
  /** A Density grid that is empty but for one cell. */
  const oneCell = (column: number, row: number, density: number): number[][] =>
    Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => (c === column && r === row ? density : 0)));
  const colours = (density: number[][]): Set<string | null> => {
    const seen = new Set<string | null>();
    for (let by = 0; by < height / HEAT_BLOCK; by++)
      for (let bx = 0; bx < width / HEAT_BLOCK; bx++) seen.add(heatColour(heatRatio(density, bx, by, clubVenue), bx, by));
    return seen;
  };

  it("steps Density as a multiple of the threshold into the ramp", () => {
    expect(heatColour(0.2, 1, 0)).toBeNull();
    expect(heatColour(0.3, 1, 0)).toBe("#7a1f3d");
    expect(heatColour(0.6, 1, 0)).toBe("#c22f2a");
    expect(heatColour(1.0, 1, 0)).toBe(ORANGE);
    expect(heatColour(1.6, 1, 0)).toBe("#ffc53d");
    expect(heatColour(2.4, 1, 0)).toBe("#fff3b8");
  });

  it("dithers only downwards, so orange never shows below the threshold", () => {
    expect(heatColour(0.99, 1, 0)).not.toBe(ORANGE);
    expect(heatColour(0.99, 0, 0)).not.toBe(ORANGE);
    expect(heatColour(1.05, 0, 0)).not.toBe(ORANGE);
    expect(heatColour(1.05, 1, 0)).toBe(ORANGE);
  });

  it("turns orange as soon as one cell reaches the threshold, and not before", () => {
    expect(colours(oneCell(12, 10, clubVenue.densityThreshold * 0.99))).not.toContain(ORANGE);
    expect(colours(oneCell(12, 10, clubVenue.densityThreshold))).toContain(ORANGE);
  });

  it("blends a cell's Density into its neighbours", () => {
    const density = oneCell(12, 10, clubVenue.densityThreshold * 2);
    // A block just inside the next cell to the right still feels some of it.
    const bx = (13 * 8 + 1) / HEAT_BLOCK;
    const by = (RIG_HEIGHT + 10 * 8 + 4) / HEAT_BLOCK;
    expect(heatRatio(density, Math.floor(bx), Math.floor(by), clubVenue)).toBeGreaterThan(0.5);
  });
});

describe("placeCrushTags", () => {
  const { width, height } = artSize(clubVenue);
  const crush = (id: number, severity: number, cells: Cell[]) => ({ id, severity, cells });
  const block = (column: number, row: number, columns = 2, rowsHigh = 2): Cell[] =>
    Array.from({ length: columns * rowsHigh }, (_, i) => ({ column: column + (i % columns), row: row + Math.floor(i / columns) }));
  const snapshotWith = (crushes: ReturnType<typeof crush>[]): GigSnapshot =>
    ({ ...createGig(clubVenue, 1).snapshot(), crushes }) as GigSnapshot;
  const overlap = (a: { x: number; y: number; width: number }, b: { x: number; y: number; width: number }) =>
    a.x - 1 < b.x + b.width + 1 && b.x - 1 < a.x + a.width + 1 && a.y - 1 < b.y + TAG_HEIGHT + 1 && b.y - 1 < a.y + TAG_HEIGHT + 1;

  it("tags only Crushes going on with at least 1% Severity", () => {
    const max = clubVenue.maxSeverity;
    const tags = placeCrushTags(
      snapshotWith([crush(0, max * 0.009, block(4, 4)), crush(1, max * 0.2, block(12, 4)), crush(2, max, [])]),
      clubVenue,
    );
    expect(tags.map((tag) => tag.text)).toEqual(["20%"]);
  });

  it("puts the tag just below the Crush with a stem up to it", () => {
    const [tag] = placeCrushTags(snapshotWith([crush(0, 6, block(12, 4))]), clubVenue);
    const crushBottom = RIG_HEIGHT + 6 * 8;
    expect(tag?.y).toBe(crushBottom + 5);
    expect(tag?.stemFrom).toBe(crushBottom);
    expect(tag?.stemTo).toBe(tag?.y);
  });

  it("places the worst Crush first and moves later tags so none overlap or leave the Venue", () => {
    const crushes = [
      crush(0, 3, block(10, 3)),
      crush(1, 9, block(12, 3)),
      crush(2, 6, block(14, 4)),
      crush(3, 1, block(0, 3)),
      crush(4, 2, block(22, 27)),
    ];
    const tags = placeCrushTags(snapshotWith(crushes), clubVenue);
    expect(tags[0]?.text).toBe("30%");
    expect(tags).toHaveLength(5);
    for (const [i, a] of tags.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(1);
      expect(a.x + a.width).toBeLessThanOrEqual(width - 1);
      expect(a.y).toBeGreaterThanOrEqual(1);
      expect(a.y + TAG_HEIGHT).toBeLessThanOrEqual(height - 1);
      for (const b of tags.slice(i + 1)) expect(overlap(a, b)).toBe(false);
    }
    // The Crush at the bottom of the Floor has no room below, so its tag goes above it.
    const bottom = tags.find((tag) => tag.text === "6%");
    expect(bottom && bottom.y + TAG_HEIGHT).toBeLessThanOrEqual(RIG_HEIGHT + 27 * 8);
  });
});

describe("beamsLit", () => {
  it("keeps every beam on until the band plays", () => {
    for (const time of [0, 0.6, 1.2, 1.7]) expect(beamsLit(time, false)).toEqual([true, true, true]);
  });

  it("flashes the beams while the band plays, the outer two taking turns", () => {
    expect([0, 0.5, 1, 1.5].map((time) => beamsLit(time, true))).toEqual([
      [true, false, true],
      [false, true, true],
      [true, false, false],
      [false, true, false],
    ]);
  });

  it("switches no beam on more than once a second", () => {
    for (let beam = 0; beam < 3; beam++) {
      let switchedOn = 0;
      let was = beamsLit(0, true)[beam];
      for (let time = 0.01; time < 10; time += 0.01) {
        const now = beamsLit(time, true)[beam];
        if (now && !was) switchedOn++;
        was = now;
      }
      expect(switchedOn).toBeLessThanOrEqual(10);
    }
  });
});
