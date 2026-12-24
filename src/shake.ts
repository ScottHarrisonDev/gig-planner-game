/**
 * Screen shake: the Venue shudders while the total Severity climbs, harder the nearer it
 * is to a Shutdown, and jolts once at a Shutdown. It reads the Gig's snapshot and holds no
 * game rules. Offsets are whole art pixels, so the pixel art stays crisp.
 */
import type { Phase } from "./gig";

/** Share of the way to a Shutdown below which climbing Severity doesn't shake the Venue. */
export const SHAKE_FROM = 0.2;
/** The most the Venue moves, in art pixels, while Severity climbs right by the limit. */
export const SHAKE_MOST = 3;
/** How far the Venue jolts at a Shutdown, in art pixels, before settling over `SHAKE_BURST_SECONDS`. */
export const SHAKE_BURST = 5;
export const SHAKE_BURST_SECONDS = 0.5;
/** How many times a second the shake picks a new offset. */
const SHAKE_RATE = 20;
/** How quickly the shake follows Severity starting or stopping climbing, per second. */
const SHAKE_EASE = 6;

export interface Offset {
  readonly x: number;
  readonly y: number;
}

const STILL: Offset = { x: 0, y: 0 };

/** How hard climbing Severity shakes the Venue, from 0 to 1, by the share of the way to a Shutdown. */
export function shakeStrength(fraction: number): number {
  if (fraction <= SHAKE_FROM) return 0;
  return Math.min(1, (fraction - SHAKE_FROM) / (1 - SHAKE_FROM));
}

/** A fixed pseudo-random number from -1 to 1 for a whole number, so a shake never draws on the Gig's random choices. */
function jitter(n: number): number {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

export interface ShakeInput {
  readonly phase: Phase;
  readonly totalSeverity: number;
}

/**
 * Makes a shake that follows one Gig. Call it every frame with the snapshot, the Venue's
 * `maxSeverity`, the time in seconds and whether movement should be kept still
 * (prefers-reduced-motion): it gives how far to move the Venue, in art pixels.
 */
export function createShake(): (snapshot: ShakeInput, maxSeverity: number, time: number, still: boolean) => Offset {
  let lastTime: number | null = null;
  let lastSeverity = 0;
  let lastPhase: Phase = "Planning";
  /** 1 while Severity keeps climbing, easing to 0 once it stops. */
  let climbing = 0;
  /** What is left of the Shutdown jolt, from 1 down to 0. */
  let burst = 0;

  return (snapshot, maxSeverity, time, still) => {
    const dt = lastTime === null ? 0 : Math.max(0, Math.min(0.25, time - lastTime));
    lastTime = time;
    const { phase, totalSeverity } = snapshot;
    const rising = totalSeverity > lastSeverity + 1e-9;
    lastSeverity = totalSeverity;
    if (phase === "Shutdown" && lastPhase === "Running") burst = 1;
    lastPhase = phase;
    if (phase === "Planning") {
      climbing = 0;
      burst = 0;
      return STILL;
    }

    climbing += ((rising && phase === "Running" ? 1 : 0) - climbing) * Math.min(1, dt * SHAKE_EASE);
    burst = Math.max(0, burst - dt / SHAKE_BURST_SECONDS);
    if (still) return STILL;

    const amount = Math.max(SHAKE_MOST * climbing * shakeStrength(totalSeverity / maxSeverity), SHAKE_BURST * burst);
    if (amount < 0.5) return STILL;
    const beat = Math.floor(time * SHAKE_RATE);
    // Math.round can give -0, which reads oddly in a transform and in tests.
    return { x: Math.round(amount * jitter(beat)) || 0, y: Math.round(amount * jitter(beat + 7919)) || 0 };
  };
}
