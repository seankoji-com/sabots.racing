// The iPad app's loading screen. Its markup and its failure hook are in index.html, so both work before this file loads.

/** Longest to wait for a frame, in milliseconds: a page that isn't on show draws none, and the game must still start. */
const LONGEST_WAIT = 1000;

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
const nextFrame = () => new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });

/**
 * Resolves once the loading screen has been drawn. Setting up the graphics then holds up the page for seconds, and
 * nothing new could be drawn in that time.
 */
export async function loadingScreenDrawn(): Promise<void> {
  // A live region speaks only what is put into it after the page has loaded, so VoiceOver hears this once.
  document.querySelector("#loading [role=status]")!.textContent = "Getting the boat ready…";
  const drawn = async () => {
    await document.fonts.load('400 40px "Lilita One"').catch(() => {});
    // The first callback runs just before a frame is drawn, the second after it.
    await nextFrame();
    await nextFrame();
  };
  await Promise.race([drawn(), wait(LONGEST_WAIT)]);
}
