# The area beside the Stage is not Floor, and push into it is lost as into a wall

The Floor now starts at the row in front of the Stage. The cells level with the Stage on either side (in the club Venue, columns 0–3 and 20–23 of rows 0–2) are off-limits, like the Stage. Attendees can't walk into them, choose them as a Spot or be pushed into them. Barriers can't go on them, and they can't be part of a Crush. Push that an Attendee presses into this area is **lost, as into a side wall**: it does not squash anyone. Push into the Stage itself is still absorbed and squashes whoever is pressed against it (ADR-0002, ADR-0003).

We took these pockets away because they gave the longest Crushes (`docs/research/2026-12-crush-tuning-findings.md`, finding 5). They were Floor beside the Stage's sides, so they counted as near the Stage, and Attendees in them pushed sideways into the Stage and got squashed there. Sealing them with two Barriers was the only placement that reliably helped, which isn't a decision worth leaving to the player.

## Considered Options

- **Push into the area beside the Stage is absorbed, like push into the Stage.** We rejected this. The area is outside the Floor, as the space beyond the Venue's walls is, and push into the Venue's walls is already lost. If it absorbed push, the corners in front of it would become a new place to be crushed against, away from the Stage, much like the pockets they replace.

## Consequences

- Attendees in the row in front of the area beside the Stage, pressing up into it, build up no Density from that push. Only the Stage and Barriers make a front for push to be absorbed against.
- In the Gig, the Stage and the area beside it are one solid region for movement, but only the Stage is handed to the push as something that absorbs it.
- Edge Preference Attendees' best Spot is now beside a side wall in the row in front of the Stage.
