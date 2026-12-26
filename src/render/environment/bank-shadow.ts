// Houses, trees and jetties don't move. Look down the sunlight once as the
// scenery arrives, separately from the little shadow map following the fleet.
import {
  DepthTexture, DoubleSide, LessEqualCompare, LinearFilter, Matrix4, Mesh, MeshDepthMaterial, MeshLambertMaterial,
  OrthographicCamera, RedFormat, Scene, UnsignedIntType, WebGLRenderTarget,
  type Material, type Object3D, type Texture, type Vector3, type WebGLRenderer,
} from "three";

const SIZE = 2048;
const REACH = 306;

function leaves(texture: Texture) {
  const paint = new MeshDepthMaterial({ map: texture, alphaTest: .42, side: DoubleSide, colorWrite: false });
  // The main picture of a crown turns about its trunk. Let the sun see
  // that same silhouette, even when the trunk stands across the light.
  paint.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", `
      vec4 place = instanceMatrix * vec4(transformed, 1.);
      if (length(instanceMatrix[2].xyz) > 1.5) {
        vec3 across = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        float sign_ = determinant(mat3(instanceMatrix)) < .0 ? -1. : 1.;
        place.xyz = instanceMatrix[3].xyz + transformed.y * instanceMatrix[1].xyz
          + transformed.x * sign_ * length(instanceMatrix[0].xyz) * across;
      }
      vec4 mvPosition = modelViewMatrix * place;
      gl_Position = projectionMatrix * mvPosition;
    `);
  };
  return paint;
}

function receive(material: MeshLambertMaterial, map: DepthTexture, matrix: Matrix4, foliage: boolean) {
  const key = material.customProgramCacheKey(), prepare = material.onBeforeCompile;
  material.customProgramCacheKey = () => key + "-bank";
  material.onBeforeCompile = (shader, renderer) => {
    prepare.call(material, shader, renderer);
    shader.uniforms.bankMap = { value: map };
    shader.uniforms.bankMatrix = { value: matrix };
    // Use the final vertex, after the camera-facing leaves have turned.
    shader.vertexShader = "uniform mat4 bankMatrix; varying vec3 bankAt;\n" + shader.vertexShader.replace(
      "#include <logdepthbuf_vertex>", `#include <logdepthbuf_vertex>
        vec3 scenePoint = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
        bankAt = (bankMatrix * vec4(scenePoint, 1.)).xyz;
      `);
    shader.fragmentShader = "uniform highp sampler2DShadow bankMap; varying vec3 bankAt;\n" + shader.fragmentShader.replace(
      "#include <aomap_fragment>", `#include <aomap_fragment>
        float edgeOfBank = max(abs(bankAt.x), abs(bankAt.y));
        if (edgeOfBank < 1.) {
          vec3 point = bankAt * .5 + .5;
          point.z -= ${foliage ? ".0013" : ".00038"};
          float shade = (1. - texture(bankMap, point)) * (1. - smoothstep(.82, 1., edgeOfBank));
          reflectedLight.directDiffuse *= 1. - .86 * shade;
          reflectedLight.indirectDiffuse *= 1. - .24 * shade;
        }
      `);
  };
}

/** The parts have not been attached to the racing scene yet. */
export function shadeBanks(renderer: WebGLRenderer, sun: Vector3, casters: Object3D[], ground: Object3D[]) {
  const lens = new OrthographicCamera(-REACH, REACH, REACH, -REACH, 1, 1300);
  lens.position.copy(sun).multiplyScalar(650);
  lens.lookAt(0, 0, 0);
  lens.updateMatrixWorld();
  const matrix = new Matrix4().multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse);
  const depth = new DepthTexture(SIZE, SIZE, UnsignedIntType);
  depth.magFilter = depth.minFilter = LinearFilter;
  depth.compareFunction = LessEqualCompare;
  const target = new WebGLRenderTarget(SIZE, SIZE, { depthTexture: depth, format: RedFormat });
  const stage = new Scene();
  stage.add(...casters);
  const plain = new MeshDepthMaterial({ side: DoubleSide, colorWrite: false });
  const crowns = new Map<Texture, MeshDepthMaterial>();
  const saved = new Map<Mesh, Material>();
  const skip: Mesh[] = [];
  stage.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    // The full tree already casts. Skip its loose sprays and the
    // transparent patch that paints the jetty's shadow on the river.
    if (node.geometry.hasAttribute("corner") || node.name === "jetty-shade") {
      node.visible = false;
      skip.push(node);
      return;
    }
    saved.set(node, node.material);
    const atlas = (node.geometry.hasAttribute("bush") || node.name === "ground-tufts") && node.material.map;
    if (atlas && !crowns.has(atlas)) crowns.set(atlas, leaves(atlas));
    node.material = atlas ? crowns.get(atlas)! : plain;
  });
  const before = renderer.getRenderTarget(), pending = renderer.shadowMap.needsUpdate;
  try {
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(stage, lens);
  } catch (e) {
    target.dispose();
    throw e;
  } finally {
    renderer.setRenderTarget(before);
    renderer.shadowMap.needsUpdate = pending;
    saved.forEach((material, mesh) => { mesh.material = material; });
    skip.forEach(mesh => { mesh.visible = true; });
    plain.dispose();
    crowns.forEach(material => material.dispose());
    stage.clear();
  }
  const seen = new Set<MeshLambertMaterial>();
  for (const part of [...casters, ...ground]) part.traverse(node => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshLambertMaterial) || seen.has(node.material)) return;
    seen.add(node.material);
    receive(node.material, depth, matrix, node.geometry.hasAttribute("bush") || node.geometry.hasAttribute("corner"));
  });
  // The terrain owns the map for as long as this set of banks is in the scene.
  const terrain = [...seen].find(material => material.name === "ground");
  terrain?.addEventListener("dispose", () => target.dispose());
}
