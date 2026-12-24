# Contentment at a front depends on the view; Settled Attendees drift forward

This refines ADR-0005. Two changes to how Attendees Settle:

1. **A blocked Attendee only Settles at once against a front if they are content with the view from where they stand.** A front is still the Stage, a Barrier, the top wall or the area beside the Stage within `frontReachRows` straight ahead. The view is measured by the Enjoyment rate where they stand (the rate used for scoring, leaving any Crush aside), as a share of the full rate. Each Attendee needs their own share, set by their Eagerness through the Venue's `eagerness.frontContentment` range. Anywhere in the Front Zone earns the full rate, so a front there holds everyone, as before. Behind it a Barrier holds fewer people the further back it is: the less eager still stop there, while keen fans keep pushing on round it. An Attendee who isn't content loses patience as before, and still Settles wherever they are when it runs out.
2. **Settled Attendees drift forward.** Every `drift.interval` seconds, at their own point in the interval, a Settled Attendee looks at the open Floor cells one row nearer the Stage: straight ahead and the two diagonals. A cell is open if its packing (as measured for Spot choice, leaving the Attendee themselves out) is under `drift.roomBelow`. If one is, they shuffle into the most appealing by Spot cost at `drift.speedFraction` of their walking speed, without touching anyone, and it becomes their Spot. They stay Settled throughout. A drift that stops making way is dropped until the next look, at no cost in patience.

Under ADR-0005 a Barrier at row 20 held people as firmly as the Stage did, and Settling was for good. By the end of a Set, a line of Barriers far back left a big clump standing just behind it while the rows between it and the Front Zone stayed half empty. It didn't look like a real venue, and it made "hold everyone far back" a strong, safe strategy.

Tying contentment to the Enjoyment curve means a Barrier's hold falls off with distance from the Stage without a separate distance rule, and it follows a rule the player already sees in their Score. Drifting lets the Crowd held back early in the Set seep forward later, round Barrier ends and through gaps, so the empty rows fill in and a layout that lets the Crowd forward scores better.

## Considered Options

- **A separate distance limit on which Barriers count as a front.** Rejected: one more number for the player to learn, and it would treat every Attendee alike.
- **Topping patience back up after the arrival rush, or un-Settling.** Rejected for now: an Attendee who starts pushing again can start a Crush late in the Set. Drifting never pushes. Revisit topping up patience if Attendees are still left stuck.

## Consequences

- Drifting Attendees are Settled, so they don't push (ADR-0002, ADR-0003). They still pass on push from others, and the normal movement rules keep them off Barriers, the Stage and the area beside it. A Crowd that has drifted forward is packed tighter, though, so it passes on more push from late arrivals.
- An Attendee with an Edge Preference only drifts into cells they could choose as a Spot: within their wall band, in the Front Zone.
- A Settled Attendee straight behind the middle of a Barrier can't drift round it: both cells diagonally ahead of them are Barrier.
- With no `frontContentment` (or a range of 0) and no `drift` (or an interval of 0), the rules are those of ADR-0005, so small test Venues behave as before unless a test opts in.
- The club Venue is re-tuned: see the update below and `docs/research/2026-12-crush-tuning-findings.md`.

## Update (#33 tuning)

The club Venue uses `frontContentment` { least 0, most 0.35 } and `drift` { interval 1, speedFraction 0.5, roomBelow 2.5 }. `frontReachRows` (2) and `maxSeverity` (30) are unchanged. Behind a line at row 10 nearly everyone is still content, while behind a line at row 15 or 20 the most eager push on round it. Figures are in `docs/research/2026-12-crush-tuning-findings.md`.
