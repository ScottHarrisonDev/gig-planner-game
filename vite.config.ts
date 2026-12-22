import { defineConfig } from "vitest/config";

export default defineConfig({
  // GitHub Pages serves this project from /gig-planner-game/, not the site root.
  base: "/gig-planner-game/",
  test: {
    include: ["src/**/*.test.ts"],
  },
});
