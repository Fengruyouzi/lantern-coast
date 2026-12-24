import { LANDMARKS, NPCS, WICKS } from './config.js';
import { clamp, lerpColor } from './math3d.js';
import { getRoadMask, getTerrainHeight, getTerrainNormal } from './terrain.js';

export class MeshBuilder {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.col = [];
  }

  tri(a, b, c, color, normal = null) {
    let n = normal;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      n = [nx / len, ny / len, nz / len];
    }
    this.pos.push(...a, ...b, ...c);
    this.norm.push(...n, ...n, ...n);
    this.col.push(...color, ...color, ...color);
  }

  quad(a, b, c, d, color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  box(cx, cy, cz, sx, sy, sz, color) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2;
    const y0 = cy - sy / 2, y1 = cy + sy / 2;
    const z0 = cz - sz / 2, z1 = cz + sz / 2;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color);
  }

  cylinder(cx, y0, cz, rBottom, rTop, height, segs, color, capTop = true) {
    const y1 = y0 + height;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const p00 = [cx + c0 * rBottom, y0, cz + s0 * rBottom];
      const p10 = [cx + c1 * rBottom, y0, cz + s1 * rBottom];
      const p11 = [cx + c1 * rTop, y1, cz + s1 * rTop];
      const p01 = [cx + c0 * rTop, y1, cz + s0 * rTop];
      this.quad(p00, p10, p11, p01, color);
      if (capTop && rTop > 0.01) {
        this.tri([cx, y1, cz], p01, p11, color, [0, 1, 0]);
      }
    }
  }

  cone(cx, y0, cz, radius, height, segs, color) {
    this.cylinder(cx, y0, cz, radius, 0.02, height, segs, color, false);
  }

  build() {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.norm),
      colors: new Float32Array(this.col),
      vertexCount: this.pos.length / 3,
    };
  }
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function cellHash(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function buildTerrainMesh() {
  const b = new MeshBuilder();
  const half = 125;
  const step = 2.5;
  const sandCol = [0.97, 0.87, 0.64];
  const wetSand = [0.84, 0.72, 0.49];
  const seabedCol = [0.11, 0.46, 0.54];
  const cliffCol = [0.68, 0.62, 0.53];
  const cliffDark = [0.56, 0.52, 0.46];
  const grassTones = [
    [0.36, 0.76, 0.30], // sunlit lime meadow
    [0.23, 0.64, 0.28], // lush emerald grass
    [0.16, 0.52, 0.28], // deep clover patch
  ];
  const pavers = [
    [0.88, 0.81, 0.66],
    [0.80, 0.73, 0.59],
    [0.84, 0.77, 0.62],
  ];
  const curbCol = [0.63, 0.59, 0.52];

  function colorAt(x, z, h, n) {
    if (h < -0.5) return seabedCol;
    if (h < 0.35) return lerpColor(seabedCol, wetSand, clamp((h + 0.5) / 0.85, 0, 1));
    if (h < 1.55) return lerpColor(wetSand, sandCol, clamp((h - 0.35) / 1.2, 0, 1));

    const road = getRoadMask(x, z);
    if (road > 0.38) {
      const idx = Math.floor(cellHash(Math.floor(x / 2.2), Math.floor(z / 2.2)) * pavers.length);
      return pavers[idx];
    }
    if (road > 0.22) return curbCol;

    if (n[1] < 0.83) {
      const pick = cellHash(Math.floor(x / 4), Math.floor(z / 4)) > 0.5;
      return pick ? cliffCol : cliffDark;
    }

    // 3-tone patchwork low-poly grass diorama
    const patch =
      Math.sin(x * 0.08 + 0.4) * Math.cos(z * 0.09 - 0.3) * 0.55 +
      cellHash(Math.floor(x / 6), Math.floor(z / 6)) * 0.45;
    let tone = grassTones[1];
    if (patch > 0.64 || h > 11.5) tone = grassTones[0];
    else if (patch < 0.32) tone = grassTones[2];
    return tone;
  }

  for (let z = -half; z < half; z += step) {
    for (let x = -half; x < half; x += step) {
      const h00 = getTerrainHeight(x, z);
      const h10 = getTerrainHeight(x + step, z);
      const h11 = getTerrainHeight(x + step, z + step);
      const h01 = getTerrainHeight(x, z + step);
      const cx = x + step * 0.5;
      const cz = z + step * 0.5;
      const ch = (h00 + h10 + h11 + h01) * 0.25;
      const cn = getTerrainNormal(cx, cz);
      const col = colorAt(cx, cz, ch, cn);
      b.quad([x, h00, z], [x, h01, z + step], [x + step, h11, z + step], [x + step, h10, z], col);
    }
  }
  return b.build();
}

export function buildWaterMesh() {
  const b = new MeshBuilder();
  const half = 220;
  const step = 5;
  const shoreAt = (x, z) => clamp((getTerrainHeight(x, z) + 4.4) / 5.0, 0, 1);

  for (let z = -half; z < half; z += step) {
    for (let x = -half; x < half; x += step) {
      const s00 = shoreAt(x, z);
      const s10 = shoreAt(x + step, z);
      const s11 = shoreAt(x + step, z + step);
      const s01 = shoreAt(x, z + step);
      b.pos.push(
        x, 0, z, x, 0, z + step, x + step, 0, z + step,
        x, 0, z, x + step, 0, z + step, x + step, 0, z,
      );
      for (let i = 0; i < 6; i++) b.norm.push(0, 1, 0);
      b.col.push(
        s00, 0.5, 0.7, s01, 0.5, 0.7, s11, 0.5, 0.7,
        s00, 0.5, 0.7, s11, 0.5, 0.7, s10, 0.5, 0.7,
      );
    }
  }
  return b.build();
}

function addPineTree(b, x, y, z, scale, tone = 0) {
  const greens = [
    [[0.12, 0.44, 0.26], [0.16, 0.53, 0.30], [0.24, 0.64, 0.33]],
    [[0.15, 0.48, 0.24], [0.22, 0.58, 0.28], [0.32, 0.68, 0.30]],
  ][tone % 2];
  b.cylinder(x, y, z, 0.42 * scale, 0.26 * scale, 2.2 * scale, 6, [0.46, 0.29, 0.17]);
  b.cone(x, y + 1.5 * scale, z, 2.2 * scale, 3.0 * scale, 7, greens[0]);
  b.cone(x, y + 3.1 * scale, z, 1.7 * scale, 2.6 * scale, 7, greens[1]);
  b.cone(x, y + 4.6 * scale, z, 1.1 * scale, 2.2 * scale, 7, greens[2]);
}

function addCypressTree(b, x, y, z, scale) {
  b.cylinder(x, y, z, 0.28 * scale, 0.20 * scale, 2.0 * scale, 6, [0.44, 0.27, 0.16]);
  b.cylinder(x, y + 1.6 * scale, z, 1.05 * scale, 0.78 * scale, 2.8 * scale, 7, [0.14, 0.46, 0.27]);
  b.cone(x, y + 4.4 * scale, z, 0.85 * scale, 2.6 * scale, 7, [0.22, 0.58, 0.31]);
}

function addRoundTree(b, x, y, z, scale, tone = 0) {
  const leaf = tone % 2 === 0 ? [0.32, 0.72, 0.28] : [0.44, 0.76, 0.26];
  b.cylinder(x, y, z, 0.38 * scale, 0.26 * scale, 2.4 * scale, 6, [0.48, 0.31, 0.18]);
  b.box(x, y + 3.1 * scale, z, 2.9 * scale, 2.1 * scale, 2.7 * scale, leaf);
  b.box(x + 0.55 * scale, y + 4.1 * scale, z - 0.3 * scale, 1.9 * scale, 1.4 * scale, 1.8 * scale, [0.48, 0.80, 0.30]);
}

function addFlowerCluster(b, x, y, z, color) {
  b.box(x, y + 0.18, z, 0.55, 0.28, 0.55, [0.20, 0.58, 0.26]);
  b.box(x - 0.16, y + 0.38, z + 0.12, 0.24, 0.22, 0.24, color);
  b.box(x + 0.18, y + 0.36, z - 0.14, 0.22, 0.22, 0.22, [1.0, 0.96, 0.82]);
}

function addCrateAndBarrel(b, x, y, z) {
  b.box(x, y + 0.45, z, 0.92, 0.9, 0.92, [0.68, 0.45, 0.22]);
  b.box(x, y + 0.45, z, 0.96, 0.14, 0.96, [0.46, 0.29, 0.14]);
  b.cylinder(x + 1.05, y, z + 0.25, 0.42, 0.42, 0.98, 8, [0.58, 0.34, 0.18]);
  b.cylinder(x + 1.05, y + 0.22, z + 0.25, 0.45, 0.45, 0.1, 8, [0.26, 0.28, 0.31]);
  b.cylinder(x + 1.05, y + 0.68, z + 0.25, 0.45, 0.45, 0.1, 8, [0.26, 0.28, 0.31]);
}

function addStall(b, x, y, z, awningColor) {
  // Base wooden counter
  b.box(x, y + 0.58, z, 4.1, 1.16, 2.25, [0.58, 0.36, 0.19]);
  b.box(x, y + 1.18, z, 4.35, 0.16, 2.48, [0.76, 0.52, 0.28]);
  // Corner posts
  const posts = [[-1.88, -0.95], [1.88, -0.95], [-1.88, 0.95], [1.88, 0.95]];
  for (const [px, pz] of posts) {
    b.cylinder(x + px, y, z + pz, 0.12, 0.12, 3.35, 5, [0.42, 0.26, 0.15]);
  }
  // Striped 5-band awning
  const cream = [0.98, 0.95, 0.87];
  for (let i = 0; i < 5; i++) {
    const sx = x - 1.84 + i * 0.92;
    const col = i % 2 === 0 ? awningColor : cream;
    b.box(sx, y + 3.42, z, 0.92, 0.34, 3.05, col);
    b.box(sx, y + 3.16, z + 1.48, 0.92, 0.28, 0.12, col);
  }
  // Hanging wooden sign
  b.box(x + 2.15, y + 2.55, z + 0.85, 0.9, 0.55, 0.12, [0.95, 0.84, 0.55]);
  // Market goods
  b.box(x - 1.1, y + 1.46, z, 0.72, 0.44, 0.72, [0.96, 0.62, 0.18]);
  b.box(x - 0.15, y + 1.42, z + 0.12, 0.68, 0.38, 0.68, [0.88, 0.28, 0.24]);
  b.box(x + 0.85, y + 1.48, z - 0.08, 0.74, 0.48, 0.74, [0.22, 0.68, 0.72]);
}

function addLanternString(b, lanterns, x1, y1, z1, x2, y2, z2, count = 6) {
  b.cylinder(x1, y1 - 3.6, z1, 0.14, 0.11, 3.8, 5, [0.36, 0.24, 0.15]);
  b.cylinder(x2, y2 - 3.6, z2, 0.14, 0.11, 3.8, 5, [0.36, 0.24, 0.15]);
  const palette = [
    [1.0, 0.82, 0.36],
    [1.0, 0.52, 0.30],
    [0.98, 0.92, 0.64],
  ];
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const lx = x1 + (x2 - x1) * t;
    const lz = z1 + (z2 - z1) * t;
    const sag = Math.sin(t * Math.PI) * 0.95;
    const ly = y1 + (y2 - y1) * t - sag;
    b.box(lx, ly + 0.12, lz, 0.46, 0.56, 0.46, palette[i % palette.length]);
    lanterns.push([lx, ly + 0.12, lz]);
  }
  // Thin rope segments
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const tm = (t0 + t1) * 0.5;
    const rx = x1 + (x2 - x1) * tm;
    const rz = z1 + (z2 - z1) * tm;
    const ry = y1 + (y2 - y1) * tm - Math.sin(tm * Math.PI) * 0.95 + 0.42;
    b.box(rx, ry, rz, Math.abs(x2 - x1) / segs + 0.1, 0.08, Math.abs(z2 - z1) / segs + 0.1, [0.24, 0.18, 0.14]);
  }
}

function addHarborCottage(b, lanterns, x, y, z, roofColor) {
  // Cream stucco walls
  b.box(x, y + 2.2, z, 6.4, 4.4, 5.2, [0.96, 0.91, 0.80]);
  // Timber base & beams
  b.box(x, y + 0.4, z, 6.7, 0.85, 5.5, [0.54, 0.50, 0.45]);
  b.box(x - 3.15, y + 2.2, z + 2.55, 0.28, 4.4, 0.28, [0.42, 0.26, 0.15]);
  b.box(x + 3.15, y + 2.2, z + 2.55, 0.28, 4.4, 0.28, [0.42, 0.26, 0.15]);
  // Pitched terracotta roof
  b.cone(x, y + 4.35, z, 4.95, 2.9, 4, roofColor);
  // Chimney
  b.box(x + 1.8, y + 5.9, z - 1.2, 0.9, 2.2, 0.9, [0.62, 0.56, 0.50]);
  // Door & glowing framed windows with shutters
  b.box(x, y + 1.25, z + 2.64, 1.3, 2.2, 0.18, [0.46, 0.27, 0.15]);
  b.box(x - 1.85, y + 2.45, z + 2.64, 1.15, 1.15, 0.18, [1.0, 0.86, 0.48]);
  b.box(x + 1.85, y + 2.45, z + 2.64, 1.15, 1.15, 0.18, [1.0, 0.86, 0.48]);
  // Wooden sign board above door
  b.box(x, y + 3.15, z + 2.75, 2.2, 0.52, 0.14, [0.88, 0.72, 0.42]);
  lanterns.push([x - 1.85, y + 2.45, z + 2.9], [x + 1.85, y + 2.45, z + 2.9]);
}

export function buildStaticWorldProps() {
  const b = new MeshBuilder();
  const rng = seededRand(42026);
  const lanterns = [];

  // ---- Harbor Market (south cove) ----
  const m = LANDMARKS[0];
  const my = getTerrainHeight(m.x, m.z);
  b.cylinder(m.x, my - 0.65, m.z, 15.2, 14.6, 0.75, 18, [0.84, 0.78, 0.67]);
  b.cylinder(m.x, my + 0.08, m.z, 14.8, 14.4, 0.12, 18, [0.68, 0.64, 0.56]);
  b.cylinder(m.x, my + 0.12, m.z, 4.2, 4.2, 0.12, 14, [0.91, 0.84, 0.70]);

  // 7 bustling colorful striped market stalls
  addStall(b, m.x - 8.2, my + 0.1, m.z - 5.2, [0.88, 0.24, 0.22]);
  addStall(b, m.x + 8.2, my + 0.1, m.z - 5.2, [0.14, 0.60, 0.72]);
  addStall(b, m.x - 9.2, my + 0.1, m.z + 3.2, [0.96, 0.68, 0.16]);
  addStall(b, m.x + 9.2, my + 0.1, m.z + 3.2, [0.86, 0.34, 0.46]);
  addStall(b, m.x - 4.4, my + 0.1, m.z + 8.8, [0.24, 0.68, 0.42]);
  addStall(b, m.x + 4.4, my + 0.1, m.z + 8.8, [0.36, 0.42, 0.84]);
  addStall(b, m.x + 0.2, my + 0.1, m.z - 9.6, [0.94, 0.46, 0.22]);

  // Cozy Harbor Cottages flanking market plaza
  addHarborCottage(b, lanterns, -18.5, getTerrainHeight(-18.5, 51), 51, [0.84, 0.32, 0.22]);
  addHarborCottage(b, lanterns, 18.2, getTerrainHeight(18.2, 45), 45, [0.20, 0.48, 0.66]);

  // Festive string lanterns draped across market square
  addLanternString(b, lanterns, -8.5, my + 4.2, m.z - 2.0, 8.5, my + 4.2, m.z - 2.0, 6);
  addLanternString(b, lanterns, -9.0, my + 4.2, m.z + 6.5, 9.0, my + 4.2, m.z + 6.5, 6);
  addLanternString(b, lanterns, -4.5, my + 4.3, m.z - 8.0, 4.5, my + 4.3, m.z - 8.0, 5);

  // Foreground crates, barrels & signpost
  addCrateAndBarrel(b, -6.2, my + 0.1, m.z + 11.4);
  addCrateAndBarrel(b, 6.2, my + 0.1, m.z + 11.2);
  addCrateAndBarrel(b, -11.4, my + 0.1, m.z - 1.2);
  addCrateAndBarrel(b, 11.0, my + 0.1, m.z - 1.0);
  b.cylinder(-2.8, my + 0.1, m.z + 11.8, 0.14, 0.12, 2.8, 5, [0.42, 0.26, 0.15]);
  b.box(-2.1, my + 2.35, m.z + 11.8, 1.5, 0.46, 0.14, [0.92, 0.78, 0.48]);
  b.box(-3.4, my + 1.85, m.z + 11.8, 1.4, 0.42, 0.14, [0.88, 0.72, 0.42]);

  // Wooden pier stretching south toward the sail skiff
  b.box(10, 1.0, 62, 6.6, 0.45, 22, [0.60, 0.40, 0.22]);
  for (let pz = 53; pz <= 72; pz += 6) {
    b.cylinder(7.1, -2.5, pz, 0.30, 0.28, 4.3, 6, [0.40, 0.26, 0.15]);
    b.cylinder(12.9, -2.5, pz, 0.30, 0.28, 4.3, 6, [0.40, 0.26, 0.15]);
  }
  addLanternString(b, lanterns, 7.1, 3.8, 60, 12.9, 3.8, 60, 4);
  addLanternString(b, lanterns, 7.1, 3.8, 70, 12.9, 3.8, 70, 4);

  // Market Overlook Arch (near first wick)
  const archX = -15, archZ = 30;
  const archY = getTerrainHeight(archX, archZ);
  b.box(archX - 2.9, archY + 2.7, archZ, 1.15, 5.4, 1.15, [0.74, 0.69, 0.61]);
  b.box(archX + 2.9, archY + 2.7, archZ, 1.15, 5.4, 1.15, [0.74, 0.69, 0.61]);
  b.box(archX, archY + 5.7, archZ, 7.4, 1.1, 1.4, [0.84, 0.77, 0.65]);
  b.box(archX, archY + 6.4, archZ, 1.6, 0.7, 1.55, [0.92, 0.84, 0.68]);
  lanterns.push([archX - 2.9, archY + 4.4, archZ + 0.9], [archX + 2.9, archY + 4.4, archZ + 0.9]);
  addCrateAndBarrel(b, archX + 4.2, archY, archZ + 0.8);

  // ---- Lantern Lighthouse (northern cliff) ----
  const lh = LANDMARKS[3];
  const lhy = getTerrainHeight(lh.x, lh.z);
  b.cylinder(lh.x, lhy - 2.5, lh.z, 8.2, 7.2, 4.4, 14, [0.64, 0.60, 0.54]);
  b.cylinder(lh.x, lhy + 1.9, lh.z, 5.0, 4.35, 5.2, 14, [0.98, 0.95, 0.89]);
  b.cylinder(lh.x, lhy + 7.1, lh.z, 4.35, 3.75, 4.8, 14, [0.90, 0.24, 0.20]);
  b.cylinder(lh.x, lhy + 11.9, lh.z, 3.75, 3.2, 4.8, 14, [0.98, 0.95, 0.89]);
  b.cylinder(lh.x, lhy + 16.7, lh.z, 3.2, 2.75, 4.6, 14, [0.90, 0.24, 0.20]);
  // Spiralling glowing round windows + arched doorway
  b.box(lh.x, lhy + 3.2, lh.z + 4.75, 1.6, 2.4, 0.35, [0.42, 0.25, 0.14]);
  b.box(lh.x - 1.5, lhy + 9.4, lh.z + 3.9, 1.0, 1.15, 0.3, [1.0, 0.86, 0.44]);
  b.box(lh.x + 1.4, lhy + 14.3, lh.z + 3.2, 1.0, 1.15, 0.3, [1.0, 0.86, 0.44]);
  b.cylinder(lh.x, lhy + 21.3, lh.z, 4.2, 4.2, 0.9, 14, [0.16, 0.23, 0.32]);
  b.cylinder(lh.x, lhy + 22.2, lh.z, 2.7, 2.7, 3.6, 14, [1.0, 0.88, 0.48]);
  b.cone(lh.x, lhy + 25.8, lh.z, 3.45, 3.1, 14, [0.16, 0.23, 0.32]);
  lanterns.push([lh.x, lhy + 24.0, lh.z]);

  // ---- Hilltop Windmill (western ridge) ----
  const wm = LANDMARKS[1];
  const wmy = getTerrainHeight(wm.x, wm.z);
  b.cylinder(wm.x, wmy - 2.0, wm.z, 6.2, 5.0, 3.6, 12, [0.62, 0.58, 0.52]);
  b.cylinder(wm.x, wmy + 1.6, wm.z, 5.0, 3.6, 11.6, 12, [0.94, 0.87, 0.72]);
  b.box(wm.x + 3.8, wmy + 3.0, wm.z + 1.8, 1.2, 2.1, 0.4, [0.46, 0.27, 0.15]);
  b.box(wm.x + 3.6, wmy + 7.2, wm.z + 1.9, 1.0, 1.25, 0.35, [1.0, 0.86, 0.46]);
  b.cone(wm.x, wmy + 13.2, wm.z, 4.5, 4.0, 12, [0.76, 0.34, 0.20]);
  addCrateAndBarrel(b, wm.x + 5.8, wmy, wm.z + 3.6);
  lanterns.push([wm.x + 5.0, wmy + 2.8, wm.z + 2.4]);

  // ---- Shipwreck Shoal (eastern lagoon) ----
  const sw = LANDMARKS[2];
  b.box(sw.x, 1.4, sw.z, 14.5, 3.0, 5.2, [0.46, 0.28, 0.16]);
  b.box(sw.x + 6.8, 2.25, sw.z, 4.6, 2.6, 4.2, [0.54, 0.33, 0.19]);
  b.box(sw.x + 2.2, 2.2, sw.z + 2.65, 0.85, 0.85, 0.2, [1.0, 0.84, 0.42]);
  b.box(sw.x - 1.5, 2.2, sw.z + 2.65, 0.85, 0.85, 0.2, [1.0, 0.84, 0.42]);
  b.cylinder(sw.x - 1.5, 2.4, sw.z, 0.46, 0.28, 12.0, 7, [0.38, 0.24, 0.14]);
  b.box(sw.x - 1.5, 9.2, sw.z, 0.28, 5.2, 6.8, [0.96, 0.91, 0.78]);
  b.box(sw.x - 1.5, 11.9, sw.z, 0.26, 0.26, 7.6, [0.42, 0.26, 0.15]);
  b.box(46, 1.25, 16, 16, 0.38, 3.6, [0.60, 0.41, 0.23]);
  lanterns.push([sw.x + 5.8, 3.8, sw.z]);

  // Coastal lantern posts along roads
  const postCoords = [
    [-12, 12], [-8, -8], [-2, -28], [2, -46],
    [-26, 20], [-42, 12], [16, 40], [32, 28],
    [-21, 35], [-10, 39], [6, 36],
  ];
  for (const [px, pz] of postCoords) {
    const py = getTerrainHeight(px, pz);
    if (py < 0.6) continue;
    b.cylinder(px, py, pz, 0.18, 0.14, 3.2, 5, [0.38, 0.26, 0.17]);
    b.box(px, py + 3.35, pz, 0.62, 0.72, 0.62, [1.0, 0.84, 0.40]);
    lanterns.push([px, py + 3.4, pz]);
  }

  // Varied trees (pine, cypress, round sunlit oak)
  let placed = 0;
  for (let i = 0; i < 620 && placed < 138; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 16 + Math.sqrt(rng()) * 88;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    const ty = getTerrainHeight(tx, tz);
    if (ty < 2.1 || ty > 16.5) continue;
    if (getRoadMask(tx, tz) > 0.14) continue;
    // Keep sightline from Harbor Market to Lighthouse & Windmill crisp
    if (tx > -11 && tx < 9 && tz > 12 && tz < 66) continue;
    let tooClose = false;
    for (const lm of LANDMARKS) {
      if (Math.hypot(tx - lm.x, tz - lm.z) < 16.5) tooClose = true;
    }
    if (tooClose) continue;
    const scale = 0.72 + rng() * 0.9;
    const kind = rng();
    if (kind < 0.5) addPineTree(b, tx, ty - 0.15, tz, scale, i);
    else if (kind < 0.76) addRoundTree(b, tx, ty - 0.15, tz, scale * 0.9, i);
    else addCypressTree(b, tx, ty - 0.15, tz, scale * 0.95);
    placed++;
  }

  // Wildflower clusters & mossy boulders
  const flowerCols = [
    [0.98, 0.36, 0.38],
    [1.0, 0.82, 0.24],
    [0.96, 0.58, 0.84],
  ];
  for (let i = 0; i < 95; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 12 + Math.sqrt(rng()) * 80;
    const fx = Math.cos(ang) * rad;
    const fz = Math.sin(ang) * rad;
    const fy = getTerrainHeight(fx, fz);
    if (fy < 1.8 || fy > 15.5 || getRoadMask(fx, fz) > 0.28) continue;
    addFlowerCluster(b, fx, fy, fz, flowerCols[i % flowerCols.length]);
  }
  for (let i = 0; i < 48; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 19 + rng() * 88;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = getTerrainHeight(bx, bz);
    if (by < -0.4 || getRoadMask(bx, bz) > 0.2) continue;
    const s = 1.0 + rng() * 1.9;
    b.box(bx, by + s * 0.35, bz, s * 1.2, s * 0.78, s * 1.08, [0.60, 0.57, 0.51]);
  }

  return {
    mesh: b.build(),
    lanterns,
    lighthouseTop: [lh.x, lhy + 24.0, lh.z],
    windmillHub: [wm.x + 4.1, wmy + 10.6, wm.z],
  };
}

export function buildWindmillBladesMesh() {
  const b = new MeshBuilder();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const dy = Math.sin(a);
    const dz = Math.cos(a);
    for (let s = 1; s <= 7; s++) {
      const dist = s * 1.82;
      b.box(0.28, dy * dist, dz * dist, 0.24, 0.45, 0.45, [0.46, 0.29, 0.16]);
      if (s >= 2) {
        const sy = dy * dist - dz * 1.05;
        const sz = dz * dist + dy * 1.05;
        b.box(0.36, sy, sz, 0.1, 1.72, 1.72, [0.99, 0.94, 0.80]);
      }
    }
  }
  b.cylinder(-0.22, -0.58, 0, 0.74, 0.74, 1.15, 8, [0.36, 0.24, 0.15]);
  return b.build();
}

export function buildCharacterMesh(coatColor, hatColor) {
  const b = new MeshBuilder();
  // Chunky chibi boots
  b.box(-0.26, 0.38, 0, 0.34, 0.76, 0.36, [0.22, 0.20, 0.24]);
  b.box(0.26, 0.38, 0, 0.34, 0.76, 0.36, [0.22, 0.20, 0.24]);
  // Bright chibi tunic/coat
  b.box(0, 1.18, 0, 0.98, 1.02, 0.64, coatColor);
  // Arms
  b.box(-0.62, 1.15, 0, 0.26, 0.66, 0.28, coatColor);
  b.box(0.62, 1.15, 0, 0.26, 0.66, 0.28, coatColor);
  // Coral-orange scarf + tail
  b.box(0, 1.72, 0.08, 1.08, 0.26, 0.72, [0.98, 0.44, 0.20]);
  b.box(0, 1.32, -0.44, 0.36, 0.78, 0.16, [0.98, 0.44, 0.20]);
  // Big expressive chibi head
  b.box(0, 2.24, 0, 0.94, 0.88, 0.86, [0.98, 0.83, 0.69]);
  // Cute dark eyes & rosy cheeks
  b.box(-0.22, 2.24, 0.44, 0.14, 0.18, 0.06, [0.12, 0.14, 0.18]);
  b.box(0.22, 2.24, 0.44, 0.14, 0.18, 0.06, [0.12, 0.14, 0.18]);
  b.box(-0.34, 2.10, 0.43, 0.14, 0.09, 0.05, [0.98, 0.56, 0.54]);
  b.box(0.34, 2.10, 0.43, 0.14, 0.09, 0.05, [0.98, 0.56, 0.54]);
  // Wide explorer hat with gold band
  b.cylinder(0, 2.66, 0, 0.92, 0.92, 0.12, 10, hatColor);
  b.cylinder(0, 2.76, 0, 0.54, 0.44, 0.14, 10, [1.0, 0.82, 0.32]);
  b.cylinder(0, 2.90, 0, 0.48, 0.34, 0.40, 10, hatColor);
  // Glowing hip lantern satchel
  b.box(0.62, 0.88, 0.24, 0.32, 0.42, 0.32, [1.0, 0.88, 0.40]);
  return b.build();
}

export function buildBoatMesh() {
  const b = new MeshBuilder();
  b.box(0, 0.30, 0, 2.7, 0.80, 5.9, [0.60, 0.35, 0.18]);
  b.box(0, 0.58, 2.65, 2.2, 0.64, 1.85, [0.54, 0.31, 0.16]);
  b.box(0, 0.72, 0, 2.22, 0.22, 4.5, [0.78, 0.56, 0.32]);
  b.cylinder(0, 0.72, 0.2, 0.15, 0.11, 5.8, 6, [0.40, 0.24, 0.14]);
  b.box(0, 3.7, 0.35, 0.15, 3.9, 3.2, [0.99, 0.96, 0.88]);
  b.box(0, 1.85, 0.35, 0.17, 0.46, 3.24, [0.88, 0.30, 0.22]);
  b.box(0, 1.35, 3.05, 0.40, 0.46, 0.40, [1.0, 0.88, 0.42]);
  return b.build();
}

export function buildWickMesh() {
  const b = new MeshBuilder();
  b.cone(0, 0.15, 0, 0.88, 1.45, 6, [0.30, 1.0, 0.92]);
  b.cone(0, 0.15, 0, 0.88, -1.3, 6, [0.18, 0.84, 0.92]);
  b.cylinder(0, 1.65, 0, 0.38, 0.38, 0.18, 8, [1.0, 0.86, 0.36]);
  return b.build();
}

export function buildBeaconBeamMesh() {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 1.1, 13.5, 118, 14, [1.0, 0.89, 0.46], false);
  return b.build();
}

export function buildRouteMarkerMesh() {
  const b = new MeshBuilder();
  b.cone(0, 0, 0, 0.56, 1.15, 6, [1.0, 0.86, 0.26]);
  return b.build();
}

export function buildCloudsMesh() {
  const b = new MeshBuilder();
  const rng = seededRand(90210);
  const cream = [1.0, 0.97, 0.93];
  const peach = [1.0, 0.88, 0.78];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + rng() * 0.25;
    const rad = 82 + rng() * 58;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    const cy = 44 + rng() * 20;
    const s = 1.0 + rng() * 0.75;
    b.box(cx, cy, cz, 12 * s, 3.6 * s, 6.2 * s, peach);
    b.box(cx - 3.6 * s, cy + 2.2 * s, cz, 6.6 * s, 3.2 * s, 5.2 * s, cream);
    b.box(cx + 2.4 * s, cy + 2.8 * s, cz + 0.6 * s, 7.6 * s, 3.8 * s, 5.6 * s, cream);
    b.box(cx + 6.0 * s, cy + 1.4 * s, cz - 0.5 * s, 5.2 * s, 2.6 * s, 4.4 * s, peach);
  }
  return b.build();
}

export function buildParticleMesh() {
  const b = new MeshBuilder();
  b.cone(0, 0, 0, 0.16, 0.22, 4, [1.0, 0.92, 0.54]);
  b.cone(0, 0, 0, 0.16, -0.22, 4, [1.0, 0.86, 0.42]);
  return b.build();
}

export function getNpcPositions() {
  return NPCS.map((n) => ({ ...n, y: getTerrainHeight(n.x, n.z) }));
}

export function getWickPositions() {
  return WICKS.map((w) => ({ ...w, y: Math.max(getTerrainHeight(w.x, w.z), 1.4) + 1.6 }));
}
