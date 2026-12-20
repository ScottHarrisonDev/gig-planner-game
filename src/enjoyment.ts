/**
 * How fast an Attendee builds up Enjoyment where they stand. Internal to the Gig.
 *
 * Anyone in the Front Zone earns the full rate, and the rate fades the further behind it
 * they stand. Being in a Crush cuts it to a fraction. Edge Preference plays no part:
 * Edge-preferring Attendees never take a Spot behind the Front Zone, so they earn the full
 * rate once they reach theirs.
 */

import type { EnjoymentCurve } from "./gig";

/**
 * The Enjoyment an Attendee earns per second of the Set where they stand now: `y` is how
 * far back their centre is, in cells from the Stage end of the Venue, and `frontZoneRows`
 * how many rows deep the Front Zone is.
 */
export function enjoymentRate(curve: EnjoymentCurve, frontZoneRows: number, y: number, inCrush: boolean): number {
  const { fullRate, fadeRows, furthestBehindFraction, inCrushFraction } = curve;
  const behind = Math.max(0, y - frontZoneRows);
  const faded = fadeRows > 0 ? Math.min(1, behind / fadeRows) : Math.sign(behind);
  const rate = fullRate * (1 + (furthestBehindFraction - 1) * faded);
  return inCrush ? rate * inCrushFraction : rate;
}
