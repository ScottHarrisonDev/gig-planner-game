/** Sizing the Venue on the page. Holds no game rules. */

export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * Share of the room that may be left unused to keep every art pixel the same whole
 * number of device pixels. Past this, the Venue fills the room instead.
 */
const MOST_UNUSED = 0.15;

/**
 * CSS pixels per canvas pixel for drawing the Venue in a room. The largest whole number
 * of device pixels per canvas pixel that fits, so every pixel is drawn the same size;
 * if that would leave more than 15% of the room unused (or not fit at all), the scale
 * that fills the room instead.
 */
export function venueScale(room: Size, canvas: Size, devicePixelRatio: number): number {
  const fill = Math.min(room.width / canvas.width, room.height / canvas.height);
  const whole = Math.floor(fill * devicePixelRatio) / devicePixelRatio;
  return whole >= fill * (1 - MOST_UNUSED) ? whole : fill;
}
