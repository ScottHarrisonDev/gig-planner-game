/**
 * Pixel club: palette, sprites and drawing for the club Venue.
 *
 * Everything is drawn at "art pixel" size on a small canvas (see `artSize`), which the
 * page then scales up with `image-rendering: pixelated`. One grid cell is 8 art pixels,
 * and a strip above the grid holds the lighting rig. It reads the Gig's snapshot and
 * holds no game rules.
 */
import { areaBesideStage, type Cell, type GigSnapshot, type VenueConfiguration } from "./gig";
import type { Ghost } from "./placement";

type Ctx = CanvasRenderingContext2D;

// ---------------------------------------------------------------- sizes

/** Art pixels per grid cell. */
export const CELL = 8;
/** Extra strip above the Venue, so the Act and the lighting rig have headroom. Not part of the grid. */
export const RIG_HEIGHT = 12;

/** The canvas size for a Venue, in art pixels: its grid plus the rig strip. */
export function artSize(venue: VenueConfiguration): { width: number; height: number } {
  return { width: venue.floor.columns * CELL, height: venue.floor.rows * CELL + RIG_HEIGHT };
}

/**
 * The grid cell under a point on the page, given the canvas's box on the page, or null
 * off the Floor (including over the rig strip). The box is the canvas as drawn, after
 * CSS has scaled it.
 */
export function cellAtPoint(
  point: { readonly x: number; readonly y: number },
  box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number },
  venue: VenueConfiguration,
): Cell | null {
  const size = artSize(venue);
  const x = ((point.x - box.left) / box.width) * size.width;
  const y = ((point.y - box.top) / box.height) * size.height - RIG_HEIGHT;
  const cell = { column: Math.floor(x / CELL), row: Math.floor(y / CELL) };
  const onFloor = cell.column >= 0 && cell.column < venue.floor.columns && cell.row >= 0 && cell.row < venue.floor.rows;
  return onFloor ? cell : null;
}

// ---------------------------------------------------------------- palette

export const PALETTE = {
  floorDark: "#1d0f2b",
  floorLight: "#26153a",
  backstage: "#120719",
  outline: "#150a1f",
  wall: "#6b4a8c",
  stage: "#5b2a86",
  stagePlank: "#4a2070",
  stageEdge: "#2f1149",
  cyan: "#3df2e0",
  magenta: "#ff4fae",
  yellow: "#ffd34d",
  white: "#f7f1ff",
  barrierRail: "#e6edff",
  barrierBar: "#c0cbe8",
  barrierBody: "#5d6b8c",
  barrierShadow: "#0f0618",
  alert: "#fff3b8",
  danger: "#c22f2a",
  refused: "#ff5a4a",
  calm: "#d4ff3a",
} as const;

/**
 * The art pixels of a dashed ring round the middle of a cell, `radius` cells out: where
 * Security calm the Crowd. Every pixel is whole, and the dashes are 3 pixels on, 3 off.
 */
export function calmRingPixels(cell: Cell, radius: number): { x: number; y: number }[] {
  const cx = (cell.column + 0.5) * CELL;
  const cy = RIG_HEIGHT + (cell.row + 0.5) * CELL;
  const r = radius * CELL;
  const steps = Math.max(8, Math.ceil(2 * Math.PI * r));
  const seen = new Set<string>();
  const pixels: { x: number; y: number }[] = [];
  for (let i = 0; i < steps; i++) {
    if (i % 6 >= 3) continue;
    const angle = (i / steps) * 2 * Math.PI;
    const x = Math.round(cx + r * Math.cos(angle));
    const y = Math.round(cy + r * Math.sin(angle));
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    pixels.push({ x, y });
  }
  return pixels;
}

/**
 * Heat glow, by Density as a multiple of the Venue's `densityThreshold`. From 1 up (orange
 * and hotter) the cell is in a Crush, so orange always means "this is costing you".
 */
export const HEAT_RAMP: readonly { readonly from: number; readonly colour: string }[] = [
  { from: 0.3, colour: "#7a1f3d" },
  { from: 0.6, colour: "#c22f2a" },
  { from: 1.0, colour: "#ff6a1f" },
  { from: 1.6, colour: "#ffc53d" },
  { from: 2.4, colour: "#fff3b8" },
];
/** Strength of the heat glow over the Crowd, so people still show through it. */
export const HEAT_ALPHA = 0.66;

/** Art pixels a side of one step of the heat glow. */
export const HEAT_BLOCK = 2;
/** Half the heat blocks read this much low, which dithers the edge between two colours. */
const HEAT_DITHER = 0.9;

/**
 * The heat glow's colour for a block, from its Density as a multiple of the Venue's
 * `densityThreshold`, or null below the ramp. Blocks in a checkerboard read a little
 * low, to dither the edges between steps; only downwards, so orange (from 1) never
 * shows below the threshold.
 */
export function heatColour(ratio: number, blockX: number, blockY: number): string | null {
  const dithered = (blockX + blockY) % 2 ? ratio : ratio * HEAT_DITHER;
  let colour: string | null = null;
  for (const step of HEAT_RAMP) if (dithered >= step.from) colour = step.colour;
  return colour;
}

/**
 * Density as a multiple of the Venue's `densityThreshold` at a heat block (in blocks
 * of `HEAT_BLOCK` art pixels, rig strip included), blended between neighbouring cells
 * so the glow has no hard cell edges. The middle blocks of a cell show at least that
 * cell's own Density, so the glow turns orange as soon as any cell is over the threshold.
 */
export function heatRatio(
  density: readonly (readonly number[])[],
  blockX: number,
  blockY: number,
  venue: VenueConfiguration,
): number {
  const { columns, rows } = venue.floor;
  const at = (r: number, c: number): number => density[r]?.[c] ?? 0;
  const artX = blockX * HEAT_BLOCK + HEAT_BLOCK / 2;
  const artY = blockY * HEAT_BLOCK + HEAT_BLOCK / 2 - RIG_HEIGHT;
  // Positions in cells, measured from the middle of cell (0, 0).
  const x = Math.max(0, Math.min(columns - 1.001, artX / CELL - 0.5));
  const y = Math.max(venue.stage.rows, Math.min(rows - 1.001, artY / CELL - 0.5));
  const c = Math.floor(x);
  const r = Math.floor(y);
  const top = at(r, c) * (1 - x + c) + at(r, c + 1) * (x - c);
  const bottom = at(r + 1, c) * (1 - x + c) + at(r + 1, c + 1) * (x - c);
  const blended = top * (1 - y + r) + bottom * (y - r);
  const ownColumn = Math.floor(artX / CELL);
  const ownRow = Math.floor(artY / CELL);
  const middle = (offset: number): boolean => offset > CELL / 4 && offset < (CELL * 3) / 4;
  const own = middle(artX - ownColumn * CELL) && middle(artY - ownRow * CELL) ? at(ownRow, ownColumn) : 0;
  return Math.max(blended, own) / venue.densityThreshold;
}

/** Where a Crush's tag goes, in art pixels. */
export interface CrushTag {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly text: string;
  /** Where the stem joins the tag, and the Crush edge it points to. */
  readonly stemX: number;
  readonly stemFrom: number;
  readonly stemTo: number;
}

/** Height of a tag, without its 1 pixel outline. */
export const TAG_HEIGHT = 12;
/** Room between a Crush and its tag, for the stem. */
const TAG_STEM = 5;
/** Smallest Severity, as a share of `maxSeverity` in whole percent, that gets a tag. */
const TAG_FROM_PERCENT = 1;

/**
 * Places a tag for each Crush going on with at least 1% Severity, worst first so it
 * gets the best place: below the Crush, moved down past tags already placed, and above
 * it if there is no room below. Tags stay on the Venue and never overlap; a Crush whose
 * tag fits nowhere keeps only its outline.
 */
export function placeCrushTags(snapshot: GigSnapshot, venue: VenueConfiguration): CrushTag[] {
  const { width, height } = artSize(venue);
  const tags: CrushTag[] = [];
  const active = snapshot.crushes.filter(({ cells }) => cells.length > 0).sort((a, b) => b.severity - a.severity);
  // With its outline a tag covers 1 pixel more on every side; keep 1 pixel between tags too.
  const overlaps = (x: number, y: number, w: number): boolean =>
    tags.some((tag) => x < tag.x + tag.width + 3 && tag.x < x + w + 3 && y < tag.y + TAG_HEIGHT + 3 && tag.y < y + TAG_HEIGHT + 3);
  for (const { cells, severity } of active) {
    const percent = Math.floor(Math.min(1, severity / venue.maxSeverity) * 100);
    if (percent < TAG_FROM_PERCENT) continue;
    const text = `${percent}%`;
    const w = textWidth(text) + 18;
    const middle = (cells.reduce((sum, cell) => sum + cell.column, 0) / cells.length + 0.5) * CELL;
    const x = Math.round(Math.max(2, Math.min(width - w - 2, middle - w / 2)));
    const crushTop = RIG_HEIGHT + Math.min(...cells.map((cell) => cell.row)) * CELL;
    const crushBottom = RIG_HEIGHT + (Math.max(...cells.map((cell) => cell.row)) + 1) * CELL;
    let y: number | null = null;
    for (let below = crushBottom + TAG_STEM; below + TAG_HEIGHT + 1 <= height; below++) {
      if (!overlaps(x, below, w)) {
        y = below;
        break;
      }
    }
    let stemFrom = crushBottom;
    if (y === null) {
      for (let above = crushTop - TAG_STEM - TAG_HEIGHT; above >= 1; above--) {
        if (!overlaps(x, above, w)) {
          y = above;
          break;
        }
      }
      stemFrom = crushTop;
    }
    if (y === null) continue;
    const stemX = Math.round(Math.max(x + 3, Math.min(x + w - 4, middle)));
    tags.push({ x, y, width: w, text, stemX, stemFrom, stemTo: y < stemFrom ? y + TAG_HEIGHT : y });
  }
  return tags;
}

// ---------------------------------------------------------------- sprites

/** Rows of characters; each character is a key in the sprite's colours, and "." is clear. */
export type Sprite = readonly string[];
type Colours = Readonly<Record<string, string>>;

export function drawSprite(ctx: Ctx, sprite: Sprite, colours: Colours, x: number, y: number): void {
  sprite.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const colour = colours[row.charAt(dx)];
      if (!colour) continue;
      ctx.fillStyle = colour;
      ctx.fillRect(x + dx, y + dy, 1, 1);
    }
  });
}

/** Attendees, seen from above and slightly behind. O outline, H hair, S skin, T top, W print, P legs. */
const WALK_A: Sprite = [".OOOOOO.", ".OHHHHO.", "OOSSSSOO", "OTTTTTTO", "OSTTTTSO", ".OPOOPO."];
const WALK_B: Sprite = [".OOOOOO.", ".OHHHHO.", "OOSSSSOO", "OTTTTTTO", "OSTTTTSO", ".OOPPOO."];
const DANCE: Sprite = ["OOOOOOOO", "OSHHHHSO", "OTSSSSTO", "OTTTTTTO", ".OTTTTO.", ".OPOOPO."];
const LONG_A: Sprite = [".OOOOOO.", ".OHHHHO.", "OHSSSSHO", "OHTTTTHO", "OSTTTTSO", ".OPOOPO."];
const LONG_B: Sprite = [".OOOOOO.", ".OHHHHO.", "OHSSSSHO", "OHTTTTHO", "OSTTTTSO", ".OOPPOO."];
const CAP_A: Sprite = [".OOOOOOO", ".OHHHHHO", "OOSSSSOO", "OTTWWTTO", "OSTTTTSO", ".OPOOPO."];
const CAP_B: Sprite = [".OOOOOOO", ".OHHHHHO", "OOSSSSOO", "OTTWWTTO", "OSTTTTSO", ".OOPPOO."];

/** Each look is [walking, walking, dancing]. */
export const ATTENDEE_LOOKS: readonly (readonly [Sprite, Sprite, Sprite])[] = [
  [WALK_A, WALK_B, DANCE],
  [LONG_A, LONG_B, DANCE],
  [CAP_A, CAP_B, DANCE],
];
export const SKINS = ["#f0c39c", "#c57f58", "#8a5535", "#e0a078"] as const;
export const HAIRS = ["#5a3624", "#e8c25a", "#b5462c", "#3a2a4a", "#8a5a34", "#d8d2ea", "#4a2f22"] as const;
export const TOPS = ["#4a5fb8", "#6a4fa8", "#2f7f86", "#7a6ac0", "#d8d2ea", "#35598f", "#8d3f7c"] as const;
/** Different people in the atlas; an Attendee's `id` picks one. */
export const VARIANTS = 48;
/** Which of the `VARIANTS` an Attendee looks like: the same for the same Attendee on every Retry. */
export function attendeeVariant(id: number): number {
  return id % VARIANTS;
}
export const ATTENDEE_WIDTH = 8;
export const ATTENDEE_HEIGHT = 6;

export const DRUMMER: Sprite = ["..CC......CC..", ".CCCC....CCCC.", "..CC.HHHH.CC..", ".....SSSS.....", ".WWW.TTTT.WWW.", ".WWWTTTTTTWWW.", "...WWWWWWWW...", "...WMMMMMMW...", "...WMMMMMMW...", "....WWWWWW...."];
export const GUITARIST: Sprite = ["...HHHH...", "..HHHHHH..", "...SSSS...", "..TTTTTT..", ".STTTTTTS.", ".STGGTTSS.", ".GGGGNNNN.", "..GGPP....", "...PPPP...", "...P..P..."];
export const SINGER: Sprite = ["...HHHH.....", "..HHHHHH.M..", "...SSSS.MM..", "..TTTTTTS...", ".STTTTTT....", ".S.TTTT.....", "...PPPP.....", "...P..P....."];
export const WARNING: Sprite = ["....R....", "...RRR...", "...RWR...", "..RRWRR..", "..RRWRR..", ".RRRRRRR.", ".RRRWRRR.", "RRRRRRRRR"];
/** Security from above, in a cap and hi-vis vest. O outline, K orange cap, S skin, Y vest, W reflective stripes, P legs. */
export const SECURITY: Sprite = [".OOOOOO.", "OKKKKKKO", "OOSSSSOO", "OYWYYWYO", "SYWYYWYS", "OYWYYWYO", ".OYYYYO.", ".OPOOPO."];
const SECURITY_COLOURS = { O: "#150a1f", K: "#ff8a2a", S: "#c57f58", Y: "#d4ff3a", W: "#f7f1ff", P: "#2a2236" } as const;
export const SECURITY_WIDTH = 8;
export const SECURITY_HEIGHT = 8;
export const AMP: Sprite = ["KKKKKKKKKK", "KGGKGGKKRK", "KKKKKKKKKK", "KGGGGGGGGK", "KGWGGGGWGK", "KGGGGGGGGK", "KGGGGGGGGK", "KKKKKKKKKK"];
/** 5 x 7 lettering for the few words and numbers drawn on the Venue itself. */
const GLYPHS: Readonly<Record<string, Sprite>> = {
  "0": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["#..#.", "#..#.", "#..#.", "#####", "...#.", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "...#.", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  "%": ["##..#", "##..#", "...#.", "..#..", ".#...", "#..##", "#..##"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
};
const textWidth = (text: string): number => text.length * 6 - 1;
function drawText(ctx: Ctx, text: string, x: number, y: number, colour: string): void {
  [...text].forEach((letter, i) => {
    const glyph = GLYPHS[letter];
    if (glyph) drawSprite(ctx, glyph, { "#": colour }, x + i * 6, y);
  });
}

// ---------------------------------------------------------------- the view

export interface PixelClubOptions {
  /** Seconds, for animation only. */
  readonly time: number;
  /** Stops all movement that is only decoration (prefers-reduced-motion). */
  readonly still: boolean;
  /** Shows the heat glow over the Crowd once the doors are open. */
  readonly showHeat: boolean;
  /** What letting go would do (a Barrier while planning, Security during the Set), drawn on top of everything. */
  readonly ghost: Ghost | null;
}

/**
 * Which of the three light beams (left cyan, right magenta, middle cyan) are on. They stay on
 * until the band plays, then flash: the outer two take turns every half second and the middle
 * one is on for a second, off for a second. No beam flashes more than once a second.
 */
export function beamsLit(time: number, playing: boolean): readonly [boolean, boolean, boolean] {
  if (!playing) return [true, true, true];
  const step = Math.floor(time * 2) % 4;
  return [step % 2 === 0, step % 2 === 1, step < 2];
}

function layer(width: number, height: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not available");
  return { canvas, ctx };
}

const rect = (ctx: Ctx, colour: string, x: number, y: number, width: number, height: number): void => {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, width, height);
};

/** Prepares the unchanging layers once, and returns the function that draws a frame. */
export function createPixelClub(venue: VenueConfiguration) {
  const { width, height } = artSize(venue);
  const { rows, columns } = venue.floor;
  const stage = { x: venue.stage.column * CELL, w: venue.stage.columns * CELL, bottom: RIG_HEIGHT + venue.stage.rows * CELL };

  // --- Floor and rig, once with the lights on and once with them cut (Shutdown).
  const venueLayer = (lightsOn: boolean): HTMLCanvasElement => {
    const { canvas, ctx } = layer(width, height);
    rect(ctx, PALETTE.floorDark, 0, 0, width, height);
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++)
        if ((row + column) % 2) rect(ctx, PALETTE.floorLight, column * CELL, RIG_HEIGHT + row * CELL, CELL, CELL);

    for (const { column, row, columns: w, rows: h } of areaBesideStage(venue)) {
      rect(ctx, PALETTE.backstage, column * CELL, 0, w * CELL, RIG_HEIGHT + (row + h) * CELL);
      rect(ctx, PALETTE.wall, column * CELL, RIG_HEIGHT + (row + h) * CELL - 1, w * CELL, 1);
    }

    rect(ctx, PALETTE.stage, stage.x, 0, stage.w, stage.bottom);
    for (let y = 4; y < stage.bottom - 5; y += 5) rect(ctx, PALETTE.stagePlank, stage.x, y, stage.w, 1);
    rect(ctx, PALETTE.stageEdge, stage.x, stage.bottom - 5, stage.w, 5);
    const amp = { K: PALETTE.outline, G: "#4b4257", W: "#7d7390", R: lightsOn ? "#ff5a36" : "#4b4257" };
    for (const x of [3, 14, stage.w - 24, stage.w - 13]) drawSprite(ctx, AMP, amp, stage.x + x, 3);

    const { column, row, columns: w } = venue.entrance;
    rect(ctx, PALETTE.cyan, column * CELL, RIG_HEIGHT + row * CELL, w * CELL, CELL);
    const label = "ENTRANCE";
    drawText(ctx, label, Math.round((column + w / 2) * CELL - textWidth(label) / 2), RIG_HEIGHT + row * CELL + 1, PALETTE.floorDark);
    return canvas;
  };
  const litVenue = venueLayer(true);
  const darkVenue = venueLayer(false);

  // --- The light beams, one layer each so they can flash on their own. Drawn over the Crowd.
  const beamLayer = (x: number, drift: number, steps: number, colour: string): HTMLCanvasElement => {
    const { canvas, ctx } = layer(width, height);
    // Fades out in three steps so a beam never ends in a hard edge.
    for (let i = 0; i < steps; i++) {
      ctx.globalAlpha = i > steps - 3 ? 0.06 : i > steps - 6 ? 0.12 : 0.2;
      rect(ctx, colour, Math.round(x + drift * i - i), stage.bottom + i * CELL, 14 + i * 2, CELL);
    }
    ctx.globalAlpha = 1;
    // The walls beside the Stage block the light.
    for (const { column, row, columns: w, rows: h } of areaBesideStage(venue))
      ctx.clearRect(column * CELL, 0, w * CELL, RIG_HEIGHT + (row + h) * CELL);
    return canvas;
  };
  const beams = [
    beamLayer(stage.x + 18, -1.5, 20, PALETTE.cyan),
    beamLayer(stage.x + 98, 2.5, 20, PALETTE.magenta),
    beamLayer(stage.x + 57, 0.5, 23, PALETTE.cyan),
  ];

  // --- Every Attendee variant in every pose, so a frame is one drawImage per Attendee.
  const atlas = layer(ATTENDEE_WIDTH * VARIANTS, ATTENDEE_HEIGHT * 3);
  for (let v = 0; v < VARIANTS; v++) {
    const look = ATTENDEE_LOOKS[[0, 1, 0, 2, 1][v % 5] ?? 0]!;
    const colours = {
      O: PALETTE.outline,
      H: HAIRS[(v * 3) % HAIRS.length]!,
      S: SKINS[(v * 7 + Math.floor(v / 4)) % SKINS.length]!,
      T: TOPS[(v * 5 + 1) % TOPS.length]!,
      W: PALETTE.outline,
      P: "#4a3a63",
    };
    look.forEach((pose, i) => drawSprite(atlas.ctx, pose, colours, v * ATTENDEE_WIDTH, i * ATTENDEE_HEIGHT));
  }

  const heat = layer(width / HEAT_BLOCK, height / HEAT_BLOCK);
  /** Density eased over time, so the glow swells and fades rather than flickering. */
  const eased = Array.from({ length: rows }, () => new Array<number>(columns).fill(0));
  let lastTime = 0;

  const drawAct = (ctx: Ctx, time: number, playing: boolean): void => {
    const bob = (offset: number): number => (playing && Math.floor(time * 4 + offset) % 2 ? 1 : 0);
    const middle = stage.x + stage.w / 2;
    drawSprite(ctx, DRUMMER, { C: PALETTE.yellow, H: PALETTE.outline, S: "#e0a078", T: PALETTE.cyan, W: "#f4eefc", M: PALETTE.magenta }, middle - 7, 2 + bob(0));
    drawSprite(ctx, GUITARIST, { H: "#ff5a36", S: "#e0a078", T: PALETTE.outline, G: PALETTE.yellow, N: "#c98b4a", P: "#8fb3ff" }, middle - 31, 17 + bob(1));
    drawSprite(ctx, GUITARIST.map((row) => [...row].reverse().join("")), { H: "#f4eefc", S: "#8a5535", T: PALETTE.magenta, G: PALETTE.cyan, N: "#c98b4a", P: PALETTE.outline }, middle + 21, 17 + bob(0));
    drawSprite(ctx, SINGER, { H: PALETTE.outline, S: "#c57f58", T: PALETTE.yellow, M: "#f4eefc", P: "#f4eefc" }, middle - 5, 19 + bob(1));
  };

  const drawFootlights = (ctx: Ctx, time: number, chase: boolean): void => {
    const shift = chase ? Math.floor(time * 2) % 2 : 0;
    for (let i = 0; i * 6 + 4 <= stage.w - 4; i++)
      rect(ctx, (i + shift) % 2 ? PALETTE.magenta : PALETTE.cyan, stage.x + 4 + i * 6, stage.bottom - 3, 4, 2);
  };

  /** Security standing on a cell, feet at the bottom of the cell like an Attendee's. */
  const drawSecurity = (ctx: Ctx, cell: Cell): void => {
    drawSprite(ctx, SECURITY, SECURITY_COLOURS, cell.column * CELL, RIG_HEIGHT + cell.row * CELL - 1);
  };

  /** Pixels of the calm ring round each cell, worked out once per cell and radius. */
  const ringCache = new Map<string, { x: number; y: number }[]>();
  const calmRadius = venue.security?.radius ?? 0;
  /** The dashed ring where Security on a cell calm the Crowd, faint so the Crowd shows through. */
  const drawCalmRing = (ctx: Ctx, cell: Cell, alpha: number): void => {
    if (calmRadius <= 0) return;
    const key = `${cell.column},${cell.row}`;
    let pixels = ringCache.get(key);
    if (!pixels) {
      pixels = calmRingPixels(cell, calmRadius);
      ringCache.set(key, pixels);
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = PALETTE.calm;
    for (const { x, y } of pixels) ctx.fillRect(x, y, 1, 1);
    ctx.globalAlpha = 1;
  };

  const drawBarrier = (ctx: Ctx, x: number, y: number, w: number): void => {
    rect(ctx, PALETTE.barrierShadow, x, y + 7, w, 2);
    rect(ctx, PALETTE.barrierBody, x, y + 1, w, 6);
    rect(ctx, PALETTE.barrierRail, x, y, w, 2);
    for (let i = 2; i < w - 1; i += 3) rect(ctx, PALETTE.barrierBar, x + i, y + 2, 1, 4);
    rect(ctx, PALETTE.barrierRail, x, y + 2, 1, 6);
    rect(ctx, PALETTE.barrierRail, x + w - 1, y + 2, 1, 6);
  };

  /** Steps the blended Density into the heat ramp, in blocks, then lays it over the Venue. */
  const drawHeat = (ctx: Ctx): void => {
    const blocksWide = width / HEAT_BLOCK;
    const blocksHigh = height / HEAT_BLOCK;
    heat.ctx.clearRect(0, 0, blocksWide, blocksHigh);
    for (let by = stage.bottom / HEAT_BLOCK; by < blocksHigh; by++) {
      for (let bx = 0; bx < blocksWide; bx++) {
        const colour = heatColour(heatRatio(eased, bx, by, venue), bx, by);
        if (colour) rect(heat.ctx, colour, bx, by, 1, 1);
      }
    }
    ctx.globalAlpha = HEAT_ALPHA;
    ctx.drawImage(heat.canvas, 0, 0, width, height);
    ctx.globalAlpha = 1;
  };

  /** Prototype: a faint dashed line round each Group leaning forward (see `GroupLeanConfiguration`). */
  const drawGroups = (ctx: Ctx, snapshot: GigSnapshot): void => {
    ctx.globalAlpha = 0.7;
    for (const { cells } of snapshot.leaningGroups ?? []) {
      const inside = new Set(cells.map(({ column, row }) => row * columns + column));
      const has = (row: number, column: number): boolean => column >= 0 && column < columns && inside.has(row * columns + column);
      for (const { column, row } of cells) {
        const x = column * CELL;
        const y = RIG_HEIGHT + row * CELL;
        for (let d = 0; d < CELL; d += 4) {
          if (!has(row - 1, column)) rect(ctx, PALETTE.magenta, x + d, y, 2, 1);
          if (!has(row + 1, column)) rect(ctx, PALETTE.magenta, x + d, y + CELL - 1, 2, 1);
          if (!has(row, column - 1)) rect(ctx, PALETTE.magenta, x, y + d, 1, 2);
          if (!has(row, column + 1)) rect(ctx, PALETTE.magenta, x + CELL - 1, y + d, 1, 2);
        }
      }
    }
    ctx.globalAlpha = 1;
  };

  /**
   * A line round the outside of each Crush going on, switching between cream and yellow
   * 3 times a second (steady when `still`), and a tag with its share of the way to a Shutdown.
   */
  const drawCrushes = (ctx: Ctx, snapshot: GigSnapshot, time: number, still: boolean): void => {
    const line = !still && Math.floor(time * 3) % 2 ? PALETTE.yellow : PALETTE.alert;
    for (const { cells } of snapshot.crushes) {
      const inside = new Set(cells.map(({ column, row }) => row * columns + column));
      const has = (row: number, column: number): boolean => column >= 0 && column < columns && inside.has(row * columns + column);
      for (const { column, row } of cells) {
        const x = column * CELL;
        const y = RIG_HEIGHT + row * CELL;
        if (!has(row - 1, column)) rect(ctx, line, x, y, CELL, 1);
        if (!has(row + 1, column)) rect(ctx, line, x, y + CELL - 1, CELL, 1);
        if (!has(row, column - 1)) rect(ctx, line, x, y, 1, CELL);
        if (!has(row, column + 1)) rect(ctx, line, x + CELL - 1, y, 1, CELL);
      }
    }
    for (const { x, y, width: w, text, stemX, stemFrom, stemTo } of placeCrushTags(snapshot, venue)) {
      rect(ctx, PALETTE.alert, stemX - 1, Math.min(stemFrom, stemTo), 2, Math.abs(stemTo - stemFrom));
      rect(ctx, PALETTE.outline, x - 1, y, w + 2, TAG_HEIGHT);
      rect(ctx, PALETTE.outline, x, y - 1, w, TAG_HEIGHT + 2);
      rect(ctx, PALETTE.alert, x, y + 1, w, TAG_HEIGHT - 2);
      rect(ctx, PALETTE.alert, x + 1, y, w - 2, TAG_HEIGHT);
      drawSprite(ctx, WARNING, { R: PALETTE.danger, W: PALETTE.alert }, x + 3, y + 2);
      drawText(ctx, text, x + 15, y + 3, PALETTE.floorDark);
    }
  };

  const drawGhost = (ctx: Ctx, ghost: Ghost): void => {
    const first = ghost.cells[0];
    if (!first) return;
    const x = first.column * CELL;
    const y = RIG_HEIGHT + first.row * CELL;
    const w = ghost.cells.length * CELL;
    if (ghost.kind === "place") {
      ctx.globalAlpha = 0.6;
      if (ghost.item === "security") drawSecurity(ctx, first);
      else drawBarrier(ctx, x, y, w);
      ctx.globalAlpha = 1;
      if (ghost.item === "security") drawCalmRing(ctx, first, 0.9);
    } else if (ghost.kind === "refused") {
      ctx.globalAlpha = 0.9;
      rect(ctx, PALETTE.danger, x, y, w, CELL);
      ctx.globalAlpha = 1;
      // The cross means "no" without relying on red.
      for (let i = 0; i < CELL; i++) {
        rect(ctx, PALETTE.white, x + w / 2 - 4 + i, y + i, 1, 1);
        rect(ctx, PALETTE.white, x + w / 2 + 3 - i, y + i, 1, 1);
      }
    }
    const colour = ghost.kind === "refused" ? PALETTE.refused : ghost.kind === "remove" ? PALETTE.yellow : PALETTE.cyan;
    const left = x - 3, top = y - 3, right = x + w + 3, bottom = y + CELL + 4;
    for (const [cx, sx] of [[left, 1], [right, -1]] as const)
      for (const [cy, sy] of [[top, 1], [bottom, -1]] as const) {
        rect(ctx, colour, sx > 0 ? cx : cx - 5, sy > 0 ? cy : cy - 1, 5, 1);
        rect(ctx, colour, sx > 0 ? cx : cx - 1, sy > 0 ? cy : cy - 5, 1, 5);
      }
  };

  return function draw(ctx: Ctx, snapshot: GigSnapshot, { time, still, showHeat, ghost }: PixelClubOptions): void {
    // At a Shutdown the lights go out and everyone stops.
    const shut = snapshot.phase === "Shutdown";
    const playing = snapshot.phase === "Running" && !still;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(shut ? darkVenue : litVenue, 0, 0);
    drawAct(ctx, time, playing);
    if (!shut) drawFootlights(ctx, time, playing);
    // Barriers and Attendees are drawn from the back (Stage) to the front, so nearer ones overlap.
    const items: { y: number; draw: () => void }[] = [];
    for (const { cells } of snapshot.barriers) {
      const first = cells[0];
      if (!first) continue;
      // A Barrier's rail sits near the top of its cell and its shadow at the bottom, so it is ordered by its foot.
      items.push({ y: first.row + 0.8, draw: () => drawBarrier(ctx, first.column * CELL, RIG_HEIGHT + first.row * CELL, cells.length * CELL) });
    }
    for (const { id, position, settled } of snapshot.attendees) {
      // Walking changes legs 5 times a second; Settled Attendees hop 3 times a second, each to their own beat.
      const beat = playing ? Math.floor(time * (settled ? 3 : 5) + id * 0.618) % 2 : 0;
      // Every third Settled Attendee has their arms up on the beat; the rest just hop.
      const pose = settled ? (id % 3 === 0 && beat ? 2 : 0) : beat;
      const hop = settled ? beat : 0;
      items.push({
        y: position.y,
        draw: () =>
          ctx.drawImage(
            atlas.canvas,
            attendeeVariant(id) * ATTENDEE_WIDTH, pose * ATTENDEE_HEIGHT, ATTENDEE_WIDTH, ATTENDEE_HEIGHT,
            Math.round(position.x * CELL) - ATTENDEE_WIDTH / 2, RIG_HEIGHT + Math.round(position.y * CELL) - ATTENDEE_HEIGHT / 2 - hop, ATTENDEE_WIDTH, ATTENDEE_HEIGHT,
          ),
      });
    }
    items.sort((a, b) => a.y - b.y);
    for (const item of items) item.draw();
    // Security stand out on top of the Crowd they were sent into, faint until they reach their cell.
    for (const { cell, arrivesIn } of snapshot.security) {
      if (arrivesIn > 0) ctx.globalAlpha = 0.5;
      drawSecurity(ctx, cell);
      ctx.globalAlpha = 1;
    }
    if (!shut) {
      const lit = beamsLit(time, playing);
      beams.forEach((beam, i) => {
        if (lit[i]) ctx.drawImage(beam, 0, 0);
      });
    }

    // Ease each cell towards its Density over about a quarter of a second.
    const ease = snapshot.phase === "Planning" ? 1 : Math.min(1, Math.max(0, time - lastTime) * 4);
    lastTime = time;
    snapshot.density.forEach((cells, row) =>
      cells.forEach((density, column) => {
        const line = eased[row];
        if (line) line[column] = (line[column] ?? 0) + (density - (line[column] ?? 0)) * ease;
      }),
    );
    if (showHeat && snapshot.phase !== "Planning") drawHeat(ctx);
    // Where Security calm the Crowd, faint so the Crowd shows through. The ring of Security
    // still on their way blinks once a second (or shows dimmer, when still) until they arrive.
    for (const { cell, arrivesIn } of snapshot.security) {
      if (arrivesIn <= 0) drawCalmRing(ctx, cell, 0.6);
      else if (still || shut) drawCalmRing(ctx, cell, 0.25);
      else if (Math.floor(time * 2) % 2 === 0) drawCalmRing(ctx, cell, 0.7);
    }
    // The Crushes stay in view after a Shutdown, to show what went wrong.
    if (snapshot.phase === "Running") drawGroups(ctx, snapshot);
    if (snapshot.phase === "Running" || shut) drawCrushes(ctx, snapshot, time, still || shut);
    if (ghost && (snapshot.phase === "Planning" || snapshot.phase === "Running")) drawGhost(ctx, ghost);
  };
}
