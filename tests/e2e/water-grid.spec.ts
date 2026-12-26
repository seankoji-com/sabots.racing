import { expect, test, type Page } from "@playwright/test";
import { Vector4 } from "three";
import { createWaterGrid, gridStep, waterGridGLSL } from "../../src/render/water/surface";
import { washGLSL, washLift } from "../../src/render/water/wash";

test("the same water samples stay under a slow pan across a grid boundary", async ({ page }, info) => {
  const quality = info.project.name === "low" ? "low" : "high";
  const step = Number(gridStep(quality).toFixed(6));
  const grid = createWaterGrid(quality);
  const position = grid.getAttribute("position");
  const width = Math.sqrt(position.count);
  // Follow the diagonal so the camera crosses one cell east and one north at once.
  const cells: number[] = [];
  for (let i = 0; i < width; i++) cells.push(position.getX(i), position.getZ((width - 1 - i) * width));
  grid.dispose();

  const [a, b] = await sampleWater(page, {
    cells,
    shader: `#define GRID_STEP ${step.toFixed(6)}
      ${waterGridGLSL}
      uniform vec4 eye;`,
    expression: "waterGridPoint(cell, eye.xy)",
    uniform: "eye",
    inputs: [-0.00002, 0.00002].map(d => [step * 23.5 + d, -step * 31.5 - d, 0, 0]),
  });

  for (const axis of [0, 1]) {
    const centre = step * (axis === 0 ? 23.5 : -31.5);
    const distance = (v: number) => (v - centre) * (axis === 0 ? 1 : -1);
    expect(distance(a[axis])).toBeLessThan(-1150);
    expect(distance(b[b.length - 2 + axis])).toBeGreaterThan(1150);
    // The longest wave fades out by 29.3 m. A 40 micron camera move must not
    // displace any of these samples by even a few millimetres.
    const changes: number[] = [];
    for (let i = 2 + axis; i < a.length; i += 2) {
      if (Math.abs(distance(a[i])) < 30) changes.push(Math.abs(a[i] - b[i - 2]));
    }
    expect(changes.length).toBeGreaterThan(70);
    expect(Math.max(...changes)).toBeLessThan(0.004);
  }
});

test("boats and marks ride the same broken crests the river draws", async ({ page }) => {
  // Two oblique passes, both sides of the wake, including the fading tail.
  const inputs = [[-18, 24, -0.6, 0.8], [22, -16, 0.8, -0.6], [0, 0, 0, 0]];
  const cells: number[] = [];
  for (let x = -24; x <= 24; x += 0.5) {
    for (let z = -24; z <= 24; z += 0.5) cells.push(x, z);
  }
  const samples = await sampleWater(page, {
    cells, shader: washGLSL, uniform: "motor", inputs,
    expression: "vec2(ridgeScale(max(abs(cell.x), abs(cell.y))) * motorWash(cell).x, 0.0)",
  });
  for (const [k, result] of samples.entries()) {
    const motor = new Vector4().fromArray(inputs[k]);
    let error = 0, peak = 0, worst = 0;
    for (let i = 0; i < cells.length; i += 2) {
      const x = cells[i], z = cells[i + 1];
      const lift = washLift(motor, x, z, Math.max(Math.abs(x), Math.abs(z)));
      if (Math.abs(result[i] - lift) > error) {
        error = Math.abs(result[i] - lift);
        worst = i;
      }
      peak = Math.max(peak, result[i]);
    }
    expect(error, `wake ${k} at ${cells[worst]}, ${cells[worst + 1]}`).toBeLessThan(0.001);
    if (motor.lengthSq()) expect(peak).toBeGreaterThan(0.2);
    else expect(peak).toBe(0);
  }
});

// Read the shader's coordinates before projection makes a missed grid
// handover or a mistimed crest look like ordinary camera motion.
function sampleWater(page: Page, probe: {
  cells: number[], shader: string, expression: string, uniform: string, inputs: number[][],
}) {
  return page.evaluate(({ cells, shader, expression, uniform, inputs }) => {
    const gl = document.createElement("canvas").getContext("webgl2")!;
    const program = gl.createProgram()!;
    function attach(type: number, source: string) {
      const part = gl.createShader(type)!;
      gl.shaderSource(part, "#version 300 es\nprecision highp float;\n" + source);
      gl.compileShader(part);
      if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part)!);
      gl.attachShader(program, part);
    }
    attach(gl.VERTEX_SHADER, `
      ${shader}
      layout(location = 0) in vec2 cell;
      out vec2 point;
      void main() {
        point = ${expression};
        gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
      }`);
    attach(gl.FRAGMENT_SHADER, "void main() {}");
    gl.transformFeedbackVaryings(program, ["point"], gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cells), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const result = new Float32Array(cells.length);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, buffer);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, result.byteLength, gl.STREAM_READ);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    const location = gl.getUniformLocation(program, uniform);
    if (!location) throw Error(`Missing uniform ${uniform}`);
    return inputs.map(value => {
      gl.uniform4fv(location, value);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, cells.length / 2);
      gl.endTransformFeedback();
      gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, result);
      if (gl.getError() !== gl.NO_ERROR) throw Error("Could not read the river grid");
      return Array.from(result);
    });
  }, probe);
}
