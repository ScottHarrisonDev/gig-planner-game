import { createGig } from "./gig";
import { renderGig } from "./renderer";
import { clubVenue } from "./venues";

const gig = createGig(clubVenue);

const container = document.getElementById("game");
const openDoorsButton = document.getElementById("open-doors");
if (!(container instanceof HTMLElement) || !(openDoorsButton instanceof HTMLButtonElement)) {
  throw new Error("index.html is missing the #game container or the #open-doors button");
}

openDoorsButton.addEventListener("click", () => {
  gig.openDoors();
  openDoorsButton.disabled = true;
});

renderGig(gig, clubVenue, container);
