// Gets new things ready to be drawn without stopping the page.
//
// A browser that has never seen the game has to make every shader, and asking for one before the graphics card has
// finished it stops the page until it has: half a minute, one after another, for a first sail on the harbour. So nothing
// is drawn while they are made, all at once. Then each new thing is drawn out of sight, a few to a frame, because the
// first use of a shader costs time too. The picture waits meanwhile, and so does the race.
import type { Camera, Mesh, Object3D, Scene } from "three";

/** The layer that things are drawn on out of sight. Nothing else in the game uses layers. */
const REHEARSAL = 31;
/** A batch grows while it takes less than this, in milliseconds, and shrinks when it takes more than `SLOW`. */
const QUICK = 12, SLOW = 60;
/** Draw anyway after this long, in milliseconds, whatever the graphics card says. */
const PATIENCE = 60_000;

export interface RiggingHooks {
  scene: Scene;
  camera: Camera;
  /** Asks for the scene's shaders, without waiting for them. */
  compile(): void;
  /** The share of them that are finished, 0 to 1. */
  compiled(): number;
  /** They are all finished, and nothing has been drawn with them yet. */
  ready(): void;
  /** Draws what `camera` sees somewhere out of sight, and waits for the card to have done it. Without it, nothing is. */
  rehearse?: () => void;
  /** The picture can be drawn. */
  done(): void;
  now?: () => number;
}

export class Rigging {
  private state: "wanted" | "compiling" | "rehearsing" | null = null;
  private since = 0;
  private queue: Object3D[] = [];
  private queued = 0;
  private batch = 2;

  constructor(private hooks: RiggingHooks) {}

  /** There is something new in the scene. */
  want() { this.state = "wanted"; }
  /** The next frame should put everything in its place and then `begin`, rather than draw. */
  get wanted() { return this.state === "wanted"; }
  /** Nothing should be drawn or sailed: call `step` instead. */
  get holding() { return this.state === "compiling" || this.state === "rehearsing"; }
  /** How far along it is, 0 to 1. Making the shaders is about half of it. */
  get progress() {
    if (this.state === "compiling") return this.hooks.compiled() / 2;
    if (this.state === "rehearsing") return this.queued ? 1 - this.queue.length / this.queued / 2 : 1;
    return this.state ? 0 : 1;
  }

  begin() {
    this.state = "compiling";
    this.since = this.time();
    this.hooks.compile();
  }

  step() {
    if (this.state === "compiling") {
      if (this.hooks.compiled() < 1 && this.time() - this.since < PATIENCE) return;
      this.hooks.ready();
      this.queue = this.hooks.rehearse ? firstOfEach(this.hooks.scene) : [];
      this.queued = this.queue.length;
      this.batch = 2;
      this.state = "rehearsing";
    } else if (this.state === "rehearsing" && this.queue.length) {
      const start = this.time();
      // Batches that take no time, as on a later visit, share a frame.
      while (this.queue.length && this.time() - start < QUICK) {
        const from = this.time();
        rehearse(this.queue.splice(0, this.batch), this.hooks.scene, this.hooks.camera, this.hooks.rehearse!);
        const took = this.time() - from;
        if (took < QUICK) this.batch *= 2;
        else if (took > SLOW) this.batch = Math.max(1, this.batch >> 1);
      }
    }
    if (this.state === "rehearsing" && !this.queue.length) {
      this.state = null;
      this.hooks.done();
    }
  }

  private time() { return (this.hooks.now ?? (() => performance.now()))(); }
}

/** One thing in sight for each way of drawing in the scene. The rest share its shaders. */
export function firstOfEach(scene: Scene) {
  const found = new Map<string, Object3D>();
  scene.traverseVisible(object => {
    const { material, geometry, isInstancedMesh, isSkinnedMesh, count } = object as Mesh & { isInstancedMesh?: true; isSkinnedMesh?: true; count?: number };
    if (!material || !geometry || isInstancedMesh && !count) return;
    const key = [[material].flat().map(one => one.uuid), isInstancedMesh, isSkinnedMesh, object.castShadow, object.receiveShadow,
      Object.keys(geometry.attributes)].join();
    if (!found.has(key)) found.set(key, object);
  });
  return [...found.values()];
}

function rehearse(objects: Object3D[], scene: Scene, camera: Camera, draw: () => void) {
  const lights: Object3D[] = [], culled = objects.map(object => object.frustumCulled), layers = camera.layers.mask;
  // The same lights as in the picture, or the shaders would be different ones.
  scene.traverseVisible(object => { if ((object as { isLight?: true }).isLight) lights.push(object); });
  for (const object of [...objects, ...lights]) object.layers.enable(REHEARSAL);
  // Whatever way the camera happens to look.
  for (const object of objects) object.frustumCulled = false;
  camera.layers.set(REHEARSAL);
  try { draw(); } finally {
    camera.layers.mask = layers;
    objects.forEach((object, i) => { object.frustumCulled = culled[i]; });
    for (const object of [...objects, ...lights]) object.layers.disable(REHEARSAL);
  }
}
