# Compression comes from the push through the Crowd, not from overlap

An Attendee's compression, and so Density, is worked out from how hard the Crowd behind is pushing on them, not from how far their soft circle overlaps their neighbours'. Every Attendee who has not Settled pushes towards the Stage. Working from the back of the Crowd to the front, each Attendee passes on all the push they carry to whatever they touch ahead of them. Other Attendees carry it on; the Stage and Barriers absorb it. Compression rises towards 1 with the push received, at a rate set by the Venue's `crowdStiffness`.

The soft-circle movement from ADR-0001 stays: Attendees still never pass through each other and may overlap up to `maxCompression`. That overlap is now only how bodies move, and the renderer draws an Attendee squashed by their compression rather than by their overlap.

We moved away from overlap because, in a position-based crowd, every packed pair sits at about the same overlap however deep the Crowd is. So the front of a deep, pushing Crowd couldn't read as more crushed than its back, and a Barrier couldn't be seen to break the chain of pressure. Measuring the push directly gives both, and a full Floor of Settled Attendees with nobody pushing reads as no Density at all, which is ADR-0001's reason for wanting compression in the first place.

## Consequences

- Push pressed into the Venue's side walls, or into empty space, is not counted. Only the Stage and Barriers absorb it.
- What the player sees squashed on screen follows the push, not the bodies' actual overlap.
