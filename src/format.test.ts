import { describe, expect, it } from "vitest";
import { barriersLeftLabel, formatClock, formatPoints, formatSetTime, severityBlocksLit, severityPercent } from "./format";

describe("formatClock", () => {
  it("rounds up to whole seconds", () => {
    expect(formatClock(90)).toBe("1:30");
    expect(formatClock(80.2)).toBe("1:21");
    expect(formatClock(5)).toBe("0:05");
  });
});

describe("formatSetTime", () => {
  it("shows the Set while planning, the time left while running or shut down, and nothing when complete", () => {
    expect(formatSetTime("Planning", 90)).toBe("Set 1:30");
    expect(formatSetTime("Running", 56)).toBe("0:56 left");
    expect(formatSetTime("Shutdown", 30)).toBe("0:30 left");
    expect(formatSetTime("Complete", 0)).toBe("");
  });
});

describe("formatPoints", () => {
  it("rounds and groups thousands", () => {
    expect(formatPoints(5484.4)).toBe("5,484");
  });
});

describe("severityPercent", () => {
  it("is a whole share of maxSeverity, rounded down and capped at 100", () => {
    expect(severityPercent(15.3, 30)).toBe(51);
    expect(severityPercent(0.2, 30)).toBe(0);
    expect(severityPercent(45, 30)).toBe(100);
  });
});

describe("barriersLeftLabel", () => {
  it("says Barrier for one and Barriers otherwise", () => {
    expect(barriersLeftLabel(1)).toBe("1 Barrier left");
    expect(barriersLeftLabel(4)).toBe("4 Barriers left");
    expect(barriersLeftLabel(0)).toBe("0 Barriers left");
  });
});

describe("severityBlocksLit", () => {
  it("lights one block per 5%, at least one once there is any Severity, and all 20 at a Shutdown", () => {
    expect(severityBlocksLit(0, 30)).toBe(0);
    expect(severityBlocksLit(0.01, 30)).toBe(1);
    expect(severityBlocksLit(15.3, 30)).toBe(10);
    expect(severityBlocksLit(30, 30)).toBe(20);
    expect(severityBlocksLit(60, 30)).toBe(20);
  });
});
