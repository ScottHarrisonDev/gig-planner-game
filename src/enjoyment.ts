/**
 * How fast an Attendee builds up Enjoyment where they stand. Internal to the Gig.
 *
 * Enjoyment is measured against the depth each Attendee wants, not against the Stage
 * alone: anyone at or ahead of the row their Eagerness wants earns the full rate, however
 * far back that row is, and the rate fades the further behind it they stand. Being in a
 * Crush cuts it to a fraction. Edge Preference plays no part.
 */

import type { EnjoymentCurve } from "./gig";

/** One Attendee, as far as Enjoyment is concerned. Rows are numbered from the Stage end of the Venue back. */
export interface Enjoyer {
  /** How far back the Attendee's centre is, in cells. */
  readonly y: number;
  /** The row the Attendee wants to stand in; it may lie between rows. */
  readonly wantedRow: number;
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
 * How many rows behind their wanted depth an Attendee stands: 0 anywhere in the row
 * nearest the depth they want (where a Spot at that depth lies), or ahead of it.
 */
function rowsBehind({ y, wantedRow }: Enjoyer): number {
  return Math.max(0, y - (Math.round(wantedRow) + 1));
}
