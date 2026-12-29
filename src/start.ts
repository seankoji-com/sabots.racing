// The website's entry point: picks the player that draws the river, and loads only that one. Builds without the Unity
// player (the iPad and Windows apps, the tests) go straight to ./main.ts and never load this file. See vite.config.ts.
import { chooseEngine, surroundings } from "./engine";
// For the notice below, whichever player it is about.
import "../unity/Web/loading.css";

// The menu shows before its buttons work. Remember a button pressed in that moment, and press it once they do.
let pressed: HTMLButtonElement | null = null;
const remember = (event: MouseEvent) => { pressed = (event.target as Element).closest("button"); };
addEventListener("click", remember, true);

const player = chooseEngine(surroundings()) === "unity" ? import("../unity/Web/main") : import("./main");
void player.finally(() => removeEventListener("click", remember, true)).then(() => pressed?.click(), error => {
  // After a graphics card has crashed, a browser may refuse to draw in 3D for a while. A race being carried over is kept.
  console.error("The river could not start:", error);
  const notice = document.getElementById("rigging")!, again = notice.querySelector("button")!;
  notice.querySelector("p")!.textContent = "The river couldn't be drawn.";
  again.textContent = "Try again";
  again.addEventListener("click", () => location.reload());
  notice.hidden = again.hidden = false;
});
