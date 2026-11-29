// Skyfall Isles — the game loop. Owns the run state, turns input into actions,
// feeds the collapse system and decides when the isle is held or lost.
import { BLOCK, HOTBAR, TUNING, WORLD, AIR, FLAG_PLACED, FLAG_GROWN } from './config.js';
import { World } from './world.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Player, raycastVoxel } from './player.js';
import { CollapseSystem } from './collapse.js';
import { AudioEngine } from './audio.js';
import { Particles } from './particles.js';
import { Hud } from './hud.js';
import { mulberry32 } from './random.js';
import { shotMode, stageShot } from './shots.js';

class Game {
  constructor() {
    this.canvas = document.getElementById('scene');
    this.renderer = new Renderer(this.canvas);
    this.input = new Input(this.canvas);
    this.audio = new AudioEngine();
    this.particles = new Particles();
    this.hud = new Hud({
      start: () => this.startRun(),
      resume: () => this.resumeGame(),
      restart: () => this.startRun(),
    });

    const requestedSeed = Number(new URLSearchParams(location.search).get('seed'));
    this.seed = Number.isSafeInteger(requestedSeed) && requestedSeed > 0 ? requestedSeed : WORLD.seed;

    this.state = 'title';
    this.titleAngle = 0.6;
    this.last = performance.now();
    this.hudClock = 0;

    this.newRun();

    this.input.onPauseKey = () => this.togglePause();
    this.input.onLockLost = () => {
      if (this.state === 'playing') this.pauseGame();
    };
    this.input.onSlot = (index) => this.selectSlot(index);
    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !this.input.locked) this.input.requestLock();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pauseGame();
    });
    document.addEventListener('keydown', (event) => {
      if (event.code === 'Enter' && (this.state === 'won' || this.state === 'lost')) {
        this.startRun();
      }
    });

    this.shot = shotMode();
    if (this.shot) stageShot(this, this.shot);
    else this.hud.showTitle();

    this.frame = this.frame.bind(this);
    window.__skyfall = this; // handy for tinkering from the console
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ run lifecycle

  newRun() {
    this.world = new World(this.seed);
    this.player = new Player(this.world);
    this.particles.reset();
    this.rng = mulberry32(this.seed ^ 0x51ed270b);
    this.collapse = new CollapseSystem(this.world, mulberry32(this.seed ^ 0x0c0ffee1));
    this.repaired = new Set();

    this.inventory = {};
    for (const id of HOTBAR) this.inventory[id] = 0;
    for (const [id, amount] of Object.entries(TUNING.starterKit)) {
      this.inventory[id] = (this.inventory[id] || 0) + amount;
    }
    this.selected = 0;

    this.score = 0;
    this.crystalsFound = 0;
    this.grownCrystals = 0;
    this.integrity = 100;
    this.elapsed = 0;
    this.target = null;
    this.mineKey = '';
    this.mineProgress = 0;
    this.placeCooldown = 0;

    this.growTimer = 0;
    this.glimmerTimer = 0;
    this.lastIntegrityMark = 100;
    this.statsDirty = true;

    this.hud.setInventory(this.inventory, this.selected);
    this.hud.setMining(0);
  }

  startRun() {
    this.audio.start();
    this.audio.resume();
    this.beginRun();
    this.input.requestLock();
  }

  /** Put a fresh isle in play without asking for the pointer (staged scenes). */
  beginRun() {
    this.newRun();
    this.state = 'playing';
    this.hud.showPlaying();
    this.hud.setStats({
      crystals: 0,
      score: 0,
      time: 0,
      integrity: 100,
    });
    this.last = performance.now();
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.keys.clear();
    this.input.releaseLock();
    this.hud.showPaused();
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.hud.hidePaused();
    this.state = 'playing';
    this.input.requestLock();
    this.last = performance.now();
  }

  togglePause() {
    if (this.state === 'playing') this.pauseGame();
    else if (this.state === 'paused') this.resumeGame();
  }

  selectSlot(index) {
    this.selected = ((index % HOTBAR.length) + HOTBAR.length) % HOTBAR.length;
    this.hud.setInventory(this.inventory, this.selected);
  }

  // ------------------------------------------------------------ frame

  frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;

    if (this.frozen) {
      // a staged screenshot scene holds its pose
    } else if (this.state === 'playing') {
      this.updatePlaying(dt);
    } else {
      if (this.state === 'title') this.titleAngle += dt * 0.055;
      this.particles.update(dt * (this.state === 'paused' ? 0 : 1));
      this.previewTimer = (this.previewTimer || 0) + dt;
      if (this.previewTimer > TUNING.crystalGlimmerInterval) {
        this.previewTimer = 0;
        this.spawnGlimmer(true);
      }
    }

    this.render();
    if (this.pendingShotReady) {
      this.pendingShotReady = false;
      window.__shotReady = true;
    }
    this.input.endFrame();
    requestAnimationFrame(this.frame);
  }

  updatePlaying(dt) {
    this.elapsed += dt;

    const look = this.input.takeLook();
    const sensitivity = 0.0022;
    this.player.update(dt, {
      look: { x: look.x * sensitivity, y: look.y * sensitivity },
      forward: this.input.down('KeyW') || this.input.down('ArrowUp'),
      back: this.input.down('KeyS') || this.input.down('ArrowDown'),
      left: this.input.down('KeyA') || this.input.down('ArrowLeft'),
      right: this.input.down('KeyD') || this.input.down('ArrowRight'),
      jump: this.input.down('Space'),
      sprint: this.input.down('ShiftLeft') || this.input.down('ShiftRight'),
    });

    if (this.player.pos.y < TUNING.fallOutY) {
      this.lose('You stepped past the rim and fell into the sky.');
      return;
    }

    const wheel = this.input.takeWheel();
    if (wheel !== 0) this.selectSlot(this.selected + Math.sign(wheel));

    const eye = this.player.eyePosition();
    this.target = raycastVoxel(this.world, eye, this.player.forward(), TUNING.reach);

    this.updateMining(dt);
    if (this.state !== 'playing') return;
    this.updatePlacing(dt);
    if (this.state !== 'playing') return;

    this.updateCollapse(dt);
    if (this.state !== 'playing') return;

    this.updateGrowth(dt);
    this.updateGlimmer(dt);

    this.hudClock += dt;
    if (this.hudClock > 0.08 || this.statsDirty) {
      this.hudClock = 0;
      this.statsDirty = false;
      this.refreshHud();
    }
  }

  refreshHud() {
    this.hud.setStats({
      crystals: this.crystalsFound,
      score: this.score,
      time: this.elapsed,
      integrity: this.integrity,
    });
    this.hud.setInventory(this.inventory, this.selected);
  }

  // ------------------------------------------------------------ mining

  updateMining(dt) {
    const target = this.target;
    if (!this.input.mouseLeft || !target) {
      this.mineProgress = 0;
      this.mineKey = '';
      this.hud.setMining(0);
      return;
    }

    const key = `${target.x},${target.y},${target.z}`;
    if (key !== this.mineKey) {
      this.mineKey = key;
      this.mineProgress = 0;
    }
    this.mineProgress += dt / TUNING.mineTime;
    if (this.mineProgress >= 1) {
      this.mineProgress = 0;
      this.mineKey = '';
      this.breakBlock(target);
      this.hud.setMining(0);
      return;
    }
    this.hud.setMining(this.mineProgress);
  }

  breakBlock(target) {
    const { x, y, z, id } = target;
    if (id === AIR) return;
    const flag = this.world.flagAt(x, y, z);
    this.world.clearBlock(x, y, z);
    this.particles.breakBlock(x, y, z, id);
    this.audio.mine();
    this.score += TUNING.mineScore;
    this.inventory[id] = (this.inventory[id] || 0) + 1;

    if (id === BLOCK.CRYSTAL) {
      if (flag !== FLAG_PLACED) {
        this.crystalsFound++;
        this.score += TUNING.crystalScore;
        this.particles.crystalBurst(x, y, z);
        this.audio.crystal();
        this.world.harvestCrystalAt(x, y, z);
        if (flag === FLAG_GROWN) this.grownCrystals = Math.max(0, this.grownCrystals - 1);
        this.hud.toast(`Sky Crystal recovered — ${this.crystalsFound} / ${TUNING.crystalsToWin}`);
        this.statsDirty = true;
        if (this.crystalsFound >= TUNING.crystalsToWin) {
          this.win();
          return;
        }
      } else {
        this.hud.toast('Sky Crystal picked back up');
      }
    }
    this.statsDirty = true;
  }

  // ------------------------------------------------------------ placing

  updatePlacing(dt) {
    this.placeCooldown = Math.max(0, this.placeCooldown - dt);
    const pressed = this.input.takeRightPress();
    if (!this.input.mouseRight || this.placeCooldown > 0 || !this.target) return;
    const id = HOTBAR[this.selected];
    if ((this.inventory[id] || 0) <= 0) {
      if (pressed) this.hud.toast(`No ${this.blockName(id)} left — mine some`, 'warn');
      return;
    }

    let px = this.target.x + this.target.nx;
    let py = this.target.y + this.target.ny;
    let pz = this.target.z + this.target.nz;

    // Clicking the top of a rim block bridges outward at that level instead of
    // stacking upward: that is how the edge is pushed back. The bridge follows
    // the empty side nearest the direction the player is looking.
    if (this.target.ny === 1 && this.world.isRimColumn(this.target.x, this.target.z)) {
      const facingX = -Math.sin(this.player.yaw);
      const facingZ = -Math.cos(this.player.yaw);
      let best = null;
      let bestScore = -Infinity;
      for (const step of [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }]) {
        const ex = this.target.x + step.x;
        const ez = this.target.z + step.z;
        const ey = this.target.y;
        if (!this.world.inBounds(ex, ey, ez)) continue;
        if (this.world.columnOccupied(ex, ez)) continue;
        if (this.player.intersectsBlock(ex, ey, ez)) continue;
        const score = step.x * facingX + step.z * facingZ;
        if (score < -0.3) continue; // never bridge behind the player
        if (score > bestScore) {
          bestScore = score;
          best = { x: ex, y: ey, z: ez };
        }
      }
      if (best !== null) {
        px = best.x;
        py = best.y;
        pz = best.z;
      }
    }

    if (!this.world.inBounds(px, py, pz)) return;
    if (this.world.get(px, py, pz) !== AIR) return;
    if (this.player.intersectsBlock(px, py, pz)) return;
    if (this.target.distance > TUNING.maxPlaceDistance) return;

    this.world.setBlock(px, py, pz, id, FLAG_PLACED);
    this.world.notePlaced(px, py, pz);
    this.inventory[id]--;
    this.placeCooldown = TUNING.placeCooldown;
    this.audio.place();

    const beyond = !this.world.isOriginalColumn(px, pz);
    // A cell only ever pays integrity once, so place-and-re-mine cannot be
    // farmed to hold a falling isle together forever.
    const cell = `${px},${py},${pz}`;
    if (!this.repaired.has(cell)) {
      this.repaired.add(cell);
      const gain = beyond ? TUNING.edgeIntegrityGain : TUNING.placeIntegrityGain;
      this.integrity = Math.min(100, this.integrity + gain);
    }
    if (beyond) {
      this.score += TUNING.edgePlaceScore;
      this.hud.toast('Edge pushed back  +25');
    }
    this.lastIntegrityMark = this.integrity;
    this.statsDirty = true;
  }

  blockName(id) {
    const names = {
      [BLOCK.TURF]: 'Meadow Turf',
      [BLOCK.LOAM]: 'Loam',
      [BLOCK.CRAG]: 'Crag Rock',
      [BLOCK.TIMBER]: 'Timber Log',
      [BLOCK.LEAF]: 'Canopy Leaf',
      [BLOCK.CRYSTAL]: 'Sky Crystal',
    };
    return names[id] || 'block';
  }

  // ------------------------------------------------------------ collapse

  updateCollapse(dt) {
    const burst = this.collapse.update(dt, this.crystalsFound);
    if (!burst) return;
    for (const b of burst.blocks) {
      this.particles.crumbleBlock(b.x, b.y, b.z, b.id);
    }
    this.integrity = Math.max(0, this.integrity - burst.blocks.length * TUNING.collapseIntegrityCost);
    this.audio.crumble();
    this.statsDirty = true;

    for (const mark of [75, 50, 25]) {
      if (this.lastIntegrityMark > mark && this.integrity <= mark) {
        this.hud.toast(`Isle integrity ${mark}% — build on the rim`, 'warn');
      }
    }
    this.lastIntegrityMark = this.integrity;

    if (this.integrity <= 0) {
      this.lose('The last of the rim slipped into the sky.');
    }
  }

  // ------------------------------------------------------------ crystals

  updateGrowth(dt) {
    this.growTimer += dt;
    if (this.growTimer < TUNING.growPulse) return;
    this.growTimer = 0;
    if (this.grownCrystals >= TUNING.maxGrownCrystals) return;

    const candidates = this.world.standingPlaced();
    if (candidates.length === 0) return;
    const chance = Math.min(0.8, 1 - Math.pow(1 - TUNING.growChance, candidates.length));
    if (this.rng() > chance) return;

    const pick = candidates[Math.floor(this.rng() * candidates.length)];
    if (this.world.growCrystalAt(pick.x, pick.y, pick.z)) {
      this.grownCrystals++;
      this.audio.growCrystal();
      this.hud.toast('A Sky Crystal buds on your build');
      this.statsDirty = true;
    }
  }

  updateGlimmer(dt) {
    this.glimmerTimer += dt;
    if (this.glimmerTimer < TUNING.crystalGlimmerInterval) return;
    this.glimmerTimer = 0;
    this.spawnGlimmer(false);
  }

  /** A sparkle above a buried crystal, so the hunt is fair. */
  spawnGlimmer(anywhere) {
    const crystals = this.world.crystals;
    if (crystals.length === 0) return;
    const crystal = crystals[Math.floor(this.rng() * crystals.length)];
    const top = this.world.columnTop(crystal.x, crystal.z);
    if (top < 0) return;
    if (!anywhere) {
      const eye = this.player.eyePosition();
      const distance = Math.hypot(crystal.x + 0.5 - eye.x, crystal.z + 0.5 - eye.z);
      if (distance > 34) return;
    }
    this.particles.sparkleAt(
      crystal.x + 0.5 + (this.rng() - 0.5) * 0.4,
      top + 1.06,
      crystal.z + 0.5 + (this.rng() - 0.5) * 0.4,
    );
  }

  // ------------------------------------------------------------ end states

  win() {
    this.state = 'won';
    this.input.releaseLock();
    this.hud.setMining(0);
    this.audio.win();
    this.hud.showEnd({
      won: true,
      reason: 'All eight Sky Crystals are yours, and the isle still holds its shape.',
      time: this.elapsed,
      score: this.score,
      crystals: this.crystalsFound,
      integrity: this.integrity,
    });
  }

  lose(reason) {
    if (this.state !== 'playing') return;
    this.state = 'lost';
    this.input.releaseLock();
    this.hud.setMining(0);
    this.audio.lose();
    this.hud.showEnd({
      won: false,
      reason,
      time: this.elapsed,
      score: this.score,
      crystals: this.crystalsFound,
      integrity: this.integrity,
    });
  }

  // ------------------------------------------------------------ drawing

  render() {
    const camera = this.state === 'title' ? this.titleCamera() : this.eyeCamera();
    const target = this.state === 'playing' ? this.target : null;
    this.renderer.render(this.world, camera, target, this.particles.list);
  }

  titleCamera() {
    const angle = this.titleAngle;
    const radius = 27;
    const x = 23.5 + Math.cos(angle) * radius;
    const z = 23.5 + Math.sin(angle) * radius;
    const y = 20;
    const dx = 23.5 - x;
    const dy = 9.4 - y;
    const dz = 23.5 - z;
    const length = Math.hypot(dx, dy, dz) || 1;
    // Aim a little left of the isle, so the title copy sits over open sky and
    // the island itself fills the right of the frame.
    return {
      x,
      y,
      z,
      yaw: Math.atan2(-dx, -dz) + 0.42,
      pitch: Math.asin(dy / length) + 0.03,
    };
  }

  eyeCamera() {
    const eye = this.player.eyePosition();
    return { x: eye.x, y: eye.y, z: eye.z, yaw: this.player.yaw, pitch: this.player.pitch };
  }
}

new Game();
