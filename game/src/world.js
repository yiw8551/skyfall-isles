// The isle itself: voxel storage, deterministic generation and rim queries.
// Blocks live in one flat Uint8Array; a second array remembers how each block
// got there (natural, player-placed, grown crystal) because the edge collapse
// only ever takes natural ground.
import { WORLD, AIR, BLOCK, FLAG_NONE, FLAG_PLACED, FLAG_GROWN } from './config.js';
import { mulberry32, hash2, randInt } from './random.js';

export class World {
  constructor(seed = WORLD.seed) {
    this.sx = WORLD.sizeX;
    this.sz = WORLD.sizeZ;
    this.sy = WORLD.sizeY;
    this.chunk = WORLD.chunkSize;
    this.chunksX = Math.ceil(this.sx / this.chunk);
    this.chunksZ = Math.ceil(this.sz / this.chunk);
    this.volume = this.sx * this.sy * this.sz;
    this.blocks = new Uint8Array(this.volume);
    this.flags = new Uint8Array(this.volume);
    this.original = new Uint8Array(this.sx * this.sz);
    this.dirty = new Set();
    this.crystals = [];
    this.placed = [];
    this.spawn = { x: 24.5, y: 10, z: 24.5 };
    this.rng = mulberry32(seed);
    this.generate(seed);
    this.markAllDirty();
  }

  // ------------------------------------------------------------ access

  index(x, y, z) {
    return x + z * this.sx + y * this.sx * this.sz;
  }

  inBounds(x, y, z) {
    return x >= 0 && x < this.sx && y >= 0 && y < this.sy && z >= 0 && z < this.sz;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return AIR;
    return this.blocks[this.index(x, y, z)];
  }

  flagAt(x, y, z) {
    if (!this.inBounds(x, y, z)) return FLAG_NONE;
    return this.flags[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  setBlock(x, y, z, id, flag = FLAG_NONE) {
    if (!this.inBounds(x, y, z)) return false;
    const i = this.index(x, y, z);
    this.blocks[i] = id;
    this.flags[i] = flag;
    this.markDirty(x, z);
    return true;
  }

  clearBlock(x, y, z) {
    return this.setBlock(x, y, z, AIR, FLAG_NONE);
  }

  // ------------------------------------------------------------ chunks

  markDirty(x, z) {
    const cx = Math.floor(x / this.chunk);
    const cz = Math.floor(z / this.chunk);
    this.dirty.add(cz * this.chunksX + cx);
    // a block right on a chunk seam changes its neighbour's silhouette too
    if (x % this.chunk === 0 && cx > 0) this.dirty.add(cz * this.chunksX + cx - 1);
    if (x % this.chunk === this.chunk - 1 && cx < this.chunksX - 1) this.dirty.add(cz * this.chunksX + cx + 1);
    if (z % this.chunk === 0 && cz > 0) this.dirty.add((cz - 1) * this.chunksX + cx);
    if (z % this.chunk === this.chunk - 1 && cz < this.chunksZ - 1) this.dirty.add((cz + 1) * this.chunksX + cx);
  }

  markAllDirty() {
    for (let cz = 0; cz < this.chunksZ; cz++) {
      for (let cx = 0; cx < this.chunksX; cx++) this.dirty.add(cz * this.chunksX + cx);
    }
  }

  takeDirty() {
    const out = this.dirty;
    this.dirty = new Set();
    return out;
  }

  // ------------------------------------------------------------ columns

  columnOccupied(x, z) {
    if (x < 0 || x >= this.sx || z < 0 || z >= this.sz) return false;
    for (let y = 0; y < this.sy; y++) {
      if (this.get(x, y, z) !== AIR) return true;
    }
    return false;
  }

  /** Highest solid y in a column, or -1 when the column is pure sky. */
  columnTop(x, z) {
    for (let y = this.sy - 1; y >= 0; y--) {
      if (this.get(x, y, z) !== AIR) return y;
    }
    return -1;
  }

  /** Is this occupied column at the isle's outer rim? */
  isRimColumn(x, z) {
    if (!this.columnOccupied(x, z)) return false;
    return (
      !this.columnOccupied(x + 1, z) ||
      !this.columnOccupied(x - 1, z) ||
      !this.columnOccupied(x, z + 1) ||
      !this.columnOccupied(x, z - 1)
    );
  }

  isOriginalColumn(x, z) {
    if (x < 0 || x >= this.sx || z < 0 || z >= this.sz) return false;
    return this.original[x + z * this.sx] === 1;
  }

  /** Columns at the outer rim: occupied, with an empty column beside them. */
  rimColumns() {
    const out = [];
    for (let z = 0; z < this.sz; z++) {
      for (let x = 0; x < this.sx; x++) {
        if (!this.columnOccupied(x, z)) continue;
        if (
          !this.columnOccupied(x + 1, z) ||
          !this.columnOccupied(x - 1, z) ||
          !this.columnOccupied(x, z + 1) ||
          !this.columnOccupied(x, z - 1)
        ) {
          out.push({ x, z });
        }
      }
    }
    return out;
  }

  /** The topmost natural, non-crystal block of a column, or null. */
  collapsibleTop(x, z) {
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (id === AIR) continue;
      const flag = this.flagAt(x, y, z);
      if (flag === FLAG_PLACED) return null; // player builds shelter the ground
      if (id === BLOCK.CRYSTAL) return null; // never lose a crystal to the sky
      return { x, y, z, id };
    }
    return null;
  }

  // ------------------------------------------------------------ player changes

  harvestCrystalAt(x, y, z) {
    const i = this.crystals.findIndex((c) => c.x === x && c.y === y && c.z === z);
    if (i >= 0) this.crystals.splice(i, 1);
  }

  notePlaced(x, y, z) {
    this.placed.push({ x, y, z });
    if (this.placed.length > 160) this.placed.shift();
  }

  /** Placed blocks that are still standing, for the crystal growth pulse. */
  standingPlaced() {
    return this.placed.filter((p) => this.get(p.x, p.y, p.z) !== AIR && this.flagAt(p.x, p.y, p.z) === FLAG_PLACED);
  }

  growCrystalAt(x, y, z) {
    if (this.get(x, y, z) === AIR) return false;
    return this.setBlock(x, y, z, BLOCK.CRYSTAL, FLAG_GROWN);
  }

  // ------------------------------------------------------------ generation

  generate(seed) {
    const rng = mulberry32(seed ^ 0x9e3779b9);
    const cx = (this.sx - 1) / 2;
    const cz = (this.sz - 1) / 2;
    this.centerX = cx;
    this.centerZ = cz;

    const radiusAt = (angle) =>
      19.8 +
      1.4 * Math.sin(3 * angle + 0.8) +
      0.9 * Math.sin(5 * angle + 2.4) +
      0.5 * Math.sin(8 * angle + 4.1);

    for (let z = 0; z < this.sz; z++) {
      for (let x = 0; x < this.sx; x++) {
        const dx = x - cx;
        const dz = z - cz;
        const dist = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        if (dist > radiusAt(angle)) continue;

        const roll = Math.sin(x * 0.36 + 1.7) * Math.cos(z * 0.33 + 0.4);
        const topY = WORLD.surfaceY + (roll > 0.55 ? 1 : 0);
        const thickness = dist < 9.5 ? 7 : dist < 14 ? 6 : dist < 18 ? 5 : 4;
        const bottomY = Math.max(1, topY - thickness);

        for (let y = bottomY; y <= topY; y++) {
          let id;
          if (y === topY) id = hash2(x, z, 7) > 0.88 ? BLOCK.CRAG : BLOCK.TURF;
          else if (y >= topY - 2) id = BLOCK.LOAM;
          else id = BLOCK.CRAG;
          this.blocks[this.index(x, y, z)] = id;
        }
        this.original[x + z * this.sx] = 1;

        // a few crag teeth hanging under the isle
        if (hash2(x, z, 9) > 0.94 && bottomY > 1) {
          this.blocks[this.index(x, bottomY - 1, z)] = BLOCK.CRAG;
        }
      }
    }

    this.trees = [];
    this.plantTrees(rng);
    this.placeCrystals(rng);

    const spawnTop = this.columnTop(24, 24);
    this.spawn = { x: 24.5, y: spawnTop + 1 + 0.02, z: 24.5 };

    // Crumble only touches natural ground; placed blocks are marked as they go.
  }

  plantTrees(rng) {
    const spots = [];
    let attempts = 0;
    while (spots.length < 5 && attempts < 400) {
      attempts++;
      const angle = rng() * Math.PI * 2;
      const dist = 4 + rng() * 10.5;
      const x = Math.round(this.centerX + Math.cos(angle) * dist);
      const z = Math.round(this.centerZ + Math.sin(angle) * dist);
      if (x < 2 || x > this.sx - 3 || z < 2 || z > this.sz - 3) continue;
      if (Math.hypot(x - 24, z - 24) < 3.5) continue;
      const top = this.columnTop(x, z);
      if (top < 0) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 5)) continue;
      spots.push({ x, z, top });
      this.growTree(rng, x, top, z);
    }
  }

  growTree(rng, x, top, z) {
    const height = 3 + randInt(rng, 2);
    for (let i = 1; i <= height; i++) {
      if (top + i < this.sy) this.blocks[this.index(x, top + i, z)] = BLOCK.TIMBER;
    }
    const crownY = top + height;
    for (let dy = -1; dy <= 2; dy++) {
      const radius = dy <= 0 ? 2 : 1;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (dx * dx + dz * dz > radius * radius + 1) continue;
          if (dx === 0 && dz === 0 && dy <= 0) continue;
          const wx = x + dx;
          const wy = crownY + dy;
          const wz = z + dz;
          if (!this.inBounds(wx, wy, wz)) continue;
          if (this.get(wx, wy, wz) !== AIR) continue;
          this.blocks[this.index(wx, wy, wz)] = BLOCK.LEAF;
        }
      }
    }
    // one leaf block keeps the trunk from being a bare pole
    if (this.inBounds(x, crownY + 1, z) && this.get(x, crownY + 1, z) === AIR) {
      this.blocks[this.index(x, crownY + 1, z)] = BLOCK.LEAF;
    }
    this.trees.push({ x, z });
  }

  placeCrystals(rng) {
    // every crystal sits under at least one block of turf, so none is a free find
    const depths = [1, 1, 2, 3, 2, 1, 2, 3];
    const chosen = [];
    let attempts = 0;
    while (chosen.length < depths.length && attempts < 900) {
      attempts++;
      const angle = rng() * Math.PI * 2;
      const dist = 2.5 + rng() * 11.5;
      const x = Math.round(this.centerX + Math.cos(angle) * dist);
      const z = Math.round(this.centerZ + Math.sin(angle) * dist);
      if (x < 1 || x >= this.sx - 1 || z < 1 || z >= this.sz - 1) continue;
      if (!this.original[x + z * this.sx]) continue;
      if (this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) continue;
      if (chosen.some((c) => Math.hypot(c.x - x, c.z - z) < 5.5)) continue;
      const top = this.columnTop(x, z);
      if (top < 0) continue;
      chosen.push({ x, z, top });
    }

    chosen.forEach((spot, i) => {
      const depth = depths[i % depths.length];
      let y = Math.min(spot.top - 1, spot.top - depth);
      // do not bury the crystal in the leaf litter or a tree trunk
      while (y > 0 && (this.get(spot.x, y, spot.z) === BLOCK.LEAF || this.get(spot.x, y, spot.z) === BLOCK.TIMBER)) y--;
      if (y <= 0) return;
      this.blocks[this.index(spot.x, y, spot.z)] = BLOCK.CRYSTAL;
      this.flags[this.index(spot.x, y, spot.z)] = FLAG_NONE;
      this.crystals.push({ x: spot.x, y, z: spot.z });
    });
  }
}
