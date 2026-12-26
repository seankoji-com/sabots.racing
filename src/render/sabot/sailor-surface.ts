import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute, Vector3 } from "three";

/**
 * Round the fingers, lips, jaw and other exposed contours for the nearest view.
 * Split a curved edge at the midpoint of its cubic point-normal curve. Both
 * triangles use the same new point, with the same UV and bone weights. Keep
 * the exporter's sharp edges and texture seams, and leave flat spans alone.
 */
export function closeSurface(base: BufferGeometry) {
  const { index } = base;
  if (!index) return base;
  const { position, normal, uv, skinIndex, skinWeight } = base.attributes;
  const pos = Array.from(position.array), norm = Array.from(normal.array), tex = Array.from(uv.array);
  const joints = Array.from(skinIndex.array), weights = Array.from(skinWeight.array);
  const count = position.count, target = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if ((y > 1.196 && y < 1.33 && z < .169) || (Math.abs(x) > .319 && y < .88 && z > .14)) {
      target[i] = 1;
    }
  }

  // A seam has separate indices on its two sides. Split only edges
  // traversed in both directions, including where an island ends.
  const edges = new Set<number>();
  for (let i = 0; i < index.count; i += 3) for (let j = 0; j < 3; j++) {
    const a = index.getX(i + j), b = index.getX(i + (j + 1) % 3);
    if (target[a] && target[b]) edges.add(a * count + b);
  }

  const corners: number[] = [], split = new Map<number, number>();
  const p = new Vector3(), n = new Vector3(), m = new Vector3(), delta = new Vector3();
  function mid(i: number, j: number) {
    if (!edges.has(j * count + i)) return -1;
    const key = Math.min(i, j) * count + Math.max(i, j);
    const existing = split.get(key);
    if (existing !== undefined) return existing;
    p.fromBufferAttribute(position, i);
    delta.fromBufferAttribute(position, j).sub(p);
    n.fromBufferAttribute(normal, i);
    m.fromBufferAttribute(normal, j);
    const a = delta.dot(n) / 8, b = delta.dot(m) / 8;
    if (Math.abs(a) + Math.abs(b) < .000045 || delta.lengthSq() > .025 ** 2 || n.dot(m) < .02) return -1;
    const k = pos.length / 3;
    split.set(key, k);
    p.addScaledVector(delta, .5).addScaledVector(m, b).addScaledVector(n, -a);
    n.add(m).normalize();
    pos.push(p.x, p.y, p.z);
    norm.push(n.x, n.y, n.z);
    tex.push((uv.getX(i) + uv.getX(j)) * .5, (uv.getY(i) + uv.getY(j)) * .5);

    // The endpoints need not use the same four joints.
    const influences = new Map<number, number>();
    for (const v of [i, j]) for (let h = 4 * v; h < 4 * v + 4; h++) {
      if (weights[h]) influences.set(joints[h], (influences.get(joints[h]) ?? 0) + weights[h]);
    }
    const mix = [...influences].sort((l, r) => r[1] - l[1]).slice(0, 4);
    const sum = mix.reduce((s, pair) => s + pair[1], 0);
    for (let h = 0; h < 4; h++) {
      joints.push(mix[h]?.[0] ?? 0);
      weights.push((mix[h]?.[1] ?? 0) / sum);
    }
    return k;
  }

  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const d = mid(a, b), e = mid(b, c), f = mid(c, a);
    if (d >= 0 && e >= 0 && f >= 0) corners.push(a, d, f, d, b, e, f, e, c, d, e, f);
    else if (d >= 0 && e >= 0) corners.push(a, d, c, d, b, e, c, d, e);
    else if (e >= 0 && f >= 0) corners.push(b, e, a, e, c, f, a, e, f);
    else if (f >= 0 && d >= 0) corners.push(c, f, b, f, a, d, b, f, d);
    else if (d >= 0) corners.push(a, d, c, d, b, c);
    else if (e >= 0) corners.push(b, e, a, e, c, a);
    else if (f >= 0) corners.push(c, f, b, f, a, b);
    else corners.push(a, b, c);
  }
  return new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(pos, 3))
    .setAttribute("normal", new Float32BufferAttribute(norm, 3))
    .setAttribute("uv", new Float32BufferAttribute(tex, 2))
    .setAttribute("skinIndex", new Uint16BufferAttribute(joints, 4))
    .setAttribute("skinWeight", new Float32BufferAttribute(weights, 4))
    .setIndex(corners);
}
