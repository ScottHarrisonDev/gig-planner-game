# Barriers as a front: blocked Attendees Settle against them

A blocked Attendee now Settles at once, without waiting for their patience to run out, if a front lies within the Venue's `frontReachRows` cells straight ahead of them, up their own column towards the Stage. A front is the Stage, a Barrier, or anywhere else that isn't Floor (the top wall, or the area beside the Stage). An Attendee who is still walking freely doesn't Settle just because a front is near, and reaching their Spot still Settles them as before. The club Venue starts at `frontReachRows` 4.

Until now a Barrier was only an obstacle. Push into it is absorbed (ADR-0002, ADR-0003), so a Barrier inside the Crowd was just one more surface to be crushed against, and gaps between Barriers funnelled push. In the Crush tuning experiments no layout of 7 Barriers reliably beat 3, and pens near the Stage were worse than an empty Floor (`docs/research/2026-12-crush-tuning-findings.md`, "Why Barriers don't help"). The amount of pushing didn't depend on the layout at all, because Attendees only stopped pushing at their Spot or when their patience ran out.

Making a Barrier a place people are content to stand against, as they are at the Stage, gives the player a way to reduce pushing. In the prototype of this rule (the findings document's last section) Barriers clearly helped for the first time: pens near the Stage went from the worst layouts to among the best, and a line of Barriers further back stopped every Crush, at a cost in Enjoyment because people Settled further from the Stage. That gives the player a real trade-off between safety and Enjoyment.

## Considered Options

- **Attendees blocked while touching a Barrier Settle at once ("the rail").** Prototyped; no consistent gain, and some seeds got worse. Reaching a few rows ahead covers the people packed behind the front rank too, since a cell holds about two rows of people.
- **Push into a Barrier is lost, as into a side wall.** Prototyped; lines further back improved, but 3 Barriers were as good as 7, and gaps still funnelled push into pens.
- **Fixed-capacity sections behind Barriers.** A per-cell approximation didn't give Barriers a role; true per-section capacity is a bigger change and is untested.

## Consequences

- Push itself is unchanged: Settled Attendees don't push but still pass push on (ADR-0002, ADR-0003).
- People in the few rows behind a Barrier, or right at the Stage, stop pushing; people further back keep pushing towards the Stage until their patience runs out.
- The Stage counts as a front too, so the Crowd at the Stage stops pushing sooner than before, and the club Venue needs re-tuning (#32).
- The area beside the Stage counts as a front for Settling even though push into it is lost (ADR-0004): someone boxed in under it is right at the front and content.
- In the prototype, with reach 4, 3 Barriers across row 8 were already fairly safe, which clashes with the aim that 3 Barriers fail. Tuning `frontReachRows` is left to #32.

## Update (#32)

Tuning the club Venue settled on `frontReachRows` 2, with `maxSeverity` 30 for the total Severity. With a reach of 2, an empty layout and the tested 3-Barrier layouts (including 3 across row 8) end in a Shutdown, while a line of 7 Barriers across row 10 gets through the Set. Figures are in `docs/research/2026-12-crush-tuning-findings.md`.

## Update (#33)

Refined by ADR-0006: a blocked Attendee now Settles against a front only if the Enjoyment rate where they stand is good enough for their Eagerness, so a Barrier far behind the Front Zone holds fewer people, and Settled Attendees drift forward into open space over the Set.
