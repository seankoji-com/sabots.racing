// New shaders are made ready with the picture held, rather than one by one as they are drawn.
//
// Found in the Mac app: the first free sail on the harbour stood still for half a minute, in stops of up to 13 seconds.
import { BoxGeometry, DirectionalLight, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene } from "three";
import { describe, expect, it } from "vitest";
import { firstOfEach, Rigging } from "../src/render/rigging";

const box = new BoxGeometry();

/** A scene of `kinds` materials, and a rig for it whose clock and graphics card the test runs. */
function rigged(kinds = 3, { rehearses = true, cost = (): number => 0 } = {}) {
  const scene = new Scene(), camera = new PerspectiveCamera(), sun = new DirectionalLight();
  const things = Array.from({ length: kinds }, () => new Mesh(box, new MeshBasicMaterial()));
  scene.add(sun, ...things);
  const card = { made: 0, now: 0 }, log: string[] = [], drawn: Mesh[][] = [];
  const rig = new Rigging({
    scene, camera,
    compile: () => { log.push("compile"); },
    compiled: () => card.made,
    ready: () => { log.push("ready"); },
    rehearse: rehearses ? () => {
      drawn.push(things.filter(thing => thing.layers.test(camera.layers)));
      expect(sun.layers.test(camera.layers)).toBe(true);
      expect(drawn.at(-1)!.every(thing => !thing.frustumCulled)).toBe(true);
      card.now += cost();
    } : undefined,
    done: () => { log.push("done"); },
    now: () => card.now,
  });
  return { rig, scene, camera, things, sun, card, log, drawn };
}

describe("making the scene ready to draw", () => {
  it("holds the picture until every shader is made and each thing has been drawn out of sight once", () => {
    const { rig, things, card, log, drawn } = rigged(9, { cost: () => 20 });
    expect(rig.holding || rig.wanted).toBe(false);
    rig.want();
    expect([rig.wanted, rig.holding, rig.progress]).toEqual([true, false, 0]);
    rig.begin();
    let last = 0;
    for (card.made = 0; card.made < 1; card.made += 0.25) {
      rig.step();
      expect(rig.holding).toBe(true);
      expect(rig.progress).toBeGreaterThanOrEqual(last);
      last = rig.progress;
    }
    expect(log).toEqual(["compile"]);
    for (let i = 0; rig.holding && i < 50; i++) {
      rig.step();
      expect(rig.progress).toBeGreaterThanOrEqual(last);
      last = rig.progress;
    }
    expect(log).toEqual(["compile", "ready", "done"]);
    expect(rig.progress).toBe(1);
    expect(drawn.flat()).toEqual(things);
  });

  it("draws more at a time while that is quick, and fewer while it is slow", () => {
    const sizes = (cost: () => number) => {
      const { rig, card, drawn } = rigged(16, { cost });
      card.made = 1;
      rig.want(); rig.begin();
      while (rig.holding) rig.step();
      return drawn.map(batch => batch.length);
    };
    expect(sizes(() => 1)).toEqual([2, 4, 8, 2]);
    expect(sizes(() => 30)).toEqual(Array(8).fill(2));
    expect(sizes(() => 500)).toEqual([2, ...Array(14).fill(1)]);
  });

  it("takes one frame over things that cost nothing to draw", () => {
    const { rig, card, drawn } = rigged(40);
    card.made = 1;
    rig.want(); rig.begin();
    rig.step(); rig.step();
    expect(rig.holding).toBe(false);
    expect(drawn.flat()).toHaveLength(40);
  });

  it("leaves the camera and the scene as they were, even when a drawing fails", () => {
    const { rig, scene, camera, things, sun, card } = rigged(2, { cost: () => { throw new Error("lost the card"); } });
    things[1].frustumCulled = false;
    const layers = () => [camera, sun, ...things].map(object => object.layers.mask);
    const before = layers();
    card.made = 1;
    rig.want(); rig.begin();
    expect(() => rig.step()).not.toThrow();
    expect(() => rig.step()).toThrow("lost the card");
    expect(layers()).toEqual(before);
    expect(things.map(thing => thing.frustumCulled)).toEqual([true, false]);
    expect(scene.children).toHaveLength(3);
  });

  it("goes on without a card that never says it has finished", () => {
    const { rig, card, log } = rigged(1);
    rig.want(); rig.begin();
    card.now = 59_000; rig.step();
    expect(log).toEqual(["compile"]);
    card.now = 60_000;
    while (rig.holding) rig.step();
    expect(log).toEqual(["compile", "ready", "done"]);
  });

  it("starts again for something that arrives meanwhile", () => {
    const { rig, card, log } = rigged(1);
    rig.want(); rig.begin(); rig.step();
    rig.want();
    expect([rig.wanted, rig.holding]).toEqual([true, false]);
    rig.begin();
    card.made = 1;
    while (rig.holding) rig.step();
    expect(log).toEqual(["compile", "compile", "ready", "done"]);
  });

  it("only waits for the shaders with nowhere out of sight to draw", () => {
    const { rig, card, log } = rigged(3, { rehearses: false });
    card.made = 1;
    rig.want(); rig.begin(); rig.step();
    expect(rig.holding).toBe(false);
    expect(log).toEqual(["compile", "ready", "done"]);
  });
});

it("picks one thing in sight for each way of drawing", () => {
  const scene = new Scene(), paint = new MeshStandardMaterial(), other = new MeshStandardMaterial();
  const first = new Mesh(box, paint), same = new Mesh(box, paint), shaded = new Mesh(box, paint), many = new InstancedMesh(box, paint, 2);
  const none = new InstancedMesh(box, other, 0), hidden = new Mesh(box, other);
  shaded.castShadow = true;
  hidden.visible = false;
  scene.add(first, same, shaded, many, none, hidden);
  expect(firstOfEach(scene)).toEqual([first, shaded, many]);
});
