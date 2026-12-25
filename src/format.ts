/** Wording and numbers for the page around the Venue. Holds no game rules. */
import type { Phase, Placeable, PlanningRefusal, ScoreSnapshot } from "./gig";

/** What the player is told when the Gig refuses a planning call. */
export const REFUSAL_MESSAGES: Record<PlanningRefusal, string> = {
  "over-budget": "Not enough money left: remove something to free some up.",
  "cell-occupied": "That would overlap a Barrier or the Entrance.",
  "out-of-bounds": "Barriers must fit on the Floor.",
  "no-barrier": "There is no Barrier there to remove.",
  "not-planning": "The doors are open: the layout is locked.",
  "not-running": "Security can only be sent in while the Set is on.",
  "seals-entrance": "That would cut the Entrance off from the front of the Floor.",
};

/** What the player is told when the Gig refuses to deploy Security, where it differs from `REFUSAL_MESSAGES`. */
const SECURITY_REFUSAL_MESSAGES: Partial<Record<PlanningRefusal, string>> = {
  "over-budget": "Not enough money left for more Security.",
  "cell-occupied": "Security can't stand on a Barrier, other Security or the Entrance.",
  "out-of-bounds": "Security must go on the Floor.",
};

/** The message for a refused call: deploying Security during the Set, or a planning call. */
export function refusalMessage(reason: PlanningRefusal, deployingSecurity: boolean): string {
  return (deployingSecurity ? SECURITY_REFUSAL_MESSAGES[reason] : undefined) ?? REFUSAL_MESSAGES[reason];
}

/** What each tool is called, in the tray and in the hint. */
export const TOOL_NAMES: Record<Placeable, string> = {
  barrier: "Barrier",
  smallBarrier: "Small Barrier",
  security: "Security",
};

/** What each tool's button in the tray says: short, to fit across a phone. */
export const TOOL_LABELS: Record<Placeable, string> = {
  barrier: "Barrier",
  smallBarrier: "Small",
  security: "Security",
};

/** The tray's hint during the Planning Phase for the chosen tool, while no refusal is showing. */
export function planningHint(tool: Placeable): string {
  return `Tap to place a ${TOOL_NAMES[tool]}, or to remove one. Money kept buys Security later.`;
}

/** The tray's hint during the Set, while no refusal is showing: how to send in Security, and the money left for them. */
export function securityHint(budgetRemaining: number, price: number): string {
  if (budgetRemaining < price) return `${formatMoney(budgetRemaining)} left: not enough for more Security.`;
  return `Crush forming? Tap it to send in Security for ${formatMoney(price)}. ${formatMoney(budgetRemaining)} left.`;
}

/** The header's title in each Phase. */
export const PHASE_TITLES: Record<Phase, string> = {
  Planning: "Plan the Floor",
  Running: "Gig running",
  Shutdown: "Gig over",
  Complete: "Gig over",
};

/** Seconds as minutes and seconds, rounded up, such as 1:30. */
export function formatClock(seconds: number): string {
  const whole = Math.ceil(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** The Set time in the header: the full Set while planning, the time left once the doors open, nothing at the end. */
export function formatSetTime(phase: Phase, setRemaining: number): string {
  if (phase === "Planning") return `Set ${formatClock(setRemaining)}`;
  if (phase === "Complete") return "";
  return `${formatClock(setRemaining)} left`;
}

/** Enjoyment and Score points, rounded to whole points, such as 5,484. */
export function formatPoints(points: number): string {
  return Math.round(points).toLocaleString("en-GB");
}

/**
 * A Severity as a whole percentage of the Venue's `maxSeverity`, rounded down and at
 * most 100. For the total Severity, it is how far the Gig has gone towards a Shutdown.
 */
export function severityPercent(severity: number, maxSeverity: number): number {
  return Math.floor(Math.min(1, severity / maxSeverity) * 100);
}

/** Dollars, such as $1,000. */
export function formatMoney(dollars: number): string {
  return `$${Math.round(dollars).toLocaleString("en-GB")}`;
}

/** The tray's budget line, such as "$600 left". */
export function budgetLeftLabel(remaining: number): string {
  return `${formatMoney(remaining)} left`;
}

/** Blocks in the tray's budget bar. */
export const BUDGET_BLOCKS = 20;

/** How many of the budget bar's blocks are lit for the money left: rounded down, so a lit block is always money you have. */
export function budgetBlocksLit(remaining: number, budget: number): number {
  if (budget <= 0) return 0;
  return Math.floor((Math.max(0, Math.min(remaining, budget)) / budget) * BUDGET_BLOCKS);
}

/** Blocks in the tray's Severity bar, each 5% of the way to a Shutdown. */
export const SEVERITY_BLOCKS = 20;
/** From this share of the way to a Shutdown, in percent, the lit blocks turn cream. */
export const SEVERITY_CRITICAL_PERCENT = 75;

/** How many of the Severity bar's blocks are lit: one per 5%, and at least one once there is any Severity. */
export function severityBlocksLit(totalSeverity: number, maxSeverity: number): number {
  if (totalSeverity <= 0) return 0;
  return Math.max(1, Math.floor((severityPercent(totalSeverity, maxSeverity) / 100) * SEVERITY_BLOCKS));
}

/** The shares of the way to a Shutdown, in percent, at which the Venue warns of a near miss, lowest first. */
export const NEAR_MISS_PERCENTS: readonly number[] = [SEVERITY_CRITICAL_PERCENT, 90];

/** A near miss warning: what the banner over the Venue says. */
export interface NearMiss {
  /** Which of `NEAR_MISS_PERCENTS` has been passed. */
  readonly percent: number;
  readonly title: string;
  readonly detail: string;
}

/** The highest near miss warning a total Severity has passed, or null below them all. */
export function nearMissFor(totalSeverity: number, maxSeverity: number): NearMiss | null {
  const reached = severityPercent(totalSeverity, maxSeverity);
  const passed = NEAR_MISS_PERCENTS.filter((percent) => reached >= percent && reached < 100);
  const percent = passed[passed.length - 1];
  if (percent === undefined) return null;
  const last = percent === NEAR_MISS_PERCENTS[NEAR_MISS_PERCENTS.length - 1];
  return {
    percent,
    title: `Near miss! Severity ${percent}%`,
    detail: last ? "Any more and the Gig is shut down." : "A little more and the Gig is shut down.",
  };
}

/** The line on a completed Gig's card when it got through close to a Shutdown, or null if it never came close. */
export function nearMissSurvived(totalSeverity: number, maxSeverity: number): string | null {
  const reached = severityPercent(totalSeverity, maxSeverity);
  return reached >= SEVERITY_CRITICAL_PERCENT ? `Near miss: you got through with Severity at ${reached}%.` : null;
}

/** The most Crushes listed one by one in the Score's breakdown; the rest are added up on one line. */
export const MAX_CRUSHES_LISTED = 3;

/** One line of the Score's breakdown under the Score itself. */
export interface ScoreLine {
  readonly label: string;
  readonly points: string;
  /** Whether the line takes points away, shown in the error colour. */
  readonly penalty: boolean;
}

/**
 * The breakdown of a completed Gig's Score: the Crowd's Enjoyment, then the three
 * worst Crushes and the rest added up, or "No Crushes" if there were none.
 */
export function scoreLines(score: ScoreSnapshot, maxSeverity: number): ScoreLine[] {
  const lines: ScoreLine[] = [{ label: "Enjoyment", points: `+${formatPoints(score.enjoyment)}`, penalty: false }];
  const worstFirst = [...score.crushPenalties].sort((a, b) => b.penalty - a.penalty);
  for (const { crushId, severity, penalty } of worstFirst.slice(0, MAX_CRUSHES_LISTED)) {
    lines.push({
      label: `Crush ${crushId + 1}, Severity ${severityPercent(severity, maxSeverity)}%`,
      points: `-${formatPoints(penalty)}`,
      penalty: true,
    });
  }
  const rest = worstFirst.slice(MAX_CRUSHES_LISTED);
  if (rest.length > 0) {
    lines.push({
      label: `${rest.length} more Crush${rest.length === 1 ? "" : "es"}`,
      points: `-${formatPoints(rest.reduce((sum, { penalty }) => sum + penalty, 0))}`,
      penalty: true,
    });
  }
  if (worstFirst.length === 0) lines.push({ label: "No Crushes", points: "-0", penalty: false });
  return lines;
}
