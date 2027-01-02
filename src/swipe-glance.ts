// Swiping across the open water looks that way: the touch screen's answer to holding Q or E.

/** How far a finger moves before the view does, so a tap or a resting thumb never turns it. */
const SLACK = 12;
/** Far enough to look back over the quarter for a mark, short of losing which way the boat points. */
const FURTHEST = 120;

/** Degrees to look from ahead, to port when negative, for a finger moved `dx` px on a screen `width` px wide. */
export function swipeAngle(dx: number, width: number): number {
  const past = Math.max(0, Math.abs(dx) - SLACK);
  const sideways = Math.min(260, Math.max(110, width * 0.2));
  return Math.sign(dx) * Math.min(FURTHEST, (past / sideways) * 90);
}

/** One finger on the water turns the view while it's held; lifting it looks ahead again. The tiller and rope keep theirs. */
export function bindSwipeGlance(water: HTMLElement, look: (degrees: number) => void, active: () => boolean) {
  let finger: { id: number; from: number } | null = null;
  const stop = () => {
    if (!finger) return;
    finger = null;
    look(0);
  };
  water.addEventListener("pointerdown", (e) => {
    if (finger || (e.pointerType !== "touch" && e.pointerType !== "pen") || !active()) return;
    // The touch that brings the hidden tiller or rope back starts on the water too, and belongs to them.
    if (document.elementFromPoint(e.clientX, e.clientY) !== water) return;
    finger = { id: e.pointerId, from: e.clientX };
    water.setPointerCapture(e.pointerId);
  });
  water.addEventListener("pointermove", (e) => {
    if (e.pointerId !== finger?.id) return;
    if (active()) look(swipeAngle(e.clientX - finger.from, water.clientWidth));
    else stop();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    water.addEventListener(type, (e) => { if (e.pointerId === finger?.id) stop(); });
  window.addEventListener("blur", stop);
  window.addEventListener("resize", stop);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
}
