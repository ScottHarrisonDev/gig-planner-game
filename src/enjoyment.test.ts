import { describe, expect, it } from "vitest";
import type { EnjoymentCurve } from "./gig";
import { enjoymentRate } from "./enjoyment";

const CURVE: EnjoymentCurve = { fullRate: 2, fadeRows: 8, furthestBehindFraction: 0.25, inCrushFraction: 0.5 };

/** The Front Zone of these tests: rows 0 to 5. */
const FRONT_ZONE_ROWS = 6;

/** The rate for an Attendee whose centre is `y` cells back from the Stage end. */
function rateAt(y: number, inCrush = false): number {
  return enjoymentRate(CURVE, FRONT_ZONE_ROWS, y, inCrush);
}

/** The rate for an Attendee standing with their centre in the middle of `row`. */
function rateInRow(row: number, inCrush = false): number {
  return rateAt(row + 0.5, inCrush);
}

describe("Enjoyment against the Front Zone", () => {
  it("earns the full rate anywhere in the Front Zone", () => {
    for (const row of [0, 1, 3, 5]) expect(rateInRow(row)).toBe(2);
    expect(rateAt(5.99)).toBe(2);
  });

  it("fades the rate the further behind the Front Zone an Attendee stands", () => {
    const rates = [6, 7, 9, 11].map((row) => rateInRow(row));
    for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeLessThan(rates[i - 1]!);
    expect(rates[0]).toBeLessThan(2);
  });

  it("fades over fadeRows behind the Front Zone, no lower than the furthest-behind fraction", () => {
    // Halfway through the fade, halfway between the full rate and the furthest-behind rate.
    expect(rateAt(FRONT_ZONE_ROWS + 4)).toBeCloseTo(1.25);
    expect(rateAt(FRONT_ZONE_ROWS + 8)).toBeCloseTo(0.5);
    expect(rateInRow(25)).toBeCloseTo(0.5);
  });

  it("cuts the rate to a fraction in a Crush", () => {
    expect(rateInRow(3, true)).toBeCloseTo(1);
    expect(rateInRow(20, true)).toBeCloseTo(0.25);
  });
});
