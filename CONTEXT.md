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
The whole map of a Gig, made up of the Stage, the Floor and the Entrance. The area beside the Stage, level with it, is part of neither the Stage nor the Floor: nobody may go there.
_Avoid_: Map, arena

**Stage**:
The area at the top of the Venue where the Act performs; Attendees may not enter it. The nearest anyone gets to it is the row of Floor in front of it.

**Floor**:
The part of the Venue where Attendees can walk and stand: everything from the row in front of the Stage back to the Entrance. The area beside the Stage is not Floor: Attendees cannot walk, stand or be pushed into it, no Barrier may go on it, and push pressed into it is lost, as into a side wall.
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
The state of an Attendee who has stopped trying to advance towards the Stage and is watching the Set. An Attendee Settles when they reach their Spot, when they are blocked with a front just ahead of them (the Stage, a Barrier, the top wall or the area beside the Stage, within a few rows straight ahead up their column towards the Stage) and are content with the view from where they stand, or when they have been blocked for longer than their Eagerness will put up with. How good a view will content them depends on their Eagerness, measured by the Enjoyment they would earn there: anywhere in the Front Zone contents everyone, while behind it only the less eager are content, and fewer the further back it is. An Attendee held up by someone in front who is not moving (Settled, or stuck themselves) steps round them if there is open space beside or diagonally ahead; only being boxed in with no way round counts as blocked. A Settled Attendee never pushes, but may still Drift Forward.
_Avoid_: Stopped, arrived, idle

**Drifting Forward**:
A Settled Attendee shuffling slowly into open space one row nearer the Stage, straight ahead or diagonally, every so often over the Set. They stay Settled and never push or squash anyone, and never go through a Barrier or into the Stage or the area beside it; an Attendee with an Edge Preference only drifts within their wall band in the Front Zone. Over the Set it lets a Crowd held back by Barriers seep forward round their ends and through the gaps. It is a change of place, unlike Dancing.
_Avoid_: Creeping, un-Settling

**Eagerness**:
How keen one Attendee is to get close to the Stage. It varies from Attendee to Attendee: the more eager walk faster, put up with being blocked for longer and mind a packed area less. It does not set where they want to end up: every Attendee without an Edge Preference wants to be as near the Stage as possible. Later it will also vary by Act.
_Avoid_: Aggression

**Edge Preference**:
A trait a small share of Attendees have (about 1 in 20) of wanting to watch from beside a side wall of the Venue, within the Front Zone, rather than pressing in at the front. They want the spot by a wall nearest the Stage and slide back along the wall as it fills, but never behind the Front Zone. It is independent of Eagerness.

**Front Zone**:
The part of the Floor nearest the Stage: the front 30% of the Venue's rows, counted from the top of the Venue, so its first row of Floor is the row in front of the Stage. It is where every Attendee wants to be.

**Spot**:
The place on the Floor an Attendee is currently heading for: the most appealing open space they can reach, given how near the Stage it is, how packed it is, how much their Eagerness minds a packed area, and their Edge Preference. They choose it again when it stops being a good choice.
_Avoid_: Target, destination

**Dancing**:
The movement a Settled Attendee makes on the spot while watching the Set. It never takes them anywhere: see Drifting Forward.
_Avoid_: Jiggle

### Safety and scoring

**Capacity**:
The total number of Attendees who will arrive during a Gig. They arrive in a rush when the Entrance opens, thinning out until the last is in, well before the end of the Set.

**Set**:
The fixed length of time the Act performs. It starts when the Entrance opens, and reaching its end without a Shutdown completes the Gig.

**Compression**:
How hard one Attendee is being squashed by the push of the Crowd, from none rising towards fully squashed. Each Attendee who has not Settled pushes the way they are walking, and the push passes on through everyone they touch that way. Only push that the Stage or a Barrier absorbs, or that meets push coming the other way, squashes anyone: push pressed into a side wall, the area beside the Stage or open space does not.
_Avoid_: Squish, overlap

**Density**:
How tightly packed Attendees are in a given area of the Floor, measured by how much they are being squashed together by pressure from behind.

**Crush**:
An ongoing situation in which a connected area of the Floor has Density above the safe threshold. In the MVP a Crush never resolves: if its area drops back under the threshold it is still remembered with its Severity, and carries on if that area goes over again. When two Crushes run together they merge into one, which carries all their Severity. A piece that splits off a Crush is a new Crush and starts with no Severity of its own; the Crush it split from keeps what it had.
_Avoid_: Collision (Attendees not overlapping one another is a movement rule, not a Crush)

**Severity**:
How bad a particular Crush has become: for every second it goes on, it grows by how far each of its cells is over the Density threshold, added up. It is an amount over the threshold, not a length of time: a Crush only just over the threshold grows slowly, one far over it grows fast. It never goes down.

**Shutdown**:
The Gig being closed early because the total Severity of all its Crushes, those still going on and those that have died down, reached the Venue's maximum; this is how a Gig is lost. Several smaller Crushes can cause a Shutdown together, even when none of them would alone.
_Avoid_: Game over, failure

**Enjoyment**:
What each Attendee builds up for every moment of the Set: the most while they are in the Front Zone (for an Attendee with an Edge Preference, beside a side wall within it), less the further behind it they are, and less while they are caught in a Crush.

**Score**:
The result of a completed Gig: the Crowd's total Enjoyment minus a penalty for the final Severity of each Crush.

### Player actions

**Planning Phase**:
The part of a Gig before the Entrance opens, when the player places Barriers. Security can't be placed yet: whatever of the Budget isn't spent on Barriers is kept for Security during the Set.

**Budget**:
The money the player has for a Gig ($1,200 in the club Venue), spent on Barriers during the Planning Phase and on Security during the Set. Everything costs its price (a Barrier $100, a Small Barrier $40, Security $300), and nothing may be bought that the money left won't cover. Removing a Barrier during the Planning Phase refunds it; Security, once sent in, are not refunded until a Retry or Reset.
_Avoid_: Allowance, money, cash

**Barrier**:
A fixed obstacle, three grid cells wide and one deep, that the player places on the Floor to steer Attendees. Each costs part of the Budget, and no layout may cut the Entrance off from the front of the Floor.
_Avoid_: Fence, wall

**Small Barrier**:
A Barrier one grid cell wide and one deep, for $40 instead of $100. It follows every rule a Barrier does: it absorbs push, Attendees go round it, and it may be a front to Settle against. Where the glossary says Barrier, it means either size.
_Avoid_: Post, bollard

**Security**:
A steward the player sends to one Floor cell while the Set is running, for $300, typically on spotting a Crush forming. They take a moment to get there (2 seconds in the club Venue) and then stay to the end of the Set, calming every Attendee within a few cells of them (3.5 in the club Venue, shown as a ring): a calmed Attendee pushes only a third as hard, and one who is blocked Settles at once instead of pushing on. Security never block anyone's way and never absorb push, so unlike a Barrier they are never something to be crushed against. They can't be placed in the Planning Phase.
_Avoid_: Steward, bouncer, guard

**Calmed**:
The state of an Attendee standing within the ring of Security who have reached their cell.

**Retry**:
Going back from the end of a Gig (Shutdown or Complete) to the Planning Phase with the same Barriers, to play the Set again. The Security sent in during the Set go, and their price is refunded.

**Reset**:
Going back from the end of a Gig to the Planning Phase with every Barrier cleared and the full Budget restored.
