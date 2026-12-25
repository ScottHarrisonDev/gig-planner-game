import type { VenueConfiguration } from "./gig";

/** The single fixed Venue for the MVP. */
export const clubVenue: VenueConfiguration = {
  floor: { columns: 24, rows: 30 },
  stage: { column: 4, row: 0, columns: 16, rows: 3 },
  entrance: { column: 5, row: 29, columns: 14 },
  capacity: 500,
  arrivalWindow: 60,
  setLength: 90,
  attendeeSpeed: 2.5,
  attendeeRadius: 0.35,
  maxCompression: 0.3,
  separationRate: 20,
  crowdStiffness: 5,
  budget: 1200,
  prices: { barrier: 100, smallBarrier: 40, security: 300 },
  // Prototype: how many standing still make a cell too full, least to most eager (see cellCapacity).
  cellCapacity: { least: 3, most: 4 },
  // Prototype: a Barrier holds people back only once the space beyond it is full for them.
  barriersHoldOnlyWhenFull: true,
  // Prototype: crowds of 3+ a cell, joined side by side, lean forward once over 30 people.
  groupLean: { crowdedAt: 3, safeSize: 30, strength: 0.15 },
  // Prototype: a crowd still walking pushes a fifth as hard, so moving lines don't crush.
  walkingPush: 0.2,
  // Security, sent in during the Set, reach their cell 2s later and calm everyone within 3.5
  // cells: they push a third as hard, and Settle when held up (see the research notes).
  security: { radius: 3.5, pushShare: 0.33, settleBlocked: true, arrivalDelay: 2 },
  eagerness: {
    draws: 3,
    speed: { least: 0.6, most: 1.4 },
    patience: { least: 8, most: 20 },
    crowdAversion: { least: 0.5, most: 0.05 },
    // Against a Barrier behind the Front Zone, the least eager are content anywhere, and the
    // most eager only where they would earn over a third of the full Enjoyment rate.
    frontContentment: { least: 0, most: 0.35 },
  },
  edgePreferenceShare: 0.05,
  edgeBandColumns: 2,
  frontZoneRows: 9,
  frontReachRows: 2,
  densityThreshold: 1.6,
  // An empty layout reaches a total Severity of about 320–440 over the Set, the
  // 3-Barrier layouts of the difficulty tests about 180 or more, and the recorded 7-Barrier layout of the difficulty
  // tests under 5 (seeds 1–4): see docs/research/2026-12-crush-tuning-findings.md.
  maxSeverity: 30,
  enjoyment: { fullRate: 1, fadeRows: 8, furthestBehindFraction: 0.2, inCrushFraction: 0.25 },
  penaltyPerSeverity: 150,
  drift: { interval: 0.5, speedFraction: 0.5, roomBelow: 2.5, towardsMiddle: true, sidewaysRoomBelow: 3.5, spreadMargin: 1 },
};
