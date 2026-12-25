/**
 * The headless Gig simulation. It holds every game rule and has no p5.js dependency.
 *
 * Coordinates are measured in grid cells: x grows to the right and y grows downwards,
 * so the Stage sits at the top of the Venue (small y) and the Entrance at the bottom.
 */

import { createCrowdGrid, type CrowdGrid } from "./crowd-grid";
import { computeFlowField, type FlowField } from "./flow-field";
import { enjoymentRate } from "./enjoyment";
import { measurePush } from "./push";
import { createRandom, type Random } from "./random";
import { chooseWayRound, type Occupant, type SteppedRound } from "./step-round";

export interface Cell {
  readonly column: number;
  readonly row: number;
}

export interface CellRegion {
  readonly column: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
}

/** A run of cells along one row, such as the Entrance. */
export interface CellSpan {
  readonly column: number;
  readonly row: number;
  readonly columns: number;
}

export interface VenueConfiguration {
  /**
   * Size of the Venue's grid. The Floor is every cell from the row in front of the Stage
   * down: the Stage, and the area beside it (see `areaBesideStage`), are not Floor.
   */
  readonly floor: { readonly columns: number; readonly rows: number };
  readonly stage: CellRegion;
  /**
   * The Entrance: a run of cells along the bottom row. Each Attendee arrives at a random
   * point along it, and no Barrier may cover any of it.
   */
  readonly entrance: CellSpan;
  /** The total number of Attendees who will arrive during the Gig. */
  readonly capacity: number;
  /**
   * Seconds over which the Attendees arrive, from the Entrance opening: everyone is due
   * by its end. They arrive in a rush that thins out, the arrival rate falling evenly
   * from its peak to zero over the window.
   */
  readonly arrivalWindow: number;
  /** Length of the Set in seconds. */
  readonly setLength: number;
  /** Base walking speed of an Attendee, in cells per second, which their Eagerness scales. */
  readonly attendeeSpeed: number;
  /** Radius of an Attendee, in cells. */
  readonly attendeeRadius: number;
  /**
   * How far two Attendees may physically overlap, as a fraction of their diameter: their
   * centres never come closer than `2 × attendeeRadius × (1 − maxCompression)`. This is
   * the soft-body limit on movement; how compressed an Attendee counts as comes from the
   * push on them (see `crowdStiffness`).
   */
  readonly maxCompression: number;
  /**
   * How quickly overlapping Attendees spring back apart, per second. Higher values let
   * them overlap less while they walk into each other.
   */
  readonly separationRate: number;
  /**
   * How much push it takes to squash an Attendee, in Attendees' worth of pushing: one
   * pushed this hard from behind is about two-thirds compressed (1 − 1/e).
   */
  readonly crowdStiffness: number;
  /**
   * The money the player may spend during the Planning Phase, in dollars. Everything placed
   * costs its price (see `prices`), and nothing may be placed that the money left won't cover.
   */
  readonly budget: number;
  /** What each thing the player can place costs, in dollars. */
  readonly prices: Prices;
  /**
   * How many Attendees standing still (Settled, or held up) make a cell too full for an
   * Attendee, from the least to the most eager. Nobody chooses a Spot in a cell too full for
   * them, and one held up with such a cell straight ahead Settles where they are instead of
   * pushing into it. Left out, cells are never too full.
   */
  readonly cellCapacity?: EagernessRange;
  /** How Eagerness is spread across the Crowd and what it does to each Attendee. */
  readonly eagerness: EagernessConfiguration;
  /**
   * The share of Attendees, from 0 to 1, who have an Edge Preference: each arriving
   * Attendee has one with this chance, whatever their Eagerness.
   */
  readonly edgePreferenceShare: number;
  /**
   * How many columns in from each side wall an Attendee with an Edge Preference will
   * stand: their Spot is always within this band, and inside the Front Zone.
   */
  readonly edgeBandColumns: number;
  /**
   * How many rows deep the Front Zone is: the part of the Floor nearest the Stage, counted
   * from the top of the Venue, so its first row of Floor is the row in front of the Stage.
   * It is where every Attendee wants to be.
   */
  readonly frontZoneRows: number;
  /**
   * How many cells straight ahead, up their own column towards the Stage, a blocked
   * Attendee looks for a front: the Stage, a Barrier, or anywhere else that isn't Floor
   * (the top wall, or the area beside the Stage). If one is that close they Settle at once
   * instead of losing patience, as long as they are content with the view from there (see
   * `EagernessConfiguration.frontContentment`). 0 means nobody Settles against a front.
   */
  readonly frontReachRows: number;
  /**
   * Whether a Barrier only counts as a front (see `frontReachRows`) once the space just
   * beyond it is full for the Attendee (see `cellCapacity`). Left out, a Barrier is always a
   * front.
   */
  readonly barriersHoldOnlyWhenFull?: boolean;
  /**
   * Prototype: big connected crowds lean forward (see `GroupLeanConfiguration`). Left out,
   * nobody leans.
   */
  readonly groupLean?: GroupLeanConfiguration;
  /** Prototype: how hard someone still walking pushes, in Attendees' worth of pushing: 1 if left out. */
  readonly walkingPush?: number;
  /** What Security does to the Crowd near them (see `SecurityConfiguration`). Left out, Security changes nothing. */
  readonly security?: SecurityConfiguration;
  /**
   * The safe limit on a cell's Density. A connected group of Floor cells above it is a
   * Crush.
   */
  readonly densityThreshold: number;
  /**
   * The total Severity of all Crushes at which the Gig is Shut down. Severity is in
   * Density-over-the-threshold seconds: each cell of a Crush adds how far its Density is
   * over `densityThreshold`, for every second.
   */
  readonly maxSeverity: number;
  /** How much each Attendee enjoys the Set, depending on where they stand. */
  readonly enjoyment: EnjoymentCurve;
  /** How much Score each unit of a Crush's final Severity costs. */
  readonly penaltyPerSeverity: number;
  /**
   * How Settled Attendees drift forward into open space nearer the Stage over the Set.
   * Left out, or with an `interval` of 0, nobody drifts: Settled Attendees stay where they
   * Settled.
   */
  readonly drift?: DriftConfiguration;
}

/**
 * Every `interval` seconds, a Settled Attendee who isn't already drifting looks at the open
 * Floor cells one row nearer the Stage: straight ahead and the two diagonals. A cell counts
 * as open if it is less packed than `roomBelow` (counting 1 for each Attendee in it and a
 * quarter for each in a cell around it, leaving the Attendee themselves out). If any is
 * open they shuffle into the most appealing, as they would weigh it as a Spot, at
 * `speedFraction` of their walking speed, staying Settled. They never push, walk into a
 * Barrier, onto the Stage or beside it, and an Attendee with an Edge Preference only drifts
 * into the cells they could choose as a Spot. A drift that stops making way is dropped
 * until their next look.
 */
/** What each thing the player can place during the Planning Phase costs, in dollars. */
export interface Prices {
  /** A Barrier, three cells wide. */
  readonly barrier: number;
  /** A Small Barrier, one cell. */
  readonly smallBarrier: number;
  /** Security, deployed to one cell during the Set. */
  readonly security: number;
}

/**
 * Security are deployed during the Set to one Floor cell, and `arrivalDelay` seconds later
 * reach it and start calming the Crowd around them: every Attendee whose centre is within
 * `radius` cells of the middle of that cell. Calmed Attendees push with only `pushShare` of
 * their usual strength, and with `settleBlocked`, one who is blocked Settles at once instead
 * of losing patience and pushing on. Security never block anyone's way and never absorb push.
 */
export interface SecurityConfiguration {
  readonly radius: number;
  readonly pushShare: number;
  readonly settleBlocked: boolean;
  /** Seconds from being deployed until Security reach their cell and start calming: 0 if left out. */
  readonly arrivalDelay?: number;
}

/** Something the player can buy, named as in `Prices`: Barriers in the Planning Phase, Security during the Set. */
export type Placeable = keyof Prices;

/** A Barrier three cells wide, or a Small Barrier of one cell. */
export type BarrierSize = "large" | "small";

export interface DriftConfiguration {
  /** Seconds between an Attendee's looks for open space ahead: 0 turns drifting off. */
  readonly interval: number;
  /** How fast a drifting Attendee moves, as a fraction of their walking speed. */
  readonly speedFraction: number;
  /** How packed a cell may be, and still count as open space to drift into. */
  readonly roomBelow: number;
  /**
   * Whether a Settled Attendee with no open space ahead drifts sideways into open space
   * instead: one cell the way that leads nearer the front of the Floor (behind a Barrier,
   * towards its nearer end), or where both ways are as near, towards the middle of the
   * Venue. Left out, nobody does.
   */
  readonly towardsMiddle?: boolean;
  /**
   * How packed the cell beside an Attendee may be, and still count as open space to drift
   * sideways into (see `towardsMiddle`). Left out, it is `roomBelow`.
   */
  readonly sidewaysRoomBelow?: number;
  /**
   * Prototype: a Settled Attendee with no other way to drift spreads sideways, one cell
   * left or right into whichever is less packed, if it is at least this much less packed
   * than where they stand, even though it is no nearer the front. Left out, nobody spreads.
   */
  readonly spreadMargin?: number;
}

/**
 * Each Attendee's Eagerness runs from 0 (the least eager) to 1 (the most eager). It is
 * the average of `draws` random numbers, so the more draws, the more Attendees fall near
 * the middle. Everything it sets runs in a straight line from the least to the most eager.
 * It does not set where anyone wants to end up: everyone wants to be as near the Stage as
 * they can.
 */
export interface EagernessConfiguration {
  /** How many random numbers from 0 to 1 are averaged for each Attendee's Eagerness: 1 spreads it evenly. */
  readonly draws: number;
  /** Walking speed as a multiple of `attendeeSpeed`. */
  readonly speed: EagernessRange;
  /** How long, in seconds, an Attendee keeps pushing on while blocked before they Settle. */
  readonly patience: EagernessRange;
  /**
   * How much a packed Spot puts an Attendee off: for each Attendee packed into it, a
   * Spot counts as this many cells further from the Stage.
   */
  readonly crowdAversion: EagernessRange;
  /**
   * How good the view must be for a blocked Attendee to be content to Settle against a
   * front within `frontReachRows`: the Enjoyment rate where they stand (not counting any
   * Crush), as a share of the Enjoyment curve's `fullRate`. Anywhere in the Front Zone
   * earns the full rate, so a front there always holds everyone. Left out, it is 0 for
   * everyone: content at any front, however far back.
   */
  readonly frontContentment?: EagernessRange;
}

/** A value for the least eager Attendee and one for the most eager. */
export interface EagernessRange {
  readonly least: number;
  readonly most: number;
}

/**
 * The Enjoyment an Attendee earns per second of the Set. They earn the `fullRate`
 * anywhere in the Front Zone. Behind it the rate fades in a straight line, down to the
 * `furthestBehindFraction` of the full rate once their centre is `fadeRows` cells behind
 * the back of the Front Zone. While they stand in a Crush they earn only the
 * `inCrushFraction` of that.
 */
export interface EnjoymentCurve {
  readonly fullRate: number;
  readonly fadeRows: number;
  readonly furthestBehindFraction: number;
  readonly inCrushFraction: number;
}

export type Phase = "Planning" | "Running" | "Shutdown" | "Complete";

export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface AttendeeSnapshot {
  /** Stable identifier: Attendees are numbered from 0 in order of arrival. */
  readonly id: number;
  /** Centre of the Attendee, in cells. */
  readonly position: Position;
  /**
   * How squashed the Attendee is by the push of the Crowd behind them, from 0 (nobody
   * pushing on them) rising towards 1 the harder they are pushed.
   */
  readonly compression: number;
  /** How keen the Attendee is to get close to the Stage, from 0 (the least eager) to 1 (the most). */
  readonly eagerness: number;
  /** Whether the Attendee wants to watch from beside a side wall of the Venue rather than out in the open Floor. */
  readonly edgePreference: boolean;
  /** The cell of the Spot the Attendee is heading for, or Settled in; null until they first choose one. */
  readonly spot: Cell | null;
  /** Whether the Attendee has stopped trying to advance and is watching the Set. */
  readonly settled: boolean;
  /** The Enjoyment the Attendee has built up so far. */
  readonly enjoyment: number;
}

/** Security deployed during the Set. */
export interface SecuritySnapshot {
  /** The Floor cell they were deployed to. */
  readonly cell: Cell;
  /** Seconds until they reach the cell and start calming the Crowd: 0 once they are on duty. */
  readonly arrivesIn: number;
}

export interface CrushSnapshot {
  /**
   * Stable identifier: a Crush keeps it from step to step while it grows, shrinks or
   * swallows another Crush. Crushes are numbered from 0 in the order they formed.
   */
  readonly id: number;
  /**
   * The connected cells over the Density threshold that make up the Crush now, in row
   * then column order. Empty while the Crush has died down for the moment: it is
   * remembered, keeps its Severity, and carries on if its cells go over again.
   */
  readonly cells: readonly Cell[];
  /**
   * How bad the Crush has become: for every second it has gone on, how far each of its
   * cells was over the Density threshold, added up. It never decreases. A piece split off
   * another Crush starts from 0, and a Crush that swallows others adds their Severity to
   * its own. The Gig is Shut down when the total Severity of all Crushes reaches the
   * Venue's `maxSeverity`.
   */
  readonly severity: number;
}

/** The result of a completed Gig, with its breakdown. */
export interface ScoreSnapshot {
  /** The Score: the Crowd's total Enjoyment minus the Severity penalty. */
  readonly total: number;
  /** The Crowd's total Enjoyment over the Set. */
  readonly enjoyment: number;
  /** The penalty for every Crush's final Severity, added up. */
  readonly severityPenalty: number;
  /** The penalty for each Crush, in the order they formed. */
  readonly crushPenalties: readonly CrushPenalty[];
}

/** What one Crush costs the Score. */
export interface CrushPenalty {
  /** The `id` of the Crush, as in its `CrushSnapshot`. */
  readonly crushId: number;
  /** The Crush's final Severity. */
  readonly severity: number;
  /** The Score the Crush costs: its final Severity times the Venue's `penaltyPerSeverity`. */
  readonly penalty: number;
}

/** The outcome of a planning call: accepted, or refused with the reason why. */
export type PlanningResult = { readonly accepted: true } | { readonly accepted: false; readonly reason: PlanningRefusal };

export type PlanningRefusal =
  /** The money left in the budget won't cover it. */
  | "over-budget"
  /** One of the cells already holds a Barrier or Security, or is part of the Entrance. */
  | "cell-occupied"
  /** One of the Barrier's cells is not on the Floor: it is outside the Venue, part of the Stage or beside it. */
  | "out-of-bounds"
  /** There is no Barrier on the cell to remove. */
  | "no-barrier"
  /** The doors have opened, so the Barriers are locked. */
  | "not-planning"
  /** Security are deployed only while the Set is running. */
  | "not-running"
  /** The Barrier would cut some cell of the Entrance off from the front of the Floor. */
  | "seals-entrance";

/**
 * Prototype: a Group is a connected area (side by side, not diagonally) of Floor cells each
 * holding at least `crowdedAt` Attendees; Barriers and the Stage split Groups. Everyone
 * Settled in a Group bigger than `safeSize` Attendees leans straight towards the Stage, with
 * `strength` Attendees' worth of push for every `safeSize` Attendees the Group is over it.
 * The lean is push like any other: the Stage and Barriers absorb it, and it squashes those
 * caught in front.
 */
export interface GroupLeanConfiguration {
  readonly crowdedAt: number;
  readonly safeSize: number;
  readonly strength: number;
}

/** Prototype: a Group bigger than its safe size (see `GroupLeanConfiguration`). */
export interface GroupSnapshot {
  /** Its cells, in row then column order. */
  readonly cells: readonly Cell[];
  /** How many Attendees stand in it. */
  readonly size: number;
}

export interface GigSnapshot {
  readonly phase: Phase;
  /** Seconds of the Set played so far. */
  readonly setElapsed: number;
  /** Seconds of the Set still to play. */
  readonly setRemaining: number;
  /** Every Attendee who has arrived so far, in order of arrival. */
  readonly attendees: readonly AttendeeSnapshot[];
  /** Every Barrier placed, in row then column order. */
  readonly barriers: readonly BarrierSnapshot[];
  /** Every Security deployed this Set, in row then column order. */
  readonly security: readonly SecuritySnapshot[];
  /** The money still to spend from the budget, in dollars. */
  readonly budgetRemaining: number;
  /**
   * Density of every cell of the Venue, indexed `[row][column]`: the total compression
   * of the Attendees standing in that cell. 0 where nobody is being squashed.
   */
  readonly density: readonly (readonly number[])[];
  /** Every Crush so far, in the order they formed. */
  readonly crushes: readonly CrushSnapshot[];
  /** Prototype: every Group leaning forward (see `GroupLeanConfiguration`). */
  readonly leaningGroups?: readonly GroupSnapshot[];
  /**
   * The Severity of every Crush so far, added up, including those that have died down.
   * The Gig is Shut down when it reaches the Venue's `maxSeverity`.
   */
  readonly totalSeverity: number;
  /** The total Enjoyment the Crowd has built up so far. */
  readonly enjoyment: number;
  /** The Score once the Gig is Complete; null before then, and after a Shutdown. */
  readonly score: ScoreSnapshot | null;
}

export interface BarrierSnapshot {
  /** The cells the Barrier covers, left to right. */
  readonly cells: readonly Cell[];
  /** A Barrier three cells wide, or a Small Barrier of one cell. */
  readonly size: BarrierSize;
}

export interface Gig {
  /**
   * Places a Barrier centred on a cell during the Planning Phase (see `barrierCellsAt`):
   * three cells wide unless `size` is "small".
   */
  placeBarrier(cell: Cell, size?: BarrierSize): PlanningResult;
  /**
   * What `placeBarrier` would answer for a cell, without placing anything, so a preview
   * can show whether a Barrier can go there.
   */
  canPlaceBarrier(cell: Cell, size?: BarrierSize): PlanningResult;
  /** Removes the whole Barrier covering a cell during the Planning Phase, refunding its price. */
  removeBarrier(cell: Cell): PlanningResult;
  /**
   * Deploys Security to a Floor cell while the Set is running, paying their price. They
   * stay to the end of the Set, calming the Crowd once they reach the cell.
   */
  deploySecurity(cell: Cell): PlanningResult;
  /** What `deploySecurity` would answer for a cell, without deploying anyone. */
  canDeploySecurity(cell: Cell): PlanningResult;
  /** Ends the Planning Phase: the Entrance opens and the Set starts. */
  openDoors(): void;
  /**
   * From the end of a Gig (Shutdown or Complete), goes back to the Planning Phase with
   * the Barrier layout kept, clearing the Crowd, Crushes, Enjoyment, Set time and the
   * Security deployed during it, whose price is refunded. Does nothing before the Gig has ended.
   */
  retry(): void;
  /**
   * Like `retry`, but also clears every Barrier, restoring the full budget. Does
   * nothing before the Gig has ended.
   */
  reset(): void;
  /** Advances the simulation by `dt` seconds. Does nothing unless the Gig is Running. */
  step(dt: number): void;
  snapshot(): GigSnapshot;
}

/**
 * Tolerance for comparing accumulated times, so that summing many fixed timesteps
 * (for example ten steps of 0.1) lands exactly on the time they add up to.
 */
const TIME_EPSILON = 1e-9;

/** Straight up the Venue, towards the Stage: the way Attendees in a big Group lean. */
const TOWARDS_STAGE: Position = { x: 0, y: -1 };

/**
 * Most passes of the hard no-overlap rule per step. Pushing one pair apart can squash
 * another, so the rule repeats until nobody is too close or this limit is reached.
 */
const MAX_SEPARATION_PASSES = 32;

/**
 * The hard no-overlap rule pushes squashed Attendees this far (in cells) beyond the
 * closest they may be, so that repeated passes settle comfortably inside the limit.
 */
const SEPARATION_SLACK = 1e-3;

/**
 * An Attendee who covers less than this fraction of a full step's walk towards the
 * Stage counts as blocked for that step, and loses patience.
 */
const BLOCKED_PROGRESS = 0.5;

/**
 * How much a Spot's distance from the Stage counts against it, per cell. It is the yardstick
 * for everything else that counts against a Spot, and outweighs them all but a packed Spot
 * for the Attendees whom that puts off most.
 */
const STAGE_DISTANCE_WEIGHT = 1;

/**
 * How much the walk from an Attendee to a Spot counts against it, per cell walked:
 * enough to prefer the nearer of two otherwise equal Spots.
 */
const NEARNESS_WEIGHT = 0.1;

/** The contentment at a front when a Venue gives none: everyone is content at any front. */
const NO_CONTENTMENT_NEEDED: EagernessRange = { least: 0, most: 0 };

/** How far below an Attendee's contentment an Enjoyment rate may fall and still do, to absorb rounding. */
const CONTENTMENT_TOLERANCE = 1e-9;

/** Mixed into the seed for the generator that gives out Edge Preferences, so its sequence differs from the main one. */
const EDGE_PREFERENCE_SEED_MIX = 0x9e3779b9;

/** How close (in counts against a Spot) two Spots must be to count as equally appealing, to absorb rounding. */
const EQUAL_APPEAL_TOLERANCE = 1e-6;

/** How much an Attendee in a cell next to a Spot (sideways or diagonally) counts towards how packed it is, against 1 for one in it. */
const NEIGHBOUR_PACKING = 0.25;

/** How often, in seconds, a walking Attendee considers choosing another Spot. */
const SPOT_RECHOOSE_INTERVAL = 0.5;

/** How much better another Spot must count than an Attendee's own before they change to it, so they don't dither. */
const SPOT_SWITCH_MARGIN = 0.1;

/** How close (in cells) an Attendee must be to where they mean to stand in their Spot to have reached it. */
const SPOT_REACHED_TOLERANCE = 1e-3;

/** The most a lined-up pair of Attendees' push apart is turned from the line between them, in radians. */
const MAX_SEPARATION_TURN = 0.15;

/** How close (in cells) two Attendees' x or y must be for them to count as lined up along the grid. */
const LINED_UP_TOLERANCE = 1e-6;

/** Most passes per push of stepping an Attendee out of obstacles, which can sit side by side. */
const MAX_OBSTACLE_PASSES = 4;

/** How far (in cells) an Attendee may sit inside an obstacle before being stepped out, to absorb rounding. */
const OBSTACLE_TOLERANCE = 1e-9;

/**
 * How many random points along the Entrance an arriving Attendee tries before waiting
 * outside for room.
 */
const ARRIVAL_ATTEMPTS = 5;

/**
 * The fractional part of the golden ratio. Multiples of it spread evenly without
 * repeating, so it gives each pair of Attendees a fixed but well-spread push direction
 * without drawing on the Gig's random choices.
 */
const GOLDEN_RATIO_FRACTION = 0.6180339887498949;

/**
 * How much longer (in cells) one way round a Barrier may be than the other and still
 * count as about equal, so that an Attendee picks between them at random.
 */
const EQUAL_ROUTES_TOLERANCE = 1;

/** Which way round a Barrier an Attendee goes. */
type Side = "left" | "right";

/** The way an Attendee has chosen round a Barrier straight ahead of them. */
interface Detour {
  /** The centre cell of the Barrier. */
  readonly barrier: Cell;
  readonly side: Side;
}

/** A Barrier the player has placed: its centre cell and its size. */
interface PlacedBarrier {
  readonly centre: Cell;
  readonly size: BarrierSize;
}

/** Security the player has deployed: their cell, and the Set time at which they reach it. */
interface DeployedSecurity {
  readonly cell: Cell;
  readonly arrivesAt: number;
}

/** The way round one end of a Barrier: the cell beside that end, and the way there from anywhere. */
interface WayRound {
  readonly beside: Cell;
  readonly field: FlowField;
}

interface Crush {
  readonly id: number;
  /** The cells over the threshold that make up the Crush now: empty while it has died down. */
  cells: Cell[];
  /**
   * Where the Crush was last seen: its cells now, or its last cells before it died
   * down. An area over the threshold that overlaps this carries on this Crush.
   */
  footprint: Set<string>;
  severity: number;
}

interface Attendee {
  readonly id: number;
  x: number;
  y: number;
  compression: number;
  /** How keen the Attendee is to get close to the Stage, from 0 (the least eager) to 1 (the most). */
  readonly eagerness: number;
  /** Walking speed, in cells per second. */
  readonly speed: number;
  /** Seconds of being blocked the Attendee will still put up with before Settling. */
  patienceLeft: number;
  /** How much a packed Spot puts the Attendee off (see `EagernessConfiguration.crowdAversion`). */
  readonly crowdAversion: number;
  /** The share of the full Enjoyment rate they need to be content against a front (see `EagernessConfiguration.frontContentment`). */
  readonly frontContentment: number;
  /** How many standing still make a cell too full for them (see `VenueConfiguration.cellCapacity`); Infinity if never. */
  readonly fullAt: number;
  /** Whether the Attendee wants a Spot beside a side wall, within the Front Zone (see `edgeSpotCells`). */
  readonly edgePreference: boolean;
  /** The Spot the Attendee is heading for, or Settled in; null until they first choose one. */
  spot: Cell | null;
  /** When, in seconds into the Set, the Attendee next considers choosing another Spot. */
  nextSpotChoice: number;
  settled: boolean;
  enjoyment: number;
  /** The side chosen round the Barrier straight ahead, kept until the Attendee is past it. */
  detour: Detour | null;
  /** The cell a Settled Attendee is drifting forward into (see `DriftConfiguration`); null when not drifting. */
  drift: Cell | null;
  /**
   * Whether the Attendee, still walking, was blocked on their last step (boxed in, or
   * getting too little way): to anyone behind them they are not moving, as much as if they
   * had Settled.
   */
  blocked: boolean;
  /**
   * The last time the Attendee stepped round someone who wasn't moving: the cell they
   * stepped out of and the side they took. They never step round straight back into that
   * cell, and stood in it they keep to that side while it stays open. Forgotten once
   * nobody who isn't moving stands in their way.
   */
  steppedRound: SteppedRound | null;
}

/**
 * Whether working out where an Attendee is heading is for them to walk there, making and
 * remembering choices, or only to look, as for the push of the Crowd.
 */
type Mode = "walk" | "look";

/** One Attendee's walk during a step: where they started and which way they were heading. */
interface Walk {
  readonly attendee: Attendee;
  readonly start: Position;
  readonly heading: Position;
  /** Whether someone who isn't moving stood in their way with no free cell to step round them into. */
  readonly boxedIn: boolean;
}

/**
 * Creates a Gig in the Venue. Every random choice comes from `seed`, so the same seed
 * and Barrier layout always play out the same way, including after a retry or reset.
 */
export function createGig(venue: VenueConfiguration, seed: number): Gig {
  /** The row in front of the Stage: the Floor's top row, and the nearest anyone gets to the Stage. */
  const floorTop = firstFloorRow(venue);
  /**
   * Everything above the Floor, from the top of the Venue to the front of the Stage: the
   * Stage and the area beside it. Attendees cannot enter any of it. Taken as one region,
   * an Attendee pressed into it always steps straight back out onto the Floor.
   */
  const aboveFloor: CellRegion = { column: 0, row: 0, columns: venue.floor.columns, rows: floorTop };
  /** Every Barrier placed, keyed by the `cellKey` of its centre. */
  const barriers = new Map<string, PlacedBarrier>();
  /** Every Security deployed this Set, keyed by the `cellKey` of their cell. */
  const security = new Map<string, DeployedSecurity>();
  const attendees: Attendee[] = [];
  // Everything else belongs to one Set: `returnToPlanning` gives it its starting value,
  // both now and on a retry or reset, so nothing from one Set carries into the next.
  let phase!: Phase;
  let setElapsed!: number;
  /**
   * Everything that absorbs push: the Stage and, once the doors open, every Barrier. The
   * area beside the Stage does not: push pressed into it is lost, as into a side wall.
   */
  let pushAbsorbers!: CellRegion[];
  /** The region each Barrier covers, once the doors open: Attendees cannot enter them. */
  let barrierRegions!: CellRegion[];
  /**
   * The way to the front of the Floor around the Barriers. It is worked out for the
   * layout at the start of the Planning Phase, and again for the final layout when it ends.
   */
  let flowField!: FlowField;
  let crushes!: Crush[];
  /** Prototype: the Groups leaning forward, found when push was last measured. */
  let leaningGroups: GroupSnapshot[] = [];
  let nextCrushId!: number;
  /** Supplies every random choice of the Set, restarted from the seed for each Set. */
  let random!: Random;
  /**
   * Supplies who has an Edge Preference, restarted from the seed for each Set. It is kept
   * apart from `random`, so the share having one changes nothing else about the Crowd.
   */
  let edgePreferenceRandom!: Random;
  /**
   * The centre of the Barrier covering each cell, indexed by `cellIndex`, and the ways round
   * each end of each Barrier, keyed by its centre's `cellKey` and then side. Both are
   * worked out for the final layout when the doors open; an end against a wall or another
   * Barrier has no way round.
   */
  let barrierAtCell!: (Cell | undefined)[];
  let waysRound!: Map<string, Partial<Record<Side, WayRound>>>;
  /**
   * Every cell an Attendee could choose as a Spot: open Floor joined to the front, worked
   * out when the doors open. The way to each cell needed so far (a Spot, or where an
   * Attendee stood while choosing one) is kept, keyed by its `cellKey`, for the rest of the Set.
   */
  let spotCells!: Cell[];
  /**
   * The only cells an Attendee with an Edge Preference could choose as a Spot: those of
   * `spotCells` within `edgeBandColumns` of a side wall and inside the Front Zone. If
   * Barriers leave none of those open, it is every cell of `spotCells`, so that they still
   * have somewhere to head for.
   */
  let edgeSpotCells!: Cell[];
  /**
   * Whether each cell, indexed by `cellIndex`, is one of `spotCells`, and one of
   * `edgeSpotCells`: the cells an Attendee without an Edge Preference, and one with, may
   * drift into.
   */
  let isSpotCell!: boolean[];
  let isEdgeSpotCell!: boolean[];
  let waysToSpots!: Map<string, FlowField>;
  /**
   * How much each cell's distance from the Stage counts against it as a Spot (see
   * `STAGE_DISTANCE_WEIGHT`), indexed by `cellIndex`. It never changes, so it is worked
   * out once.
   */
  const stageDistanceCost: number[] = [];
  for (let row = 0; row < venue.floor.rows; row++) {
    for (let column = 0; column < venue.floor.columns; column++) {
      const middle = cellCentre({ column, row });
      stageDistanceCost.push(STAGE_DISTANCE_WEIGHT * distanceBetween(middle, nearestPointInRegion(middle, venue.stage)));
    }
  }
  /**
   * How many Attendees standing still (Settled, or held up) are in each cell, indexed by
   * `cellIndex`, counted at the start of each step (see `cellCapacity`).
   */
  let stillInCell: number[] = [];
  /**
   * Whether Security calm each cell, indexed by `cellIndex`: whether its middle is within
   * the radius of any who have reached their cell. Worked out again whenever more arrive
   * (see `calmingCount`); an Attendee counts as calmed by the cell they stand in.
   */
  let calmedCell!: boolean[];
  /** How many Security `calmedCell` was worked out for. */
  let calmingCount = 0;
  /** Who stands where, so that checks between nearby Attendees only look at those nearby. */
  let crowd!: CrowdGrid;

  /** Goes to the Planning Phase with the Barriers as they are and nothing left from any earlier Set. */
  function returnToPlanning(): void {
    phase = "Planning";
    setElapsed = 0;
    attendees.length = 0;
    pushAbsorbers = [venue.stage];
    barrierRegions = [];
    flowField = flowFieldAround(barriers.values());
    crushes = [];
    leaningGroups = [];
    nextCrushId = 0;
    random = createRandom(seed);
    edgePreferenceRandom = createRandom(seed ^ EDGE_PREFERENCE_SEED_MIX);
    barrierAtCell = [];
    waysRound = new Map();
    spotCells = [];
    edgeSpotCells = [];
    isSpotCell = [];
    isEdgeSpotCell = [];
    waysToSpots = new Map();
    crowd = createCrowdGrid(venue.floor.columns, venue.floor.rows);
    stillInCell = [];
    security.clear();
    calmedCell = [];
    calmingCount = 0;
  }
  returnToPlanning();

  const diameter = 2 * venue.attendeeRadius;
  /** The closest two Attendees' centres may ever be. */
  const closestApproach = diameter * (1 - venue.maxCompression);
  /** The most two Attendees may overlap: how far they can be squashed together. */
  const maxOverlap = diameter - closestApproach;

  /**
   * Admits every Attendee whose arrival time has been reached, up to Capacity. An
   * Attendee who is due waits outside until there is room for them at the Entrance.
   */
  function admitArrivals(): void {
    while (
      attendees.length < venue.capacity &&
      arrivalTime(attendees.length) <= setElapsed + TIME_EPSILON
    ) {
      const arrival = findRoomAtEntrance();
      if (!arrival) return;
      const eagerness = drawEagerness();
      const edgePreference = edgePreferenceRandom.next() < venue.edgePreferenceShare;
      const { speed, patience, crowdAversion, frontContentment = NO_CONTENTMENT_NEEDED } = venue.eagerness;
      attendees.push({
        id: attendees.length,
        ...arrival,
        compression: 0,
        eagerness,
        speed: venue.attendeeSpeed * byEagerness(speed, eagerness),
        patienceLeft: byEagerness(patience, eagerness),
        crowdAversion: byEagerness(crowdAversion, eagerness),
        frontContentment: byEagerness(frontContentment, eagerness),
        fullAt: venue.cellCapacity ? byEagerness(venue.cellCapacity, eagerness) : Infinity,
        edgePreference,
        spot: null,
        nextSpotChoice: 0,
        settled: false,
        enjoyment: 0,
        detour: null,
        drift: null,
        blocked: false,
        steppedRound: null,
      });
      crowd.place(attendees.length - 1, arrival);
    }
  }

  /**
   * When the nth Attendee (counting from 0) of a Capacity of N is due:
   * `window × (1 − √(1 − n/N))`, so the rate falls evenly from its peak to zero.
   */
  function arrivalTime(n: number): number {
    return venue.arrivalWindow * (1 - Math.sqrt(1 - n / venue.capacity));
  }

  /** A new Attendee's Eagerness: the average of the configured number of random draws. */
  function drawEagerness(): number {
    const { draws } = venue.eagerness;
    let total = 0;
    for (let draw = 0; draw < draws; draw++) total += random.next();
    return total / draws;
  }

  /**
   * Where the next Attendee comes in: a random point along the Entrance, trying a few
   * more if someone is standing there. Undefined if every point tried is taken.
   */
  function findRoomAtEntrance(): Position | undefined {
    for (let attempt = 0; attempt < ARRIVAL_ATTEMPTS; attempt++) {
      const arrival = randomPointAlongEntrance();
      const taken = crowd.near(arrival, diameter).some((other) => distanceBetween(attendees[other]!, arrival) < diameter);
      if (!taken) return arrival;
    }
    return undefined;
  }

  /**
   * A random point along the middle of the Entrance, with the whole Attendee inside it
   * (or at its centre, if it is narrower than an Attendee).
   */
  function randomPointAlongEntrance(): Position {
    const { column, row, columns } = venue.entrance;
    const room = Math.max(0, columns - diameter);
    return { x: column + (columns - room) / 2 + random.next() * room, y: row + 0.5 };
  }

  /**
   * Moves every Attendee who has not Settled at their own speed towards their Spot,
   * following the way there around the Barriers, through the middle of each cell on the
   * way, and stopping where they mean to stand in it. Nobody walks closer to another
   * Attendee than the most they may be squashed. Returns where each Attendee who walked
   * started from and which way they were heading, so that `settleWhereSatisfied` can tell
   * how far they got.
   */
  function walkTowardsSpots(dt: number): Walk[] {
    const walks: Walk[] = [];
    for (const attendee of attendees) {
      if (attendee.settled) continue;
      const { target, roomAhead, heading, boxedIn } = headingTowardsSpot(attendee);
      walks.push({ attendee, start: { x: attendee.x, y: attendee.y }, heading, boxedIn });
      if (roomAhead <= 0 || distanceBetween(attendee, target) === 0) continue;
      const stride = attendee.speed * dt;
      const travel = Math.min(stride, roomAhead, roomToWalk(attendee, heading, stride));
      attendee.x += heading.x * travel;
      attendee.y += heading.y * travel;
      keepOnFloor(attendee);
    }
    return walks;
  }

  /**
   * Moves Settled Attendees forward into open space nearer the Stage (see
   * `DriftConfiguration`). Each looks for some every `interval` seconds, at their own point
   * in the interval so that the Crowd doesn't move in step. Drifting changes nothing else
   * about them: they stay Settled, and so never push.
   */
  function driftForward(dt: number): void {
    const { drift } = venue;
    if (!drift || drift.interval <= 0 || dt <= 0) return;
    let packing: number[] | undefined;
    for (const attendee of attendees) {
      if (!attendee.settled) continue;
      if (!attendee.drift) {
        if (!dueToLookAhead(attendee, drift.interval, dt)) continue;
        packing ??= measurePacking();
        attendee.drift =
          openCellAhead(attendee, packing, drift.roomBelow) ??
          (drift.towardsMiddle
            ? openCellTowardsMiddle(attendee, packing, drift.sidewaysRoomBelow ?? drift.roomBelow)
            : undefined) ??
          (drift.spreadMargin !== undefined ? emptierCellAside(attendee, packing, drift.spreadMargin) : undefined) ??
          null;
        if (!attendee.drift) continue;
      }
      shuffleForward(attendee, attendee.drift, drift.speedFraction * attendee.speed * dt);
    }
  }

  /**
   * Whether an Attendee's next look for open space ahead falls in the step just taken.
   * Each Attendee looks every `interval` seconds, offset by their own fixed fraction of it.
   */
  function dueToLookAhead(attendee: Attendee, interval: number, dt: number): boolean {
    const offset = (attendee.id * GOLDEN_RATIO_FRACTION) % 1;
    const looksBy = (time: number) => Math.floor(time / interval + offset + TIME_EPSILON);
    return looksBy(setElapsed) > looksBy(setElapsed - dt);
  }

  /**
   * The most appealing open cell one row nearer the Stage than an Attendee, straight ahead
   * or diagonally, that they could choose as a Spot and is less packed than `roomBelow`.
   * A diagonal cell counts only if the cell beside the Attendee on that side is open Floor,
   * so they never squeeze between the corners of two things in their way.
   */
  function openCellAhead(attendee: Attendee, packing: readonly number[], roomBelow: number): Cell | undefined {
    const here = cellOf(attendee);
    const allowed = attendee.edgePreference ? isEdgeSpotCell : isSpotCell;
    const open: Cell[] = [];
    for (const sideways of [-1, 0, 1]) {
      const cell = { column: here.column + sideways, row: here.row - 1 };
      if (!isOpenFloor(cell) || !allowed[cellIndex(cell)]) continue;
      if (sideways !== 0 && !isOpenFloor({ column: cell.column, row: here.row })) continue;
      if (packingAt(packing, cell) - packingShare(here, cell) >= roomBelow) continue;
      open.push(cell);
    }
    return open.length > 0 ? mostAppealingSpot(open, spotCosts(attendee, packing)) : undefined;
  }

  /**
   * The open cell beside an Attendee to drift sideways into, if any, less packed than
   * `roomBelow`: on the side whose way to the front of the Floor is shorter than from where
   * they stand (behind a Barrier, towards its nearer end), or, where neither is, on the side
   * towards the middle of the Venue if that is nearer the middle. Like drifting forward,
   * only into cells they could choose as a Spot.
   */
  function openCellTowardsMiddle(attendee: Attendee, packing: readonly number[], roomBelow: number): Cell | undefined {
    const here = cellOf(attendee);
    const allowed = attendee.edgePreference ? isEdgeSpotCell : isSpotCell;
    const usable = (cell: Cell) =>
      isOpenFloor(cell) && allowed[cellIndex(cell)] && packingAt(packing, cell) - packingShare(here, cell) < roomBelow;
    const sides = [-1, 1].map((step) => ({ column: here.column + step, row: here.row })).filter(isOpenFloor);
    const toFront = (cell: Cell) => flowField.distanceToFront(cell);
    const nearer = sides.filter((cell) => toFront(cell) < toFront(here) - EQUAL_APPEAL_TOLERANCE);
    if (nearer.length > 0) {
      const best = nearer.reduce((a, b) => (toFront(b) < toFront(a) ? b : a));
      return usable(best) ? best : undefined;
    }
    const middle = venue.floor.columns / 2;
    const fromMiddle = (cell: Cell) => Math.abs(cell.column + 0.5 - middle);
    const inwards = { column: here.column + (here.column + 0.5 < middle ? 1 : -1), row: here.row };
    return isOpenFloor(inwards) && fromMiddle(inwards) < fromMiddle(here) && usable(inwards) ? inwards : undefined;
  }

  /** Prototype: the less packed cell beside an Attendee, if it is at least `margin` less packed than theirs (see `DriftConfiguration.spreadMargin`). */
  function emptierCellAside(attendee: Attendee, packing: readonly number[], margin: number): Cell | undefined {
    const here = cellOf(attendee);
    const allowed = attendee.edgePreference ? isEdgeSpotCell : isSpotCell;
    const packedHere = packingAt(packing, here);
    let best: Cell | undefined;
    let bestPacked = packedHere - margin;
    for (const step of [-1, 1]) {
      const side = { column: here.column + step, row: here.row };
      if (!isOpenFloor(side) || !allowed[cellIndex(side)]) continue;
      const packed = packingAt(packing, side) - packingShare(here, side) + 1;
      if (packed < bestPacked) {
        best = side;
        bestPacked = packed;
      }
    }
    return best;
  }

  /**
   * Moves a drifting Attendee up to `stride` towards the middle of the cell they are drifting
   * into, without coming into contact with anyone, so that drifting never squashes anyone.
   * The drift ends once they reach the middle, or when they make less than a fraction of
   * the way they could; if they have got into the cell by then, it becomes their Spot.
   */
  function shuffleForward(attendee: Attendee, into: Cell, stride: number): void {
    const target = cellCentre(into);
    const distance = distanceBetween(attendee, target);
    let ended = distance <= SPOT_REACHED_TOLERANCE;
    if (!ended) {
      const heading = { x: (target.x - attendee.x) / distance, y: (target.y - attendee.y) / distance };
      const travel = Math.min(stride, distance, roomToWalk(attendee, heading, stride, diameter));
      attendee.x += heading.x * travel;
      attendee.y += heading.y * travel;
      keepOnFloor(attendee);
      const remaining = distanceBetween(attendee, target);
      const madeWay = distance - remaining;
      ended = remaining <= SPOT_REACHED_TOLERANCE || madeWay < BLOCKED_PROGRESS * Math.min(stride, distance);
    }
    if (!ended) return;
    if (sameCell(cellOf(attendee), into)) attendee.spot = into;
    attendee.drift = null;
  }

  /**
   * Settles each Attendee who walked and has reached their Spot. One who is blocked
   * instead loses patience, and Settles when it runs out, or at once if a front is within
   * reach straight ahead of them (see `frontWithinReach`) and they are content with the
   * view from where they stand (see `contentWithView`). They are blocked if someone who
   * isn't moving stood in their way with no free cell to step round them into (boxed in),
   * or they got less than a fraction of a full step's walk the way they were heading. That
   * way is round anyone in their way who isn't moving, when there is a free cell to step
   * round into, so stepping round costs no patience unless they can't squeeze into it.
   * Progress is measured once the Crowd has been pushed apart, because an Attendee who
   * steps forward only to be pushed straight back again is as blocked as one who could not
   * step at all.
   */
  function settleWhereSatisfied(walks: readonly Walk[], dt: number): void {
    for (const { attendee, start, heading, boxedIn } of walks) {
      attendee.blocked = false;
      if (attendee.spot && distanceBetween(attendee, standingPointIn(attendee.spot)) <= SPOT_REACHED_TOLERANCE) {
        attendee.settled = true;
      } else if (boxedIn || distanceMovedAlong(start, attendee, heading) < BLOCKED_PROGRESS * attendee.speed * dt) {
        attendee.blocked = true;
        attendee.patienceLeft -= dt;
        if (
          attendee.patienceLeft <= TIME_EPSILON ||
          (frontWithinReach(cellOf(attendee), attendee) && contentWithView(attendee)) ||
          fullAhead(attendee, heading) ||
          (venue.security?.settleBlocked && isCalmed(attendee))
        ) {
          attendee.settled = true;
        }
      }
    }
  }

  /** Security who have reached their cell by now. */
  function securityOnDuty(): DeployedSecurity[] {
    return [...security.values()].filter(({ arrivesAt }) => arrivesAt <= setElapsed + TIME_EPSILON);
  }

  /** Works out `calmedCell` again if more Security have reached their cell since it last was. */
  function updateCalmedCells(): void {
    const onDuty = securityOnDuty();
    if (onDuty.length === calmingCount) return;
    calmingCount = onDuty.length;
    calmedCell = [];
    const radius = venue.security?.radius ?? 0;
    for (const { cell: post } of onDuty) {
      const middle = cellCentre(post);
      for (let row = 0; row < venue.floor.rows; row++) {
        for (let column = 0; column < venue.floor.columns; column++) {
          const cell = { column, row };
          if (distanceBetween(cellCentre(cell), middle) <= radius + TIME_EPSILON) calmedCell[cellIndex(cell)] = true;
        }
      }
    }
  }

  /** Whether Security calm an Attendee where they stand (see `SecurityConfiguration`). */
  function isCalmed(attendee: Attendee): boolean {
    const cell = cellOf(attendee);
    return isFloorCell(cell) && calmedCell[cellIndex(cell)] === true;
  }

  /** How hard an Attendee pushes compared with usual: less where Security calm them. */
  function pushShareOf(attendee: Attendee): number {
    return venue.security && isCalmed(attendee) ? venue.security.pushShare : 1;
  }

  /** Counts the Attendees standing still in each cell (see `stillInCell`). */
  function countStillInCells(): void {
    if (!venue.cellCapacity) return;
    stillInCell = new Array<number>(venue.floor.columns * venue.floor.rows).fill(0);
    for (const attendee of attendees) {
      if (!attendee.settled && !attendee.blocked) continue;
      const cell = cellOf(attendee);
      if (isFloorCell(cell)) stillInCell[cellIndex(cell)]!++;
    }
  }

  /** Whether a cell already holds as many standing still as it comfortably can, not counting `attendee`. */
  function isFull(cell: Cell, attendee: Attendee): boolean {
    if (attendee.fullAt === Infinity || !isFloorCell(cell)) return false;
    const self = (attendee.settled || attendee.blocked) && sameCell(cellOf(attendee), cell) ? 1 : 0;
    return (stillInCell[cellIndex(cell)] ?? 0) - self >= attendee.fullAt;
  }

  /** Whether the cell straight ahead of an Attendee, the way they are heading, is full. */
  function fullAhead(attendee: Attendee, heading: Position): boolean {
    const ahead = cellOf({ x: attendee.x + heading.x, y: attendee.y + heading.y });
    return !sameCell(ahead, cellOf(attendee)) && isFull(ahead, attendee);
  }

  /**
   * Whether the Enjoyment an Attendee would earn where they stand, leaving any Crush aside,
   * is a big enough share of the full rate for them to be content to stand there against a
   * front. Anywhere in the Front Zone earns the full rate, so everyone is content there.
   */
  function contentWithView(attendee: Attendee): boolean {
    const rate = enjoymentRate(venue.enjoyment, venue.frontZoneRows, attendee.y, false);
    return rate >= attendee.frontContentment * venue.enjoyment.fullRate - CONTENTMENT_TOLERANCE;
  }

  /**
   * Whether anything that isn't open Floor (the Stage, a Barrier, the top wall or the area
   * beside the Stage) lies within `frontReachRows` cells straight ahead of a cell, up its
   * column towards the Stage.
   */
  function frontWithinReach({ column, row }: Cell, attendee: Attendee): boolean {
    for (let ahead = 1; ahead <= venue.frontReachRows; ahead++) {
      const cell = { column, row: row - ahead };
      if (isOpenFloor(cell)) continue;
      if (venue.barriersHoldOnlyWhenFull && isFloorCell(cell) && roomBeyond(cell, attendee)) return false;
      return true;
    }
    return false;
  }

  /** Whether any open cell in the row just beyond a Barrier cell, beside or straight past it, is not full for an Attendee. */
  function roomBeyond({ column, row }: Cell, attendee: Attendee): boolean {
    for (let sideways = -1; sideways <= 1; sideways++) {
      const beyond = { column: column + sideways, row: row - 1 };
      if (isOpenFloor(beyond) && !isFull(beyond, attendee)) return true;
    }
    return false;
  }

  /**
   * How far an Attendee can walk along `heading` before coming closer than `limit` (by
   * default `closestApproach`) to anyone, as long as that is no further than `stride`:
   * beyond it, any distance over `stride` may be given. Only those within a stride of
   * coming that close can stop them, so nobody further away is looked at.
   */
  function roomToWalk(walker: Attendee, heading: Position, stride: number, limit = closestApproach): number {
    let room = Infinity;
    for (const index of crowd.near(walker, stride + limit)) {
      const other = attendees[index]!;
      if (other === walker) continue;
      room = Math.min(room, distanceUntilWithin(walker, heading, other, limit));
    }
    return room;
  }

  /**
   * Pushes overlapping Attendees apart. Overlap springs back gradually, so a pushing
   * Crowd stays squashed, but no two Attendees are ever closer than `closestApproach`.
   */
  function separateCrowd(dt: number): void {
    const springBack = 1 - Math.exp(-venue.separationRate * dt);
    pushOverlappingPairsApart(diameter, (overlap) => overlap * springBack);
    // Only a pair closer than `closestApproach` is pushed by the hard rule, out to a hair
    // beyond it, so a pair pushed out is not caught again by the next slightest nudge.
    const correction = (overlap: number) => (overlap > maxOverlap ? overlap - maxOverlap + SEPARATION_SLACK : 0);
    for (let pass = 0; pass < MAX_SEPARATION_PASSES; pass++) {
      const pushed = pushOverlappingPairsApart(closestApproach, correction);
      if (!pushed) return;
    }
  }

  /**
   * Calls `visit` for every pair of Attendees who overlap, each pair once, in a fixed
   * order, with how far they overlap and the distance between their centres. Pairs whose
   * centres are `within` or further apart may be left out. `visit` may move the pair:
   * each pair is checked where they stand when its turn comes, in order of the first
   * Attendee's index and then the second's.
   */
  function forEachOverlappingPair(
    within: number,
    visit: (a: Attendee, b: Attendee, overlap: number, distance: number) => void,
  ): void {
    for (let i = 0; i < attendees.length; i++) {
      const a = attendees[i]!;
      // Only `a` and whoever they are visited with move during their turn, so those later
      // in the order stay where they were: after `a` moves, looking again near where `a`
      // now stands finds everyone still to come who overlaps them.
      let later = crowd.near(a, within, i);
      for (let k = 0; k < later.length; k++) {
        const j = later[k]!;
        const b = attendees[j]!;
        const distance = distanceBetween(a, b);
        const overlap = diameter - distance;
        if (overlap <= 0) continue;
        const { x, y } = a;
        visit(a, b, overlap, distance);
        if (a.x !== x || a.y !== y) {
          later = crowd.near(a, within, j);
          k = -1;
        }
      }
    }
  }

  /**
   * Moves each pair of overlapping Attendees apart along the line between them by the
   * (positive) amount `correction` returns, keeping both on the Floor. `correction` must
   * give nothing for a pair whose centres are `within` or further apart. Returns whether
   * anyone was moved.
   */
  function pushOverlappingPairsApart(within: number, correction: (overlap: number) => number): boolean {
    let pushed = false;
    forEachOverlappingPair(within, (a, b, overlap, distance) => {
      const push = correction(overlap);
      if (push <= 0) return;
      pushed = true;

      const direction = separationDirection(a, b, distance);
      const aStart = { x: a.x, y: a.y };
      const bStart = { x: b.x, y: b.y };
      moveAlong(a, direction, -push / 2);
      moveAlong(b, direction, push / 2);
      // One of the pair may be pinned against the Stage, a Barrier or a wall and unable to
      // take their half. The other takes whatever share they could not, so a pair held
      // against an obstacle still comes apart instead of creeping apart pass by pass.
      const aMoved = -distanceMovedAlong(aStart, a, direction);
      const bMoved = distanceMovedAlong(bStart, b, direction);
      if (aMoved < push / 2) moveAlong(b, direction, push / 2 - aMoved);
      else if (bMoved < push / 2) moveAlong(a, direction, -(push / 2 - bMoved));
    });
    return pushed;
  }

  /** Moves an Attendee `distance` along the unit vector `direction`, keeping them on the Floor. */
  function moveAlong(attendee: Attendee, direction: Position, distance: number): void {
    attendee.x += direction.x * distance;
    attendee.y += direction.y * distance;
    keepOnFloor(attendee);
  }

  /**
   * Moves an Attendee back inside the Venue and out of anything solid (the Stage and the
   * area beside it, or a Barrier) that walking or a push has put them into. Stepping out
   * of one can put them into a neighbouring one, so this repeats until they are clear.
   */
  function keepOnFloor(attendee: Attendee): void {
    const { attendeeRadius: radius, floor } = venue;
    attendee.x = clamp(attendee.x, radius, floor.columns - radius);
    attendee.y = clamp(attendee.y, radius, floor.rows - radius);

    for (let pass = 0; pass < MAX_OBSTACLE_PASSES; pass++) {
      let moved = false;
      for (const solid of [aboveFloor, ...barrierRegions]) moved = stepOutOf(attendee, solid) || moved;
      if (!moved) break;
    }
    // Every move ends here, so this keeps the lookup of who stands where up to date.
    crowd.place(attendee.id, attendee);
  }

  /** Moves an Attendee the shortest way out of an obstacle they overlap. Returns whether they moved. */
  function stepOutOf(attendee: Attendee, obstacle: CellRegion): boolean {
    const { attendeeRadius: radius, floor } = venue;
    const nearest = nearestPointInRegion(attendee, obstacle);
    const distance = distanceBetween(attendee, nearest);
    if (distance >= radius - OBSTACLE_TOLERANCE) return false;
    if (distance > 0) {
      attendee.x = nearest.x + ((attendee.x - nearest.x) / distance) * radius;
      attendee.y = nearest.y + ((attendee.y - nearest.y) / distance) * radius;
      return true;
    }
    // The centre is inside the obstacle itself: step out over its nearest edge.
    const exits = [
      { x: obstacle.column - radius, y: attendee.y },
      { x: obstacle.column + obstacle.columns + radius, y: attendee.y },
      { x: attendee.x, y: obstacle.row - radius },
      { x: attendee.x, y: obstacle.row + obstacle.rows + radius },
    ].filter((exit) => exit.x >= radius && exit.x <= floor.columns - radius && exit.y >= radius && exit.y <= floor.rows - radius);
    // With no exit inside the Venue there is nowhere better to go, so stay put.
    const exit = exits.reduce(
      (best, candidate) =>
        distanceBetween(attendee, candidate) < distanceBetween(attendee, best) ? candidate : best,
      exits[0] ?? attendee,
    );
    attendee.x = exit.x;
    attendee.y = exit.y;
    return exits.length > 0;
  }

  /** Totals the compression of the Attendees standing in each cell of the Venue. */
  function measureDensity(): number[][] {
    const { columns, rows } = venue.floor;
    const density = Array.from({ length: rows }, () => new Array<number>(columns).fill(0));
    for (const attendee of attendees) {
      const { column, row } = cellOf(attendee);
      const cells = density[row];
      if (cells && column >= 0 && column < columns) cells[column]! += attendee.compression;
    }
    return density;
  }

  /**
   * Works out how hard each Attendee is being squashed by the push of the Crowd (see
   * `measurePush`), and so how compressed they are. Every Attendee who has not Settled
   * pushes the way they are walking from where they now stand, towards their Spot or
   * round someone in their way. Working that out only looks: it changes nothing about
   * them and draws nothing from the Gig's random choices.
   */
  function measureCompression(): void {
    const lean = leanOfEach();
    const pushers = attendees.map((attendee, index) => ({
      position: { x: attendee.x, y: attendee.y },
      ...(attendee.settled
        ? lean[index]! > 0 ? { heading: TOWARDS_STAGE, strength: lean[index]! * pushShareOf(attendee) } : { heading: null }
        : { heading: headingTowardsSpot(attendee, "look").heading, strength: (venue.walkingPush ?? 1) * pushShareOf(attendee) }),
    }));
    const push = measurePush(pushers, { radius: venue.attendeeRadius, obstacles: pushAbsorbers });
    attendees.forEach((attendee, index) => {
      attendee.compression = 1 - Math.exp(-push[index]! / venue.crowdStiffness);
    });
  }

  /**
   * Prototype: how hard each Attendee leans forward as part of a big Group (see
   * `GroupLeanConfiguration`), in the order of `attendees`, and records the leaning Groups.
   */
  function leanOfEach(): number[] {
    const lean = new Array<number>(attendees.length).fill(0);
    leaningGroups = [];
    const { groupLean } = venue;
    if (!groupLean) return lean;
    const { columns, rows } = venue.floor;
    const inCell = Array.from({ length: rows * columns }, (): number[] => []);
    attendees.forEach((attendee, index) => {
      const cell = cellOf(attendee);
      if (isFloorCell(cell) && cell.column < columns) inCell[cellIndex(cell)]!.push(index);
    });
    const crowded = (cell: Cell) => isFloorCell(cell) && inCell[cellIndex(cell)]!.length >= groupLean.crowdedAt;
    for (const cells of connectedAreas(crowded)) {
      const members = cells.flatMap((cell) => inCell[cellIndex(cell)]!);
      if (members.length <= groupLean.safeSize) continue;
      leaningGroups.push({ cells, size: members.length });
      const strength = (groupLean.strength * (members.length - groupLean.safeSize)) / groupLean.safeSize;
      for (const index of members) lean[index] = strength;
    }
    return lean;
  }

  /**
   * Where an Attendee is heading for next on their way to their Spot: towards the end of
   * a Barrier they are going round until they are beside it, then along the way to the
   * Spot, to the middle of the next cell; in or next to the Spot, to where they mean to
   * stand in it. If someone who isn't moving stands in the cell they are heading into,
   * they head for the middle of a cell to step round them into instead, if there is one
   * (see `wayAside`); if there is none they are `boxedIn`, and head on into them.
   * An Attendee who has not chosen a Spot yet heads for the front of the Floor and then
   * the nearest point of the Stage. `heading` is the unit direction there (straight up
   * the Venue if they are already on the spot), and `roomAhead` how far they may walk
   * before stopping there: unlimited while passing through a cell on the way.
   * With `"look"`, it only looks (see `wayAside`).
   */
  function headingTowardsSpot(attendee: Attendee, mode: Mode = "walk"): {
    target: Position;
    roomAhead: number;
    heading: Position;
    boxedIn: boolean;
  } {
    const cell = cellOf(attendee);
    const { spot, detour } = attendee;
    const way = detour && wayRoundFor(detour);
    const next = way?.field.nextCell(cell) ?? (spot ? wayToSpot(spot) : flowField).nextCell(cell);
    let target: Position;
    let roomAhead = Infinity;
    const aside = next && spot ? wayAside(attendee, cell, next, mode) : undefined;
    const boxedIn = aside === null;
    if (aside) {
      target = cellCentre(aside);
    } else if (next && !(spot && sameCell(next, spot))) {
      target = cellCentre(next);
    } else if (spot) {
      target = standingPointIn(spot);
      roomAhead = distanceBetween(attendee, target);
    } else {
      target = nearestPointInRegion(attendee, venue.stage);
      roomAhead = distanceBetween(attendee, target) - venue.attendeeRadius;
    }
    const distance = distanceBetween(attendee, target);
    const heading = distance > 0
      ? { x: (target.x - attendee.x) / distance, y: (target.y - attendee.y) / distance }
      : { x: 0, y: -1 };
    return { target, roomAhead, heading, boxedIn };
  }

  /**
   * The cell an Attendee standing in `cell` steps round into when someone who isn't moving
   * (Settled, or walking but blocked themselves) stands in `next`, the cell they are
   * heading into (see `chooseWayRound`). Undefined if nobody who isn't moving is in the
   * way; null if they are boxed in. When walking, it remembers where they stepped round
   * from and which side they took, and forgets it once nobody who isn't moving is in their
   * way. With `"look"` it remembers and forgets nothing, and where a random pick of side
   * would be needed it takes the left, so that looking never uses up the Gig's random
   * choices.
   */
  function wayAside(attendee: Attendee, cell: Cell, next: Cell, mode: Mode): Cell | null | undefined {
    const walking = mode === "walk";
    const occupant = (of: Cell) => occupantOf(of, attendee);
    if (occupant(next) !== "still") {
      if (walking) attendee.steppedRound = null;
      return undefined;
    }
    const way = chooseWayRound(cell, next, attendee.steppedRound, {
      isOpenFloor,
      distanceToFront: (of) => flowField.distanceToFront(of),
      occupant,
      random: walking ? () => random.next() : () => 0,
    });
    if (!way) return null;
    if (walking) attendee.steppedRound = { from: cell, side: way.side };
    return way.cell;
  }

  /**
   * Who, other than `except`, stands in a cell: someone who isn't moving (Settled, or
   * walking but blocked) if anyone there isn't, else someone moving if anyone is there.
   */
  function occupantOf(cell: Cell, except: Attendee): Occupant {
    const others = othersIn(cell, except);
    if (others.some((other) => other.settled || other.blocked)) return "still";
    return others.length > 0 ? "moving" : "nobody";
  }

  /** Everyone but `except` standing in a cell. */
  function othersIn(cell: Cell, except: Attendee): Attendee[] {
    return crowd
      .near(cellCentre(cell), Math.SQRT1_2)
      .map((index) => attendees[index]!)
      .filter((other) => other !== except && sameCell(cellOf(other), cell));
  }

  /**
   * Where an Attendee stands in a Spot: its middle, or in a Spot beside the Stage, as near
   * its middle as they can get while touching the Stage.
   */
  function standingPointIn(spot: Cell): Position {
    const middle = cellCentre(spot);
    if (flowField.distanceToFront(spot) > 0) return middle;
    const edge = nearestPointInRegion(middle, venue.stage);
    const away = distanceBetween(middle, edge);
    return {
      x: edge.x + ((middle.x - edge.x) / away) * venue.attendeeRadius,
      y: edge.y + ((middle.y - edge.y) / away) * venue.attendeeRadius,
    };
  }

  /** The way to a cell around the Barriers from anywhere, worked out the first time it is needed. */
  function wayToSpot(spot: Cell): FlowField {
    let field = waysToSpots.get(cellKey(spot));
    if (!field) {
      field = computeFlowField({
        columns: venue.floor.columns,
        rows: venue.floor.rows,
        isWalkable: isOpenFloor,
        isFront: (cell) => sameCell(cell, spot),
      });
      waysToSpots.set(cellKey(spot), field);
    }
    return field;
  }

  /**
   * Lets each walking Attendee who is due to consider their Spot choose the most
   * appealing one (see `spotCost`), picking at random between equally appealing ones.
   * They keep the one they have unless another is clearly better, for example because
   * theirs has filled up. A new Spot means a new way there, so they forget any side they
   * chose round a Barrier.
   */
  function chooseSpots(): void {
    const packing = measurePacking();
    for (const attendee of attendees) {
      if (attendee.settled) continue;
      if (attendee.spot && setElapsed < attendee.nextSpotChoice - TIME_EPSILON) continue;
      attendee.nextSpotChoice = setElapsed + SPOT_RECHOOSE_INTERVAL;
      const costOf = spotCosts(attendee, packing);
      const best = mostAppealingSpot(attendee.edgePreference ? edgeSpotCells : spotCells, costOf);
      const current = attendee.spot;
      if (!best || (current && costOf(current) - costOf(best) <= SPOT_SWITCH_MARGIN)) {
        continue;
      }
      attendee.spot = best;
      attendee.detour = null;
    }
  }

  /** The most appealing of some Spots by what counts against each, picked at random from any equally appealing ones. */
  function mostAppealingSpot(candidates: readonly Cell[], costOf: (spot: Cell) => number): Cell | undefined {
    let equallyBest: Cell[] = [];
    let bestCost = Infinity;
    for (const cell of candidates) {
      const cost = costOf(cell);
      if (cost === Infinity) continue;
      if (cost < bestCost - EQUAL_APPEAL_TOLERANCE) {
        equallyBest = [cell];
        bestCost = cost;
      } else if (cost <= bestCost + EQUAL_APPEAL_TOLERANCE) {
        equallyBest.push(cell);
        bestCost = Math.min(bestCost, cost);
      }
    }
    return equallyBest.length > 1 ? equallyBest[Math.floor(random.next() * equallyBest.length)] : equallyBest[0];
  }

  /**
   * How much counts against each Spot for an Attendee where they stand now: the lower, the
   * more appealing. Led by how far it is from the Stage, it adds how packed it is (by
   * other Attendees in it and, less, in the cells around it) weighted by how much that
   * puts them off and a little for how far they would walk to it round the Barriers. An
   * Attendee with an Edge Preference weighs Spots the same way, but only those within
   * `edgeBandColumns` of a side wall and inside the Front Zone (see `edgeSpotCells`), so
   * they take the wall Spot nearest the Stage and drop back along the wall as its front fills. What does not change from Spot to Spot is
   * worked out once, as an Attendee weighs every Spot each time they choose.
   */
  function spotCosts(attendee: Attendee, packing: readonly number[]): (spot: Cell) => number {
    const standing = cellOf(attendee);
    // Steps cost the same both ways, so the way to where the Attendee stands from
    // anywhere also gives the walk from them to anywhere.
    const wayFromStanding = wayToSpot(standing);
    return (spot) => {
      if (isFull(spot, attendee)) return Infinity;
      const packed = packingAt(packing, spot) - packingShare(standing, spot);
      const walk = wayFromStanding.distanceToFront(spot);
      return (
        stageDistanceCost[cellIndex(spot)]! +
        attendee.crowdAversion * packed +
        NEARNESS_WEIGHT * walk
      );
    };
  }

  /** How many columns lie between a cell and the nearer side wall of the Venue: 0 beside one. */
  function columnsFromSideWall({ column }: Cell): number {
    return Math.min(column, venue.floor.columns - 1 - column);
  }

  /**
   * How packed every cell of the Venue is, indexed `row × columns + column`: 1 for each
   * Attendee standing in it and `NEIGHBOUR_PACKING` for each in a cell around it.
   */
  function measurePacking(): number[] {
    const { columns, rows } = venue.floor;
    const packing = new Array<number>(columns * rows).fill(0);
    for (const attendee of attendees) {
      const standing = cellOf(attendee);
      for (let row = standing.row - 1; row <= standing.row + 1; row++) {
        for (let column = standing.column - 1; column <= standing.column + 1; column++) {
          if (column < 0 || column >= columns || row < 0 || row >= rows) continue;
          const cell = { column, row };
          packing[cellIndex(cell)]! += packingShare(standing, cell);
        }
      }
    }
    return packing;
  }

  /** How packed a cell is, from `measurePacking`. */
  function packingAt(packing: readonly number[], cell: Cell): number {
    return packing[cellIndex(cell)]!;
  }

  /** Where a cell of the Venue comes in a list of every cell, row by row. */
  function cellIndex({ column, row }: Cell): number {
    return row * venue.floor.columns + column;
  }

  /** How much one Attendee standing in a cell adds to how packed another cell is. */
  function packingShare(standing: Cell, cell: Cell): number {
    const apart = Math.max(Math.abs(standing.column - cell.column), Math.abs(standing.row - cell.row));
    return apart === 0 ? 1 : apart === 1 ? NEIGHBOUR_PACKING : 0;
  }

  /**
   * Settles which way round a Barrier each walking Attendee goes. An Attendee past the
   * Barrier they were going round forgets it. One with no side chosen whose way straight
   * up the Venue runs into a Barrier with their Spot beyond it, with the ways round each
   * end to the Spot about as long as each other from where they would run into it, picks
   * one at random and keeps to it until past that Barrier. When one way is clearly
   * shorter they choose nothing, as the way to their Spot already takes it.
   */
  function chooseWaysRoundBarriers(): void {
    for (const attendee of attendees) {
      if (attendee.settled) continue;
      const cell = cellOf(attendee);
      if (attendee.detour && cell.row < attendee.detour.barrier.row) attendee.detour = null;
      if (attendee.detour) continue;

      const barrier = barrierStraightAhead(cell);
      const { spot } = attendee;
      if (!barrier || !spot || spot.row >= barrier.row) continue;
      // Measured from the cell just in front of the Barrier: from further back, diagonal
      // steps would hide most of the difference between the two ways round.
      const inFront = { column: cell.column, row: barrier.row + 1 };
      const left = lengthOfWayRound(inFront, { barrier, side: "left" }, spot);
      const right = lengthOfWayRound(inFront, { barrier, side: "right" }, spot);
      if (left === Infinity || right === Infinity || Math.abs(left - right) > EQUAL_ROUTES_TOLERANCE) continue;
      attendee.detour = { barrier, side: random.next() < 0.5 ? "left" : "right" };
    }
  }

  /** Whether a cell is Floor that no Barrier covers, once the doors are open. */
  function isOpenFloor(cell: Cell): boolean {
    return isFloorCell(cell) && !barrierAtCell[cellIndex(cell)];
  }

  /** The centre of the first Barrier straight up the Venue from a cell, before the Stage, if any. */
  function barrierStraightAhead({ column, row }: Cell): Cell | undefined {
    for (let ahead = row - 1; ahead >= 0; ahead--) {
      const cell = { column, row: ahead };
      if (!isFloorCell(cell)) return undefined;
      const barrier = barrierAtCell[cellIndex(cell)];
      if (barrier) return barrier;
    }
    return undefined;
  }

  /** The way round one end of a Barrier, worked out when the doors opened, if there is one. */
  function wayRoundFor({ barrier, side }: Detour): WayRound | undefined {
    return waysRound.get(cellKey(barrier))?.[side];
  }

  /** How far it is from a cell to a Spot going round one end of a Barrier. */
  function lengthOfWayRound(cell: Cell, detour: Detour, spot: Cell): number {
    const way = wayRoundFor(detour);
    if (!way) return Infinity;
    return way.field.distanceToFront(cell) + wayToSpot(spot).distanceToFront(way.beside);
  }

  /**
   * The way round one end of a Barrier: the Floor cell beside that end and a flow field
   * leading there. None if that cell is off the Floor, holds a Barrier, or is cut off.
   */
  function wayRound({ centre, size }: PlacedBarrier, side: Side): WayRound | undefined {
    const cells = barrierCellsAt(centre, size);
    const end = side === "left" ? cells[0]! : cells[cells.length - 1]!;
    const beside = { column: end.column + (side === "left" ? -1 : 1), row: end.row };
    if (!isOpenFloor(beside) || !flowField.reachesFront(beside)) {
      return undefined;
    }
    const field = computeFlowField({
      columns: venue.floor.columns,
      rows: venue.floor.rows,
      isWalkable: isOpenFloor,
      isFront: (cell) => sameCell(cell, beside),
    });
    return { beside, field };
  }

  /**
   * Finds every connected area of Floor cells over the Density threshold and matches
   * each to the Crushes so far, so a Crush keeps its identity and its Severity from step
   * to step. Each Crush is carried on by the area that overlaps most of where it was last
   * seen. When one area carries on several Crushes they have merged: the earliest carries
   * on, swallowing the rest and adding their Severity to its own. An area that carries on
   * no Crush forms a new one starting from 0, even a piece split off another Crush. So the
   * total Severity is the same however Crushes are grouped. Every Crush going on grows in
   * Severity by how far each of its cells is over the threshold, times `dt`.
   */
  function trackCrushes(dt: number): void {
    const density = measureDensity();
    const areas = areasOverThreshold(density).map((cells) => ({ cells, keys: new Set(cells.map(cellKey)) }));
    const sharedCells = (crush: Crush, keys: Set<string>) => [...crush.footprint].filter((key) => keys.has(key)).length;

    // Decide everything against where each Crush was last seen before moving any of them,
    // so that every area sees the same footprints whatever order the areas come in.
    const continuingArea = new Map<Crush, (typeof areas)[number]>();
    for (const crush of crushes) {
      let mostShared = 0;
      for (const area of areas) {
        const shared = sharedCells(crush, area.keys);
        if (shared > mostShared) {
          mostShared = shared;
          continuingArea.set(crush, area);
        }
      }
    }

    const swallowed = new Set<Crush>();
    const continuing: { crush: Crush; area: (typeof areas)[number] }[] = [];
    const formed: Crush[] = [];
    for (const area of areas) {
      const carried = crushes.filter((crush) => continuingArea.get(crush) === area);
      if (carried.length === 0) {
        formed.push({ id: nextCrushId++, cells: area.cells, footprint: area.keys, severity: 0 });
        continue;
      }
      // Crushes are kept in the order they formed, so the first is the earliest.
      const [carrier, ...others] = carried as [Crush, ...Crush[]];
      for (const crush of others) {
        carrier.severity += crush.severity;
        swallowed.add(crush);
      }
      continuing.push({ crush: carrier, area });
    }

    // A Crush with no area has died down for now: it keeps its footprint where it was last seen.
    for (const crush of crushes) if (!continuingArea.has(crush)) crush.cells = [];
    for (const { crush, area } of continuing) {
      crush.cells = area.cells;
      crush.footprint = area.keys;
    }
    crushes = [...crushes.filter((crush) => !swallowed.has(crush)), ...formed];
    for (const crush of [...continuing.map(({ crush }) => crush), ...formed]) {
      const overThreshold = crush.cells.reduce(
        (sum, { column, row }) => sum + density[row]![column]! - venue.densityThreshold,
        0,
      );
      crush.severity += overThreshold * dt;
    }
  }

  /** The Severity of every Crush so far, added up. */
  function totalSeverity(): number {
    return crushes.reduce((sum, crush) => sum + crush.severity, 0);
  }

  /**
   * Gives every Attendee the Enjoyment they earn for `dt` seconds of the Set where they
   * stand now: the full rate anywhere in the Front Zone, less the further behind it they
   * are, and only a fraction of that if they are standing in a Crush.
   */
  function earnEnjoyment(dt: number): void {
    const crushCells = new Set(crushes.flatMap((crush) => crush.cells.map(cellKey)));
    for (const attendee of attendees) {
      const inCrush = crushCells.has(cellKey(cellOf(attendee)));
      attendee.enjoyment += enjoymentRate(venue.enjoyment, venue.frontZoneRows, attendee.y, inCrush) * dt;
    }
  }

  /** The total Enjoyment the Crowd has built up so far. */
  function totalEnjoyment(): number {
    return attendees.reduce((sum, attendee) => sum + attendee.enjoyment, 0);
  }

  /** The Score of a completed Gig: total Enjoyment minus a penalty for each Crush's final Severity. */
  function score(): ScoreSnapshot {
    const enjoyment = totalEnjoyment();
    const crushPenalties = crushes.map(({ id, severity }) => ({
      crushId: id,
      severity,
      penalty: severity * venue.penaltyPerSeverity,
    }));
    const severityPenalty = crushPenalties.reduce((sum, { penalty }) => sum + penalty, 0);
    return { total: enjoyment - severityPenalty, enjoyment, severityPenalty, crushPenalties };
  }

  /**
   * Every connected area (side by side, not diagonally) of Floor cells whose Density is
   * over the threshold. Each area's cells, and the areas themselves, are in row then
   * column order of their first cell.
   */
  function areasOverThreshold(density: number[][]): Cell[][] {
    return connectedAreas((cell) => isFloorCell(cell) && density[cell.row]![cell.column]! > venue.densityThreshold);
  }

  /**
   * Every connected area (side by side, not diagonally) of cells that are `isOver`. Each
   * area's cells, and the areas themselves, are in row then column order of their first cell.
   */
  function connectedAreas(isOver: (cell: Cell) => boolean): Cell[][] {
    const { columns, rows } = venue.floor;
    const seen = new Set<string>();
    const areas: Cell[][] = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const start = { column, row };
        if (seen.has(cellKey(start)) || !isOver(start)) continue;
        seen.add(cellKey(start));
        const area: Cell[] = [];
        const toVisit = [start];
        for (let cell = toVisit.pop(); cell; cell = toVisit.pop()) {
          area.push(cell);
          for (const neighbour of sideNeighbours(cell)) {
            if (seen.has(cellKey(neighbour)) || !isOver(neighbour)) continue;
            seen.add(cellKey(neighbour));
            toVisit.push(neighbour);
          }
        }
        areas.push(area.sort((a, b) => a.row - b.row || a.column - b.column));
      }
    }
    return areas;
  }

  /** Every Barrier in row then column order of its centre, so the result never depends on placement order. */
  function placedBarriers(): PlacedBarrier[] {
    return [...barriers.values()].sort((a, b) => a.centre.row - b.centre.row || a.centre.column - b.centre.column);
  }

  /** The Barrier covering a cell, if any. */
  function barrierCovering(cell: Cell): PlacedBarrier | undefined {
    return [...barriers.values()].find(({ centre, size }) =>
      barrierCellsAt(centre, size).some((covered) => sameCell(covered, cell)),
    );
  }

  /** The flow field to the front of the Floor around some Barriers. */
  function flowFieldAround(placed: Iterable<PlacedBarrier>): FlowField {
    const { floor, stage } = venue;
    const covered = new Set([...placed].flatMap(({ centre, size }) => barrierCellsAt(centre, size).map(cellKey)));
    const isWalkable = (cell: Cell) => isFloorCell(cell) && !covered.has(cellKey(cell));
    return computeFlowField({
      columns: floor.columns,
      rows: floor.rows,
      isWalkable,
      isFront: (cell) => sideNeighbours(cell).some((neighbour) => regionContains(stage, neighbour)),
    });
  }

  /** Every cell of the Entrance, left to right. */
  function entranceCells(): Cell[] {
    const { column, row, columns } = venue.entrance;
    return Array.from({ length: columns }, (_, offset) => ({ column: column + offset, row }));
  }

  /** Whether a cell is a whole grid cell of the Floor: inside the Venue, and not part of the Stage or beside it. */
  function isFloorCell({ column, row }: Cell): boolean {
    const { floor } = venue;
    return (
      Number.isInteger(column) && Number.isInteger(row) &&
      column >= 0 && column < floor.columns && row >= floorTop && row < floor.rows
    );
  }

  /** The money spent on everything placed so far. */
  function spent(): number {
    let total = 0;
    for (const { size } of barriers.values()) total += venue.prices[barrierPlaceable(size)];
    return total + security.size * venue.prices.security;
  }

  /** The money still to spend from the budget. */
  function budgetRemaining(): number {
    return venue.budget - spent();
  }

  /** Whether a cell already holds a Barrier or Security, or is part of the Entrance. */
  function isTaken(cell: Cell): boolean {
    return (
      barrierCovering(cell) !== undefined ||
      security.has(cellKey(cell)) ||
      entranceCells().some((entranceCell) => sameCell(cell, entranceCell))
    );
  }

  /** Whether Security could be deployed to a cell, and if not, why not. */
  function checkSecurityDeployment(cell: Cell): PlanningResult {
    if (phase !== "Running") return refused("not-running");
    if (!isFloorCell(cell)) return refused("out-of-bounds");
    if (isTaken(cell)) return refused("cell-occupied");
    if (venue.prices.security > budgetRemaining()) return refused("over-budget");
    return { accepted: true };
  }

  /** Every Security deployed, in row then column order of their cells. */
  function securitySnapshots(): SecuritySnapshot[] {
    return [...security.values()]
      .sort((a, b) => a.cell.row - b.cell.row || a.cell.column - b.cell.column)
      .map(({ cell, arrivesAt }) => ({
        cell: { column: cell.column, row: cell.row },
        arrivesIn: Math.max(0, arrivesAt - setElapsed),
      }));
  }

  /** Whether a Barrier of a size could be placed centred on a cell, and if not, why not. */
  function checkPlacement(centre: Cell, size: BarrierSize = "large"): PlanningResult {
    if (phase !== "Planning") return refused("not-planning");
    const cells = barrierCellsAt(centre, size);
    if (!cells.every(isFloorCell)) return refused("out-of-bounds");
    if (cells.some(isTaken)) return refused("cell-occupied");
    const entrance = entranceCells();
    if (venue.prices[barrierPlaceable(size)] > budgetRemaining()) return refused("over-budget");
    const flowFieldWithBarrier = flowFieldAround([...barriers.values(), { centre, size }]);
    if (!entrance.every((entranceCell) => flowFieldWithBarrier.reachesFront(entranceCell))) {
      return refused("seals-entrance");
    }
    return { accepted: true };
  }

  return {
    placeBarrier(cell, size = "large") {
      const result = checkPlacement(cell, size);
      if (result.accepted) barriers.set(cellKey(cell), { centre: { column: cell.column, row: cell.row }, size });
      return result;
    },

    canPlaceBarrier: checkPlacement,

    removeBarrier(cell) {
      if (phase !== "Planning") return refused("not-planning");
      const barrier = barrierCovering(cell);
      if (!barrier) return refused("no-barrier");
      barriers.delete(cellKey(barrier.centre));
      return { accepted: true };
    },

    deploySecurity(cell) {
      const result = checkSecurityDeployment(cell);
      if (result.accepted) {
        const arrivesAt = setElapsed + (venue.security?.arrivalDelay ?? 0);
        security.set(cellKey(cell), { cell: { column: cell.column, row: cell.row }, arrivesAt });
        updateCalmedCells();
      }
      return result;
    },

    canDeploySecurity: checkSecurityDeployment,

    openDoors() {
      if (phase !== "Planning") return;
      phase = "Running";
      const placed = placedBarriers();
      barrierRegions = placed.map(({ centre, size }) => barrierRegionAt(centre, size));
      pushAbsorbers = [venue.stage, ...barrierRegions];
      flowField = flowFieldAround(placed);
      barrierAtCell = [];
      for (const { centre, size } of placed) {
        for (const cell of barrierCellsAt(centre, size)) barrierAtCell[cellIndex(cell)] = centre;
      }
      waysRound = new Map(
        placed.map((barrier) => [
          cellKey(barrier.centre),
          { left: wayRound(barrier, "left"), right: wayRound(barrier, "right") },
        ]),
      );
      spotCells = [];
      for (let row = 0; row < venue.floor.rows; row++) {
        for (let column = 0; column < venue.floor.columns; column++) {
          const cell = { column, row };
          if (isOpenFloor(cell) && flowField.reachesFront(cell)) spotCells.push(cell);
        }
      }
      edgeSpotCells = spotCells.filter(
        (cell) => columnsFromSideWall(cell) < venue.edgeBandColumns && cell.row < venue.frontZoneRows,
      );
      if (edgeSpotCells.length === 0) edgeSpotCells = spotCells;
      for (const cell of spotCells) isSpotCell[cellIndex(cell)] = true;
      for (const cell of edgeSpotCells) isEdgeSpotCell[cellIndex(cell)] = true;
      admitArrivals();
    },

    retry() {
      if (hasEnded(phase)) returnToPlanning();
    },

    reset() {
      if (!hasEnded(phase)) return;
      barriers.clear();
      returnToPlanning();
    },

    step(dt) {
      if (phase !== "Running") return;

      // Only simulate the part of this step that falls inside the Set.
      const simulated = Math.min(dt, venue.setLength - setElapsed);
      setElapsed += simulated;
      updateCalmedCells();
      countStillInCells();
      chooseSpots();
      chooseWaysRoundBarriers();
      const walks = walkTowardsSpots(simulated);
      driftForward(simulated);
      separateCrowd(simulated);
      settleWhereSatisfied(walks, simulated);

      const setOver = setElapsed >= venue.setLength - TIME_EPSILON;
      if (setOver) setElapsed = venue.setLength;
      else admitArrivals();
      measureCompression();
      trackCrushes(simulated);
      earnEnjoyment(simulated);

      if (totalSeverity() >= venue.maxSeverity) phase = "Shutdown";
      else if (setOver) phase = "Complete";
    },

    snapshot() {
      return {
        phase,
        setElapsed,
        setRemaining: venue.setLength - setElapsed,
        barriers: placedBarriers().map(({ centre, size }) => ({ cells: barrierCellsAt(centre, size), size })),
        security: securitySnapshots(),
        budgetRemaining: budgetRemaining(),
        density: measureDensity(),
        attendees: attendees.map(({ id, x, y, compression, eagerness, edgePreference, spot, settled, enjoyment }) => ({
          id,
          position: { x, y },
          compression,
          eagerness,
          edgePreference,
          spot: spot && { column: spot.column, row: spot.row },
          settled,
          enjoyment,
        })),
        crushes: crushes.map(({ id, cells, severity }) => ({ id, cells: [...cells], severity })),
        leaningGroups: leaningGroups.map(({ cells, size }) => ({ cells: [...cells], size })),
        totalSeverity: totalSeverity(),
        enjoyment: totalEnjoyment(),
        score: phase === "Complete" ? score() : null,
      };
    },
  };
}

/**
 * How many cells wide a Barrier of each size is. Every Barrier is horizontal and one cell
 * deep, and is placed by its centre cell, so each width must be odd.
 */
export const BARRIER_WIDTHS: Readonly<Record<BarrierSize, number>> = { large: 3, small: 1 };

/** The cells a Barrier centred on a cell covers, left to right, whether or not it could go there. */
export function barrierCellsAt(centre: Cell, size: BarrierSize = "large"): Cell[] {
  const { column, row, columns } = barrierRegionAt(centre, size);
  return Array.from({ length: columns }, (_, offset) => ({ column: column + offset, row }));
}

/** The region a Barrier of a size centred on a cell covers. */
function barrierRegionAt(centre: Cell, size: BarrierSize): CellRegion {
  const width = BARRIER_WIDTHS[size];
  return { column: centre.column - (width - 1) / 2, row: centre.row, columns: width, rows: 1 };
}

/** Which price a Barrier of a size is bought at. */
export function barrierPlaceable(size: BarrierSize): Placeable {
  return size === "small" ? "smallBarrier" : "barrier";
}

/**
 * The row in front of the Stage: the top row of the Floor. Everything above it, the Stage
 * and the area beside it, is off-limits.
 */
function firstFloorRow({ stage }: VenueConfiguration): number {
  return stage.row + stage.rows;
}

/**
 * The area beside the Stage: the cells level with the Stage, at the top of the Venue, on
 * either side of it. It is not Floor. Nobody may stand in it or place a Barrier on it, and
 * push pressed into it is lost, as into a side wall. Given as the region left of the Stage
 * and the region right of it, leaving out either that would be empty.
 */
export function areaBesideStage(venue: VenueConfiguration): CellRegion[] {
  const { stage, floor } = venue;
  const rows = firstFloorRow(venue);
  const right = stage.column + stage.columns;
  return [
    { column: 0, row: 0, columns: stage.column, rows },
    { column: right, row: 0, columns: floor.columns - right, rows },
  ].filter((region) => region.columns > 0 && region.rows > 0);
}

/** Whether a Gig in this Phase has ended, in a Shutdown or Complete. */
export function hasEnded(phase: Phase): boolean {
  return phase === "Shutdown" || phase === "Complete";
}

function refused(reason: PlanningRefusal): PlanningResult {
  return { accepted: false, reason };
}

/** The grid cell a point lies in. */
function cellOf(point: Position): Cell {
  return { column: Math.floor(point.x), row: Math.floor(point.y) };
}

/** The four cells sharing a side with a cell. */
function sideNeighbours({ column, row }: Cell): Cell[] {
  return [
    { column, row: row - 1 },
    { column, row: row + 1 },
    { column: column - 1, row },
    { column: column + 1, row },
  ];
}

function regionContains(region: CellRegion, cell: Cell): boolean {
  return (
    cell.column >= region.column && cell.column < region.column + region.columns &&
    cell.row >= region.row && cell.row < region.row + region.rows
  );
}

/** The middle of a cell. */
function cellCentre({ column, row }: Cell): Position {
  return { x: column + 0.5, y: row + 0.5 };
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.column === b.column && a.row === b.row;
}

function cellKey(cell: Cell): string {
  return `${cell.column},${cell.row}`;
}

/**
 * How far a point can travel from `from` along the unit vector `heading` before it comes
 * within `limit` of `other`. Infinity if it never does; 0 if it is already that close and
 * the move would bring it closer still.
 */
function distanceUntilWithin(from: Position, heading: Position, other: Position, limit: number): number {
  const wx = from.x - other.x;
  const wy = from.y - other.y;
  const approach = wx * heading.x + wy * heading.y;
  if (approach >= 0) return Infinity; // moving away from `other`
  const discriminant = approach * approach - (wx * wx + wy * wy - limit * limit);
  if (discriminant < 0) return Infinity; // passes by without coming that close
  return Math.max(0, -approach - Math.sqrt(discriminant));
}

/**
 * The unit direction to push `b` away from `a`: the direction from `a` to `b`.
 *
 * Attendees held against the Stage edge or a side of the Venue end up lined up exactly
 * along it, and a pair pushed straight along that line can never be pushed out of it,
 * so a squashed row there would jam for good. For a pair lined up exactly along the
 * grid, the push is turned by a small fixed angle for that pair to break the jam. Other
 * pairs are pushed straight apart. Attendees exactly on top of each other get a fixed
 * per-pair direction.
 */
function separationDirection(a: Attendee, b: Attendee, distance: number): Position {
  if (distance === 0) {
    const angle = (a.id + b.id) * GOLDEN_RATIO_FRACTION * 2 * Math.PI;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  }
  const x = (b.x - a.x) / distance;
  const y = (b.y - a.y) / distance;
  const linedUpOnGrid = Math.abs(b.x - a.x) < LINED_UP_TOLERANCE || Math.abs(b.y - a.y) < LINED_UP_TOLERANCE;
  if (!linedUpOnGrid) return { x, y };
  // Weighting the two ids differently gives each pair its own turn, rather than one
  // shared by every pair whose ids add up to the same total.
  const fraction = ((a.id * 7 + b.id * 13) * GOLDEN_RATIO_FRACTION) % 1;
  return rotate({ x, y }, (fraction * 2 - 1) * MAX_SEPARATION_TURN);
}

/** A direction turned by `angle` radians. */
function rotate(direction: Position, angle: number): Position {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: direction.x * cos - direction.y * sin, y: direction.x * sin + direction.y * cos };
}

/** How far a point got from `start` to `end` along the unit vector `direction` (negative if it went backwards). */
function distanceMovedAlong(start: Position, end: Position, direction: Position): number {
  return (end.x - start.x) * direction.x + (end.y - start.y) * direction.y;
}

function distanceBetween(a: Position, b: Position): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function nearestPointInRegion(point: Position, region: CellRegion): Position {
  return {
    x: clamp(point.x, region.column, region.column + region.columns),
    y: clamp(point.y, region.row, region.row + region.rows),
  };
}

/** The value a range gives an Attendee with this Eagerness, from `least` at 0 to `most` at 1. */
function byEagerness({ least, most }: EagernessRange, eagerness: number): number {
  return least + (most - least) * eagerness;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
