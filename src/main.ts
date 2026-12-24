import "@fontsource/jersey-10/400.css";
import "./style.css";
import { createGig } from "./gig";
import { createPage } from "./page";
import { renderGig } from "./renderer";
import { clubVenue } from "./venues";

// A new seed for each page load: a Retry or Reset keeps it, so the player always meets
// the same Crowd while comparing layouts.
const seed = Math.floor(Math.random() * 2 ** 32);
const gig = createGig(clubVenue, seed);

const page = createPage(clubVenue);
const view = renderGig(gig, clubVenue, page);

function button(id: string): HTMLButtonElement {
  const found = document.getElementById(id);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`index.html is missing the #${id} button`);
  return found;
}

const densityButton = button("heat");
const toggleDensity = (): void => {
  densityButton.textContent = view.toggleDensityOverlay() ? "Hide density" : "Show density";
};

button("open-doors").addEventListener("click", () => gig.openDoors());
button("retry").addEventListener("click", () => gig.retry());
button("reset").addEventListener("click", () => gig.reset());
densityButton.addEventListener("click", toggleDensity);
window.addEventListener("keydown", (event) => {
  if (event.key === "d" || event.key === "D") toggleDensity();
});
