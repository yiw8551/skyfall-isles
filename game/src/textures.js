// Every texture in Skyfall Isles is painted here, pixel by pixel, into one
// 64x64 canvas atlas (4x4 tiles of 16x16). No image files, no network.
import { hash2 } from './random.js';

export const TILE_SIZE = 16;
export const ATLAS_TILES = 4;
export const ATLAS_SIZE = TILE_SIZE * ATLAS_TILES;

let cachedAtlas = null;

/** The atlas canvas, painted once and shared by the renderer and the HUD. */
export function atlasCanvas() {
  if (cachedAtlas) return cachedAtlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(ATLAS_SIZE, ATLAS_SIZE);
  const data = image.data;

  const put = (tile, x, y, rgb) => {
    const tx = (tile % ATLAS_TILES) * TILE_SIZE + x;
    const ty = Math.floor(tile / ATLAS_TILES) * TILE_SIZE + y;
    const i = (ty * ATLAS_SIZE + tx) * 4;
    data[i] = rgb[0];
    data[i + 1] = rgb[1];
    data[i + 2] = rgb[2];
    data[i + 3] = 255;
  };

  paintTurfTop(put);
  paintTurfSide(put);
  paintLoam(put);
  paintCrag(put);
  paintTimberSide(put);
  paintTimberTop(put);
  paintLeaf(put);
  paintCrystal(put);

  ctx.putImageData(image, 0, 0);
  cachedAtlas = canvas;
  return canvas;
}

// ---------------------------------------------------------------- painters

const GRASS = [102, 150, 82];
const GRASS_DARK = [84, 128, 68];
const GRASS_LIGHT = [124, 174, 98];
const SOIL = [126, 90, 58];
const SOIL_DARK = [100, 68, 42];
const SOIL_LIGHT = [150, 112, 76];

function paintTurfTop(put) {
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const n = hash2(x, y, 11);
      const soft = hash2(Math.floor(x / 3), Math.floor(y / 3), 14);
      let c = GRASS;
      if (n < 0.26) c = GRASS_DARK;
      else if (n > 0.84) c = GRASS_LIGHT;
      if (soft > 0.82 && n > 0.5) c = GRASS_LIGHT;
      if (n > 0.975) c = [138, 188, 110];
      put(0, x, y, c);
    }
  }
  // a few short blades that catch the light
  for (let i = 0; i < 7; i++) {
    const x = Math.floor(hash2(i, 3, 12) * TILE_SIZE);
    const y = Math.floor(hash2(i, 9, 13) * (TILE_SIZE - 3));
    put(0, x, y, [168, 214, 134]);
    put(0, x, y + 1, [150, 198, 118]);
  }
}

function paintTurfSide(put) {
  for (let x = 0; x < TILE_SIZE; x++) {
    const lip = 3 + Math.floor(hash2(x, 0, 21) * 4);
    for (let y = 0; y < TILE_SIZE; y++) {
      if (y < lip) {
        const n = hash2(x, y, 22);
        put(1, x, y, n > 0.55 ? GRASS_DARK : n < 0.12 ? GRASS_LIGHT : GRASS);
      } else {
        const n = hash2(x, y, 23);
        let c = SOIL;
        if (n < 0.3) c = SOIL_DARK;
        else if (n > 0.84) c = SOIL_LIGHT;
        put(1, x, y, c);
      }
    }
    // grass roots dribbling down the lip
    if (hash2(x, 7, 24) > 0.68) put(1, x, lip, GRASS_DARK);
  }
}

function paintLoam(put) {
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const n = hash2(x, y, 31);
      let c = SOIL;
      if (n < 0.3) c = SOIL_DARK;
      else if (n > 0.82) c = SOIL_LIGHT;
      put(2, x, y, c);
    }
  }
  for (let i = 0; i < 5; i++) {
    const x = 1 + Math.floor(hash2(i, 2, 32) * (TILE_SIZE - 3));
    const y = 1 + Math.floor(hash2(i, 5, 33) * (TILE_SIZE - 3));
    put(2, x, y, [108, 100, 92]);
    put(2, x + 1, y, [118, 110, 100]);
    put(2, x, y + 1, [96, 88, 80]);
  }
}

function paintCrag(put) {
  const ROCK = [128, 131, 139];
  const ROCK_DARK = [100, 103, 112];
  const ROCK_LIGHT = [156, 160, 168];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const n = hash2(x, y, 41);
      let c = ROCK;
      if (n < 0.32) c = ROCK_DARK;
      else if (n > 0.8) c = ROCK_LIGHT;
      put(3, x, y, c);
    }
  }
  // two hairline cracks, so stone never looks like flat noise
  const draw = (x0, y0, len, salt) => {
    let x = x0;
    let y = y0;
    for (let i = 0; i < len; i++) {
      if (x >= 0 && x < TILE_SIZE && y >= 0 && y < TILE_SIZE) put(3, x, y, [80, 83, 92]);
      x += hash2(i, salt, 42) > 0.4 ? 1 : 0;
      y += hash2(i, salt, 43) > 0.45 ? 1 : 0;
    }
  };
  draw(2, 2, 11, 1);
  draw(11, 5, 9, 2);
}

function paintTimberSide(put) {
  const BARK = [104, 74, 48];
  const BARK_DARK = [82, 56, 35];
  const BARK_LIGHT = [128, 96, 64];
  for (let x = 0; x < TILE_SIZE; x++) {
    const tone = hash2(x, 0, 51);
    for (let y = 0; y < TILE_SIZE; y++) {
      const n = hash2(x, y, 52);
      let c = BARK;
      if (tone < 0.3) c = BARK_DARK;
      else if (tone > 0.75) c = BARK_LIGHT;
      if (n < 0.18) c = BARK_DARK;
      put(4, x, y, c);
    }
  }
  for (let i = 0; i < 2; i++) {
    const kx = 3 + Math.floor(hash2(i, 1, 53) * 10);
    const ky = 3 + Math.floor(hash2(i, 2, 54) * 10);
    for (let d = 0; d < 3; d++) {
      put(4, kx, ky + d, [70, 47, 29]);
      put(4, kx + 1, ky + d, [70, 47, 29]);
      put(4, kx + 2, ky + d, [92, 64, 40]);
    }
  }
}

function paintTimberTop(put) {
  const cx = 7.5;
  const cy = 7.5;
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const d = Math.hypot(x - cx, y - cy);
      const ring = Math.floor(d + hash2(x, y, 61) * 0.7);
      let c = ring % 3 === 0 ? [138, 104, 66] : ring % 3 === 1 ? [166, 132, 88] : [150, 118, 78];
      if (d > 6.6) c = [96, 70, 44];
      if (d < 1.2) c = [88, 62, 38];
      put(5, x, y, c);
    }
  }
}

function paintLeaf(put) {
  const LEAF = [60, 118, 76];
  const LEAF_DARK = [40, 90, 58];
  const LEAF_DEEP = [30, 70, 46];
  const LEAF_LIGHT = [92, 156, 96];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const n = hash2(x, y, 71);
      const clump = hash2(Math.floor(x / 4), Math.floor(y / 4), 72);
      let c = LEAF;
      if (clump < 0.28) c = LEAF_DARK;
      else if (clump > 0.76) c = LEAF_LIGHT;
      if (n < 0.2) c = LEAF_DEEP;
      else if (n > 0.9) c = LEAF_LIGHT;
      put(6, x, y, c);
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = Math.floor(hash2(i, 4, 73) * TILE_SIZE);
    const y = Math.floor(hash2(i, 8, 74) * TILE_SIZE);
    put(6, x, y, [120, 184, 116]);
  }
}

function paintCrystal(put) {
  const CYAN = [74, 194, 216];
  const CYAN_DARK = [34, 112, 144];
  const CYAN_LIGHT = [148, 230, 245];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      // three broad facets, so a crystal block reads as cut glass, not noise
      const n = hash2(x, y, 81);
      let c = CYAN;
      if (x + y < 9) c = CYAN_LIGHT;
      else if (x - y > 5) c = CYAN_DARK;
      if ((x + y) % 9 === 0) c = CYAN_DARK;
      if (n < 0.05) c = [214, 250, 255];
      // bevel the tile edges: lit at the top-left, deep at the bottom-right
      if (x === 0 || y === 0) c = CYAN_LIGHT;
      if (x === TILE_SIZE - 1 || y === TILE_SIZE - 1) c = CYAN_DARK;
      put(7, x, y, c);
    }
  }
  put(7, 5, 4, [236, 255, 255]);
  put(7, 4, 5, [214, 250, 255]);
  put(7, 10, 8, [226, 255, 255]);
  put(7, 3, 10, [190, 246, 252]);
}

// ---------------------------------------------------------------- UVs and icons

/** The atlas UV rectangle of one tile, inset half a texel to stop bleeding. */
export function tileUVRect(tile) {
  const tx = (tile % ATLAS_TILES) * TILE_SIZE;
  const ty = Math.floor(tile / ATLAS_TILES) * TILE_SIZE;
  return {
    u0: (tx + 0.5) / ATLAS_SIZE,
    u1: (tx + TILE_SIZE - 0.5) / ATLAS_SIZE,
    v0: (ty + 0.5) / ATLAS_SIZE,
    v1: (ty + TILE_SIZE - 0.5) / ATLAS_SIZE,
  };
}

/** A crisp isometric block icon canvas for the hotbar, drawn from the atlas. */
export function blockIcon(block, size = 48) {
  const atlas = atlasCanvas();
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const tiles = block.tiles;
  const cx = size * 0.5;
  const h = size / 3;

  const face = (tile, matrix, dark) => {
    const tx = (tile % ATLAS_TILES) * TILE_SIZE;
    const ty = Math.floor(tile / ATLAS_TILES) * TILE_SIZE;
    ctx.save();
    ctx.setTransform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]);
    ctx.drawImage(atlas, tx, ty, TILE_SIZE, TILE_SIZE, 0, 0, 1, 1);
    if (dark > 0) {
      ctx.globalAlpha = dark;
      ctx.fillStyle = '#0b1a22';
      ctx.fillRect(0, 0, 1, 1);
    }
    ctx.restore();
  };

  // left face: origin (0,h), u = (cx,h), v = (0,h)
  face(tiles.side, [cx, h, 0, h, 0, h], 0.26);
  // right face: origin (cx,2h), u = (cx,-h), v = (0,h)
  face(tiles.side, [cx, -h, 0, h, cx, 2 * h], 0.42);
  // top face: origin (cx,0), u = (cx,h), v = (-cx,h)
  face(tiles.top, [cx, h, -cx, h, cx, 0], 0);

  return canvas;
}
