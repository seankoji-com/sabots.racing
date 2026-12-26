// The part of a foil that is under water, seen dimly through the surface. The river is drawn opaque, so a rudder
// would otherwise stop dead at the waterline and look as though it hung dry. This draws the same geometry again,
// only where the water is in front of it, and only where the line of sight goes into the water
// clear astern of the hull, so it never shows through the boat.
import { EqualStencilFunc, GreaterDepth, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Object3D, type Texture } from "three";
import { WATER_STENCIL } from "../frame";

export function underwater(geometry: BufferGeometry, map: Texture, hull: Object3D, sternZ: number, waterLevel: () => number) {
  const material = new MeshStandardMaterial({
    map, vertexColors: true, roughness: 1, transparent: true, depthWrite: false, depthFunc: GreaterDepth,
    stencilWrite: true, stencilRef: WATER_STENCIL, stencilFuncMask: WATER_STENCIL,
    stencilFunc: EqualStencilFunc, stencilWriteMask: 0,
  });
  const level = { value: 0 };
  const stern = { value: new Vector3() };
  const astern = { value: new Vector3(0, 0, 1) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.waterLevel = level;
    shader.uniforms.sternAt = stern;
    shader.uniforms.astern = astern;
    shader.vertexShader = "varying vec3 wetPoint;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      wetPoint = (modelMatrix * vec4(position, 1.0)).xyz;`);
    shader.fragmentShader = "varying vec3 wetPoint;\nuniform float waterLevel;\nuniform vec3 sternAt, astern;\n"
      + shader.fragmentShader.replace("#include <opaque_fragment>", `
        #include <opaque_fragment>
        {
          // Use the wave at the stock. A small allowance covers the width
          // of the foil and the difference between the mesh and a point sample.
          float depth = waterLevel - wetPoint.y;
          float surface = waterLevel + .045;
          if (depth < -.085 || cameraPosition.y <= surface) discard;
          // Where the line of sight meets the water.
          vec3 entry = mix(cameraPosition, wetPoint, min(1.0, (cameraPosition.y - surface) / max(cameraPosition.y - wetPoint.y, 1e-4)));
          if (dot(entry - sternAt, astern) < 0.0) discard;
          // Greener and fainter the deeper it goes.
          gl_FragColor.rgb = mix(gl_FragColor.rgb * vec3(.29, .39, .31), vec3(.012, .05, .042), smoothstep(-.02, .25, depth));
          gl_FragColor.a = .74 * (1.0 - smoothstep(.0, .32, depth));
        }`);
  };
  material.customProgramCacheKey = () => "sabot-underwater";
  const mesh = new Mesh(geometry, material);
  // After the water, which it is seen through.
  mesh.renderOrder = 1;
  mesh.userData.noReflect = true;
  mesh.onBeforeRender = () => {
    level.value = waterLevel();
    stern.value.set(0, 0, sternZ).applyMatrix4(hull.matrixWorld);
    astern.value.setFromMatrixColumn(hull.matrixWorld, 2).setY(0).normalize();
  };
  return mesh;
}
