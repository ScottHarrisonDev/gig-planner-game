import { describe, expect, it } from "vitest";
import { createShake, SHAKE_BURST, SHAKE_MOST, shakeStrength, type Offset } from "./shake";

const MAX = 30;
const FRAME = 1 / 60;

/** Runs a shake frame by frame with Severity climbing from `from` to `to` over `seconds`, returning every offset. */
function climb(shake: ReturnType<typeof createShake>, from: number, to: number, seconds: number, start = 0, still = false): Offset[] {
  const offsets: Offset[] = [];
  const frames = Math.round(seconds / FRAME);
  for (let i = 0; i <= frames; i++) {
    offsets.push(shake({ phase: "Running", totalSeverity: from + ((to - from) * i) / frames }, MAX, start + i * FRAME, still));
  }
  return offsets;
}

const biggest = (offsets: readonly Offset[]): number => Math.max(...offsets.map(({ x, y }) => Math.max(Math.abs(x), Math.abs(y))));

describe("shakeStrength", () => {
  it("is nothing until a fifth of the way to a Shutdown, then grows to full at the limit", () => {
    expect(shakeStrength(0)).toBe(0);
    expect(shakeStrength(0.2)).toBe(0);
    expect(shakeStrength(0.6)).toBeCloseTo(0.5);
    expect(shakeStrength(1)).toBe(1);
    expect(shakeStrength(2)).toBe(1);
  });
});

describe("createShake", () => {
  it("keeps the Venue still while Severity is low", () => {
    expect(biggest(climb(createShake(), 0, 0.15 * MAX, 2))).toBe(0);
  });

  it("shakes while Severity climbs near the limit, by whole art pixels and never more than the most", () => {
    const offsets = climb(createShake(), 0.8 * MAX, 0.95 * MAX, 2);
    expect(biggest(offsets)).toBeGreaterThan(0);
    expect(biggest(offsets)).toBeLessThanOrEqual(SHAKE_MOST);
    for (const { x, y } of offsets) expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
  });

  it("shakes harder the nearer Severity is to the limit", () => {
    const total = (offsets: readonly Offset[]) => offsets.reduce((sum, { x, y }) => sum + Math.abs(x) + Math.abs(y), 0);
    expect(total(climb(createShake(), 0.9 * MAX, 0.95 * MAX, 2))).toBeGreaterThan(total(climb(createShake(), 0.4 * MAX, 0.45 * MAX, 2)));
  });

  it("settles once Severity stops climbing, however high it is", () => {
    const shake = createShake();
    climb(shake, 0.8 * MAX, 0.9 * MAX, 1);
    const after = climb(shake, 0.9 * MAX, 0.9 * MAX, 2, 1);
    expect(biggest(after.slice(-30))).toBe(0);
  });

  it("jolts at a Shutdown, then settles within half a second", () => {
    const shake = createShake();
    climb(shake, 0.5 * MAX, 0.99 * MAX, 1);
    const jolt: Offset[] = [];
    for (let i = 1; i <= 60; i++) jolt.push(shake({ phase: "Shutdown", totalSeverity: MAX }, MAX, 1 + i * FRAME, false));
    expect(biggest(jolt.slice(0, 6))).toBeGreaterThan(SHAKE_MOST);
    expect(biggest(jolt.slice(0, 6))).toBeLessThanOrEqual(SHAKE_BURST);
    expect(biggest(jolt.slice(-20))).toBe(0);
  });

  it("never moves the Venue with reduced motion, or while planning", () => {
    expect(biggest(climb(createShake(), 0.8 * MAX, 0.99 * MAX, 2, 0, true))).toBe(0);
    const shake = createShake();
    climb(shake, 0.8 * MAX, 0.99 * MAX, 1);
    expect(shake({ phase: "Planning", totalSeverity: 0 }, MAX, 1.1, false)).toEqual({ x: 0, y: 0 });
  });
});
