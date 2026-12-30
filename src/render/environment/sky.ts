import { RepeatWrapping, TextureLoader, Vector3, type CubeTexture, type Scene, type Texture } from "three";
import type { Sky } from "three/examples/jsm/objects/Sky.js";
import type { TimeOfDay } from "./sun";

/** A single cloud projection shared with the water, visor and lens. */
export interface SkyLight {
  map: CubeTexture;
  size: number;
  channels: Vector3;
  sun: Vector3;
  still: boolean;
}
export const skyLight = (scene: Scene): SkyLight | undefined => scene.userData.skyLight;

// The cloud volume is integrated offline in tools/environment/clouds.mjs. Its three light
// channels share a silhouette. Altitude runs from the horizon at row zero to the zenith.
export function riverSky(sky: Sky, time: TimeOfDay) {
  const channels = new Vector3(Number(time === "morning"), Number(time === "afternoon"), Number(time === "evening"));
  const clouds = { value: null as Texture | null };
  const loaded = { value: false };
  Object.assign(sky.material.uniforms, {
    channels: { value: channels }, clouds, loaded, indirect: { value: true }, cloudMask: { value: false }, sunburst: { value: false },
  });
  sky.material.fragmentShader = /* glsl */ `
    varying vec3 vWorldPosition;
    varying vec3 vSunDirection;
    uniform vec3 channels;
    uniform bool indirect, cloudMask, sunburst;
    uniform bool loaded;
    uniform sampler2D clouds;
    void main() {
      vec3 ray = normalize(vWorldPosition - cameraPosition);
      float height = clamp(ray.y, 0., 1.);
      vec2 uv = vec2(atan(ray.x, -ray.z) / 6.2831853 + .5, asin(height) / 1.5707963);
      vec4 cloud = loaded ? textureLod(clouds, uv, 0.) : vec4(0.);
      cloud.a *= cloud.a * smoothstep(.04, .23, height);
      // Cache only the three lighting channels and coverage. No sun is
      // baked into the water, so it can never reflect yesterday's disk.
      if (cloudMask) { gl_FragColor = cloud; return; }
      float toward = clamp(dot(ray, vSunDirection), 0.0, 1.0);
      float west = channels.b;
      float scatter = pow(toward, 5.0);
      float glow = pow(toward, 58.0);
      float disc = smoothstep(.99994, .999978, toward);
      // Light through a long column of hazy air near the water, clearing to blue overhead.
      vec3 horizon = mix(vec3(.925, 1.17, 1.46), vec3(.92, .58, .46), west);
      vec3 zenith = mix(vec3(.035, .245, .685), vec3(.056, .113, .285), west);
      vec3 air = mix(horizon, zenith, 1.0 - exp(-6.9 * height));
      vec3 gold = mix(vec3(1., .86, .68), vec3(1., .45, .17), west);
      air += gold * ((.33 + .66 * west) * scatter + (1.02 + 1.65 * west) * glow);
      air *= mix(vec3(.67, .80, .91), vec3(1.), smoothstep(-.23, .02, ray.y));

      // Integrate the average skylight immediately, without waiting for the
      // cloud texture. The direct light already provides the sun's shadow.
      if (indirect) {
        vec3 bounce = mix(vec3(.84, .94, 1.02), vec3(.43, .31, .30), west);
        vec3 overhead = air * .84 + gold * mix(.73, .32, west);
        gl_FragColor = vec4(mix(bounce, overhead, smoothstep(-.16, .21, ray.y)), 1.);
        return;
      }
      float sun = dot(cloud.rgb, channels);
      vec3 base = mix(vec3(.25, .32, .45), vec3(.14, .121, .192), west);
      vec3 direct = mix(vec3(3.51, 3.44, 3.3), vec3(2.65, 1.1, .45), west);
      vec3 light = base + direct * sun * sun + gold * (.42 * sun + glow * (1.5 + 3.0 * sun));
      // Light from the sun leaks around the thin edges of backlit clouds.
      light += gold * (1. - cloud.a) * scatter * 1.35;
      vec3 colour = mix(air, light, cloud.a);
      colour += gold * glow * cloud.a * (1. - cloud.a) * 5.;
      colour += gold * (85. * disc + 7. * pow(toward, 620.)) * (1. - .998 * cloud.a);
      // With no HDR film pass, the sky itself can still carry a soft
      // aperture star. Clouds and all opaque silhouettes mask it.
      if (sunburst && toward > .975) {
        vec2 q = abs((mat3(viewMatrix) * (ray - vSunDirection)).xy);
        float rayEdge = min(q.y, abs(.866025 * q.x - .5 * q.y));
        colour += gold * 1.6 * (1. - cloud.a) * (1. - smoothstep(.04, .22, length(q))) / (1. + 620. * rayEdge);
      }
      // The frame stores only five bits of blue mantissa. Dither in the sky
      // itself so the grain stays put on the dome when the boat turns.
      float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
      colour *= 1. + noise * vec3(.016, .016, .03);
      gl_FragColor = vec4(colour, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;
  // Water keeps the same cubemap. Fill it when the optional texture is
  // decoded, without making the helm or the start screen wait for it.
  return (draw: () => void) => {
    new TextureLoader().load("environment/river-clouds.webp", map => {
      map.flipY = false;
      map.wrapS = RepeatWrapping;
      map.generateMipmaps = false;
      clouds.value = map;
      loaded.value = true;
      draw();
    });
  };
}
