import { createGig, hasEnded } from "./gig";
import { renderGig } from "./renderer";
import { clubVenue } from "./venues";

// A new seed for each page load: a Retry or Reset keeps it, so the player always meets
// the same Crowd while comparing layouts.
const seed = Math.floor(Math.random() * 2 ** 32);
const gig = createGig(clubVenue, seed);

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
