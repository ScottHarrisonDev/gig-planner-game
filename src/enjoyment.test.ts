import { describe, expect, it } from "vitest";
import type { EnjoymentCurve } from "./gig";
import { enjoymentRate } from "./enjoyment";

const CURVE: EnjoymentCurve = { fullRate: 2, fadeRows: 8, furthestBehindFraction: 0.25, inCrushFraction: 0.5 };

/** An Attendee whose full-rate row is `fullRateRow`, standing with their centre in the middle of `row`. */
function standing(row: number, fullRateRow: number) {
  return { y: row + 0.5, fullRateRow };
}

describe("Enjoyment against full-rate row", () => {
  it("earns the full rate at the full-rate row", () => {
    expect(enjoymentRate(CURVE, standing(6, 6), false)).toBe(2);
  });

  it("earns the full rate anywhere ahead of the full-rate row", () => {
    expect(enjoymentRate(CURVE, standing(3, 9), false)).toBe(2);
    expect(enjoymentRate(CURVE, standing(2, 2), false)).toBe(2);
  });

  it("earns the full rate anywhere in the row nearest a full-rate row between rows", () => {
    expect(enjoymentRate(CURVE, { y: 6.99, fullRateRow: 5.6 }, false)).toBe(2);
  });

  it("fades the rate the further behind the full-rate row an Attendee stands", () => {
    const rates = [7, 8, 10, 12].map((row) => enjoymentRate(CURVE, standing(row, 6), false));
    for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeLessThan(rates[i - 1]!);
    expect(rates[0]).toBeLessThan(2);
  });

  it("fades no lower than the furthest-behind fraction of the full rate", () => {
    expect(enjoymentRate(CURVE, standing(15, 6), false)).toBeCloseTo(0.5);
    expect(enjoymentRate(CURVE, standing(25, 6), false)).toBeCloseTo(0.5);
  });

  it("earns an Attendee well behind their full-rate row less than one at theirs, even nearer the Stage", () => {
    const stuck = enjoymentRate(CURVE, standing(7, 2), false);
    const atTheirs = enjoymentRate(CURVE, standing(10, 10), false);
    expect(stuck).toBeLessThan(atTheirs);
  });

  it("cuts the rate to a fraction in a Crush", () => {
    expect(enjoymentRate(CURVE, standing(6, 6), true)).toBeCloseTo(1);
    expect(enjoymentRate(CURVE, standing(15, 6), true)).toBeCloseTo(0.25);
  });
});
