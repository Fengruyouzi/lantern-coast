export const ISLAND_RADIUS = 132;
export const SEA_LEVEL = 0;

export const LANDMARKS = [
  {
    id: 'market',
    name: 'Harbor Market',
    short: 'Market',
    x: 0,
    z: 50,
    discoverRadius: 24,
    color: '#f29f58',
  },
  {
    id: 'windmill',
    name: 'Hilltop Windmill',
    short: 'Windmill',
    x: -58,
    z: 4,
    discoverRadius: 24,
    color: '#e8d7a5',
  },
  {
    id: 'shipwreck',
    name: 'Shipwreck Shoal',
    short: 'Wreck',
    x: 68,
    z: 10,
    discoverRadius: 26,
    color: '#63d2d6',
  },
  {
    id: 'lighthouse',
    name: 'Lantern Lighthouse',
    short: 'Lighthouse',
    x: 4,
    z: -62,
    discoverRadius: 24,
    color: '#ffd76a',
  },
];

export const BOAT_SPAWN = { x: 18, z: 69, yaw: -0.9 };
export const PLAYER_SPAWN = { x: -4, z: 60, yaw: Math.PI };

export const NPCS = [
  {
    id: 'mara',
    name: 'Keeper Mara',
    role: 'Harbor Warden',
    initial: 'M',
    x: -2,
    z: 46,
    yaw: 0.15,
    coatColor: [0.84, 0.36, 0.24],
    hatColor: [0.18, 0.27, 0.38],
  },
  {
    id: 'pip',
    name: 'Sailor Pip',
    role: 'Dockhand',
    initial: 'P',
    x: 11,
    z: 62,
    yaw: -0.7,
    coatColor: [0.18, 0.56, 0.62],
    hatColor: [0.92, 0.78, 0.42],
  },
  {
    id: 'bram',
    name: 'Miller Bram',
    role: 'Windmill Keeper',
    initial: 'B',
    x: -52,
    z: 11,
    yaw: 0.9,
    coatColor: [0.46, 0.58, 0.29],
    hatColor: [0.58, 0.39, 0.22],
  },
];

export const WICKS = [
  {
    id: 'wick-market',
    name: 'Archway Wick',
    hint: 'Market Overlook Arch',
    x: -15,
    z: 30,
  },
  {
    id: 'wick-windmill',
    name: 'Gale Wick',
    hint: 'Hilltop Windmill Ridge',
    x: -58,
    z: -8,
  },
  {
    id: 'wick-shipwreck',
    name: 'Tide Wick',
    hint: 'Shipwreck Shoal',
    x: 68,
    z: 10,
  },
];

export const ROAD_SEGMENTS = [
  [
    [0, 56],
    [-6, 42],
    [-14, 30],
    [-26, 20],
    [-42, 12],
    [-58, 4],
  ],
  [
    [-14, 30],
    [-12, 12],
    [-8, -8],
    [-2, -28],
    [2, -46],
    [4, -60],
  ],
  [
    [0, 50],
    [16, 40],
    [32, 28],
    [44, 18],
    [56, 13],
    [68, 10],
  ],
  [
    [-58, 4],
    [-42, -14],
    [-26, -30],
    [-10, -44],
    [4, -56],
  ],
];

export const LIGHTING = {
  day: {
    skyTop: [0.16, 0.44, 0.78],
    skyHorizon: [0.74, 0.89, 0.96],
    sunColor: [1.0, 0.94, 0.8],
    sunDir: [0.55, 0.72, 0.42],
    ambient: [0.46, 0.56, 0.66],
    fogColor: [0.68, 0.84, 0.92],
    fogDensity: 0.0046,
    waterDeep: [0.07, 0.34, 0.52],
    waterShallow: [0.18, 0.67, 0.71],
  },
  twilight: {
    skyTop: [0.11, 0.14, 0.36],
    skyHorizon: [0.95, 0.54, 0.31],
    sunColor: [1.0, 0.64, 0.32],
    sunDir: [-0.62, 0.24, -0.74],
    ambient: [0.31, 0.28, 0.42],
    fogColor: [0.78, 0.49, 0.36],
    fogDensity: 0.0052,
    waterDeep: [0.06, 0.16, 0.31],
    waterShallow: [0.22, 0.44, 0.52],
  },
};
