# Crush tuning findings (issue #27)

Written 2026-12-21 after about 2 hours of simulation experiments for #27 ("Tuning: real Crush risk", parent spec #20). **Read this before you tune the club Venue, change push, Barriers or Spot choice, or write difficulty tests.**

## Bottom line

Tuning values alone **cannot** meet #27's acceptance criteria with the mechanics as of commit `56ee2c7`. Under no setting tried did 7 Barriers reliably beat 3. Changing the mechanics is a design decision for the user, and none has been chosen yet. #27 is still open.

## Why Barriers don't help (root cause)

1. **Push is conserved and always lands somewhere.** Every Attendee who hasn't Settled pushes with 1 unit. The Stage and Barriers both absorb push, and absorbed push squashes whoever is pressed against them (ADR-0002, ADR-0003). So a Barrier inside the Crowd is just another surface to be crushed against. Density maps show the Crushes moving to the backs of Barrier lines.
2. **Gaps funnel push.** People heading for a gap push towards it, and streams meeting from both sides count as head-on (`push.ts`: `headOn` is true whenever the other Attendee's heading has any component towards you). The gap column carries the push of the whole region behind it. Pens near the Stage (Barrier rows at rows 4–8 with gaps) were consistently the **worst** layouts: worse than an empty Floor.
3. **The Crowd always packs to about 4 Attendees per cell** (`maxCompression` 0.3, weak `crowdAversion`), in a band about 5–7 rows deep in front of the Stage, whatever the layout. With 4 per cell, Density crosses 1.6 at an average compression of only 0.4.
4. **The amount of pushing doesn't depend on the layout.** It is roughly the arrival rate × (walk time + patience). At the arrival peak (500 over 60s gives a peak of about 16.7/s) about 200–270 Attendees are still walking, and therefore pushing, at t=20–30s. Patience only drains while blocked and never resets.
5. **The pockets beside the Stage are the worst spots.** The Floor cells at columns 0–3 and 20–23, rows 0–3, are next to the Stage's sides, so they count as "near the Stage". Attendees push sideways into the Stage's side there and give the longest Crushes. **Two Barriers at row 2 centred on columns 2 and 21** (cells 1–3 and 20–22) were the only reliably helpful placement. At stiffness 15 they cut the worst Severity from about 11–15s to 3–6s.
6. **Results are very seed-sensitive.** Nearby small Crushes merge and the worst Severity carries on (`trackCrushes`). So "maximum Severity" acts like "how long any front cell stays over the threshold". The same layout can range from 5s to 30s across seeds, which makes "every seed" criteria fragile.

## Baseline (club Venue as committed, step 1/60, seeds 1–5)

All layouts ended in a Shutdown at about 26–30s. With `maxSeverity` set to infinity, the worst Crush lasted about 38–52s for the empty layout, 3-Barrier layouts and 7-Barrier layouts alike. Peak Density was about 3.7–4.7 everywhere.

## Experiments and results

"max" means the worst Crush's Severity in seconds, with `maxSeverity` set very high so the whole Set plays out. Stiffness is `crowdStiffness`; the threshold is `densityThreshold`, 1.6 unless stated.

| Change tried | Result |
|---|---|
| `crowdStiffness` 15 | Empty 11–15. Most Crushes were in the pockets. Barrier layouts were no better than empty. |
| `crowdStiffness` 30 | Almost no Crushes for any layout (empty 0–0.9). |
| `crowdStiffness` 9 / 11 | Empty 19–40. 3-Barrier and 7-Barrier layouts overlapped completely (about 3–34). |
| Patience 4–12s, stiffness 11–15 | Everything got milder. No separation between 3 and 7. |
| Patience 2–6s, stiffness 3; patience 3–8s, stiffness 5 | Empty 17–35. 7-Barrier layouts were no better and often worse. |
| `crowdAversion` least 1.5, most 0.3 (stiffness 8) | The empty layout beat most Barrier layouts. |
| `maxCompression` 0.15, threshold 1.2 (stiffness 8) | All layouts 26–46. No separation. |
| Stiffness 20, threshold 1.2 / 0.9 | Pockets sealed: 4–10. Pen grids 13–40: **worse** than just sealing the pockets. |
| Random search: 277 random 7-Barrier layouts (stiffness 9, Shutdown at 7s, seeds 1–5) | 0 passed. 276 failed on seed 1. |
| Hill-climb: 8 parallel climbs × 25 min (stiffness 20, threshold 0.9, seeds 1–2) | Best ≈ 9.6s, the same as the 2 pocket Barriers alone (9–10s). Climbs that didn't start with the pockets sealed stayed at the 20s cap. |

### Throwaway mechanic prototypes (all reverted)

| Prototype | Result |
|---|---|
| Push into a Barrier is lost, like a side wall (only the Stage squashes) | Lines further back improved (10–22 against empty 27–40 at stiffness 8), but 3 Barriers (11–15) were as good as 7. Pens near the Stage still about 45–55, because gaps funnel push. |
| Strict head-on (only for headings more than ~135° apart) | Everything got **worse**, because more push gets through to the Stage. |
| Front-and-centre preference: Spot cost + w × distance from the Stage's centre column (w 0.3, 0.7) | Every layout became one continuous ~45–55s Crush. |
| Attendees blocked while touching a Barrier Settle at once ("the rail") | No consistent gain. Some seeds got worse with the pockets sealed. |
| Hard packing limit on Spots, scaled by Eagerness | Doesn't give Barriers a role; see the follow-up section at the end. |

## Layout vocabulary used

Club Venue: Floor 24 × 30, Stage at columns 4–19 and rows 0–2, Entrance at columns 5–18 on row 29. Barriers are given by their centre cell `{column, row}` and are 3 wide.

- **pockB**, sealing the pockets: `{2,2}`, `{21,2}`
- **T3**: pockB + `{12,15}`. **T1**: pockB + `{12,5}`. **T2**: pockB + `{12,8}`
- **F3**, a pen near the Stage: pockB + `{6,4} {12,4} {18,4} {9,7} {15,7}`
- **B15**, a line further back: pockB + `{4,15} {9,15} {14,15} {19,15} {12,10}`
- **G7**, a staggered grid: `{5,5} {11,5} {17,5} {2,8} {8,8} {14,8} {20,8}`. Its gaps at row 8 feed straight into the backs of the row-5 Barriers, which crushes people there.

## Practical notes for running experiments

- A full 90s Set with 500 Attendees at a step of 1/60 takes about 8–10s of CPU. Calling `gig.snapshot()` every step makes it several times slower (it rebuilds Density), so sample it every 30 steps.
- Run one vitest process per job in parallel (8 cores ≈ 8× faster). Write results with `appendFileSync`, because vitest swallows `console.log` from passing tests by default.
- Put throwaway harness tests in `src/` (vitest only includes `src/**/*.test.ts`), driven by env vars, and **delete them before committing**. Env-var hacks in `gig.ts` break `tsc`, because the project has no Node types.
- Use `maxSeverity: 1e9` to measure how long the worst Crush runs, instead of just Shutdown or Complete. To see *where* a Crush is, collect each Crush's cells every step: once a Crush dies down, its `cells` in the final snapshot is empty.

The core of the harness (each layout × seed, with the worst Severity and peak Density):

```ts
const venue = { ...clubVenue, ...overrides, maxSeverity: 1e9 };
const gig = createGig(venue, seed);
for (const c of cells) gig.placeBarrier(c);
gig.openDoors();
let peak = 0, steps = 0;
while (gig.snapshot().phase === "Running") {
  gig.step(1 / 60);
  if (++steps % 30 === 0) for (const row of gig.snapshot().density) for (const d of row) peak = Math.max(peak, d);
}
const worst = Math.max(0, ...gig.snapshot().crushes.map((c) => c.severity));
```

## Suggested mechanic directions (given to the user; none chosen yet)

1. **Fixed-capacity sections.** An area closed off by Barriers holds a set number of people. Once it's full, newcomers Settle outside it without pushing. Barriers then control how many reach the front.
2. **Crushes from bottlenecks and surges** (flow converging, fast streams hitting a standing Crowd) rather than standing pressure, so Barriers split and slow streams.
3. **Barriers take the load.** Absorbed push doesn't count towards a Crush, but pinned people lose Enjoyment and add to a slower strain Severity. This only partly worked when prototyped (see above), so it needs idea 1 or 2 alongside it.
4. **A hotspot the player can see** (a centre preference or surges from the Act), made weaker than the prototype above or paired with idea 1.
5. **Simpler, more predictable scoring.** Severity grows with how far over the limit a Crush is; nearby Crushes stop merging into the worst one; a total "Crush budget" for Shutdown. Also decide whether the pockets beside the Stage should be Floor at all.

Recommended: 1 with 5.

## Follow-up: quick test of the recommendation (1 with 5)

Prototyped with throwaway switches (reverted), 3 seeds, club Venue as committed otherwise.

- **Capacity (1)** was approximated as follows. An Attendee won't choose a Spot whose packing (`measurePacking`, which counts neighbours at 0.25) is over `lo + (hi − lo) × eagerness`. If every Spot is over, they Settle where they are and stop pushing. This is a per-cell limit, not a true per-section one.
- **Scoring (5)** was measured in the test script as a Crush budget: the sum over cells and time of (Density − threshold) wherever it is above 0.

Results ("bud" is the budget; "sev" is the worst Crush in seconds):

| Setting | empty | pockB | T1/T3 (3 Barriers) | 7-Barrier layouts (F3, G7p, L6, B15) |
|---|---|---|---|---|
| No limit (baseline) | bud 400–440, sev 44–47 | bud 270–280 | bud 260–480 | bud 216–770 (F3 worst ~760) |
| Limit 4–8 | bud 190–310 | bud 290–480 | bud 250–450 | bud 260–820 |
| Limit 2–5 | bud 43–63, sev 7–9 | bud 45–250 | bud 71–616 | bud 43–566, mostly 190–500 |

Conclusions:

- **The budget measure (5) is worth keeping.** It agrees across seeds far better than the worst-Crush Severity, which swings because of merging. It also ranks layouts sensibly (empty > pockets sealed; pens near the Stage the worst).
- **The capacity approximation (1) does not work.** A loose limit changes little. A tight limit makes the *empty* layout safe and Barriers make things *worse*, because Barriers are still surfaces to be crushed against and gaps still funnel push. A per-cell limit doesn't give Barriers a role. True capacity would have to count people per *section* (an area enclosed by Barriers, with gaps as controlled entries). It probably also needs push into Barriers to stop counting towards a Crush (idea 3), or Barriers will keep being crush sites. That is a bigger design change and hasn't been tested.

## Follow-up: "Settle near a front" rule (the user's idea) — the first change where Barriers clearly help

**Rule prototyped (reverted):** in `settleWhereSatisfied`, a *blocked* Attendee Settles at once if the Stage, a Barrier or the Venue's top wall lies within N cells straight ahead in their own column (rows `row−1` up to `row−N`). Otherwise patience drains as before. A Barrier becomes a second "front" that people behind it are content to Settle against, so Barriers reduce the amount of pushing.

Club Venue as committed otherwise, 3 seeds. "bud" is the Crush budget, "worst" the longest Crush in seconds. The N = 2 run produced no output and wasn't rerun.

N = 4:

| Layout | Barriers | bud | worst | Enjoyment |
|---|---|---|---|---|
| empty | 0 | 146–214 | 30–31 | 31.1k |
| pockB | 2 | 153–419 | 32–43 | 30.6k |
| T1 / T3 | 3 | 121–333 | 31–41 | ~30k |
| row8 (`{6,8} {12,8} {18,8}`) | 3 | 31–41 | 16–24 | 30.8k |
| F3 / G7p (pens near the Stage) | 7 | 5–28 | 5–21 | ~29k |
| L6 (pockB + line at row 6) | 7 | 7–196 | 8–39 | ~29k |
| B15 (pockB + line at row 15) | 7 | 0.1–0.2 | 0 | 26.3k (−15%) |

N = 3: empty bud 133–185; pockB 375–627; T1 536–654; T3 140–397; row8 20–64; F3 68–99; G7p 21–49; L6 21–68; B15 10–259.

Conclusions:

- Barriers now **reduce** pushing. Pens near the Stage went from the worst layouts to among the best, and B15 stopped every Crush.
- There is a real **safety against Enjoyment trade-off**: B15 is perfectly safe but people Settle far back. That's good for Score-based play.
- N = 4 separates layouts more reliably than N = 3. Remember a cell holds about 2 rows of people, and with no Barriers the Crowd only fills rows 3–8.
- Problems: 3 Barriers across row 8 are already fairly safe (this clashes with "3 must fail", so it needs tuning); pocket Barriers are now *worse* than none, because the pockets already count as right at the front; and the worst-Crush Severity still swings between seeds (L6 8–39), so a Crush budget is the better trigger for Shutdown.

## Follow-up: final tuning for #32 (after #29, #30, #31)

With the pockets gone, "Settle near a front" in place and Severity counted as total Density over the threshold, only two values needed to change in the club Venue:

- **`frontReachRows` 4 → 2.** At 4, Attendees a long way behind a Barrier or the Stage Settled too, so even 3 Barriers (or none) took the pressure off: 3 across row 8 totalled 18–89, and the empty layout only 39–84. At 2, the Crowd away from any front keeps pushing, and results became much steadier across seeds.
- **`maxSeverity` 100 → 30.** This is the total Severity of all Crushes.

`crowdStiffness`, `densityThreshold` and patience are unchanged. Reach 3 was also tried. It works with `maxSeverity` about 20, but 3 across row 10 then gets as low as 22, too close to the limit.

Total Severity over the whole Set (`maxSeverity` set very high, step 1/60). Seeds 1–10 unless stated. The layout names in this section are new and don't match the vocabulary above (pockB no longer exists). A line of 6 across a row is `{2,r} {6,r} {10,r} {14,r} {18,r} {22,r}`, which leaves one-column gaps.

| Layout | Barriers | Total Severity, reach 2 | Enjoyment |
|---|---|---|---|
| empty | 0 | 320–401 | 29.3–29.6k |
| 3 across row 5 | 3 | 218–324 | ~30k |
| 3 across row 6 | 3 | 172–235 (seeds 1–10) | ~30.3k |
| 3 across row 8 | 3 | 127–229 | ~30.2k |
| 3 across row 10 | 3 | 89–303 | ~29.7k |
| T (`{12,5} {5,9} {19,9}`) | 3 | 348–573 | ~29.7k |
| mid3 (`{9,6} {15,6} {12,10}`) | 3 | 22–120: can survive | ~30.6k |
| col3 (`{12,4} {12,8} {12,12}`) | 3 | 758–780 (seeds 1–3) | ~28.1k |
| R10×5: 5 across row 10, 2-column gaps | 5 | 47–107 (seeds 1–3) | ~29.7k |
| Line of 6 across row 10 | 6 | 1.8–6.5 (seeds 1–3) | ~28.9k |
| **R10: line of 6 across row 10 + `{12,13}` (recorded)** | 7 | **0.8–4.9** | 26.2–26.9k |
| R8: line of 6 across row 8 + `{12,11}` | 7 | 4.9–18.3 | 28.9–29.8k |
| R15: line of 6 across row 15 + `{12,11}` | 7 | 0.6–8.6 | 23.0–25.4k |
| Pens near the Stage: `{6,4} {12,4} {18,4} {9,7} {15,7} {3,10} {21,10}`; G7 as above; line of 6 across row 6 + `{12,9}`; `{6,5} {12,5} {18,5} {3,9} {9,9} {15,9} {21,9}` | 7 | 63–211 (seeds 1–3) | 29–30.5k |

With `maxSeverity` 30:

- Every layout with 3 Barriers or fewer ends in a Shutdown, except some mid3 seeds. The worst is still about 3× the limit.
- The recorded R10 completes with about 6× headroom, and R8 with less. R8 Scores best of the safe layouts, so it is the skilled player's choice.
- **Safety against Enjoyment:** R15 is about as safe as R10 but Settles the Crowd far back. It earns about 8% less Enjoyment and a lower Score on every seed, so the safest layout isn't the best Score.
- Pens of 7 near the Stage still fail: the Barriers have to sit far enough back to give a real front. A plain line of 6 already gets through, which matches "roughly 7" being the least that works.

The difficulty tests (`src/difficulty.test.ts`) check these targets on the club Venue over seeds 1–4: empty and four 3-Barrier layouts end in a Shutdown, R10 completes, and R15 Scores below R10. The file is slow (about a minute and a half), because each Set is simulated at 1/60.

## Follow-up: contentment at a front and drifting forward (#33, ADR-0006)

A blocked Attendee now Settles against a front only if the Enjoyment rate where they stand is at least their `frontContentment` share of the full rate, and Settled Attendees drift forward into open space. Tuned with a throwaway harness (bundled with `rolldown` and run with plain `node`, 8 in parallel, outside `src/`), step 1/60, `maxSeverity` set very high. "front/behind" counts Attendees in front of the line and more than a row behind it at the end of the Set. R10, R8 and R15 are the layouts of the #32 section; L15 is the line of 6 across row 15 alone; R20 is a line of 6 across row 20 plus `{12,17}`.

Contentment on its own is far too strong unless its `most` is low. The rate is already a quarter of the full rate by row 16 and a fifth from row 17, so with `least` 0.2 or more nobody is content behind a far line, everyone squeezes through the gaps, and R15, L15 and R20 total 330–430, as bad as an empty Floor. The ranges tried, with drift on (seeds 1–2):

| `frontContentment` | R10 | R15 | L15 | R20 |
|---|---|---|---|---|
| 0.2–0.8, 0.3–0.9, 0.1–0.9 | 4–22 | 280–390 | 310–390 | 340–450 |
| 0–1, 0–0.8, 0–0.7, 0–0.6 | 1–15 | 180–360 | 240–370 | 250–400 |
| 0–0.5 | 2–4 | 110–160 | 190–240 | 140–205 |
| 0–0.4 | 1–4 | 28–97 | 84–137 | 8–52 |
| **0–0.35 (chosen)** | 2–4 | 10–15 | 34–45 | 5–8 |
| 0–0.3 | 1–4 | 2–12 | 5–47 | 1–2 |

Drifting alone (`roomBelow` 2) moved R20 from 323/175 front/behind to about 350/150 and added about 3k Enjoyment; `roomBelow` 2.5 or 3 moves people a little more, and an `interval` of 0.5 instead of 1 changed little.

**Chosen:** `frontContentment` { least 0, most 0.35 }, `drift` { interval 1, speedFraction 0.5, roomBelow 2.5 }. Seeds 1–4:

| Layout | Total Severity | Enjoyment | front/behind |
|---|---|---|---|
| empty | 321–440 | 29.2–29.7k | |
| 3 across row 8 / 5 / 10, T | 187–549 | 29.4–30.4k | |
| R10 (recorded) | 1.0–3.9 | 26.8–27.6k | 314–342 / 154–182 |
| R8 | 3.3–15.1 | 29.6–29.7k | |
| R15 | 9.9–26.8 | 26.4–27.2k | 410–426 / 74–90 |

Before #33, R10 was 1.5–4.9 at 26.2–26.7k Enjoyment and R15 1.1–2.2 at 23.1–24.7k, with 360–382 / 118–140 front/behind. R20 is now 411–419 / 81–89 against 298–323 / 175–200 before.

Conclusions:

- The recorded R10 layout still completes, with more Enjoyment than before, because the Crowd behind it drifts forward.
- R15 still completes on seeds 1–4 but with much less headroom (up to 27 of 30), and Scores below R10 on every seed because of its Severity penalty: on seed 3 its Enjoyment is slightly higher than R10's. Holding the Crowd far back is no longer the safe choice.
- A Settled Attendee straight behind the middle of a Barrier can't drift (both diagonals are Barrier), and drift picks at random between equally good cells, so some drift into those dead ends.
- Two or three Barriers in the Front Zone (for example at row 6) behave as before: everyone is content there, and the Gig ends in a Shutdown at about 33–44s, as it did before #33.

## Follow-up: Security (2026-12-24)

Security was added with a Budget ($1,000; Barrier $100, Small Barrier $40, Security $300). Measured on the club Venue as of the prototype commit `bcba632` (cell capacity, Barriers that hold only when full, Group lean all on), step 1/60, `maxSeverity` set very high, seeds 1–3. Security calm a radius of 3 cells: calmed Attendees push at `pushShare` 0.33 of their strength and Settle at once when blocked (`settleBlocked`). Security sit at row 5: S1 `{12,5}`; S2 `{7,5} {16,5}`; S3 `{5,5} {12,5} {19,5}`. B3 is 3 Barriers across row 8; B4 is `{3,9} {9,9} {15,9} {21,9}`; R10 and L6 are as in the #32 section.

| Layout | Cost | Total Severity | Enjoyment |
|---|---|---|---|
| empty | $0 | 104–169 | 30.2–30.5k |
| S1 | $300 | 78–154 | 30.3–30.6k |
| S2 | $600 | 21–65 | 30.6–31.0k |
| S3 | $900 | 0–10 | 30.9–31.0k |
| B3 | $300 | 48–107 | 30.0–30.2k |
| B3 + S2 | $900 | 1.8–4.2 | 29.8–29.9k |
| B4 + S2 | $1,000 | 22–41 | 30.2–30.6k |
| R10 (7 Barriers) | $700 | 0 | 28.3–29.7k |
| R10 + S1 | $1,000 | 0–0.3 | 27.5–30.1k |
| L6 + S1 (6 Barriers) | $900 | 0–0.3 | 28.6–29.6k |

Note that on this commit the empty layout totals about 100–170, well under the 320–440 of the #32 and #33 sections, and three of the difficulty tests (3 across row 5 on seeds 1 and 3, and R15 scoring below R10 on seed 1) already fail before any Security work.

Conclusions:

- One Security alone is a weak buy; three across the front survive, and keep the Crowd at the front, so they earn the most Enjoyment of any safe layout but with more spread across seeds (up to a third of the limit). Barriers far back are cheaper and steadier but hold people back. That is the intended trade-off.
- Security work only through push and Settling, so they never become a surface to be crushed against, the problem that made Barriers in the Crowd harmful (see "Why Barriers don't help").

## Follow-up: Security sent in during the Set (2026-12-25, ADR-0007)

Security can no longer be placed while planning. They are bought during the Set and reach their cell after an arrival delay. This was tuned with a throwaway harness that plays as a reactive player. Every 0.25s of the Set it finds the densest cell not already inside a ring. Once that cell has been at or over a "spotting" level for a reaction time, it deploys Security there or on a free neighbouring cell, while the money lasts. "Spot 0.8" means the player acts once Density reaches 80% of the threshold (watching the heat build); "spot 1" means only once it is over the threshold. Step 1/60, `maxSeverity` set very high, seeds 1–4, Budget $1,000. Figures are total Severity; the club Venue Shuts Down at 30. Crushes start at about 30–45s and, unchecked, reach a Shutdown within 5–10s, so reaction speed matters.

Layouts: B3r8 and B3r5 are 3 Barriers across rows 8 and 5; L6r10 is the line of 6 across row 10; R10 as in the #32 section; B4r9 is `{3,9} {9,9} {15,9} {21,9}`.

| Price, ring, arrival, spot, reaction | empty (3–5 Security) | B3r8 | B3r5 | L6r10 |
|---|---|---|---|---|
| No Security (Barriers only) | 104–207 | 48–197 | 9–84 | 1.4–106 |
| $300, 3, 0s, spot 1, 1s (old values) | 30–239 | 41–136 | 8.5–85 | 1.4–88 |
| $300, 3, 0s, spot 0.8, 1s | 28–163 | 24–137 | 4.5–85 | 1–88 |
| $200, 3, 0s, spot 0.8, 1s | 19–74 (3 of 4 survive) | 12–47 | 2.9–26 | 1–73 |
| $200, 3, 2s, spot 0.8, 1s | 24–87 | 31–60 | 4.4–12 | 1–76 |
| $250, 3, 2s, spot 0.8, 1s | 33–110 | 29–139 | 4.4–12 | 1–88 |
| **$300, 3.5, 2s, spot 0.8, 1s (chosen)** | 34–141 (none survive) | 26–54 (2 of 4) | 3–37 (3 of 4) | 1–28 (all 4) |
| $300, 3.5, 2s, spot 0.8, 2s | 50–148 | 32–56 (none) | 8.8–21 | 1.4–88 |
| $300, 3.5, 2s, spot 1, 2s | 46–142 | 36–70 (none) | 8.8–27 | 1.4–88 |

R10 needs no Security (0–0.4 either way). B4r9 stays bad (100–364 even with Security).

Conclusions:

- Security bought at the threshold with the old values come too late: they rarely save a Set.
- At $200 Security make Barriers pointless. A well-played empty Floor gets through most Sets with 5 of them and earns the most Enjoyment (about 31k).
- The chosen values never save an empty Floor: Security alone only delay the Shutdown. Combined with Barriers they turn near-misses into Completes. L6r10 ($600) plus one Security survives every seed where the Barriers alone fail seed 3. Holding back money for Security is now the alternative to a full 7-Barrier layout, and it keeps more of the Crowd at the front.
- Reacting 2s instead of 1s loses most of the gain, so the Set rewards watching the heat.
- The three difficulty tests that already failed before this change (see the Security section above) still fail; the difficulty tests place only Barriers, so this change doesn't affect them.

After this tuning the club Venue's Budget was raised from $1,000 to $1,200. The figures above were all measured at $1,000 and haven't been re-run. At $1,200 an empty Floor can buy 4 Security instead of 3, and 6 Barriers can have 2 Security instead of 1.
