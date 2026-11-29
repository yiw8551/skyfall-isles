// The twist: the isle's rim gives way. Every few seconds a handful of exposed
// outer blocks break loose and fall into the sky. Player-placed blocks are
// never taken, so building outward is how you hold the edge.
import { TUNING, AIR, BLOCK, FLAG_NONE } from './config.js';
import { shuffle } from './random.js';

export class CollapseSystem {
  constructor(world, rng) {
    this.world = world;
    this.rng = rng;
    this.reset();
  }

  reset() {
    this.interval = TUNING.collapseInterval;
    this.timer = TUNING.collapseInterval * 0.7;
    this.bursts = 0;
  }

  update(dt, crystalsFound) {
    this.interval = Math.max(
      TUNING.collapseMinInterval,
      TUNING.collapseInterval - crystalsFound * TUNING.collapsePerCrystal,
    );
    this.timer += dt;
    if (this.timer < this.interval) return null;
    this.timer -= this.interval;
    return this.crumble();
  }

  /** One burst of falling rim blocks, or null when the rim is all player work. */
  crumble() {
    const rim = this.world.rimColumns();
    if (rim.length === 0) return null;
    shuffle(this.rng, rim);

    const removed = [];
    let columns = 0;
    for (const col of rim) {
      if (columns >= TUNING.collapseColumns) break;
      if (this.world.collapsibleTop(col.x, col.z) === null) continue;
      columns++;
      // A whole rim column gives way at once: the silhouette visibly retreats
      // instead of the isle merely thinning at its lip.
      const top = this.world.columnTop(col.x, col.z);
      for (let y = top, taken = 0; y >= 0 && taken < TUNING.collapseDepth; y--) {
        const id = this.world.get(col.x, y, col.z);
        if (id === AIR) continue;
        if (id === BLOCK.CRYSTAL) break;
        if (this.world.flagAt(col.x, y, col.z) !== FLAG_NONE) break;
        this.world.clearBlock(col.x, y, col.z);
        removed.push({ x: col.x, y, z: col.z, id });
        taken++;
      }
    }

    if (removed.length === 0) return null;
    this.bursts++;
    return { blocks: removed };
  }
}
