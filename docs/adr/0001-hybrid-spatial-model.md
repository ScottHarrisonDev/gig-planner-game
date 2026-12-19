# Grid-snapped Barriers, continuous soft-bodied Attendees

Barriers snap to a grid over the Floor, which keeps placement clean, makes it cheap to check that the Entrance can still reach the front of the Floor, and lets pathfinding use a flow field computed on that grid. Attendees, by contrast, move continuously as soft circles that compress when the people behind keep pushing. Density, and so the Crush mechanic, comes from that compression, and the player can see it happening on screen. Without compression, hard non-overlapping bodies would pack to a fixed maximum Density, and a Crush couldn't be told apart from a merely full Floor.

## Considered Options

- **Pure grid (Attendees occupy tiles)**: simple, but Density can only be "tile full or not" and the crowd looks robotic.
- **Pure continuous (free-placed Barrier segments)**: flexible, but pathfinding around arbitrary line segments and validating placement both become much harder.
