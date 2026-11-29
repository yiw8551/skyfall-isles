// Skyfall Isles — shared constants: world size, block types, gameplay tuning.
// Everything that a designer would want to nudge lives here.

export const WORLD = {
  sizeX: 48,
  sizeZ: 48,
  sizeY: 16,
  chunkSize: 16,
  seed: 0x5f17a2c3,
  surfaceY: 8,
};

export const AIR = 0;

export const BLOCK = {
  TURF: 1,
  LOAM: 2,
  CRAG: 3,
  TIMBER: 4,
  LEAF: 5,
  CRYSTAL: 6,
};

// Atlas tile indices (see textures.js): 0 turf top, 1 turf side, 2 loam, 3 crag,
// 4 bark, 5 log rings, 6 leaf, 7 crystal.
export const BLOCKS = {
  [BLOCK.TURF]: { name: 'Meadow Turf', tiles: { top: 0, side: 1, bottom: 2 }, swatch: '#77b04e' },
  [BLOCK.LOAM]: { name: 'Loam', tiles: { top: 2, side: 2, bottom: 2 }, swatch: '#8a6240' },
  [BLOCK.CRAG]: { name: 'Crag Rock', tiles: { top: 3, side: 3, bottom: 3 }, swatch: '#8b8e96' },
  [BLOCK.TIMBER]: { name: 'Timber Log', tiles: { top: 5, side: 4, bottom: 5 }, swatch: '#7a5638' },
  [BLOCK.LEAF]: { name: 'Canopy Leaf', tiles: { top: 6, side: 6, bottom: 6 }, swatch: '#3f7a44' },
  [BLOCK.CRYSTAL]: { name: 'Sky Crystal', tiles: { top: 7, side: 7, bottom: 7 }, swatch: '#63dbe8' },
};

// The six hotbar slots, in number-key order.
export const HOTBAR = [BLOCK.TURF, BLOCK.LOAM, BLOCK.CRAG, BLOCK.TIMBER, BLOCK.LEAF, BLOCK.CRYSTAL];

export const TUNING = {
  // movement
  walkSpeed: 4.9,
  sprintSpeed: 6.9,
  jumpSpeed: 8.5,
  gravity: 25,
  airControl: 0.55,
  eyeHeight: 1.62,
  playerRadius: 0.3,
  playerHeight: 1.8,
  spawnLift: 0.02,

  // interaction
  reach: 5.6,
  mineTime: 0.3,
  placeCooldown: 0.16,
  maxPlaceDistance: 5.6,

  // edge collapse
  collapseInterval: 3.2, // seconds between crumble bursts on a fresh isle
  collapseMinInterval: 1.6, // fastest the rim can ever crumble
  collapsePerCrystal: 0.16, // seconds shaved off the interval per crystal found
  collapseColumns: 4, // whole rim columns dropped per burst
  collapseDepth: 8, // blocks taken per column: deep enough to drop it entirely
  collapseIntegrityCost: 0.12, // integrity percent lost per block that falls

  // restoring the isle
  placeIntegrityGain: 1.15, // for a block placed inside the original footprint
  edgeIntegrityGain: 3.0, // for a block placed beyond the original rim
  edgePlaceScore: 25,
  mineScore: 10,
  crystalScore: 150,

  // objective
  crystalsToWin: 8,
  growChance: 0.22, // per placed block per growth pulse
  growPulse: 2.2, // seconds between growth pulses
  maxGrownCrystals: 4,
  starterKit: { [BLOCK.TURF]: 6, [BLOCK.CRAG]: 4 },

  // flavour
  crystalGlimmerInterval: 0.22,
  fallOutY: -22,
};

// Block flags stored beside the voxel id.
export const FLAG_NONE = 0;
export const FLAG_PLACED = 1;
export const FLAG_GROWN = 2;

export const COLORS = {
  skyZenith: [0.16, 0.36, 0.62],
  skyHorizon: [0.74, 0.86, 0.94],
  fog: [0.7, 0.82, 0.92],
  sun: [1.0, 0.93, 0.78],
};
