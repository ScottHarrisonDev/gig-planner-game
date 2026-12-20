# Push follows the way an Attendee is walking, not straight at the Stage

This replaces one part of ADR-0002. Compression still comes from push passed through the Crowd. But an Attendee who has not Settled now pushes the way they are walking, towards their Spot, instead of always straight towards the Stage. Push passes on to whatever they touch in that direction. As before, only the Stage and Barriers absorb it.

Attendees now head for a Spot chosen by Eagerness, Edge Preference and how open the space is, so many walk sideways or on a slant. If push still pointed straight at the Stage, someone edging along a Barrier towards a wall would show up as pressing on the people in front of them. Pressure would then build where nobody is actually shoving. Pushing along the walking direction keeps what the player sees, people pressing where they are trying to go, in line with where Crushes build up.

## Considered Options

- **Push towards the Stage (ADR-0002 as written)**: the model stays the same, but it no longer matches how Attendees move once they head for Spots.

## Consequences

- A sideways shove against a Barrier now counts as pressure, so a Barrier placed along the flow can collect push as well as one placed across it.
- Push pressed into a side wall still isn't counted. Edge-preferring Attendees pressing towards a wall don't build up Density against it.
- A Settled Attendee, who has no way of their own to push, passes push on the way it reached them. Push that reaches them sideways goes on sideways, not towards the Stage.
- Only push that ends up absorbed squashes anyone, all along the chain it passed through. Push that runs into a side wall or out into open space squashes nobody, so neither a line of Attendees pressing towards a wall nor a Crowd walking along together builds up Density.
- When two Attendees walk into each other, their pushes stop each other just as the Stage or a Barrier would. Each squashes the other and goes no further. Without this, Attendees closing in on the same Spot from both sides would build up no pressure at all.
