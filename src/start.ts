// The website's entry point: picks the player that draws the river, and loads only that one. Builds without the Unity
// player (the iPad and Windows apps, the tests) go straight to ./main.ts and never load this file. See vite.config.ts.
import { chooseEngine, surroundings } from "./engine";

// The menu shows before its buttons work. Remember a button pressed in that moment, and press it once they do.
let pressed: HTMLButtonElement | null = null;
const remember = (event: MouseEvent) => { pressed = (event.target as Element).closest("button"); };
addEventListener("click", remember, true);

const player = chooseEngine(surroundings()) === "unity" ? import("../unity/Web/main") : import("./main");
void player.finally(() => removeEventListener("click", remember, true)).then(() => pressed?.click());
