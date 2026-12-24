import { LANDMARKS, NPCS, WICKS } from './config.js';
import { clamp, lerp, lerpColor } from './math3d.js';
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

export function buildTerrainMesh() {
  const b = new MeshBuilder();
  const half = 128;
  const step = 4;
  const sandCol = [0.91, 0.82, 0.6];
  const grassLow = [0.27, 0.59, 0.29];
  const grassHigh = [0.41, 0.68, 0.31];
  const roadCol = [0.76, 0.69, 0.55];
  const cliffCol = [0.54, 0.52, 0.48];
  const seabedCol = [0.16, 0.42, 0.46];

  function colorAt(x, z, h, n) {
    const road = getRoadMask(x, z);
    if (h < -0.5) return seabedCol;
    if (h < 1.55) {
      const t = clamp((h + 0.5) / 2.05, 0, 1);
      return lerpColor(seabedCol, sandCol, t);
    }
    if (road > 0.38) {
      return lerpColor(grassLow, roadCol, clamp((road - 0.38) / 0.3, 0, 1));
    }
    if (n[1] < 0.83) return cliffCol;
    const t = clamp((h - 1.55) / 14, 0, 1);
    const wave = 0.04 * Math.sin(x * 0.14) * Math.cos(z * 0.14);
    return [
      lerp(grassLow[0], grassHigh[0], t) + wave,
      lerp(grassLow[1], grassHigh[1], t) + wave,
      lerp(grassLow[2], grassHigh[2], t),
    ];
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
  const step = 10;
  const col = [0.14, 0.56, 0.68];
  for (let z = -half; z < half; z += step) {
    for (let x = -half; x < half; x += step) {
      b.quad([x, 0, z], [x, 0, z + step], [x + step, 0, z + step], [x + step, 0, z], col);
    }
  }
  return b.build();
}

function addPineTree(b, x, y, z, scale) {
  b.cylinder(x, y, z, 0.42 * scale, 0.28 * scale, 2.2 * scale, 6, [0.43, 0.29, 0.19]);
  b.cone(x, y + 1.6 * scale, z, 2.1 * scale, 3.0 * scale, 7, [0.15, 0.42, 0.26]);
  b.cone(x, y + 3.2 * scale, z, 1.6 * scale, 2.6 * scale, 7, [0.19, 0.49, 0.29]);
  b.cone(x, y + 4.7 * scale, z, 1.05 * scale, 2.1 * scale, 7, [0.24, 0.56, 0.31]);
}

function addStall(b, x, y, z, awningColor, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const off = (lx, ly, lz) => [x + lx * c - lz * s, y + ly, z + lx * s + lz * c];
  b.box(x, y + 0.55, z, 4.0, 1.1, 2.2, [0.56, 0.38, 0.22]);
  const posts = [[-1.8, -0.9], [1.8, -0.9], [-1.8, 0.9], [1.8, 0.9]];
  for (const [px, pz] of posts) {
    const p = off(px, 0, pz);
    b.cylinder(p[0], p[1], p[2], 0.12, 0.12, 3.2, 5, [0.42, 0.28, 0.17]);
  }
  b.box(x, y + 3.25, z, 4.5, 0.38, 2.9, awningColor);
  b.box(x, y + 3.48, z, 3.2, 0.2, 2.94, [0.97, 0.94, 0.86]);
  b.box(x - 0.9, y + 1.35, z, 0.7, 0.5, 0.7, [0.88, 0.65, 0.25]);
  b.box(x + 0.8, y + 1.35, z, 0.75, 0.5, 0.75, [0.82, 0.34, 0.28]);
}

export function buildStaticWorldProps() {
  const b = new MeshBuilder();
  const rng = seededRand(42026);
  const lanterns = [];

  // ---- Harbor Market (south cove) ----
  const m = LANDMARKS[0];
  const my = getTerrainHeight(m.x, m.z);
  b.cylinder(m.x, my - 0.6, m.z, 13.5, 13.0, 0.7, 16, [0.76, 0.72, 0.64]);
  addStall(b, m.x - 8, my + 0.1, m.z - 5, [0.82, 0.28, 0.24]);
  addStall(b, m.x + 8, my + 0.1, m.z - 5, [0.18, 0.58, 0.62]);
  addStall(b, m.x - 9, my + 0.1, m.z + 4, [0.91, 0.67, 0.22]);
  addStall(b, m.x + 9, my + 0.1, m.z + 4, [0.76, 0.34, 0.44]);

  // Wooden pier stretching south toward the sail skiff
  b.box(10, 1.0, 62, 6.2, 0.45, 22, [0.55, 0.38, 0.22]);
  for (let pz = 53; pz <= 72; pz += 6) {
    b.cylinder(7.4, -2.5, pz, 0.28, 0.28, 4.1, 6, [0.38, 0.26, 0.16]);
    b.cylinder(12.6, -2.5, pz, 0.28, 0.28, 4.1, 6, [0.38, 0.26, 0.16]);
  }
  lanterns.push([7.4, 2.7, 72], [12.6, 2.7, 72], [m.x - 4, my + 2.8, m.z - 10], [m.x + 4, my + 2.8, m.z - 10]);

  // Market Overlook Arch (near first wick)
  const archX = -15, archZ = 30;
  const archY = getTerrainHeight(archX, archZ);
  b.box(archX - 2.6, archY + 2.6, archZ, 0.9, 5.2, 0.9, [0.68, 0.65, 0.59]);
  b.box(archX + 2.6, archY + 2.6, archZ, 0.9, 5.2, 0.9, [0.68, 0.65, 0.59]);
  b.box(archX, archY + 5.4, archZ, 6.8, 0.9, 1.2, [0.78, 0.72, 0.62]);

  // ---- Lantern Lighthouse (northern cliff) ----
  const lh = LANDMARKS[3];
  const lhy = getTerrainHeight(lh.x, lh.z);
  b.cylinder(lh.x, lhy - 2.5, lh.z, 7.6, 6.8, 4.2, 12, [0.58, 0.56, 0.52]);
  b.cylinder(lh.x, lhy + 1.7, lh.z, 4.8, 4.2, 5.0, 12, [0.95, 0.93, 0.88]);
  b.cylinder(lh.x, lhy + 6.7, lh.z, 4.2, 3.6, 4.6, 12, [0.84, 0.28, 0.22]);
  b.cylinder(lh.x, lhy + 11.3, lh.z, 3.6, 3.1, 4.8, 12, [0.95, 0.93, 0.88]);
  b.cylinder(lh.x, lhy + 16.1, lh.z, 3.1, 2.7, 4.6, 12, [0.84, 0.28, 0.22]);
  b.cylinder(lh.x, lhy + 20.7, lh.z, 3.9, 3.9, 0.85, 12, [0.18, 0.24, 0.31]);
  b.cylinder(lh.x, lhy + 21.55, lh.z, 2.5, 2.5, 3.4, 12, [0.98, 0.85, 0.45]);
  b.cone(lh.x, lhy + 24.95, lh.z, 3.2, 2.9, 12, [0.18, 0.24, 0.31]);
  lanterns.push([lh.x, lhy + 23.2, lh.z]);

  // ---- Hilltop Windmill (western ridge) ----
  const wm = LANDMARKS[1];
  const wmy = getTerrainHeight(wm.x, wm.z);
  b.cylinder(wm.x, wmy - 2.0, wm.z, 5.6, 4.6, 3.4, 10, [0.56, 0.54, 0.5]);
  b.cylinder(wm.x, wmy + 1.4, wm.z, 4.6, 3.4, 11.2, 10, [0.88, 0.82, 0.69]);
  b.cone(wm.x, wmy + 12.6, wm.z, 4.2, 3.8, 10, [0.58, 0.33, 0.2]);
  lanterns.push([wm.x + 4.8, wmy + 2.6, wm.z + 2.2]);

  // ---- Shipwreck Shoal (eastern lagoon) ----
  const sw = LANDMARKS[2];
  b.box(sw.x, 1.35, sw.z, 13.5, 2.8, 4.8, [0.42, 0.27, 0.16]);
  b.box(sw.x + 6.4, 2.1, sw.z, 4.2, 2.2, 3.8, [0.48, 0.31, 0.19]);
  b.cylinder(sw.x - 1.5, 2.4, sw.z, 0.42, 0.28, 11.2, 7, [0.38, 0.25, 0.15]);
  b.box(sw.x - 1.5, 8.6, sw.z, 0.25, 4.8, 6.2, [0.92, 0.88, 0.76]);
  b.box(sw.x - 1.5, 11.2, sw.z, 0.24, 0.24, 7.2, [0.4, 0.26, 0.16]);
  // Wooden footbridge from east coast to sandbar
  b.box(46, 1.25, 16, 16, 0.38, 3.6, [0.58, 0.41, 0.24]);
  lanterns.push([sw.x + 5.5, 3.6, sw.z]);

  // Coastal lantern posts along roads
  const postCoords = [
    [-12, 12], [-8, -8], [-2, -28], [2, -46],
    [-26, 20], [-42, 12], [16, 40], [32, 28],
  ];
  for (const [px, pz] of postCoords) {
    const py = getTerrainHeight(px, pz);
    if (py < 0.6) continue;
    b.cylinder(px, py, pz, 0.18, 0.14, 3.0, 5, [0.35, 0.26, 0.19]);
    b.box(px, py + 3.15, pz, 0.55, 0.65, 0.55, [1.0, 0.83, 0.42]);
    lanterns.push([px, py + 3.2, pz]);
  }

  // Stylized pine & cypress trees across meadows and ridges
  let placed = 0;
  for (let i = 0; i < 420 && placed < 96; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 18 + Math.sqrt(rng()) * 86;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    const ty = getTerrainHeight(tx, tz);
    if (ty < 2.2 || ty > 16.5) continue;
    if (getRoadMask(tx, tz) > 0.15) continue;
    let tooClose = false;
    for (const lm of LANDMARKS) {
      if (Math.hypot(tx - lm.x, tz - lm.z) < 17) tooClose = true;
    }
    if (tooClose) continue;
    addPineTree(b, tx, ty - 0.15, tz, 0.82 + rng() * 0.58);
    placed++;
  }

  // Scattered boulders
  for (let i = 0; i < 42; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 20 + rng() * 88;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = getTerrainHeight(bx, bz);
    if (by < -0.5 || getRoadMask(bx, bz) > 0.2) continue;
    const s = 1.2 + rng() * 2.2;
    b.box(bx, by + s * 0.35, bz, s * 1.2, s * 0.8, s * 1.1, [0.56, 0.55, 0.52]);
  }

  return { mesh: b.build(), lanterns, lighthouseTop: [lh.x, lhy + 23.2, lh.z], windmillHub: [wm.x + 3.7, wmy + 10.4, wm.z] };
}

export function buildWindmillBladesMesh() {
  const b = new MeshBuilder();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const dy = Math.sin(a);
    const dz = Math.cos(a);
    // Wooden arm + canvas sail
    for (let s = 1; s <= 6; s++) {
      const dist = s * 1.65;
      b.box(0.25, dy * dist, dz * dist, 0.22, 0.42, 0.42, [0.44, 0.29, 0.17]);
      if (s >= 2) {
        const sy = dy * dist - dz * 0.9;
        const sz = dz * dist + dy * 0.9;
        b.box(0.32, sy, sz, 0.08, 1.45, 1.45, [0.96, 0.91, 0.78]);
      }
    }
  }
  b.cylinder(-0.2, -0.5, 0, 0.65, 0.65, 1.0, 8, [0.35, 0.24, 0.15]);
  return b.build();
}

export function buildCharacterMesh(coatColor, hatColor) {
  const b = new MeshBuilder();
  // Legs / boots
  b.box(-0.22, 0.42, 0, 0.26, 0.84, 0.28, [0.22, 0.22, 0.26]);
  b.box(0.22, 0.42, 0, 0.26, 0.84, 0.28, [0.22, 0.22, 0.26]);
  // Coat / torso
  b.box(0, 1.28, 0, 0.78, 0.98, 0.48, coatColor);
  // Scarf
  b.box(0, 1.78, 0.08, 0.86, 0.22, 0.56, [0.92, 0.45, 0.22]);
  // Flowing scarf tail
  b.box(0, 1.42, -0.34, 0.28, 0.68, 0.12, [0.92, 0.45, 0.22]);
  // Head
  b.box(0, 2.12, 0, 0.52, 0.52, 0.5, [0.96, 0.81, 0.68]);
  // Wide explorer hat
  b.cylinder(0, 2.34, 0, 0.68, 0.68, 0.1, 8, hatColor);
  b.cylinder(0, 2.44, 0, 0.34, 0.24, 0.38, 8, hatColor);
  // Hip lantern satchel
  b.box(0.46, 1.05, 0.12, 0.26, 0.34, 0.26, [1.0, 0.86, 0.42]);
  return b.build();
}

export function buildBoatMesh() {
  const b = new MeshBuilder();
  b.box(0, 0.28, 0, 2.6, 0.78, 5.8, [0.58, 0.35, 0.18]);
  b.box(0, 0.55, 2.6, 2.1, 0.62, 1.8, [0.52, 0.31, 0.16]);
  b.box(0, 0.68, 0, 2.15, 0.2, 4.4, [0.75, 0.54, 0.32]);
  // Mast & crisp sail
  b.cylinder(0, 0.7, 0.2, 0.14, 0.1, 5.6, 6, [0.38, 0.24, 0.14]);
  b.box(0, 3.6, 0.35, 0.14, 3.8, 3.0, [0.97, 0.94, 0.86]);
  b.box(0, 1.8, 0.35, 0.16, 0.42, 3.04, [0.85, 0.33, 0.22]);
  // Bow lantern
  b.box(0, 1.3, 3.0, 0.35, 0.42, 0.35, [1.0, 0.86, 0.42]);
  return b.build();
}

export function buildWickMesh() {
  const b = new MeshBuilder();
  b.cone(0, 0.1, 0, 0.65, 1.1, 6, [0.35, 0.98, 0.9]);
  b.cone(0, 0.1, 0, 0.65, -1.0, 6, [0.22, 0.8, 0.85]);
  b.cylinder(0, 1.25, 0, 0.28, 0.28, 0.14, 8, [1.0, 0.84, 0.4]);
  return b.build();
}

export function buildBeaconBeamMesh() {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 0.8, 9.5, 92, 12, [1.0, 0.88, 0.48], false);
  return b.build();
}

export function buildRouteMarkerMesh() {
  const b = new MeshBuilder();
  b.cone(0, 0, 0, 0.42, 0.9, 6, [1.0, 0.84, 0.34]);
  return b.build();
}

export function getNpcPositions() {
  return NPCS.map((n) => ({ ...n, y: getTerrainHeight(n.x, n.z) }));
}

export function getWickPositions() {
  return WICKS.map((w) => ({ ...w, y: Math.max(getTerrainHeight(w.x, w.z), 1.4) + 1.5 }));
}
