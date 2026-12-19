import { createGig } from "./gig";
import { renderGig } from "./renderer";
import { clubVenue } from "./venues";

const gig = createGig(clubVenue);

const container = document.getElementById("game");
const openDoorsButton = document.getElementById("open-doors");
const densityButton = document.getElementById("density-overlay");
if (
  !(container instanceof HTMLElement) ||
  !(openDoorsButton instanceof HTMLButtonElement) ||
  !(densityButton instanceof HTMLButtonElement)
) {
  throw new Error("index.html is missing the #game container or one of its buttons");
}

openDoorsButton.addEventListener("click", () => {
  gig.openDoors();
  openDoorsButton.disabled = true;
});

const view = renderGig(gig, clubVenue, container);

densityButton.addEventListener("click", () => view.toggleDensityOverlay());
