import { createGig, hasEnded } from "./gig";
import { renderGig } from "./renderer";
import { clubVenue } from "./venues";

const gig = createGig(clubVenue);

const container = document.getElementById("game");
const openDoorsButton = document.getElementById("open-doors");
const densityButton = document.getElementById("density-overlay");
const retryButton = document.getElementById("retry");
const resetButton = document.getElementById("reset");
if (
  !(container instanceof HTMLElement) ||
  !(openDoorsButton instanceof HTMLButtonElement) ||
  !(densityButton instanceof HTMLButtonElement) ||
  !(retryButton instanceof HTMLButtonElement) ||
  !(resetButton instanceof HTMLButtonElement)
) {
  throw new Error("index.html is missing the #game container or one of its buttons");
}

openDoorsButton.addEventListener("click", () => gig.openDoors());
retryButton.addEventListener("click", () => gig.retry());
resetButton.addEventListener("click", () => gig.reset());

const view = renderGig(gig, clubVenue, container, (phase) => {
  // Open Doors only while planning; Retry and Reset only on the result screen.
  const ended = hasEnded(phase);
  openDoorsButton.disabled = phase !== "Planning";
  retryButton.hidden = !ended;
  resetButton.hidden = !ended;
});

densityButton.addEventListener("click", () => view.toggleDensityOverlay());
