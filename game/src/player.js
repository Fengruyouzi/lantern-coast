import { BOAT_SPAWN, PLAYER_SPAWN, SEA_LEVEL } from './config.js';
import { clamp, lerp, normalizeAngle } from './math3d.js';
import { getTerrainHeight } from './terrain.js';

export class PlayerController {
  constructor() {
    this.x = PLAYER_SPAWN.x;
    this.z = PLAYER_SPAWN.z;
    this.y = getTerrainHeight(this.x, this.z);
    this.vy = 0;
    this.yaw = PLAYER_SPAWN.yaw;
    this.grounded = true;
    this.stamina = 1.0;
    this.sprinting = false;
    this.walkPhase = 0;
    this.speed = 0;

    this.inBoat = false;
    this.boat = {
      x: BOAT_SPAWN.x,
      z: BOAT_SPAWN.z,
      y: SEA_LEVEL + 0.05,
      yaw: BOAT_SPAWN.yaw,
      speed: 0,
    };
  }

  getActivePosition() {
    return this.inBoat
      ? { x: this.boat.x, y: this.boat.y, z: this.boat.z }
      : { x: this.x, y: this.y, z: this.z };
  }

  toggleBoat() {
    if (this.inBoat) {
      this.inBoat = false;
      this.x = this.boat.x - Math.sin(this.boat.yaw) * 2.4;
      this.z = this.boat.z - Math.cos(this.boat.yaw) * 2.4;
      this.y = Math.max(getTerrainHeight(this.x, this.z), SEA_LEVEL + 0.25);
      this.vy = 0;
      this.boat.speed = 0;
      return 'disembarked';
    }
    const dist = Math.hypot(this.x - this.boat.x, this.z - this.boat.z);
    if (dist < 7.8) {
      this.inBoat = true;
      this.speed = 0;
      return 'boarded';
    }
    return null;
  }

  update(dt, input, cameraYaw) {
    const moveFwd = (input.isDown('KeyW') || input.isDown('ArrowUp') ? 1 : 0) -
      (input.isDown('KeyS') || input.isDown('ArrowDown') ? 1 : 0);
    const moveRight = (input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0) -
      (input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0);

    if (this.inBoat) {
      this.boat.yaw = normalizeAngle(this.boat.yaw - moveRight * 1.9 * dt);
      const targetSpeed = moveFwd > 0 ? 15.5 : moveFwd < 0 ? -5.0 : 0;
      this.boat.speed = lerp(this.boat.speed, targetSpeed, clamp(dt * 3.0, 0, 1));
      const nx = clamp(this.boat.x + Math.sin(this.boat.yaw) * this.boat.speed * dt, -142, 142);
      const nz = clamp(this.boat.z + Math.cos(this.boat.yaw) * this.boat.speed * dt, -142, 142);
      if (getTerrainHeight(nx, nz) < SEA_LEVEL + 0.45) {
        this.boat.x = nx;
        this.boat.z = nz;
      } else {
        this.boat.speed *= 0.3;
      }
      this.x = this.boat.x;
      this.z = this.boat.z;
      this.y = this.boat.y + 0.55;
      this.yaw = this.boat.yaw;
      this.speed = Math.abs(this.boat.speed);
      this.stamina = Math.min(1, this.stamina + dt * 0.35);
      return;
    }

    const wantSprint = (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && (moveFwd !== 0 || moveRight !== 0);
    this.sprinting = wantSprint && this.stamina > 0.08;
    if (this.sprinting) this.stamina = Math.max(0, this.stamina - dt * 0.32);
    else this.stamina = Math.min(1, this.stamina + dt * 0.24);

    const maxSpeed = this.sprinting ? 14.5 : 8.8;
    const len = Math.hypot(moveFwd, moveRight);
    let vx = 0, vz = 0;
    if (len > 0.01) {
      const nf = moveFwd / len;
      const nr = moveRight / len;
      const sinY = Math.sin(cameraYaw);
      const cosY = Math.cos(cameraYaw);
      const dx = -sinY * nf + cosY * nr;
      const dz = -cosY * nf - sinY * nr;
      vx = dx * maxSpeed;
      vz = dz * maxSpeed;
      const targetYaw = Math.atan2(dx, dz);
      const diff = normalizeAngle(targetYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + diff * clamp(dt * 10, 0, 1));
      this.walkPhase += dt * (this.sprinting ? 12.5 : 8.2);
    }

    this.speed = Math.hypot(vx, vz);
    const nextX = clamp(this.x + vx * dt, -120, 120);
    const nextZ = clamp(this.z + vz * dt, -120, 120);
    const groundNext = getTerrainHeight(nextX, nextZ);

    // Allow wading in shallows and walking on the wooden pier & bridge
    const onPier = nextX >= 6.8 && nextX <= 13.2 && nextZ >= 51 && nextZ <= 73;
    const onBridge = nextX >= 37 && nextX <= 55 && nextZ >= 13.8 && nextZ <= 18.2;
    const floorY = onPier ? 1.25 : onBridge ? 1.45 : groundNext;

    if (floorY > -0.65 || onPier || onBridge) {
      this.x = nextX;
      this.z = nextZ;
    }

    if (this.grounded && input.consumePress('Space')) {
      this.vy = 9.4;
      this.grounded = false;
    }

    this.vy -= 23.0 * dt;
    this.y += this.vy * dt;

    const currentFloor =
      this.x >= 6.8 && this.x <= 13.2 && this.z >= 51 && this.z <= 73
        ? 1.25
        : this.x >= 37 && this.x <= 55 && this.z >= 13.8 && this.z <= 18.2
          ? 1.45
          : Math.max(getTerrainHeight(this.x, this.z), -0.55);

    if (this.y <= currentFloor) {
      this.y = currentFloor;
      this.vy = 0;
      this.grounded = true;
    }
  }
}
