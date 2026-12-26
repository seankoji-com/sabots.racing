// Fade an intervening rival only while she could hide Tom Tom. Her sail
// loses contrast fastest so its number can't read across the skipper.
import { AlwaysDepth, CustomBlending, DoubleSide, EqualStencilFunc, Mesh, MeshBasicMaterial, Vector3, type Material, type Object3D } from "three";
import { WATER_STENCIL } from "../frame";

/** Metres from the lens to the middle of the boat where she is gone, and where she is whole. */
export const SOLID_NEAR = 2.12;
export const SOLID_FAR = 3.62;
/** How much of her is left when she stands right between the lens and the player's boat. */
const BETWEEN = 0.22;

/** Where the player's boat was last drawn, a little above her deck, in the scene. */
export const playerAt = { place: new Vector3(), known: false };

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const toRival = new Vector3(), toPlayer = new Vector3();

/** How much of a rival at `at` is drawn, 0 to 1, seen from `lens` with the player's boat at `player`. */
export function rivalShare(lens: Vector3, at: Vector3, player: Vector3 | null) {
  const near = toRival.copy(at).sub(lens).setY(0).length();
  let share = smooth(SOLID_NEAR, SOLID_FAR, lens.distanceTo(at));
  if (player) {
    const far = toPlayer.copy(player).sub(lens).setY(0).length();
    // Seen from above: how far she stands off the line from the lens to the player's boat, and how much nearer she is.
    const aside = Math.abs(toRival.x * toPlayer.z - toRival.z * toPlayer.x) / Math.max(far, 1e-3);
    const along = toRival.dot(toPlayer) / Math.max(far * far, 1e-6);
    if (along > 0 && along < 1) {
      // A high camera can see over a rival. At masthead height there's
      // only a sliver of sail left to cross the line to the helmsman.
      const height = lens.y + (.78 - lens.y) * along;
      const span = 1 - .52 * smooth(1.4, 4.1, height);
      const cover = (1 - smooth(3.22, 4.48, height)) * (1 - smooth(.72, 1.87, aside / span));
      share = Math.min(share, 1 - (1 - BETWEEN) * smooth(.45, 2.15, far - near) * cover);
    }
  }
  return share;
}

const FADE = /* glsl */ `
  #include <opaque_fragment>
  gl_FragColor.a *= lensShare;
  if (gl_FragColor.a < .012) discard;`;

/** Draw order past every other blended thing, less two for each metre a fading boat is off. */
const LAST = 100;

/** A translucent boat needs the river colour behind her, but the water's
 * depth would cut off the floor below the waterline. Draw her cockpit lid
 * just after the river. Push only the river pixels back to the far plane,
 * leaving any foreground hull, crew or fitting in the way. */
export function fadingLid() {
  const lid = new MeshBasicMaterial({
    colorWrite: false, side: DoubleSide, depthFunc: AlwaysDepth,
    stencilWrite: true, stencilRef: WATER_STENCIL, stencilFuncMask: WATER_STENCIL,
    stencilFunc: EqualStencilFunc, stencilWriteMask: 0,
  });
  lid.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>",
      "#include <project_vertex>\n  gl_Position.z = gl_Position.w;");
  };
  return lid;
}

/** Fills in how far off a boat is, and nothing else. A hair further than she is, so her own skin is never hidden by it. */
const depthOnly = new MeshBasicMaterial({ colorWrite: false, transparent: true });
depthOnly.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  gl_Position.z += .0002 * gl_Position.w;");
};
depthOnly.customProgramCacheKey = () => "depth-only";

/**
 * While a boat fades, only what faces the eye is to be drawn, or her far side, her tanks and her sailor's limbs would all
 * show through one another. Each part gets a twin that is drawn first, before any of her, and only marks how far off she
 * is. She is drawn after everything else, the furthest of such boats first, or she would hide the sails beyond her,
 * which are drawn blended too. Call it each frame while she fades, with how far off she is, and once with null after.
 * What only rides along in her group and does not fade with her says so with `userData.apart`.
 */
export function hideInside(group: Object3D, distance: number | null, skip: Object3D) {
  const on = distance !== null, order = on ? LAST - 2 * distance : 0;
  const parts: Mesh[] = [];
  const gather = (child: Object3D) => {
    if (child.userData.apart) return;
    if (child instanceof Mesh && child !== skip && !child.userData.depthTwin) parts.push(child);
    child.children.forEach(gather);
  };
  gather(group);
  for (const part of parts) {
    let twin = part.children.find((child) => child.userData.depthTwin) as Mesh | undefined;
    if (!twin && on) {
      twin = part.clone(false);
      twin.material = depthOnly;
      twin.position.set(0, 0, 0);
      twin.quaternion.identity();
      twin.scale.set(1, 1, 1);
      twin.castShadow = twin.receiveShadow = false;
      twin.onBeforeRender = () => {};
      twin.userData = { depthTwin: true, noReflect: true };
      twin.visible = true;
      part.add(twin);
    }
    if (!twin) continue;
    if (on) {
      part.userData.ownOrder ??= part.renderOrder;
      twin.geometry = part.geometry;
      twin.renderOrder = order;
      part.renderOrder = order + ((part.material as Material).userData.sail ? .6 : .3);
    } else {
      part.renderOrder = part.userData.ownOrder;
      delete part.userData.ownOrder;
      part.remove(twin);
    }
  }
}

const faded = new WeakSet<Material>();

/**
 * Gives a material the fade, over whatever else it does to its shader. `share` is her boat's `rivalShare`; `solid` is
 * told of a material that has to be made see-through while she fades.
 */
export function lensFade(material: Material, share: { value: number }, solid: (material: Material) => void) {
  if (faded.has(material)) return;
  faded.add(material);
  if (!material.transparent) {
    // The usual blending, spelt out: three builds another shader for a material that turns see-through under its own. And
    // one pass for both sides of a skin, or it would work the program out afresh for each, every frame.
    material.blending = CustomBlending;
    material.forceSinglePass = true;
    solid(material);
  }
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  const own = material.customProgramCacheKey !== Object.getPrototypeOf(material).customProgramCacheKey;
  // Three's own key is the hook's source, which the wrapper below would make the same for every material.
  const before = own ? key.bind(material) : () => compile.toString();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.lensShare = share;
    shader.fragmentShader = "uniform float lensShare;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", FADE);
  };
  material.customProgramCacheKey = () => before() + "-lens";
}
