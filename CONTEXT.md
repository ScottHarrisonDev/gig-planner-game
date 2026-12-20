# Gig Planner

A top-down strategy game where the player plans a venue's layout so a gig's crowd stays safe while still enjoying the show.

## Language

### Places and sessions

**Gig**:
One play session (level): a single Act performing a set at a Venue, preceded by a Planning Phase.
_Avoid_: Level, show, concert

**Act**:
The band or artist performing at a Gig.
_Avoid_: Band, artist, musician

**Venue**:
The whole map of a Gig, made up of the Stage, the Floor and the Entrance.
_Avoid_: Map, arena

**Stage**:
The area at the top of the Venue where the Act performs; Attendees may not enter it.

**Floor**:
The part of the Venue where Attendees can walk and stand.
_Avoid_: Venue floor, pit

**Entrance**:
The stretch along the bottom of the Venue, nearly as wide as the Stage, where Attendees arrive, each at a random point along it.
_Avoid_: Door, spawn

### People

**Attendee**:
One person who has come to watch the Gig.
_Avoid_: Person, punter, audience member, agent

**Crowd**:
All the Attendees on the Floor, taken together.
_Avoid_: Audience, people

**Settled**:
The state of an Attendee who has stopped trying to advance towards the Stage and is watching the Set. An Attendee Settles when they reach their Spot, or when they have been blocked for longer than their Eagerness will put up with.
_Avoid_: Stopped, arrived, idle

**Eagerness**:
How keen one Attendee is to get close to the Stage. It varies from Attendee to Attendee: the more eager walk faster, put up with being blocked for longer, want to end up nearer the Stage and mind a packed area less. Later it will also vary by Act and be reduced by Security.
_Avoid_: Aggression

**Edge Preference**:
A trait some Attendees have of wanting to watch from beside a side wall of the Venue rather than out in the open Floor. It is independent of Eagerness.

**Spot**:
The place on the Floor an Attendee is currently heading for: the most appealing open space they can reach, given how near the Stage it is, how packed it is, their Eagerness and their Edge Preference. They choose it again when it stops being a good choice.
_Avoid_: Target, destination

**Dancing**:
The movement a Settled Attendee makes while watching the Set.
_Avoid_: Jiggle

### Safety and scoring

**Capacity**:
The total number of Attendees who will arrive during a Gig.

**Set**:
The fixed length of time the Act performs. It starts when the Entrance opens, and reaching its end without a Shutdown completes the Gig.

**Compression**:
How hard one Attendee is being squashed by the push of the Crowd, from none rising towards fully squashed. Each Attendee who has not Settled pushes the way they are walking, and the push passes on through everyone they touch that way. Only push that the Stage or a Barrier absorbs, or that meets push coming the other way, squashes anyone: push pressed into a side wall or open space does not.
_Avoid_: Squish, overlap

**Density**:
How tightly packed Attendees are in a given area of the Floor, measured by how much they are being squashed together by pressure from behind.

**Crush**:
An ongoing situation in which a connected area of the Floor has Density above the safe threshold. In the MVP a Crush never resolves: if its area drops back under the threshold it is still remembered with its Severity, and carries on if that area goes over again.
_Avoid_: Collision (Attendees not overlapping one another is a movement rule, not a Crush)

**Severity**:
How bad a particular Crush has become. It grows for as long as the Crush continues.

**Shutdown**:
The Gig being closed early because a Crush reached maximum Severity; this is how a Gig is lost.
_Avoid_: Game over, failure

**Enjoyment**:
What each Attendee builds up for every moment of the Set: the most while they are as near the Stage as their Eagerness wants, less the further behind that they are, and less while they are caught in a Crush.

**Score**:
The result of a completed Gig: the Crowd's total Enjoyment minus a penalty for the final Severity of each Crush.

### Player actions

**Planning Phase**:
The part of a Gig before the Entrance opens, when the player places Barriers.

**Barrier**:
A fixed obstacle, three grid cells wide and one deep, that the player places on the Floor to steer Attendees. Each Gig allows only a limited number, and no layout may cut the Entrance off from the front of the Floor.
_Avoid_: Fence, wall

**Retry**:
Going back from the end of a Gig (Shutdown or Complete) to the Planning Phase with the same Barriers, to play the Set again.

**Reset**:
Going back from the end of a Gig to the Planning Phase with every Barrier cleared and the full allowance restored.
