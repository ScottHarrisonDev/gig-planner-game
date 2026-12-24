/**
 * The push of the Crowd, which is what squashes Attendees (ADR-0002, ADR-0003). Internal
 * to the Gig.
 *
 * Every Attendee who has not Settled pushes the way they are walking. Each Attendee passes
 * everything they push or are pushed with on to whatever they are touching in the
 * direction they push: one who has not Settled pushes it on the way they are walking, and
 * a Settled one, who adds none of their own, the way it came to them. Other Attendees
 * carry it on, the Stage and Barriers absorb it, and push pressed into a side wall or into
 * open space is lost. When two Attendees walk into each other, their pushes meet and hold
 * each other.
 *
 * Only push that ends up absorbed, or meets push coming the other way, squashes anyone. So
 * push builds up through a deep, unbroken Crowd against the Stage or a Barrier, but not
 * against a side wall, and not in a Crowd that is only walking along together.
 */

import { createCrowdGrid } from "./crowd-grid";
import type { CellRegion, Position } from "./gig";

/** One Attendee, as far as push is concerned. */
export interface Pusher {
  /** Centre of the Attendee, in cells. */
  readonly position: Position;
  /** The unit direction the Attendee is walking, or null once they have Settled. */
  readonly heading: Position | null;
  /** How hard they push, in Attendees' worth of pushing: 1 if left out. Ignored without a heading. */
  readonly strength?: number;
}

/** What the Crowd is pushing in, as far as push is concerned. */
export interface PushSurroundings {
  /** Radius of an Attendee, in cells. */
  readonly radius: number;
  /** Everything that absorbs push: the Stage and every Barrier. */
  readonly obstacles: readonly CellRegion[];
}

/**
 * How far apart (in cells) two Attendees' edges, or an Attendee's edge and an obstacle,
 * may be and still count as touching, so that push passes between them.
 */
const CONTACT_SLACK = 0.05;

/**
 * Most sweeps of passing push on through the Crowd, and of working out how much of it is
 * held. Push usually settles in a few; the limit only stops push that goes round in a
 * loop from being passed on for ever.
 */
const MAX_PUSH_SWEEPS = 32;

/** Push smaller than this, in Attendees' worth of pushing, is not worth passing on. */
const PUSH_EPSILON = 1e-6;

/** Where the push through the Crowd goes, indexed like the pushers (see `tracePush`). */
interface PushFlow {
  /** The pushers' indices from the back of the Venue to the front. */
  readonly order: readonly number[];
  /** All the push each Attendee receives from others and passes on. */
  readonly received: number[];
  /**
   * All the push each Attendee receives from others walking straight into them while they
   * walk straight back: it goes no further, so all of it squashes them.
   */
  readonly heldHeadOn: number[];
  /** How much push each Attendee passes on to each other Attendee, keyed by their index. */
  readonly passedOn: Map<number, number>[];
  /** How much of the push each Attendee passes on stops there: absorbed by the Stage or a Barrier, or held by push coming the other way. */
  readonly stopped: number[];
  /** How much of the push each Attendee passes on goes into a side wall or open space. */
  readonly lost: number[];
}

/** Who and what one Attendee leans on as they push (see `tracePush`). */
interface Leaning {
  /** The Attendees they lean on, each weighted by how squarely they are ahead, and whether they are walking straight back. */
  readonly leanedOn: readonly { readonly index: number; readonly weight: number; readonly headOn: boolean }[];
  /** How squarely the Stage and Barriers they touch are ahead of them, added up. */
  readonly absorbing: number;
}

/**
 * How hard each Attendee is being squashed by the push of the Crowd, in Attendees' worth
 * of pushing, in the same order as `pushers`.
 */
export function measurePush(pushers: readonly Pusher[], surroundings: PushSurroundings): number[] {
  const flow = tracePush(pushers, surroundings);
  const held = fractionsHeld(flow);
  return pushers.map((_, index) => flow.received[index]! * held[index]! + flow.heldHeadOn[index]!);
}

/**
 * Follows the push of every Attendee who has not Settled through the Crowd, and records
 * where it all goes: how much each Attendee receives, how much each passes on to each
 * other Attendee, and how much of what each passes on is stopped or lost.
 *
 * Push is passed on in sweeps from the back of the Venue to the front, so push heading
 * for the Stage passes right through in one sweep; push going sideways or backwards takes
 * another sweep or two.
 */
function tracePush(pushers: readonly Pusher[], { radius, obstacles }: PushSurroundings): PushFlow {
  const diameter = 2 * radius;
  const count = pushers.length;
  const contact = diameter + CONTACT_SLACK;
  // A grid reaching from the top-left corner of the Venue to the furthest Attendee.
  const crowd = createCrowdGrid(
    Math.floor(Math.max(0, ...pushers.map(({ position }) => position.x))) + 1,
    Math.floor(Math.max(0, ...pushers.map(({ position }) => position.y))) + 1,
  );
  pushers.forEach(({ position }, index) => crowd.place(index, position));
  /** Everyone each Attendee is touching, in index order. */
  const touching = pushers.map(({ position }, a) =>
    crowd.near(position, contact).filter((b) => b !== a && distanceBetween(position, pushers[b]!.position) <= contact),
  );
  /** Every obstacle each Attendee is touching, in the order of `obstacles`: no others can take their push. */
  const touchingObstacles = pushers.map(({ position }) =>
    obstacles.filter((obstacle) => distanceBetween(position, nearestPointInRegion(position, obstacle)) <= radius + CONTACT_SLACK),
  );
  // The Stage is at the top of the Venue, so the back is the bottom, with ties broken by order.
  const order = pushers.map((_, index) => index).sort((a, b) => pushers[b]!.position.y - pushers[a]!.position.y || a - b);

  const flow: PushFlow = {
    order,
    received: new Array<number>(count).fill(0),
    heldHeadOn: new Array<number>(count).fill(0),
    passedOn: pushers.map(() => new Map<number, number>()),
    stopped: new Array<number>(count).fill(0),
    lost: new Array<number>(count).fill(0),
  };
  /** Push each Attendee holds that they have not yet passed on: to begin with, their own. */
  const waiting = pushers.map(({ heading, strength }) => (heading ? (strength ?? 1) : 0));
  /** The direction of all the push each Attendee has received, weighted by how much. */
  const arriving = pushers.map(() => ({ x: 0, y: 0 }));
  const leaningOf: (Leaning | undefined)[] = [];

  /** Who and what an Attendee pushing in `direction` leans on, each weighted by how squarely it is ahead. */
  function leaning(index: number, direction: Position): Leaning {
    const { position, heading } = pushers[index]!;
    const leanedOn: Leaning["leanedOn"][number][] = [];
    for (const other of touching[index]!) {
      const { position: otherPosition, heading: otherHeading } = pushers[other]!;
      const weight = squarenessAhead(position, otherPosition, direction, diameter);
      if (weight <= 0) continue;
      const headOn = !!heading && !!otherHeading && squarenessAhead(otherPosition, position, otherHeading, diameter) > 0;
      leanedOn.push({ index: other, weight, headOn });
    }
    let absorbing = 0;
    for (const obstacle of touchingObstacles[index]!) {
      absorbing += squarenessAhead(position, nearestPointInRegion(position, obstacle), direction, radius);
    }
    return { leanedOn, absorbing };
  }

  for (let sweep = 0; sweep < MAX_PUSH_SWEEPS; sweep++) {
    let passed = false;
    for (const index of order) {
      const push = waiting[index]!;
      if (push <= PUSH_EPSILON) continue;
      waiting[index] = 0;
      passed = true;
      const { heading } = pushers[index]!;
      const direction = heading ?? unit(arriving[index]!);
      if (!direction) {
        flow.lost[index]! += push; // pushed equally from opposite sides: it goes nowhere
        continue;
      }
      // A walker always pushes the same way, so what they lean on is worked out only once.
      const { leanedOn, absorbing } = heading ? (leaningOf[index] ??= leaning(index, direction)) : leaning(index, direction);
      const total = leanedOn.reduce((sum, { weight }) => sum + weight, absorbing);
      if (total === 0) {
        flow.lost[index]! += push; // nothing to push against that way: the push goes into walking
        continue;
      }

      flow.stopped[index]! += (push * absorbing) / total;
      const passedOn = flow.passedOn[index]!;
      for (const { index: other, weight, headOn } of leanedOn) {
        const share = (push * weight) / total;
        if (headOn) {
          // Walking into someone walking back into them: the two pushes hold each other.
          flow.stopped[index]! += share;
          flow.heldHeadOn[other]! += share;
          continue;
        }
        passedOn.set(other, (passedOn.get(other) ?? 0) + share);
        flow.received[other]! += share;
        waiting[other]! += share;
        arriving[other]!.x += share * direction.x;
        arriving[other]!.y += share * direction.y;
      }
    }
    if (!passed) break;
  }
  // Push still going round in a loop when the sweeps run out goes nowhere.
  waiting.forEach((push, index) => (flow.lost[index]! += push));
  return flow;
}

/**
 * The fraction of the push each Attendee passes on that ends up held, by the Stage, a
 * Barrier or push coming the other way, rather than lost into a side wall or open space,
 * through however many other Attendees it passes on the way. Worked out by repeating
 * until it stops changing.
 */
function fractionsHeld({ order, passedOn, stopped, lost }: PushFlow): number[] {
  const held = new Array<number>(passedOn.length).fill(0);
  // Front first, since push mostly passes forwards and what is held ahead decides what is held behind.
  const frontToBack = [...order].reverse();
  for (let sweep = 0; sweep < MAX_PUSH_SWEEPS; sweep++) {
    let change = 0;
    for (const index of frontToBack) {
      let total = stopped[index]! + lost[index]!;
      let heldOn = stopped[index]!;
      for (const [other, share] of passedOn[index]!) {
        total += share;
        heldOn += share * held[other]!;
      }
      const fraction = total > 0 ? heldOn / total : 0;
      change = Math.max(change, Math.abs(fraction - held[index]!));
      held[index] = fraction;
    }
    if (change <= PUSH_EPSILON) break;
  }
  return held;
}

/**
 * How squarely `point` lies ahead of an Attendee along `heading`, if the Attendee is
 * touching it (within `reach` of their centre, plus a little slack): from 1 dead ahead
 * down to 0 at their side. 0 if it is behind them or out of reach.
 */
function squarenessAhead(attendee: Position, point: Position, heading: Position, reach: number): number {
  const distance = distanceBetween(attendee, point);
  if (distance === 0 || distance > reach + CONTACT_SLACK) return 0;
  return Math.max(0, ((point.x - attendee.x) * heading.x + (point.y - attendee.y) * heading.y) / distance);
}

// The geometry below repeats a few helpers of gig.ts on purpose: sharing them from one
// module makes the Gig's tightest loops markedly slower when run under the test runner.

function distanceBetween(a: Position, b: Position): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function nearestPointInRegion(point: Position, region: CellRegion): Position {
  return {
    x: clamp(point.x, region.column, region.column + region.columns),
    y: clamp(point.y, region.row, region.row + region.rows),
  };
}

/** The unit vector pointing the same way as `vector`, or null if it has no length. */
function unit(vector: Position): Position | null {
  const length = Math.hypot(vector.x, vector.y);
  return length > 0 ? { x: vector.x / length, y: vector.y / length } : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
