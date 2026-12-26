// Give the paint its own share of the scene's sky light so the gloss does not wash out
// the colour. With an explicit map Three no longer applies the scene's intensity for us.
import type { Mesh, MeshStandardMaterial, Scene } from "three";

const SKY_STRENGTH = 0.38;

function useDimmedSky(this: Mesh, _renderer: unknown, scene: Scene, _camera: unknown, _geometry: unknown, material: MeshStandardMaterial) {
  const sky = scene.environment;
  if (sky && material.envMap !== sky) {
    material.envMap = sky;
    material.envMapIntensity = SKY_STRENGTH * scene.environmentIntensity;
  }
}

/** Makes a lit mesh take the scene's sky light at reduced strength. */
export function dimSkyLight(mesh: Mesh) {
  mesh.onBeforeRender = useDimmedSky as Mesh["onBeforeRender"];
}
