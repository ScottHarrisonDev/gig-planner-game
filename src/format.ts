/** Wording and numbers for the page around the Venue. Holds no game rules. */
import type { Phase, PlanningRefusal } from "./gig";

/** What the player is told when the Gig refuses a planning call. */
export const REFUSAL_MESSAGES: Record<PlanningRefusal, string> = {
  "no-barriers-left": "No Barriers left: remove one to place it elsewhere.",
  "cell-occupied": "A Barrier can't overlap another Barrier or the Entrance.",
  "out-of-bounds": "Barriers must fit on the Floor.",
  "no-barrier": "There is no Barrier there to remove.",
  "not-planning": "The doors are open: Barriers are locked.",
  "seals-entrance": "That would cut the Entrance off from the front of the Floor.",
};

/** The tray's hint during the Planning Phase, while no refusal is showing. */
export const PLANNING_HINT = "Tap the Floor to place a Barrier. Tap a Barrier to remove it.";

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

/** "1 Barrier left", "4 Barriers left". */
export function barriersLeftLabel(remaining: number): string {
  return `${remaining} Barrier${remaining === 1 ? "" : "s"} left`;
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
