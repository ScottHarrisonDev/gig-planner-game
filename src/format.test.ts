import { describe, expect, it } from "vitest";
import {
  budgetBlocksLit,
  budgetLeftLabel,
  formatClock,
  formatPoints,
  formatSetTime,
  nearMissFor,
  nearMissSurvived,
  planningHint,
  refusalMessage,
  securityHint,
  scoreLines,
  severityBlocksLit,
  severityPercent,
} from "./format";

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

describe("nearMissFor", () => {
  it("warns once Severity passes three quarters of the way to a Shutdown, and again at nine tenths", () => {
    expect(nearMissFor(22.4, 30)).toBeNull(); // 74%
    expect(nearMissFor(22.5, 30)).toEqual({
      percent: 75,
      title: "Near miss! Severity 75%",
      detail: "A little more and the Gig is shut down.",
    });
    expect(nearMissFor(26.9, 30)?.percent).toBe(75); // 89%
    expect(nearMissFor(27, 30)).toEqual({
      percent: 90,
      title: "Near miss! Severity 90%",
      detail: "Any more and the Gig is shut down.",
    });
  });

  it("gives no warning once the Gig is shut down", () => {
    expect(nearMissFor(30, 30)).toBeNull();
    expect(nearMissFor(45, 30)).toBeNull();
  });
});

describe("nearMissSurvived", () => {
  it("marks a Gig that got through with Severity at three quarters of the limit or more", () => {
    expect(nearMissSurvived(22.4, 30)).toBeNull();
    expect(nearMissSurvived(26.2, 30)).toBe("Near miss: you got through with Severity at 87%.");
  });
});

describe("planningHint", () => {
  it("names the chosen tool", () => {
    expect(planningHint("barrier")).toBe("Tap to place a Barrier, or to remove one. Money kept buys Security later.");
    expect(planningHint("smallBarrier")).toBe("Tap to place a Small Barrier, or to remove one. Money kept buys Security later.");
  });
});

describe("securityHint", () => {
  it("offers Security at their price while the money left covers them", () => {
    expect(securityHint(1000, 300)).toBe("Crush forming? Tap it to send in Security for $300. $1,000 left.");
    expect(securityHint(300, 300)).toBe("Crush forming? Tap it to send in Security for $300. $300 left.");
    expect(securityHint(100, 300)).toBe("$100 left: not enough for more Security.");
  });
});

describe("refusalMessage", () => {
  it("words a refusal for Security during the Set apart from one for a Barrier", () => {
    expect(refusalMessage("over-budget", false)).toBe("Not enough money left: remove something to free some up.");
    expect(refusalMessage("over-budget", true)).toBe("Not enough money left for more Security.");
    expect(refusalMessage("cell-occupied", true)).toBe("Security can't stand on a Barrier, other Security or the Entrance.");
    expect(refusalMessage("not-planning", true)).toBe("The doors are open: the layout is locked.");
  });
});

describe("budgetLeftLabel", () => {
  it("gives the money left in whole dollars", () => {
    expect(budgetLeftLabel(1000)).toBe("$1,000 left");
    expect(budgetLeftLabel(60)).toBe("$60 left");
    expect(budgetLeftLabel(0)).toBe("$0 left");
  });
});

describe("budgetBlocksLit", () => {
  it("lights a block for each twentieth of the budget still left, rounding down", () => {
    expect(budgetBlocksLit(1000, 1000)).toBe(20);
    expect(budgetBlocksLit(600, 1000)).toBe(12);
    expect(budgetBlocksLit(40, 1000)).toBe(0);
    expect(budgetBlocksLit(0, 1000)).toBe(0);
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

describe("scoreLines", () => {
  const penalty = (crushId: number, severity: number) => ({ crushId, severity, penalty: severity * 150 });

  it("lists the three worst Crushes, then adds up the rest", () => {
    const crushPenalties = [penalty(0, 0.1), penalty(1, 3), penalty(2, 0.3), penalty(3, 0.5), penalty(4, 1), penalty(5, 0.2)];
    const severityPenalty = crushPenalties.reduce((sum, c) => sum + c.penalty, 0);
    const lines = scoreLines({ total: 10000 - severityPenalty, enjoyment: 10000, severityPenalty, crushPenalties }, 30);
    expect(lines).toEqual([
      { label: "Enjoyment", points: "+10,000", penalty: false },
      { label: "Crush 2, Severity 10%", points: "-450", penalty: true },
      { label: "Crush 5, Severity 3%", points: "-150", penalty: true },
      { label: "Crush 4, Severity 1%", points: "-75", penalty: true },
      { label: "3 more Crushes", points: "-90", penalty: true },
    ]);
  });

  it("says one more Crush for a single extra", () => {
    const crushPenalties = [penalty(0, 1), penalty(1, 2), penalty(2, 3), penalty(3, 4)];
    const lines = scoreLines({ total: 0, enjoyment: 1500, severityPenalty: 1500, crushPenalties }, 30);
    expect(lines.at(-1)?.label).toBe("1 more Crush");
  });

  it("says No Crushes when there were none", () => {
    expect(scoreLines({ total: 5000, enjoyment: 5000, severityPenalty: 0, crushPenalties: [] }, 30)).toEqual([
      { label: "Enjoyment", points: "+5,000", penalty: false },
      { label: "No Crushes", points: "-0", penalty: false },
    ]);
  });
});
