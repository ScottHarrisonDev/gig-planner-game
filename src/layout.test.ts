import { describe, expect, it } from "vitest";
import { venueScale } from "./layout";

const art = { width: 192, height: 252 };

describe("venueScale", () => {
  it("uses a whole number of device pixels per art pixel when that leaves little room unused", () => {
    // Fill would be 432 / 252 = 1.714 CSS px; 3 device px at 2x is 1.5 CSS px, 87.5% of it.
    expect(venueScale({ width: 360, height: 432 }, art, 2)).toBe(1.5);
  });

  it("fills the room when a whole number would leave more than 15% unused", () => {
    // 472 / 252 = 1.873 CSS px; at 1x the whole number is 1, only 53% of it.
    expect(venueScale({ width: 1280, height: 472 }, art, 1)).toBeCloseTo(472 / 252);
  });

  it("is limited by whichever side of the room is tighter", () => {
    expect(venueScale({ width: 192 * 2, height: 2000 }, art, 1)).toBe(2);
  });

  it("never overflows a room smaller than the canvas", () => {
    expect(venueScale({ width: 96, height: 126 }, art, 1)).toBe(0.5);
  });
});
