# Gig Planner Game
As this is a work in progress project in the very early stages of planning I am using the README.md file as a planning doc for now.

Domain language lives in [CONTEXT.md](CONTEXT.md) and architectural decisions in [docs/adr/](docs/adr/).

## Running the game

The game is TypeScript served by [Vite](https://vite.dev), so it has to run through a local server. Opening `index.html` straight from disk shows only the Open Doors button, because the browser can't run the TypeScript entry point over `file://`.

```sh
npm install      # once
npm run dev      # start the dev server, then open the URL it prints (usually http://localhost:5173)
```

Other scripts:

- `npm test`: run the Vitest suite once (`npm run test:watch` to keep it running)
- `npm run typecheck`: check types without building
- `npm run build`: typecheck and build into `dist/`
- `npm run preview`: serve the built `dist/` locally. Opening `dist/index.html` from disk won't work either.

Top down strategy game, built with p5.js and TypeScript in the browser, with these key components:

1. The Stage at the top of the screen, where the Act plays
2. The Floor, where the game takes place
3. Attendees, who come in through the Entrance at the bottom of the screen and move up towards the Stage

The idea of the game is that you place Barriers to stop the Crowd packing in too tightly at the front. Most Attendees want to get as far forward as they can; later, some will prefer to stand at the sides or further back.

Further exploration of the idea could lead to:

- Balancing Attendees' Enjoyment with safety (Attendees enjoy being closer to the Stage)
- Different Acts leading to different dynamics in the Crowd, for example a hugely popular Act will have a much bigger Capacity, which is more dangerous, or a heavy metal Act will have a more energetic Crowd
- The idea of balancing safety with stuff like mosh pits
- Additional mechanics like adding Security, maybe a higher cost but more effective in their immediate radius as they reduce Eagerness and encourage Attendees to leave space
- Stage security to ensure that Attendees don't climb on stage, maybe every X Attendees one will try to run on stage and you get penalised if that happens
- Some sort of metric for how well regarded your Venue is

## How a Gig plays (MVP)

1. **Planning Phase**: the player places and removes Barriers freely, paying for each from a Budget ($1,200 in the club Venue, $100 a Barrier). A layout that cuts the Entrance off from the front of the Floor is rejected. Money not spent on Barriers is kept for Security.
2. **Open Doors**: the Set starts and runs for a fixed length. Attendees arrive at a steady rate until the Gig's Capacity has arrived. On spotting a Crush forming, the player can send in Security ($300 each) from the money left.
3. **Result**: either a Shutdown (a Crush reached maximum Severity, so the Gig is lost) or a completed Gig with a Score. The player can then retry with the layout kept, or reset it.

MVP scope: one fixed Venue, one Act, every Attendee wants the front, and every Attendee has the same Eagerness.

## MVP Refinement

Below are the basic rules and ideas as an MVP or proof of concept

### Phase 1 - Basic setup and basic systems

This phase is about setting up the project, getting a core "happy flow" without any game mechanics in place.

1. Get a basic scene with a rectangular Stage at the top of the screen
2. Get some Attendees visiting the Gig:
    1. All Attendees walk at a linear pace
    2. Attendees enter through the Entrance in a rush that thins out over the arrival window until Capacity is reached
    3. Attendees all want to move as close as they can to the Stage
    4. Attendees will stop before they collide with the Stage
    5. Attendees are soft circles: they don't pass through each other, but they compress under pressure (see [ADR-0001](docs/adr/0001-hybrid-spatial-model.md))
3. Improve the pathfinding of the Attendees so they move around obstacles to get to the Stage, using a flow field over the Barrier grid
4. At this point I should be able to have a Gig which starts and then fills up with Attendees

### Phase 2 - Crush

This phase adds the mechanic of a Gig becoming unsafe as Attendees are packed too tightly in one area, and displays a Score.

1. Eagerness: Attendees push towards the Stage; Eagerness drains only while they are blocked, and when it runs out they Settle
2. Settled Attendees no longer push but still pass on pushes from behind; Barriers and the Stage absorb that force
3. Density is measured per grid cell from how compressed Attendees are
4. A Crush is a connected group of cells above the safe threshold. Its Severity grows for as long as it continues (in the MVP a Crush never eases)
5. Shutdown: if any Crush reaches maximum Severity, the Gig is closed and lost
6. Score: the Crowd's total Enjoyment (higher closer to the Stage, lower while caught in a Crush) minus a penalty for each Crush's final Severity

Attendees also dance once they Settle. We need to add some "jiggle" or variety in their movement, akin to Dancing:

1. All Attendees dance with the same vigour at this phase
2. Attendees only dance once they have Settled
3. Dancing is cosmetic only; it adds no pressure

### Phase 3 - Barriers and the Planning Phase

This phase focuses on how the player can prevent Crushes.

- Barriers
    - In the Planning Phase the player can place a limited number of Barriers, each three grid cells wide and one deep, to steer Attendees in a specific direction and break up the chains of pressure that cause Crushes
    - Placement that cuts the Entrance off from the front of the Floor is rejected

        ![example of differnt ways barriers can be deployed in a busy venue](image.png)

- Open Doors button, result screen, and retry with the layout kept or reset

### Phase 4 - Additional factors for future slices

- Security
    - Placed live during the Gig; within a radius of influence, Attendees' Eagerness drops, as does the likelihood of a Crush in the immediate area
- A money budget for Barriers and Security
- Attendees reacting to a Crush (backing away), letting a Crush ease
- Attendee preferences (sides, back)
- Bigger Venues
- Multiple Entrances adding complexity
- Toilets where things may get crowded
- Stage invaders
- Different Acts changing the dynamic of the Crowd
    - Mosh pit for heavy metal (Dancing that adds pressure)
    - Pop star whose Attendees have much higher Eagerness to get to the front (think Swifties)
