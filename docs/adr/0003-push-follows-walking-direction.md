# Push follows the way an Attendee is walking, not straight at the Stage

This replaces one part of ADR-0002. Compression still comes from push passed through the Crowd. But an Attendee who has not Settled now pushes the way they are walking, towards their Spot, instead of always straight towards the Stage. Push passes on to whatever they touch in that direction. As before, only the Stage and Barriers absorb it.

Attendees now head for a Spot chosen by Eagerness, Edge Preference and how open the space is, so many walk sideways or on a slant. If push still pointed straight at the Stage, someone edging along a Barrier towards a wall would show up as pressing on the people in front of them. Pressure would then build where nobody is actually shoving. Pushing along the walking direction keeps what the player sees, people pressing where they are trying to go, in line with where Crushes build up.

## Considered Options

- **Push towards the Stage (ADR-0002 as written)**: the model stays the same, but it no longer matches how Attendees move once they head for Spots.

## Consequences

- A sideways shove against a Barrier now counts as pressure, so a Barrier placed along the flow can collect push as well as one placed across it.
- Push pressed into a side wall still isn't counted. Edge-preferring Attendees pressing towards a wall don't build up Density against it.
