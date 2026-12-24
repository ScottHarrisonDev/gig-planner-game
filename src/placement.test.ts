import { describe, expect, it } from "vitest";
import { createGig, type Cell } from "./gig";
import { createPlacementInput } from "./placement";
import { clubVenue } from "./venues";

const cell = (column: number, row: number): Cell => ({ column, row });
const setup = () => {
  const gig = createGig(clubVenue, 1);
  return { gig, input: createPlacementInput(gig) };
};

describe("placing Barriers by press, slide and release", () => {
  it("shows a ghost on press and places the Barrier only on release", () => {
    const { gig, input } = setup();
    input.press(cell(12, 15));
    expect(input.ghostFor(gig.snapshot())).toEqual({
      cells: [cell(11, 15), cell(12, 15), cell(13, 15)],
      kind: "place",
    });
    expect(gig.snapshot().barriers).toHaveLength(0);

    input.release(cell(12, 15), false);
    expect(gig.snapshot().barriers).toHaveLength(1);
  });

  it("places where the press is let go after sliding", () => {
    const { gig, input } = setup();
    input.press(cell(12, 15));
    input.move(cell(8, 20));
    expect(input.ghostFor(gig.snapshot())?.cells).toContainEqual(cell(8, 20));
    input.release(cell(8, 20), false);
    expect(gig.snapshot().barriers[0]?.cells).toContainEqual(cell(8, 20));
  });

  it("cancels without placing when the press slides off the Floor, even if it comes back", () => {
    const { gig, input } = setup();
    input.press(cell(12, 15));
    input.move(null);
    expect(input.ghostFor(gig.snapshot())).toBeNull();
    input.move(cell(12, 15));
    expect(input.ghostFor(gig.snapshot())).toBeNull();
    input.release(cell(12, 15), false);
    expect(gig.snapshot().barriers).toHaveLength(0);
  });

  it("shows the Barrier that would go, and removes it on release", () => {
    const { gig, input } = setup();
    gig.placeBarrier(cell(12, 15));
    input.press(cell(13, 15));
    expect(input.ghostFor(gig.snapshot())).toEqual({
      cells: [cell(11, 15), cell(12, 15), cell(13, 15)],
      kind: "remove",
    });
    input.release(cell(13, 15), false);
    expect(gig.snapshot().barriers).toHaveLength(0);
  });

  it("shows a refused ghost, and keeps the refusal until the next accepted action", () => {
    const { gig, input } = setup();
    input.press(cell(0, 15));
    expect(input.ghostFor(gig.snapshot())?.kind).toBe("refused");
    input.release(cell(0, 15), false);
    expect(input.refusal).toBe("Barriers must fit on the Floor.");
    expect(gig.snapshot().barriers).toHaveLength(0);

    // A press that slides off does nothing, so the refusal stays.
    input.press(cell(12, 25));
    input.move(null);
    input.release(null, false);
    expect(input.refusal).toBe("Barriers must fit on the Floor.");

    input.press(cell(12, 25));
    input.release(cell(12, 25), false);
    expect(input.refusal).toBe("");
  });

  it("keeps the ghost after release for a mouse, and drops it for touch", () => {
    const { gig, input } = setup();
    input.press(cell(12, 15));
    input.release(cell(12, 15), true);
    expect(input.ghostFor(gig.snapshot())?.kind).toBe("remove");

    input.press(cell(12, 20));
    input.release(cell(12, 20), false);
    expect(input.ghostFor(gig.snapshot())).toBeNull();
  });

  it("shows a hover ghost for a mouse that is not pressed, and places nothing", () => {
    const { gig, input } = setup();
    input.move(cell(12, 15));
    expect(input.ghostFor(gig.snapshot())?.kind).toBe("place");
    input.release(cell(12, 15), true);
    expect(gig.snapshot().barriers).toHaveLength(0);
  });

  it("updates a resting mouse's ghost when a Reset clears the layout", () => {
    const { gig, input } = setup();
    input.press(cell(12, 15));
    input.release(cell(12, 15), true);
    gig.openDoors();
    expect(input.ghostFor(gig.snapshot())).toBeNull();
    while (gig.snapshot().phase === "Running") gig.step(1);
    gig.reset();
    expect(input.ghostFor(gig.snapshot())?.kind).toBe("place");
  });
});
