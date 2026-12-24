import { clamp, lerp, mat4LookAt } from './math3d.js';
import { getTerrainHeight } from './terrain.js';

export class FollowCamera {
  constructor() {
    this.yaw = 0.08;
    this.pitch = 0.34;
    this.distance = 17.5;
    this.pos = [0, 12, 76];
    this.target = [0, 4, 54];
  }

  update(dt, playerPos, input) {
    if (input.isDown('KeyQ')) this.yaw += dt * 1.45;
    if (input.isDown('KeyR')) this.yaw -= dt * 1.45;

    this.yaw -= input.consumeMouseDX() * 0.0045;
    this.pitch = clamp(this.pitch + input.consumeMouseDY() * 0.0038, 0.14, 0.92);
    this.distance = clamp(this.distance + input.consumeWheel() * 0.015, 9.0, 34.0);

    const lookAt = [playerPos.x, playerPos.y + 3.2, playerPos.z];
    const cosP = Math.cos(this.pitch);
    const desired = [
      lookAt[0] + Math.sin(this.yaw) * cosP * this.distance,
      lookAt[1] + Math.sin(this.pitch) * this.distance + 1.2,
      lookAt[2] + Math.cos(this.yaw) * cosP * this.distance,
    ];

    const floorY = Math.max(getTerrainHeight(desired[0], desired[2]), 0.4) + 1.8;
    if (desired[1] < floorY) desired[1] = floorY;

    const k = clamp(dt * 8.5, 0, 1);
    for (let i = 0; i < 3; i++) {
      this.pos[i] = lerp(this.pos[i], desired[i], k);
      this.target[i] = lerp(this.target[i], lookAt[i], k);
    }
  }

  getViewMatrix() {
    return mat4LookAt(this.pos, this.target, [0, 1, 0]);
  }
}
