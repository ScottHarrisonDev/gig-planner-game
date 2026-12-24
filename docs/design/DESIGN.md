# Pixel club: visual design for Gig Planner

The look for the club Venue: a dark, low-resolution pixel venue with neon stage light. It should feel tense during the Gig and calm, like a puzzle, during the Planning Phase. Phone portrait comes first; desktop shows the same layout, centred.

Terms follow `CONTEXT.md`. This changes presentation only: no rule in `gig.ts` and no value in `venues.ts` needs to change.

Written against commit `e3fcd66`.

## What is in this folder

| File | What it is for |
| --- | --- |
| `DESIGN.md` | This spec. It wins if anything else here disagrees with it. |
| `screens/*.png` | The six target screens, at 390 × 752 CSS pixels (3x). |
| `pixel-club-prototype.html` | A playable reference. It runs the real Gig simulation. Open it in a browser; add `?seed=4` for the Crowd in the screens. |
| `reference/pixel-club-art.ts` | Palette, sprites and all Venue drawing. Typechecks under this repo's strict settings; written to be moved into `src/`. |
| `reference/prototype.ts`, `.html`, `.css` | The page around the Venue: layout, touch input, tray and result cards. Use as a guide, not as final code. |

The prototype draws with a plain 2D canvas. It has not been run inside p5.

## Decisions that change today's behaviour

Check these before starting, because they go beyond a repaint.

1. **A Barrier is placed on release, not on press.** Press shows a ghost, sliding moves it, letting go places or removes. A cell is only 16 px wide on a phone, so the player needs to see and correct their aim.
2. **Attendees no longer shrink or turn red.** The heat glow shows pressure instead.
3. **The heat glow is on by default.** It replaces the Density overlay. The button and the D key now hide and show it.
4. **Status text moves out of the canvas** into HTML, so it is never cropped and can be read by a screen reader.
5. **A Crush tag appears only from 1% Severity.** Smaller Crushes keep their outline.
6. **The Score lists the three worst Crushes**, then adds up the rest. Today it lists five.

## Canvas and scaling

- One grid cell is **8 art pixels**. The club Venue (24 × 30 cells) is 192 × 240.
- Add a **12 art pixel strip above row 0** for the lighting rig, so the canvas is **192 × 252**. The strip is not part of the grid: subtract it when turning a pointer position into a cell.
- Draw at that size, then enlarge with CSS and `image-rendering: pixelated`. Never draw at screen size.
- Scale by the largest whole number of *device* pixels per art pixel that fits the space between header and tray. If that would leave more than 15% of the room unused, fill the room instead.
- Round every position to a whole art pixel. No anti-aliasing, blur, gradients or rounded corners.

With p5, create a 192 × 252 canvas with `pixelDensity(1)` and `noSmooth()`, and pass `p.drawingContext` to the drawing function. Work out the cell from the canvas's bounding box, because CSS scaling changes the relation between pointer and canvas pixels.

## Layout

A column that fills the height (`100dvh`) and never scrolls, 390 px wide on phones and centred on larger screens.

| Part | Height | Content |
| --- | --- | --- |
| Header | 44 px | Title on the left, Set time on the right |
| Venue | fills | The canvas; result cards lie over it |
| Tray | 204 px | Changes with the Phase, below |

At a window height of 700 px or less, use a 36 px header and a 172 px tray, and put the two statistics on one line.

## Colour

| Name | Hex | Used for |
| --- | --- | --- |
| Floor dark / light | `#1d0f2b` / `#26153a` | Checkerboard, one square per cell; dark is also the page background |
| Backstage | `#120719` | The area beside the Stage |
| Wall | `#6b4a8c` | Wall line beside the Stage, tray top edge, dividers |
| Tray | `#38205a` | Tray and cards |
| Stage | `#5b2a86`, planks `#4a2070`, front edge `#2f1149` | |
| Text | `#f7f1ff` | |
| Cyan | `#3df2e0` | Entrance, Set time, light beams, "can place" brackets, focus ring |
| Magenta | `#ff4fae`, shadow `#a81f68` | The main button, light beams. Never for danger |
| Yellow | `#ffd34d` | "Will remove" brackets |
| Barrier | rail `#e6edff`, bars `#c0cbe8`, body `#5d6b8c`, shadow `#0f0618` | |
| Alert cream | `#fff3b8` | Crush outlines and tags |
| Danger | `#c22f2a` | Warning icon, refused ghost |
| Error text | `#ffb3a6` | Refusal message, Score penalties |

Orange and red mean pressure or danger, and nothing else on the Floor uses them as an area colour.

## Type

**Jersey 10** (SIL Open Font License), from the npm package `@fontsource/jersey-10`, so it is bundled rather than fetched. One weight, 400. Fallback: `"Courier New", monospace`.

Sizes: Score 72, card title 46, title and main button 32, statistics 32, Set time and tray headings 26, secondary buttons 24, body 20, button notes 18. Use sentence case.

Text on the Venue itself (ENTRANCE and the Crush percentages) uses the 5 × 7 bitmap letters in `pixel-club-art.ts`.

## The Venue, from back to front

1. **Floor**, with the checkerboard always visible. It doubles as the placement grid.
2. **Light beams**: two cyan and one magenta, stepped by cell, 20% opacity, fading out over their last six cells.
3. **Stage**: amps, drummer, two guitarists and a singer, with a cyan and magenta strip of footlights.
4. **Entrance**: solid cyan with dark lettering.
5. **Barriers and Attendees**, sorted by `y` so that nearer ones overlap those behind.
6. **Heat glow**, at 66% opacity, so people still show through it.
7. **Crush outlines and tags**.
8. **Placement ghost**, in the Planning Phase only.

### Attendees

- 8 × 6 art pixels including the dark outline. The outline is what keeps a packed Crowd readable, so keep it.
- 48 variants from three shapes and mixed skin, hair and clothing colours. Choose with `id % 48`, so each Attendee looks the same on every Retry with the same seed.
- Walking: two leg frames, 5 changes a second.
- Settled: a 1-pixel hop, 3 changes a second, offset by `id`. Every third Attendee also raises their arms.
- Prepare every variant once in an off-screen canvas, then draw each Attendee with one `drawImage`.

### Heat glow

Density divided by the Venue's `densityThreshold`:

| From | Colour | Meaning |
| --- | --- | --- |
| 0.3 | `#7a1f3d` | Pressure starting |
| 0.6 | `#c22f2a` | Close to the limit |
| 1.0 | `#ff6a1f` | Over the threshold: Severity is growing |
| 1.6 | `#ffc53d` | Severe |
| 2.4 | `#fff3b8` | Extreme |

Blend Density between neighbouring cells, step it into these colours in blocks of 2 × 2 art pixels, and dither the edges between steps. Ease each cell towards its new Density over about a quarter of a second, or it flickers. Because of the blending, the glow is a guide; the outline shows the exact cells.

### Crushes

- Outline the outside edge of each Crush's cells in cream, 1 art pixel wide, switching to yellow 3 times a second.
- Below the Crush, a cream tag with a warning triangle and its Severity as a share of `maxSeverity`. A short stem points up to the Crush. Keep tags on the Venue and move them down if they would overlap; place the worst Crush first.
- Tags do not add up to the total in the tray, because Crushes that have died down still count but are not drawn. This is correct.

### Placement ghost

| State | Look |
| --- | --- |
| Can place | Barrier at 60% opacity, cyan corner brackets |
| Refused | Red block with a white cross, red brackets |
| Will remove | The existing Barrier, yellow brackets |

A mouse also shows the ghost on hover. On touch it disappears on release.

## Screens

| Screen | Header | Tray |
| --- | --- | --- |
| Planning | "Plan the Floor", "Set 1:30" | "4 Barriers left" with ten Barrier icons, a hint, **Open Doors** |
| Refused | Same | The refusal message replaces the hint until the next accepted action |
| Running | "Gig running", "1:21 left" | Severity bar, Enjoyment, "139/500 Attendees in", **Hide heat** |
| Shutdown | "Gig over", time left | Same statistics, **Retry** and **Reset** |
| Complete | "Gig over", no time | Same statistics, **Retry** and **Reset** |

- **Hint:** "Tap the Floor to place a Barrier. Tap a Barrier to remove it." Keep the existing refusal messages word for word.
- **Severity bar:** 20 blocks of 5%, orange `#ff6a1f`. At least one block is lit once Severity is above zero. From 75% the lit blocks turn cream.
- **Retry** says "Keep Barriers" underneath and is the main button. **Reset** says "Clear Barriers".
- **Shutdown:** beams and footlights go out and everyone stops. The card has an orange border and sits below the Crushes, so the player can see what went wrong.
- **Complete:** the card shows the Score large, then Enjoyment, penalties and the total. With no Crushes, show "No Crushes".

## Accessibility

- Buttons are at least 48 px high, with a 4 px cyan focus outline.
- Danger is never shown by colour alone: Crushes have outlines, icons and numbers; a refusal has a cross and a message.
- With `prefers-reduced-motion`, stop walking frames, hops, footlights, outline switching and screen shake. Attendees still move.
- Nothing flashes more than 3 times a second.
- The canvas has a text label. Refusals and results are in `role="status"` elements.

## Suggested issues, in order

Each one leaves the game playable.

1. **Page shell.** Header, scaled Venue and tray in HTML, the font, and the status text moved out of the canvas. *Done when* nothing is cropped or scrolls at 360 × 640, 390 × 752 and 1280 × 720.
2. **Venue art.** The 192 × 252 canvas, Floor, beams, Stage, Entrance and Barriers. *Done when* the empty Venue matches `screens/1-planning.png` and clicks still land on the right cell.
3. **Placement by press, slide and release**, with the three ghost states. *Done when* it works by touch and mouse, and sliding off the Venue cancels.
4. **Attendees.** Variants, walking, Dancing and depth order. *Done when* 500 Attendees run smoothly on a mid-range phone.
5. **Heat glow and Crushes.** *Done when* it matches `screens/4-crush.png`, and orange first appears at the threshold.
6. **Shutdown and Complete cards.** *Done when* both match their screens and Retry and Reset behave as they do now.
7. **Reduced motion and focus.** *Done when* every item under Accessibility holds.

Issues 2 to 5 mostly mean bringing over parts of `reference/pixel-club-art.ts`. `npm test` and `npm run typecheck` should pass after each one.

## Not included

Sound, a title screen, Security, a money budget, other Acts and other Venues.
