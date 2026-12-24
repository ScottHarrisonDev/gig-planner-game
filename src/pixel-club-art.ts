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
} as const;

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
  /** What letting go would do during the Planning Phase, drawn on top of everything. */
  readonly ghost: Ghost | null;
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

    if (lightsOn) {
      const beam = (x: number, drift: number, steps: number, colour: string): void => {
        // Fades out in three steps so a beam never ends in a hard edge.
        for (let i = 0; i < steps; i++) {
          ctx.globalAlpha = i > steps - 3 ? 0.06 : i > steps - 6 ? 0.12 : 0.2;
          rect(ctx, colour, Math.round(x + drift * i - i), stage.bottom + i * CELL, 14 + i * 2, CELL);
        }
        ctx.globalAlpha = 1;
      };
      beam(stage.x + 18, -1.5, 20, PALETTE.cyan);
      beam(stage.x + 98, 2.5, 20, PALETTE.magenta);
      beam(stage.x + 57, 0.5, 23, PALETTE.cyan);
    }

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

  const drawBarrier = (ctx: Ctx, x: number, y: number, w: number): void => {
    rect(ctx, PALETTE.barrierShadow, x, y + 7, w, 2);
    rect(ctx, PALETTE.barrierBody, x, y + 1, w, 6);
    rect(ctx, PALETTE.barrierRail, x, y, w, 2);
    for (let i = 2; i < w - 1; i += 3) rect(ctx, PALETTE.barrierBar, x + i, y + 2, 1, 4);
    rect(ctx, PALETTE.barrierRail, x, y + 2, 1, 6);
    rect(ctx, PALETTE.barrierRail, x + w - 1, y + 2, 1, 6);
  };

  const drawGhost = (ctx: Ctx, ghost: Ghost): void => {
    const first = ghost.cells[0];
    if (!first) return;
    const x = first.column * CELL;
    const y = RIG_HEIGHT + first.row * CELL;
    const w = ghost.cells.length * CELL;
    if (ghost.kind === "place") {
      ctx.globalAlpha = 0.6;
      drawBarrier(ctx, x, y, w);
      ctx.globalAlpha = 1;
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

  return function draw(ctx: Ctx, snapshot: GigSnapshot, { time, still, ghost }: PixelClubOptions): void {
    const playing = snapshot.phase === "Running" && !still;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(litVenue, 0, 0);
    drawAct(ctx, time, playing);
    drawFootlights(ctx, time, playing);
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
    if (ghost && snapshot.phase === "Planning") drawGhost(ctx, ghost);
  };
}
