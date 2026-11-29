// Short-lived bits of the isle: block chips when mining, tumbling debris when
// the rim gives way, and the glimmer that marks a buried Sky Crystal.
import { BLOCKS } from './config.js';
import { mulberry32 } from './random.js';

const MAX_PARTICLES = 700;

export class Particles {
  constructor(seed = 0x1f2e3d4c) {
    this.list = [];
    this.rng = mulberry32(seed);
  }

  reset() {
    this.list.length = 0;
  }

  add(p) {
    if (this.list.length >= MAX_PARTICLES) this.list.shift();
    this.list.push(p);
  }

  sparkleAt(x, y, z) {
    const tile = BLOCKS[6].tiles.side;
    this.add({
      x,
      y,
      z,
      vx: (this.rng() - 0.5) * 0.2,
      vy: 0.55 + this.rng() * 0.5,
      vz: (this.rng() - 0.5) * 0.2,
      life: 1.1 + this.rng() * 0.9,
      maxLife: 2,
      size: 0.1 + this.rng() * 0.07,
      tile,
      color: this.rng() > 0.45 ? [0.62, 0.98, 1.0] : [1.0, 1.0, 0.92],
      glow: true,
      gravity: 0,
      drag: 0.4,
    });
  }

  breakBlock(x, y, z, id) {
    const block = BLOCKS[id];
    const tile = block.tiles.side;
    for (let i = 0; i < 12; i++) {
      const a = this.rng() * Math.PI * 2;
      const speed = 1.2 + this.rng() * 3.0;
      this.add({
        x: x + 0.25 + this.rng() * 0.5,
        y: y + 0.25 + this.rng() * 0.5,
        z: z + 0.25 + this.rng() * 0.5,
        vx: Math.cos(a) * speed,
        vy: 2.2 + this.rng() * 3.4,
        vz: Math.sin(a) * speed,
        life: 0.5 + this.rng() * 0.5,
        maxLife: 1.0,
        size: 0.1 + this.rng() * 0.13,
        tile,
        color: [1, 1, 1],
        glow: false,
        gravity: 18,
        drag: 0.6,
      });
    }
  }

  crumbleBlock(x, y, z, id) {
    const block = BLOCKS[id];
    const tile = block.tiles.side;
    for (let i = 0; i < 6; i++) {
      const a = this.rng() * Math.PI * 2;
      const speed = 0.5 + this.rng() * 1.6;
      this.add({
        x: x + 0.2 + this.rng() * 0.6,
        y: y + 0.2 + this.rng() * 0.6,
        z: z + 0.2 + this.rng() * 0.6,
        vx: Math.cos(a) * speed,
        vy: -0.4 + this.rng() * 0.8,
        vz: Math.sin(a) * speed,
        life: 2.2 + this.rng() * 1.6,
        maxLife: 3.8,
        size: 0.26 + this.rng() * 0.22,
        tile,
        color: [0.94, 0.94, 0.94],
        glow: false,
        gravity: 15,
        drag: 0.15,
      });
    }
  }

  crystalBurst(x, y, z) {
    for (let i = 0; i < 26; i++) {
      const a = this.rng() * Math.PI * 2;
      const speed = 1.4 + this.rng() * 3.6;
      this.add({
        x: x + 0.5,
        y: y + 0.5,
        z: z + 0.5,
        vx: Math.cos(a) * speed,
        vy: 1.5 + this.rng() * 4.5,
        vz: Math.sin(a) * speed,
        life: 0.8 + this.rng() * 0.8,
        maxLife: 1.6,
        size: 0.12 + this.rng() * 0.16,
        tile: BLOCKS[6].tiles.side,
        color: this.rng() > 0.5 ? [0.7, 1, 1] : [1, 1, 0.95],
        glow: true,
        gravity: 3,
        drag: 0.5,
      });
    }
  }

  update(dt) {
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vz *= damp;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
  }
}
