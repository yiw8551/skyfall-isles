// First-person movement: an AABB body that walks, jumps and falls against the
// voxel grid, plus the DDA ray that picks the block under the crosshair.
import { TUNING } from './config.js';

export class Player {
  constructor(world) {
    this.world = world;
    this.reset();
  }

  reset() {
    const spawn = this.world.spawn;
    this.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = Math.PI * 0.25;
    this.pitch = -0.16;
    this.onGround = false;
    this.coyote = 0;
    this.bobPhase = 0;
    this.bobAmount = 0;
  }

  eyePosition() {
    const bob = Math.sin(this.bobPhase) * 0.018 * this.bobAmount;
    return { x: this.pos.x, y: this.pos.y + TUNING.eyeHeight + bob, z: this.pos.z };
  }

  forward() {
    const cp = Math.cos(this.pitch);
    return { x: -Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: -Math.cos(this.yaw) * cp };
  }

  airPosition() {
    return { x: this.pos.x, y: this.pos.y + TUNING.playerHeight * 0.5, z: this.pos.z };
  }

  update(dt, cmd) {
    if (cmd.look) {
      this.yaw -= cmd.look.x;
      this.pitch -= cmd.look.y;
      const limit = Math.PI / 2 - 0.02;
      this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
    }

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const forward = (cmd.forward ? 1 : 0) - (cmd.back ? 1 : 0);
    const strafe = (cmd.right ? 1 : 0) - (cmd.left ? 1 : 0);

    let wishX = -sin * forward + cos * strafe;
    let wishZ = -cos * forward - sin * strafe;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.0001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const speed = cmd.sprint ? TUNING.sprintSpeed : TUNING.walkSpeed;
    const targetX = wishX * speed;
    const targetZ = wishZ * speed;
    const accel = this.onGround ? 16 : 16 * TUNING.airControl;
    const blend = Math.min(1, accel * dt);
    this.vel.x += (targetX - this.vel.x) * blend;
    this.vel.z += (targetZ - this.vel.z) * blend;
    if (wishLen === 0 && this.onGround) {
      const damp = Math.min(1, 18 * dt);
      this.vel.x -= this.vel.x * damp;
      this.vel.z -= this.vel.z * damp;
    }

    this.coyote = this.onGround ? 0.1 : Math.max(0, this.coyote - dt);
    if (cmd.jump && this.coyote > 0) {
      this.vel.y = TUNING.jumpSpeed;
      this.onGround = false;
      this.coyote = 0;
    }

    this.vel.y -= TUNING.gravity * dt;
    if (this.vel.y < -45) this.vel.y = -45;

    this.moveX(this.vel.x * dt);
    this.moveZ(this.vel.z * dt);
    this.moveY(this.vel.y * dt);

    const horizontal = Math.hypot(this.vel.x, this.vel.z);
    this.bobAmount += ((this.onGround ? Math.min(1, horizontal / 4.5) : 0) - this.bobAmount) * Math.min(1, dt * 8);
    this.bobPhase += dt * (6 + horizontal * 1.1);
  }

  // ------------------------------------------------------------ collision

  solidAt(x, y, z) {
    return this.world.isSolid(Math.floor(x), Math.floor(y), Math.floor(z));
  }

  moveX(dx) {
    if (dx === 0) return;
    this.pos.x += dx;
    const r = TUNING.playerRadius;
    const y0 = Math.floor(this.pos.y + 0.002);
    const y1 = Math.floor(this.pos.y + TUNING.playerHeight - 0.002);
    const z0 = Math.floor(this.pos.z - r + 0.0001);
    const z1 = Math.floor(this.pos.z + r - 0.0001);
    if (dx > 0) {
      const x = Math.floor(this.pos.x + r);
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (this.world.isSolid(x, y, z)) {
            this.pos.x = x - r - 0.0001;
            this.vel.x = 0;
            return;
          }
        }
      }
    } else {
      const x = Math.floor(this.pos.x - r);
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (this.world.isSolid(x, y, z)) {
            this.pos.x = x + 1 + r + 0.0001;
            this.vel.x = 0;
            return;
          }
        }
      }
    }
  }

  moveZ(dz) {
    if (dz === 0) return;
    this.pos.z += dz;
    const r = TUNING.playerRadius;
    const y0 = Math.floor(this.pos.y + 0.002);
    const y1 = Math.floor(this.pos.y + TUNING.playerHeight - 0.002);
    const x0 = Math.floor(this.pos.x - r + 0.0001);
    const x1 = Math.floor(this.pos.x + r - 0.0001);
    if (dz > 0) {
      const z = Math.floor(this.pos.z + r);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (this.world.isSolid(x, y, z)) {
            this.pos.z = z - r - 0.0001;
            this.vel.z = 0;
            return;
          }
        }
      }
    } else {
      const z = Math.floor(this.pos.z - r);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (this.world.isSolid(x, y, z)) {
            this.pos.z = z + 1 + r + 0.0001;
            this.vel.z = 0;
            return;
          }
        }
      }
    }
  }

  moveY(dy) {
    if (dy === 0) return;
    this.pos.y += dy;
    const r = TUNING.playerRadius;
    const x0 = Math.floor(this.pos.x - r + 0.0001);
    const x1 = Math.floor(this.pos.x + r - 0.0001);
    const z0 = Math.floor(this.pos.z - r + 0.0001);
    const z1 = Math.floor(this.pos.z + r - 0.0001);
    if (dy > 0) {
      const y = Math.floor(this.pos.y + TUNING.playerHeight);
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          if (this.world.isSolid(x, y, z)) {
            this.pos.y = y - TUNING.playerHeight - 0.0001;
            this.vel.y = 0;
            return;
          }
        }
      }
      this.onGround = false;
    } else {
      const y = Math.floor(this.pos.y);
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          if (this.world.isSolid(x, y, z)) {
            this.pos.y = y + 1;
            this.vel.y = 0;
            this.onGround = true;
            return;
          }
        }
      }
      this.onGround = false;
    }
  }

  /** Would a block at (bx, by, bz) overlap the player's body? */
  intersectsBlock(bx, by, bz) {
    const r = TUNING.playerRadius;
    return (
      this.pos.x + r > bx &&
      this.pos.x - r < bx + 1 &&
      this.pos.y + TUNING.playerHeight > by &&
      this.pos.y < by + 1 &&
      this.pos.z + r > bz &&
      this.pos.z - r < bz + 1
    );
  }
}

/**
 * Voxel DDA: the first solid block along a ray, with the face it was entered
 * through. Returns {x, y, z, id, nx, ny, nz, distance} or null.
 */
export function raycastVoxel(world, origin, dir, maxDistance) {
  const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
  const dx = dir.x / len;
  const dy = dir.y / len;
  const dz = dir.z / len;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  let nx = 0;
  let ny = 0;
  let nz = 0;

  if (world.isSolid(x, y, z)) {
    return { x, y, z, id: world.get(x, y, z), nx: 0, ny: 1, nz: 0, distance: 0 };
  }

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

  let tMaxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX;
  let tMaxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY;
  let tMaxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ;

  let travelled = 0;
  for (let i = 0; i < 512; i++) {
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      travelled = tMaxX;
      if (travelled > maxDistance) break;
      x += stepX;
      tMaxX += tDeltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY < tMaxZ) {
      travelled = tMaxY;
      if (travelled > maxDistance) break;
      y += stepY;
      tMaxY += tDeltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      travelled = tMaxZ;
      if (travelled > maxDistance) break;
      z += stepZ;
      tMaxZ += tDeltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
    const id = world.get(x, y, z);
    if (id !== 0) {
      return { x, y, z, id, nx, ny, nz, distance: travelled };
    }
  }
  return null;
}
