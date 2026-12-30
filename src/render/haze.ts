// Far shores fade toward the sunlit horizon. Directional light uniforms
// already contain its live bearing. There is no readback or recompile.
import { ShaderChunk } from "three";

const plain = { ...ShaderChunk };

export function useHaze() {
  ShaderChunk.lights_pars_begin = "#define RIVER_LIGHTS\n" + plain.lights_pars_begin;
  ShaderChunk.fog_pars_vertex = plain.fog_pars_vertex.replace("varying float vFogDepth;", "varying float vFogDepth;\nvarying vec3 vFogWay;");
  ShaderChunk.fog_vertex = plain.fog_vertex.replace("vFogDepth = - mvPosition.z;",
    "vFogDepth = - mvPosition.z;\nvFogWay = mvPosition.xyz * mat3( viewMatrix );");
  ShaderChunk.fog_pars_fragment = plain.fog_pars_fragment.replace("varying float vFogDepth;", "varying float vFogDepth;\nvarying vec3 vFogWay;");
  // This chunk is inserted into each material's main function. Keep its
  // locals separate from the wall shader's own window glow.
  ShaderChunk.fog_fragment = plain.fog_fragment.replace("gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );", `
    {
      vec3 hazeColour = fogColor;
      #if defined(RIVER_LIGHTS) && NUM_DIR_LIGHTS > 0
        vec3 sunWay = directionalLights[0].direction * mat3(viewMatrix);
        float sunGlow = max(0., dot(normalize(vFogWay.xz + 1e-5), normalize(sunWay.xz + 1e-5)));
        hazeColour += vec3(.56, .39, .18) * sunGlow * sunGlow * sunGlow * (1. - .91 * sunWay.y);
      #endif
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColour, fogFactor);
    }`);
}
