// A rival at the lens fades as one boat, and is left alone at any ordinary distance.
import { AlwaysDepth, BoxGeometry, Color, EqualStencilFunc, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShaderChunk, Texture, Vector2, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { WATER_STENCIL } from "../src/render/frame";
import { fadingLid, hideInside, lensFade, rivalShare, SOLID_FAR, SOLID_NEAR } from "../src/render/sabot/lens-fade";
import { WreckDebris } from "../src/render/wreck";
import { sailMaterial } from "../src/render/sabot/sail";

type Shader = Parameters<MeshStandardMaterial["onBeforeCompile"]>[0];

function compiled(material: MeshStandardMaterial | MeshBasicMaterial) {
  const shader = { uniforms: {}, vertexShader: "#include <project_vertex>", fragmentShader: "#include <clipping_planes_fragment>\n#include <opaque_fragment>" } as unknown as Shader;
  material.onBeforeCompile(shader, null as never);
  return shader;
}

describe("a rival close to the lens", () => {
  const lens = new Vector3(0, 0, 0), at = (x: number, z: number) => new Vector3(x, 0, z);

  it("is whole clear of the lens and gone when the lens is on board", () => {
    expect(rivalShare(lens, at(0, SOLID_FAR), null)).toBe(1);
    expect(rivalShare(lens, at(0, 40), null)).toBe(1);
    expect(rivalShare(lens, at(0, SOLID_NEAR), null)).toBe(0);
  });

  it("lets the floor of a fading cockpit cover the river without erasing a foreground boat", () => {
    const lid = fadingLid();
    expect(lid.colorWrite).toBe(false);
    expect(lid.depthWrite).toBe(true);
    expect(lid.depthFunc).toBe(AlwaysDepth);
    expect(compiled(lid).vertexShader).toContain("gl_Position.z = gl_Position.w");
    expect(lid.stencilWrite).toBe(true);
    expect(lid.stencilRef).toBe(WATER_STENCIL);
    expect(lid.stencilFuncMask).toBe(WATER_STENCIL);
    expect(lid.stencilFunc).toBe(EqualStencilFunc);
    expect(lid.stencilWriteMask).toBe(0);
  });

  it("keeps a boat on the quarter solid, but clears a sail in the same line of sight", () => {
    const player = at(0, 7);
    expect(rivalShare(lens, at(2.5, 3.1), player)).toBe(1);
    expect(rivalShare(lens, at(0, 4), player)).toBeLessThan(0.3);
    expect(rivalShare(lens, at(0, 7), player)).toBe(1);
  });

  it("keeps a rival solid when the raised camera looks over her mast", () => {
    const player = at(0, 9), rival = at(0, 4);
    const view = (y: number) => rivalShare(new Vector3(0, y, 0), rival, player);
    expect(view(2)).toBeLessThan(.3);
    expect(view(6)).toBeGreaterThan(view(2));
    expect(view(6)).toBeLessThan(1);
    expect(view(9)).toBe(1);
  });

  it("keeps the sightline attached to the player's cockpit as a rival crosses it", () => {
    const position = at(0, 5), texture = new Texture();
    const rival = sailMaterial(texture, .13, false, undefined, false, position);
    const own = sailMaterial(texture, .13, false, undefined, false);
    expect(rival.customProgramCacheKey()).not.toBe(own.customProgramCacheKey());
    expect(compiled(rival).uniforms.helmAt.value).toBe(position);
    expect(compiled(own).uniforms.helmAt).toBeUndefined();
    lensFade(rival, { value: 1 }, () => {});
    const both = compiled(rival);
    expect(both.uniforms.helmAt.value).toBe(position);
    expect(both.uniforms.lensShare.value).toBe(1);
  });

  it("thins only the player's own sail toward the way ahead", () => {
    const ahead = new Vector2(0, -1), texture = new Texture();
    const own = sailMaterial(texture, .13, false, undefined, false, undefined, ahead);
    const other = sailMaterial(texture, .13, false, undefined, false);
    expect(own.customProgramCacheKey()).not.toBe(other.customProgramCacheKey());
    expect(compiled(own).uniforms.clearAhead.value).toBe(ahead);
    expect(compiled(own).fragmentShader).toContain("uniform vec2 clearAhead");
    expect(compiled(other).fragmentShader).not.toContain("clearAhead");
  });

  it("fades between the lens and the player's boat, not beside or beyond her", () => {
    const player = at(0, 9);
    expect(rivalShare(lens, at(0, 6), player)).toBeLessThan(0.3);
    expect(rivalShare(lens, at(3, 6), player)).toBe(1);
    expect(rivalShare(lens, at(0, 12), player)).toBe(1);
    expect(rivalShare(lens, at(0, -6), player)).toBe(1);
  });

  it("fades her by one share, sail and all, and says which parts have to be made see-through for it", () => {
    const share = { value: .4 }, solids: unknown[] = [];
    const hull = new MeshStandardMaterial(), sail = new MeshStandardMaterial({ transparent: true });
    for (const material of [hull, sail, hull]) lensFade(material, share, solid => solids.push(solid));
    expect(solids).toEqual([hull]);
    for (const material of [hull, sail]) {
      expect(compiled(material).uniforms.lensShare).toBe(share);
      expect(compiled(material).fragmentShader).toContain("gl_FragColor.a *= lensShare");
      expect(material.forceSinglePass || material === sail).toBe(true);
    }
  });

  it("finds its place in three's shaders", () => {
    for (const { fragmentShader } of [{ fragmentShader: ShaderChunk.meshphysical_frag }, { fragmentShader: ShaderChunk.meshbasic_frag }]) {
      expect(fragmentShader).toContain("#include <opaque_fragment>");
    }
  });

  it("is drawn after everything else while she fades, nearest last, and then as she was", () => {
    const boat = () => {
      const group = new Group(), hull = new Mesh(new BoxGeometry(), new MeshStandardMaterial()), lid = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
      hull.renderOrder = -2;
      group.add(hull, lid);
      return { group, hull, lid };
    };
    const near = boat(), far = boat();
    hideInside(near.group, 3, near.lid);
    hideInside(far.group, 4.5, far.lid);
    for (const { hull, lid } of [near, far]) {
      const twin = hull.children[0] as Mesh;
      // Her own outline first, then her; and nothing for the cockpit's mask.
      expect(twin.renderOrder).toBeLessThan(hull.renderOrder);
      expect(twin.renderOrder).toBeGreaterThan(10);
      expect((twin.material as MeshBasicMaterial).colorWrite).toBe(false);
      expect(lid.children).toHaveLength(0);
    }
    expect((near.hull.children[0] as Mesh).renderOrder).toBeGreaterThan(far.hull.renderOrder);
    hideInside(near.group, 3, near.lid);
    expect(near.hull.children).toHaveLength(1);
    hideInside(near.group, null, near.lid);
    expect(near.hull.children).toHaveLength(0);
    expect(near.hull.renderOrder).toBe(-2);
  });

  it("leaves alone what rides along with her and flies on its own", () => {
    const group = new Group(), hull = new Mesh(new BoxGeometry(), new MeshStandardMaterial()), debris = new WreckDebris(new Color(0xffffff));
    group.add(hull, debris.group);
    hideInside(group, 4, new Mesh());
    expect(hull.children).toHaveLength(1);
    debris.group.traverse((part) => expect(part.userData.depthTwin).toBeUndefined());
    debris.group.children.forEach((part) => expect(part.renderOrder).toBeLessThan(10));
  });
});
