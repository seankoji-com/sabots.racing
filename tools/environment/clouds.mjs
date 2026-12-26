// Bake the upper hemisphere from a volume of fair-weather cumulus. The game pays for a single
// texture lookup at sky creation. R, G and B hold the light reaching a ray in morning, afternoon
// and evening respectively. Alpha is the square root of the fraction of sky hidden from the ray.
// Run with Node 24 from the root. For a quick study, pass the output path and a smaller width.
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { lightingFor } from "../../src/render/environment/sun.ts";

const [out = "public/environment/river-clouds.webp", size = "4096"] = process.argv.slice(2);
const width = Number(size);
const sun = ["morning", "afternoon", "evening"].flatMap(time => lightingFor(time).direction.toArray());

const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform highp sampler3D field;
uniform vec3 sun[3];
uniform vec2 resolution;
uniform float row;
out vec4 result;

float noiseAt(vec3 p) {
  // Cubic reconstruction of the seeded noise lattice.
  vec3 f = fract(p);
  return textureLod(field, (floor(p) + f*f*(3.0-2.0*f) + .5) / 128.0, 0.0).r;
}

float cloud(vec3 p, bool detail) {
  float h = p.y - 1.0;
  if (h < -.04 || h > .93) return 0.;
  p.xz += vec2(.24, -.16) * h;
  // Warm air collects in streets. Moisture sets the height of the cloud tops;
  // all the bases sit at the same condensation level.
  vec3 q = vec3(p.x, 0., p.z) + vec3(13.3, 37., 11.7);
  float group = noiseAt(q * vec3(.45, 1., .73));
  float base = noiseAt(q * 1.38) * .62 + .38 * group;
  float ceiling = .09 + .76 * smoothstep(.34, .92, base);
  if (base < .23 || h > ceiling + .10) return 0.;
  // Billows at several scales. The smallest ones erode the edges and open
  // windows through thin layers. Use the cheaper field on the rays to the sun.
  vec3 at = p + 9.0;
  float bank = .62 * base + .38 * noiseAt(at * vec3(2.3, 2.1, 2.3));
  float lumps = noiseAt(at * 5.9) - .5;
  float small = noiseAt(at.zxy * 13.7) - .5;
  float d = bank - .554 + .18 * lumps + .095 * small;
  if (detail) {
    d += .057 * (noiseAt(at * 30.1) - .5) + .032 * (noiseAt(at.yzx * 72.1) - .5)
       + .018 * (noiseAt(at * 159.5) - .5) + .009 * (noiseAt(at * 310.) - .5);
  }
  d -= .38 * smoothstep(ceiling * .30, ceiling + .06, h);
  d -= .28 * (1.0 - smoothstep(-.038, .115, h + .055 * small + .06 * lumps));
  return smoothstep(-.025, .125, d);
}

// Optical depth on the sun side of the sample, with shorter steps at the surface.
float lit(vec3 p, vec3 light) {
  float depth = 0., stepSize = .012, t = .006;
  for (int i = 0; i < 10; i++) {
    depth += stepSize * cloud(p + light * t, false);
    t += 1.24 * stepSize;
    stepSize *= 1.48;
  }
  return .63 * exp(-28. * depth) + .37 * exp(-5.1 * depth);
}

// The high sheet blows across the lower clouds. Stretch the fine detail
// along the wind, with a slow curl at the scale of a whole streak.
float cirrus(vec3 ray) {
  vec2 plane = ray.xz / max(.09, ray.y);
  vec2 wind = mat2(.8, -.6, .6, .8) * plane;
  vec3 at = vec3(wind, 4.2);
  float cover = noiseAt(.72 * at + 1.2);
  at.y += .62 * noiseAt(at * .95) + .15 * noiseAt(at * 3.) + .027 * noiseAt(at * 8.);
  at.y += .062 * sin(at.x * 2.7) + .007 * sin(at.x * 15.8);
  float veil = .62 * noiseAt(at * vec3(2.1, 2.9, 1.2)) + .38 * noiseAt(at * vec3(4.8, 6.4, 2.1));
  at.y += .045 * noiseAt(at * 12.) + .009 * noiseAt(at * 31.);
  at.xy *= vec2(2.8, 8.9);
  float thread = .41 * noiseAt(at) + .27 * noiseAt(at * 2.1) + .19 * noiseAt(at * 4.4) + .13 * noiseAt(at * 9.2);
  return smoothstep(.15, .47, ray.y) * smoothstep(.16, .88, cover)
    * (.024 + .34 * smoothstep(.22, .8, mix(thread, veil, .38)));
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x, gl_FragCoord.y + row) / resolution;
  float bearing = (uv.x - .5) * 6.2831853;
  float rise = uv.y * 1.5707963;
  vec3 ray = vec3(sin(bearing) * cos(rise), sin(rise), -cos(bearing) * cos(rise));
  float left = 1.;
  vec3 sum = vec3(0.);
  float t = .96 / ray.y, last = min(1.93 / ray.y, 22.);
  float stride = max(.0042, (last - t) / 180.);
  for (int i = 0; i < 240; ++i) {
    if (t > last || left < .003) break;
    vec3 p = t * ray;
    float density = cloud(p, true);
    if (density > .001) {
      float opacity = 1. - exp(-32. * density * stride);
      float haze = exp(-.036 * (t - 1.));
      float weight = opacity * left;
      vec3 light = vec3(lit(p, sun[0]), lit(p, sun[1]), lit(p, sun[2]));
      sum += weight * mix(vec3(.46), .075 + .16 * (p.y - 1.) + .79 * light, haze);
      left *= 1. - opacity;
    }
    t += stride;
  }
  float high = left * cirrus(ray);
  sum += vec3(.59, .62, .49) * high;
  left -= high;
  float cover = (1. - left) * smoothstep(.049, .18, ray.y);
  // Keep enough levels in the thinnest cirrus to avoid contour lines in blue sky.
  result = vec4(sum / max(.001, 1. - left), sqrt(max(0., cover)));
}`;

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage();
  const data = await page.evaluate(({ fragment, sun, width }) => {
    const height = width / 4, strip = 32;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = strip;
    const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false });
    const program = gl.createProgram();
    function attach(type, source) {
      const stage = gl.createShader(type);
      gl.shaderSource(stage, source);
      gl.compileShader(stage);
      if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(stage));
      gl.attachShader(program, stage);
    }
    attach(gl.VERTEX_SHADER, `#version 300 es
      void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`);
    attach(gl.FRAGMENT_SHADER, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    let seed = 1762;
    const lattice = new Uint8Array(128 ** 3);
    for (let i = 0; i < lattice.length; i++) {
      seed = Math.imul(1664525, seed) + 1013904223;
      lattice[i] = seed >>> 24;
    }
    gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 128, 128, 128, 0, gl.RED, gl.UNSIGNED_BYTE, lattice);
    gl.uniform2f(gl.getUniformLocation(program, "resolution"), width, height);
    gl.uniform3fv(gl.getUniformLocation(program, "sun"), sun);
    const row = gl.getUniformLocation(program, "row");
    const output = document.createElement("canvas");
    output.width = width;
    output.height = height;
    const ctx = output.getContext("2d");
    const pixels = ctx.createImageData(width, strip);
    for (let y = 0; y < height; y += strip) {
      gl.uniform1f(row, y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, width, strip, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixels.data.buffer));
      if (gl.getError() || gl.isContextLost()) throw Error("Sky bake failed at row " + y);
      ctx.putImageData(pixels, 0, y);
    }
    return output.toDataURL("image/webp", .96).split(",")[1];
  }, { fragment, sun, width });
  writeFileSync(out, Buffer.from(data, "base64"));
} finally {
  await browser.close();
}
