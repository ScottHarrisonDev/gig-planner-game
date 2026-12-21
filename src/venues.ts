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
  barrierAllowance: 10,
  eagerness: {
    draws: 3,
    speed: { least: 0.6, most: 1.4 },
    patience: { least: 8, most: 20 },
    crowdAversion: { least: 0.5, most: 0.05 },
  },
  edgePreferenceShare: 0.05,
  edgeBandColumns: 2,
  frontZoneRows: 9,
  frontReachRows: 4,
  densityThreshold: 1.6,
  // Provisional: an empty layout reaches a total Severity of about 110–130 over the Set.
  maxSeverity: 100,
  enjoyment: { fullRate: 1, fadeRows: 8, furthestBehindFraction: 0.2, inCrushFraction: 0.25 },
  penaltyPerSeverity: 150,
};
