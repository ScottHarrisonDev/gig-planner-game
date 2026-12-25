# Security are sent in during the Set, not placed in the Planning Phase

Security used to be stationed during the Planning Phase like a Barrier, and they did nothing a Barrier couldn't plan for. Now the player buys them **while the Set is running**, from whatever of the Budget wasn't spent on Barriers, by tapping the Floor where they see a Crush forming. Each takes `security.arrivalDelay` seconds to reach their cell (2 in the club Venue), shown by a blinking ring. Then they calm the Crowd within `security.radius` for the rest of the Set. They can't be moved or refunded during the Set. A Retry keeps the Barriers, sends the Security home and refunds them. A Reset clears everything.

This gives the Set something for the player to do. The Planning Phase becomes a choice between spending on Barriers now and keeping money back to react later. The Set rewards watching the heat and acting quickly.

## Considered Options

- **Both: station Security while planning and send in more during the Set.** Rejected: three Security across the front, planned in advance, were already a safe layout with the most Enjoyment (see the research notes). They would have stayed the dominant plan, leaving nothing to react to.
- **Instant arrival.** Rejected: it lets a quick player put out every Crush, and there's no cost to waiting until a Crush is certain. A short delay means spotting the Crush *forming* matters.
- **Cheaper Security ($200) with the old ring.** Rejected: a well-played empty Floor got through most Sets on 5 Security, with more Enjoyment than any Barrier layout, so Barriers had no reason to exist.

## Consequences

- `deploySecurity` and `canDeploySecurity` refuse with `not-running` outside the Set. Security can't stand on a Barrier, other Security or the Entrance.
- Security calm nobody until they arrive. `calmedCell` is worked out again whenever another one reaches their cell.
- The club Venue's ring grew from 3 to 3.5 cells and the price stayed at $300. Figures are in `docs/research/2026-12-crush-tuning-findings.md`.
- The club Venue's Budget is now $1,200, up from the $1,000 it was tuned with.
