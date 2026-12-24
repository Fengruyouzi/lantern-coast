import { ISLAND_RADIUS, ROAD_SEGMENTS, SEA_LEVEL } from './config.js';
import { clamp, lerp, smoothstep, vec3Normalize } from './math3d.js';

function distToSegment(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const len2 = vx * vx + vz * vz || 1;
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / len2, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export function getRoadDistance(x, z) {
  let best = Infinity;
  for (const poly of ROAD_SEGMENTS) {
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i];
      const b = poly[i + 1];
      const d = distToSegment(x, z, a[0], a[1], b[0], b[1]);
      if (d < best) best = d;
    }
  }
  return best;
}

export function getRoadMask(x, z) {
  const d = getRoadDistance(x, z);
  return 1 - smoothstep(2.4, 4.6, d);
}

function gaussian(x, z, cx, cz, radius, height) {
  const d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
  return height * Math.exp(-d2 / (radius * radius));
}

export function getTerrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);

  const coastWarp =
    11 * Math.sin(angle * 2 + 0.6) +
    7 * Math.cos(angle * 3 - 0.5) +
    4 * Math.sin(angle * 5 + 1.2);

  const baseFalloff = 1 - smoothstep(68 + coastWarp, 108 + coastWarp * 0.65, r);
  let h = -3.8 + baseFalloff * 8.6;

  // Rolling coastal hills
  h +=
    (Math.sin(x * 0.045) * Math.cos(z * 0.048) * 2.2 +
      Math.sin((x + z) * 0.07) * 0.9) *
    baseFalloff;

  // Northern Lighthouse high cliff
  h += gaussian(x, z, 4, -62, 34, 15.5);

  // Western Windmill ridge
  h += gaussian(x, z, -58, 4, 28, 9.8);

  // Gentle eastern lagoon carve with sandbar to Shipwreck Shoal
  h -= gaussian(x, z, 46, 18, 22, 5.2);
  h += gaussian(x, z, 68, 10, 14, 4.8);
  h += gaussian(x, z, 54, 12, 11, 2.2);

  // Harbor Market southern bay opening
  h -= gaussian(x, z, 12, 74, 22, 4.6);

  // Flatten Harbor Market plaza
  const marketMask = 1 - smoothstep(11, 21, Math.hypot(x - 0, z - 50));
  h = lerp(h, 2.6, marketMask * 0.9);

  // Flatten Windmill plateau
  const millMask = 1 - smoothstep(8, 16, Math.hypot(x + 58, z - 4));
  h = lerp(h, 11.4, millMask * 0.85);

  // Flatten Lighthouse summit
  const lightMask = 1 - smoothstep(8, 16, Math.hypot(x - 4, z + 62));
  h = lerp(h, 17.8, lightMask * 0.9);

  // Keep roads smooth
  const roadMask = getRoadMask(x, z);
  if (roadMask > 0.01 && h > -0.3) {
    h = lerp(h, Math.max(h, 1.35), roadMask * 0.28);
  }

  // Deep ocean floor outside island radius
  const outer = smoothstep(ISLAND_RADIUS - 18, ISLAND_RADIUS + 14, r);
  h = lerp(h, -7.5, outer);

  return h;
}

export function getTerrainNormal(x, z) {
  const e = 0.8;
  const hL = getTerrainHeight(x - e, z);
  const hR = getTerrainHeight(x + e, z);
  const hD = getTerrainHeight(x, z - e);
  const hU = getTerrainHeight(x, z + e);
  return vec3Normalize([hL - hR, 2 * e, hD - hU]);
}

export function getSurfaceInfo(x, z) {
  const height = getTerrainHeight(x, z);
  const normal = getTerrainNormal(x, z);
  const road = getRoadMask(x, z);
  let biome = 'grass';
  if (height < SEA_LEVEL + 0.1) biome = 'water';
  else if (road > 0.45 && height > 0.6) biome = 'road';
  else if (height < 1.85) biome = 'sand';
  else if (normal[1] < 0.82 || height > 15.8) biome = 'cliff';
  return { height, normal, biome, road, walkable: height > -0.25 };
}
