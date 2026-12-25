import { describe, expect, it } from "vitest";
import { createGig, type Cell } from "./gig";
import { createPlacementInput, cursorStart, moveCursor } from "./placement";
import { clubVenue } from "./venues";

const cell = (column: number, row: number): Cell => ({ column, row });
const setup = () => {
  const gig = createGig(clubVenue, 1);
  return { gig, input: createPlacementInput(gig) };
};

describe("placing Barriers by press, slide and release", () => {
  it("places a Small Barrier once that tool is chosen, and removes a Barrier of either size whatever the tool", () => {
    const { gig, input } = setup();
    input.tool = "smallBarrier";
    input.press(cell(12, 15));
    expect(input.ghostFor(gig.snapshot())).toEqual({ cells: [cell(12, 15)], kind: "place", item: "smallBarrier" });
    input.release(cell(12, 15), false);
    expect(gig.snapshot().barriers).toEqual([{ cells: [cell(12, 15)], size: "small" }]);

    gig.placeBarrier(cell(12, 18));
    input.press(cell(13, 18));
    expect(input.ghostFor(gig.snapshot())).toMatchObject({ kind: "remove", item: "barrier" });
    input.release(cell(13, 18), false);
    input.press(cell(12, 15));
    expect(input.ghostFor(gig.snapshot())).toMatchObject({ kind: "remove", item: "smallBarrier" });
    input.release(cell(12, 15), false);
    expect(gig.snapshot().barriers).toEqual([]);
  });

  it("deploys Security during the Set wherever the Floor is pressed, whatever the tool", () => {
    const { gig, input } = setup();
    gig.placeBarrier(cell(12, 15));
    gig.openDoors();

    input.press(cell(12, 6));
    expect(input.ghostFor(gig.snapshot())).toEqual({ cells: [cell(12, 6)], kind: "place", item: "security" });
    input.release(cell(12, 6), false);
    expect(gig.snapshot().security.map(({ cell }) => cell)).toEqual([cell(12, 6)]);
    // A mouse resting there afterwards shows nothing over the Security now standing there.
    input.move(cell(12, 6));
    expect(input.ghostFor(gig.snapshot())).toBeNull();

    // A Barrier can't be removed once the doors are open, and Security can't stand on it.
    input.press(cell(12, 15));
    expect(input.ghostFor(gig.snapshot())).toEqual({ cells: [cell(12, 15)], kind: "refused", item: "security" });
    input.release(cell(12, 15), false);
    expect(input.refusal).toBe("Security can't stand on a Barrier, other Security or the Entrance.");
    expect(gig.snapshot().barriers).toHaveLength(1);
  });

  it("shows no ghost and does nothing once the Gig has ended", () => {
    const { gig, input } = setup();
    gig.openDoors();
    while (gig.snapshot().phase === "Running") for (let i = 0; i < 60; i++) gig.step(1 / 10);

    input.press(cell(12, 6));
    expect(input.ghostFor(gig.snapshot())).toBeNull();
    input.release(cell(12, 6), false);
    expect(gig.snapshot().security).toEqual([]);
  });

  it("works the ghost out again when the tool changes under a resting pointer", () => {
    const { gig, input } = setup();
    input.move(cell(12, 15));
    expect(input.ghostFor(gig.snapshot())?.cells).toHaveLength(3);
    input.tool = "smallBarrier";
    expect(input.ghostFor(gig.snapshot())?.cells).toEqual([cell(12, 15)]);
  });

  it("shows a ghost on press and places the Barrier only on release", () => {
    const { gig, input } = setup();
    input.press(cell(12, 15));
    expect(input.ghostFor(gig.snapshot())).toEqual({
      cells: [cell(11, 15), cell(12, 15), cell(13, 15)],
      kind: "place",
      item: "barrier",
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
      item: "barrier",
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
    // During the Set the ghost turns to Security, who can't stand on the Barrier.
    expect(input.ghostFor(gig.snapshot())).toMatchObject({ kind: "refused", item: "security" });
    while (gig.snapshot().phase === "Running") gig.step(1);
    expect(input.ghostFor(gig.snapshot())).toBeNull();
    gig.reset();
    expect(input.ghostFor(gig.snapshot())?.kind).toBe("place");
  });
});

describe("the keyboard's aim", () => {
  it("starts in the middle of the Floor", () => {
    expect(cursorStart(clubVenue)).toEqual(cell(12, 15));
  });

  it("moves one cell with the arrow keys and stays on the Floor", () => {
    expect(moveCursor(cell(12, 15), "ArrowLeft", clubVenue)).toEqual(cell(11, 15));
    expect(moveCursor(cell(12, 15), "ArrowRight", clubVenue)).toEqual(cell(13, 15));
    expect(moveCursor(cell(12, 15), "ArrowUp", clubVenue)).toEqual(cell(12, 14));
    expect(moveCursor(cell(12, 15), "ArrowDown", clubVenue)).toEqual(cell(12, 16));
    expect(moveCursor(cell(0, 0), "ArrowLeft", clubVenue)).toEqual(cell(0, 0));
    expect(moveCursor(cell(23, 29), "ArrowDown", clubVenue)).toEqual(cell(23, 29));
  });

  it("ignores other keys", () => {
    expect(moveCursor(cell(12, 15), "d", clubVenue)).toBeNull();
  });

  it("places with a press and release where it aims, as Enter does", () => {
    const { gig, input } = setup();
    const aim = moveCursor(cursorStart(clubVenue), "ArrowDown", clubVenue);
    input.move(aim);
    expect(input.ghostFor(gig.snapshot())?.kind).toBe("place");
    input.press(aim);
    input.release(aim, true);
    expect(gig.snapshot().barriers[0]?.cells).toContainEqual(cell(12, 16));
    expect(input.ghostFor(gig.snapshot())?.kind).toBe("remove");
  });
});
