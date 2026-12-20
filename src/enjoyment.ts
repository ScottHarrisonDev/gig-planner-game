/**
 * How fast an Attendee builds up Enjoyment where they stand. Internal to the Gig.
 *
 * Anyone at or ahead of the full-rate row earns the full rate, and the rate fades the
 * further behind it they stand. Being in a Crush cuts it to a fraction. Edge Preference
 * plays no part. For now the Gig gives every Attendee the front row as their full-rate
 * row, until Enjoyment is measured against the Front Zone.
 */

import type { EnjoymentCurve } from "./gig";

/** One Attendee, as far as Enjoyment is concerned. Rows are numbered from the Stage end of the Venue back. */
export interface Enjoyer {
  /** How far back the Attendee's centre is, in cells. */
  readonly y: number;
  /** The row behind which the Attendee's Enjoyment starts to fade; it may lie between rows. */
  readonly fullRateRow: number;
}

/** The Enjoyment an Attendee earns per second of the Set where they stand now. */
export function enjoymentRate(curve: EnjoymentCurve, attendee: Enjoyer, inCrush: boolean): number {
  const { fullRate, fadeRows, furthestBehindFraction, inCrushFraction } = curve;
  const behind = rowsBehind(attendee);
  const faded = fadeRows > 0 ? Math.min(1, behind / fadeRows) : Math.sign(behind);
  const rate = fullRate * (1 + (furthestBehindFraction - 1) * faded);
  return inCrush ? rate * inCrushFraction : rate;
}

/**
 * How many rows behind their full-rate row an Attendee stands: 0 anywhere in the row
 * nearest it, or ahead of it.
 */
function rowsBehind({ y, fullRateRow }: Enjoyer): number {
  return Math.max(0, y - (Math.round(fullRateRow) + 1));
}
