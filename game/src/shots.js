// Screenshot staging. `?shot=start|play|build|end&seed=N` builds a scene with
// the game's own systems (world, player, particles, HUD), holds it still, and
// sets window.__shotReady once a frame has been drawn. Nothing here changes how
// the game plays; it only poses it for the camera.
import { AIR, BLOCK, FLAG_PLACED, TUNING } from './config.js';

const SCENES = ['start', 'play', 'build', 'end'];

export function shotMode() {
  const value = new URLSearchParams(location.search).get('shot');
  return SCENES.includes(value) ? value : null;
}

export function stageShot(game, scene) {
  // Mesh every chunk before posing, so the first frames are not half-built.
  game.renderer.refreshChunks(game.world, 64);

  if (scene === 'start') {
    game.state = 'title';
    game.titleAngle = 2.32;
    for (let i = 0; i < 5; i++) game.spawnGlimmer(true);
    game.frozen = true;
    game.pendingShotReady = true;
    return;
  }

  game.beginRun();
  game.renderer.refreshChunks(game.world, 64);

  if (scene === 'play') posePlay(game);
  else if (scene === 'build') poseBuild(game);
  else poseEnd(game);

  game.frozen = true;
  game.pendingShotReady = true;
}

// ---------------------------------------------------------------- helpers

function step(game, seconds) {
  const dt = 1 / 60;
  const frames = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < frames; i++) game.updatePlaying(dt);
}

/**
 * Find a stretch of rim with an open, tree-free approach, so the shot looks out
 * over the edge instead of into a canopy. Faces straight outward.
 */
function openRimSpot(game) {
  const world = game.world;
  const cx = world.centerX;
  const cz = world.centerZ;
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    let rim = null;
    for (let d = 24; d >= 3; d -= 0.25) {
      const x = Math.round(cx + dirX * d);
      const z = Math.round(cz + dirZ * d);
      if (world.columnOccupied(x, z)) {
        rim = { x, z, d };
        break;
      }
    }
    if (!rim || rim.d < 12) continue;

    // The approach and the rim must sit at one level: a terrace in between
    // would hide the edge and the drop beyond it.
    const sx = Math.round(cx + dirX * (rim.d - 4));
    const sz = Math.round(cz + dirZ * (rim.d - 4));
    const level = world.columnTop(sx, sz);
    if (level < 0) continue;

    let clear = true;
    for (let k = 0; k <= 5 && clear; k++) {
      const x = Math.round(cx + dirX * (rim.d - k));
      const z = Math.round(cz + dirZ * (rim.d - k));
      const top = world.columnTop(x, z);
      if (top !== level) clear = false;
      const id = world.get(x, top, z);
      if (id === BLOCK.TIMBER || id === BLOCK.LEAF) clear = false;
      if (world.get(x, top + 1, z) !== AIR) clear = false;
    }
    // and nothing taller beside the approach, or a terrace wall fills the shot
    for (let side = -1; side <= 1 && clear; side += 2) {
      for (let k = 0; k <= 4 && clear; k++) {
        const x = Math.round(cx + dirX * (rim.d - k) - dirZ * side * 2);
        const z = Math.round(cz + dirZ * (rim.d - k) + dirX * side * 2);
        if (world.columnTop(x, z) > level) clear = false;
      }
    }
    // open sky beyond the rim, so the build/fall in the shot has a clear backdrop
    for (let k = 1; k <= 6 && clear; k++) {
      for (let side = -2; side <= 2 && clear; side++) {
        const x = Math.round(cx + dirX * (rim.d + k) - dirZ * side);
        const z = Math.round(cz + dirZ * (rim.d + k) + dirX * side);
        if (world.columnTop(x, z) > level) clear = false;
      }
    }
    if (!clear) continue;

    return {
      x: sx,
      z: sz,
      y: level + 1,
      level,
      dirX,
      dirZ,
      yaw: Math.atan2(-dirX, -dirZ),
      rim,
    };
  }
  return null;
}

function place(game, x, y, z, id) {
  if (!game.world.inBounds(x, y, z)) return;
  if (game.world.get(x, y, z) !== AIR) return;
  game.world.setBlock(x, y, z, id, FLAG_PLACED);
  game.world.notePlaced(x, y, z);
}

// ---------------------------------------------------------------- scenes

/** Mid-game: on the rim, a bridge pushed outward, the edge starting to give. */
function posePlay(game) {
  const spot = openRimSpot(game);
  if (!spot) return;

  game.player.pos = { x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 };
  game.player.vel = { x: 0, y: 0, z: 0 };
  game.player.yaw = spot.yaw + 0.06;
  game.player.pitch = -0.24;

  // a crag walkway pushed out past the original rim, with a crystal at its end
  const deck = spot.level;
  for (let k = 1; k <= 4; k++) {
    const bx = spot.rim.x + Math.round(spot.dirX * k);
    const bz = spot.rim.z + Math.round(spot.dirZ * k);
    place(game, bx, deck, bz, BLOCK.CRAG);
  }
  place(game, spot.rim.x + Math.round(spot.dirX * 4), deck + 1, spot.rim.z + Math.round(spot.dirZ * 4), BLOCK.CRYSTAL);

  // the rim gives way either side of the walkway, with the debris caught falling
  for (const side of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const x = spot.rim.x + Math.round(spot.dirX * k - spot.dirZ * side * 2);
      const z = spot.rim.z + Math.round(spot.dirZ * k + spot.dirX * side * 2);
      const top = game.world.columnTop(x, z);
      if (top < 0) continue;
      const id = game.world.get(x, top, z);
      if (id === AIR || id === BLOCK.CRYSTAL || game.world.flagAt(x, top, z) !== 0) continue;
      game.world.clearBlock(x, top, z);
      game.particles.crumbleBlock(x, top, z, id);
      game.integrity -= TUNING.collapseIntegrityCost;
    }
  }

  game.score = 1180;
  game.crystalsFound = 5;
  game.elapsed = 96;
  game.integrity = 82;
  game.inventory[BLOCK.TURF] = 3;
  game.inventory[BLOCK.CRAG] = 2;
  game.inventory[BLOCK.TIMBER] = 4;
  game.inventory[BLOCK.CRYSTAL] = 1;
  game.hud.setInventory(game.inventory, 1);
  game.hud.setStats({ crystals: 5, score: 1180, time: 96, integrity: 82 });
  game.hud.toast('Edge pushed back  +25');

  step(game, 0.22); // let the debris fall a little and the raycast settle
  game.state = 'playing';
  const shown = Math.round(game.integrity);
  game.hud.setStats({ crystals: 5, score: 1180, time: 96.2, integrity: shown });
  game.hud.showPlaying();
}

/** Late game: a walkway pushed out over the sky, crystals growing on it. */
function poseBuild(game) {
  const spot = openRimSpot(game);
  if (!spot) return;

  game.player.pos = { x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 };
  game.player.vel = { x: 0, y: 0, z: 0 };
  game.player.yaw = spot.yaw + 0.16;
  game.player.pitch = -0.26;

  // a deck pushed out over the void, with crystals growing on it
  const base = spot.level;
  const px = Math.round(-spot.dirZ);
  const pz = Math.round(spot.dirX);
  const ax = Math.round(spot.dirX);
  const az = Math.round(spot.dirZ);
  const deckX = spot.rim.x + spot.dirX * 4.2;
  const deckZ = spot.rim.z + spot.dirZ * 4.2;
  for (let across = -1; across <= 1; across++) {
    for (let along = -1; along <= 1; along++) {
      const x = Math.round(deckX + px * across + ax * along);
      const z = Math.round(deckZ + pz * across + az * along);
      place(game, x, base, z, across === 0 && along === 0 ? BLOCK.TURF : BLOCK.CRAG);
    }
  }
  // a short jetty back to the isle, so the deck is clearly built outward
  for (let k = 1; k <= 3; k++) {
    place(game, spot.rim.x + Math.round(spot.dirX * k), base, spot.rim.z + Math.round(spot.dirZ * k), BLOCK.TIMBER);
  }
  const crystalA = { x: Math.round(deckX + px), z: Math.round(deckZ + pz) };
  const crystalB = { x: Math.round(deckX - ax), z: Math.round(deckZ - az) };
  place(game, crystalA.x, base + 1, crystalA.z, BLOCK.CRYSTAL);
  place(game, crystalB.x, base + 1, crystalB.z, BLOCK.CRYSTAL);
  place(game, Math.round(deckX + ax), base + 1, Math.round(deckZ + az), BLOCK.TIMBER);
  place(game, Math.round(deckX + ax), base + 2, Math.round(deckZ + az), BLOCK.LEAF);

  game.score = 1740;
  game.crystalsFound = 6;
  game.grownCrystals = 2;
  game.elapsed = 78;
  game.integrity = 88;
  game.inventory[BLOCK.TURF] = 5;
  game.inventory[BLOCK.CRAG] = 7;
  game.inventory[BLOCK.TIMBER] = 2;
  game.inventory[BLOCK.LEAF] = 1;
  game.inventory[BLOCK.CRYSTAL] = 0;
  game.hud.setInventory(game.inventory, 2);
  game.hud.setStats({ crystals: 6, score: 1740, time: 78, integrity: 88 });
  game.hud.toast('A Sky Crystal buds on your build');

  step(game, 0.2);
  game.state = 'playing';
  game.hud.showPlaying();
}

/** A won run, on the end card. */
function poseEnd(game) {
  const spot = openRimSpot(game);
  if (spot) {
    game.player.pos = { x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 };
    game.player.vel = { x: 0, y: 0, z: 0 };
    game.player.yaw = spot.yaw + 0.2;
    game.player.pitch = -0.12;
  }
  game.crystalsFound = TUNING.crystalsToWin;
  game.grownCrystals = 2;
  game.score = 2380;
  game.elapsed = 143.4;
  game.integrity = 61;
  game.win();
}
