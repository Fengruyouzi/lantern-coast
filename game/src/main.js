import { AudioEngine } from './audio.js';
import { FollowCamera } from './camera.js';
import { LANDMARKS, WICKS } from './config.js';
import { HudManager } from './hud.js';
import { InputManager } from './input.js';
import { lerp, mat4Identity, mat4TRS } from './math3d.js';
import { PlayerController } from './player.js';
import { QuestSystem } from './quests.js';
import { WebGLRenderer } from './renderer.js';
import { getTerrainHeight } from './terrain.js';
import {
  buildBeaconBeamMesh,
  buildBoatMesh,
  buildCharacterMesh,
  buildCloudsMesh,
  buildParticleMesh,
  buildRouteMarkerMesh,
  buildStaticWorldProps,
  buildTerrainMesh,
  buildWaterMesh,
  buildWickMesh,
  buildWindmillBladesMesh,
  getNpcPositions,
  getWickPositions,
} from './world.js';

const canvas = document.getElementById('game-canvas');
const titleOverlay = document.getElementById('title-overlay');
const startBtn = document.getElementById('start-btn');
const mapCloseBtn = document.getElementById('map-close-btn');

const renderer = new WebGLRenderer(canvas);
const input = new InputManager(canvas);
const player = new PlayerController();
const camera = new FollowCamera();
const quests = new QuestSystem();
const hud = new HudManager();
const audio = new AudioEngine();

const terrainGpu = renderer.uploadMesh(buildTerrainMesh());
const waterGpu = renderer.uploadMesh(buildWaterMesh());
const staticInfo = buildStaticWorldProps();
const propsGpu = renderer.uploadMesh(staticInfo.mesh);
const bladesGpu = renderer.uploadMesh(buildWindmillBladesMesh());
const playerGpu = renderer.uploadMesh(buildCharacterMesh([0.14, 0.48, 0.86], [0.16, 0.26, 0.44]));
const boatGpu = renderer.uploadMesh(buildBoatMesh());
const wickGpu = renderer.uploadMesh(buildWickMesh());
const beamGpu = renderer.uploadMesh(buildBeaconBeamMesh());
const markerGpu = renderer.uploadMesh(buildRouteMarkerMesh());
const cloudsGpu = renderer.uploadMesh(buildCloudsMesh());
const particleGpu = renderer.uploadMesh(buildParticleMesh());

// Floating golden dust motes & fireflies near lanterns and wicks
const fireflies = staticInfo.lanterns.slice(0, 36).map((p, i) => ({
  x: p[0], y: p[1], z: p[2], phase: i * 1.7,
}));

const npcs = getNpcPositions().map((n) => ({
  ...n,
  gpu: renderer.uploadMesh(buildCharacterMesh(n.coatColor, n.hatColor)),
}));
const wickNodes = getWickPositions();

let started = false;
let time = 0;
let twilightMix = 0;
let lastTs = performance.now();

function startGame() {
  if (started) return;
  started = true;
  audio.unlock();
  titleOverlay.classList.add('hidden');
  hud.showHud();
  hud.showLocationBanner('Harbor Market');
}

startBtn.addEventListener('click', startGame);
mapCloseBtn.addEventListener('click', () => hud.toggleWorldMap(false));

function closeDialogue() {
  if (!quests.activeDialogue) return;
  const cb = quests.activeDialogue.onClose;
  quests.activeDialogue = null;
  hud.hideDialogue();
  if (cb) cb();
}

hud.dialogueContinue.addEventListener('click', closeDialogue);

function findNearestInteraction() {
  if (player.inBoat) return { kind: 'disembark', label: 'Step off Sail Skiff' };
  const boatDist = Math.hypot(player.x - player.boat.x, player.z - player.boat.z);
  if (boatDist < 7.8) return { kind: 'board', label: 'Board Sail Skiff' };

  for (const n of npcs) {
    if (Math.hypot(player.x - n.x, player.z - n.z) < 7.2) {
      return { kind: 'npc', id: n.id, label: `Talk to ${n.name}` };
    }
  }
  const lh = LANDMARKS[3];
  if (
    !quests.lighthouseLit &&
    quests.collectedWicks.size >= WICKS.length &&
    Math.hypot(player.x - lh.x, player.z - lh.z) < 12
  ) {
    return { kind: 'lighthouse', label: 'Ignite Lantern Lighthouse' };
  }
  return null;
}

function handleInteract(nearest) {
  if (!nearest) return;
  if (nearest.kind === 'board') {
    if (player.toggleBoat() === 'boarded') {
      hud.showToast('Sailing! Use WASD to steer the skiff', 2.8);
    }
  } else if (nearest.kind === 'disembark') {
    player.toggleBoat();
  } else if (nearest.kind === 'npc') {
    const dlg = quests.getDialogueForNpc(nearest.id);
    if (dlg) {
      audio.playTalk();
      quests.activeDialogue = dlg;
      hud.showDialogue(dlg);
    }
  } else if (nearest.kind === 'lighthouse') {
    if (quests.igniteLighthouse()) {
      audio.playLighthouse();
      hud.showToast('Lantern Lighthouse reignited! Golden twilight falls over the coast', 5.5);
    }
  }
}

function frame(now) {
  const dt = Math.min((now - lastTs) / 1000, 0.05);
  lastTs = now;
  time += dt;

  if (started) {
    if (input.consumePress('KeyM')) hud.toggleWorldMap();
    if (input.consumePress('KeyV')) {
      const m = audio.toggleMute();
      hud.showToast(m ? 'Audio muted' : 'Audio enabled', 1.5);
    }
    if (!quests.activeDialogue) {
      player.update(dt, input, camera.yaw);
    }
    const found = quests.updateDiscovery(player.x, player.z);
    if (found) hud.showLocationBanner(found.name);

    // Auto-collect nearby Dawn Wicks
    for (const w of wickNodes) {
      if (quests.collectedWicks.has(w.id)) continue;
      if (Math.hypot(player.x - w.x, player.z - w.z) < 4.5) {
        quests.collectWick(w.id);
        audio.playWick();
        hud.showToast(`Collected ${w.name}! (${quests.collectedWicks.size}/${WICKS.length})`, 3.2);
      }
    }

    const nearest = findNearestInteraction();
    if (input.consumePress('KeyE')) {
      if (quests.activeDialogue) closeDialogue();
      else handleInteract(nearest);
    }
    input.clearPressed();

    const targetMix = quests.lighthouseLit ? 1.0 : 0.0;
    twilightMix = lerp(twilightMix, targetMix, Math.min(dt * 1.4, 1));

    camera.update(dt, player.getActivePosition(), input);
    hud.update(dt, {
      player,
      quests,
      cameraYaw: camera.yaw,
      interactLabel: nearest ? nearest.label : null,
    });
  } else {
    // Gentle scenic orbit on the title screen
    camera.yaw = Math.sin(time * 0.16) * 0.42;
    camera.pitch = 0.28;
    camera.distance = 22;
    camera.update(dt, { x: 0, y: 5, z: 32 }, input);
    input.clearPressed();
  }

  // Shadow map pass for soft directional diorama shadows
  const hub = staticInfo.windmillHub;
  const bladeMat = mat4TRS(hub, 0, [1, 1, 1], time * 0.9, 0);
  const boatBob = Math.sin(time * 2.1) * 0.14;
  const boatMat = mat4TRS([player.boat.x, player.boat.y + boatBob, player.boat.z], player.boat.yaw);
  const playerBob = player.speed > 0.5 && player.grounded ? Math.abs(Math.sin(player.walkPhase)) * 0.2 : 0;
  const playerMat = mat4TRS([player.x, player.y + playerBob, player.z], player.yaw);

  renderer.beginShadowPass(twilightMix);
  renderer.drawShadow(propsGpu, mat4Identity());
  renderer.drawShadow(bladesGpu, bladeMat);
  renderer.drawShadow(boatGpu, boatMat);
  if (!player.inBoat) renderer.drawShadow(playerGpu, playerMat);
  for (const n of npcs) {
    renderer.drawShadow(n.gpu, mat4TRS([n.x, n.y, n.z], n.yaw));
  }

  renderer.beginFrame(camera.getViewMatrix(), camera.pos, time, twilightMix, staticInfo.lighthouseTop);
  renderer.draw(terrainGpu, mat4Identity());
  renderer.draw(propsGpu, mat4Identity());

  // Slowly drifting fluffy low-poly clouds
  renderer.draw(cloudsGpu, mat4TRS([Math.sin(time * 0.04) * 14, 0, Math.cos(time * 0.03) * 8], time * 0.006), {
    emissive: 0.22 * (1.0 - twilightMix * 0.4),
  });

  // Rotating Windmill blades
  renderer.draw(bladesGpu, bladeMat);

  // NPCs + overhead quest marker above Keeper Mara
  for (const n of npcs) {
    const bob = Math.sin(time * 2.5 + n.x) * 0.08;
    renderer.draw(n.gpu, mat4TRS([n.x, n.y + bob, n.z], n.yaw));
    if (n.id === 'mara' && quests.stage === 'INTRO_TALK') {
      const qy = n.y + 4.35 + Math.sin(time * 3.5) * 0.28;
      renderer.draw(markerGpu, mat4TRS([n.x, qy, n.z], time * 2.0, [0.9, 0.9, 0.9], Math.PI), { emissive: 0.85 });
    }
  }

  // Sail skiff
  renderer.draw(boatGpu, boatMat);

  // Player character (hidden inside skiff hull while seated)
  if (!player.inBoat) {
    renderer.draw(playerGpu, playerMat);
  }

  // Glowing Dawn Wicks
  for (const w of wickNodes) {
    if (quests.collectedWicks.has(w.id)) continue;
    const hover = Math.sin(time * 3.0 + w.x) * 0.35;
    renderer.draw(wickGpu, mat4TRS([w.x, w.y + hover, w.z], time * 1.4), { emissive: 0.72 });
  }

  // Floating golden dust motes & fireflies near lanterns
  for (const f of fireflies) {
    const fx = f.x + Math.sin(time * 1.1 + f.phase) * 0.85;
    const fy = f.y + Math.sin(time * 1.8 + f.phase * 1.3) * 0.65;
    const fz = f.z + Math.cos(time * 0.95 + f.phase) * 0.85;
    renderer.draw(particleGpu, mat4TRS([fx, fy, fz], time * 2.2), {
      emissive: 0.95,
      alpha: 0.78,
    });
  }

  // Floating golden route guide beacons toward active target
  if (started && !quests.lighthouseLit) {
    const target = quests.getActiveTarget();
    const dx = target.x - player.x;
    const dz = target.z - player.z;
    const dist = Math.hypot(dx, dz);
    const steps = Math.min(6, Math.floor(dist / 8));
    for (let i = 1; i <= steps; i++) {
      const t = (i * 8) / dist;
      const mx = player.x + dx * t;
      const mz = player.z + dz * t;
      const my = Math.max(getTerrainHeight(mx, mz), 0.6) + 2.0 + Math.sin(time * 3 + i) * 0.25;
      renderer.draw(markerGpu, mat4TRS([mx, my, mz], time * 1.5, [1, 1, 1], Math.PI), {
        emissive: 0.85,
        alpha: 0.92,
      });
    }
  }

  // Lighthouse sweeping golden light beam (soft by day, dramatic twin-cone at twilight)
  const top = staticInfo.lighthouseTop;
  const beamAngle = quests.lighthouseLit ? time * 0.42 : 0.75 + Math.sin(time * 0.25) * 0.35;
  const beamAlpha = 0.22 + twilightMix * 0.28;
  renderer.draw(beamGpu, mat4TRS(top, beamAngle, [1, 1, 1], Math.PI * 0.46, 0), {
    emissive: 1.0,
    alpha: beamAlpha,
    noCull: true,
    depthWrite: false,
  });
  if (twilightMix > 0.1) {
    renderer.draw(beamGpu, mat4TRS(top, beamAngle + Math.PI, [1, 1, 1], Math.PI * 0.46, 0), {
      emissive: 1.0,
      alpha: 0.34 * twilightMix,
      noCull: true,
      depthWrite: false,
    });
  }

  // Animated water pass with white coastal foam rings
  renderer.draw(waterGpu, mat4Identity(), { isWater: true, alpha: 0.92 });

  requestAnimationFrame(frame);
}

// Read-only helper plus clean state inspection for local verification
window.__lanternCoast = {
  getState: () => ({
    started,
    x: Number(player.x.toFixed(2)),
    y: Number(player.y.toFixed(2)),
    z: Number(player.z.toFixed(2)),
    yaw: Number(player.yaw.toFixed(2)),
    inBoat: player.inBoat,
    stage: quests.stage,
    wicks: [...quests.collectedWicks],
    landmarks: [...quests.discoveredLandmarks],
    lighthouseLit: quests.lighthouseLit,
  }),
  start: startGame,
  setCamera: (yaw, pitch, dist) => {
    camera.yaw = yaw;
    camera.pitch = pitch;
    camera.distance = dist;
  },
  teleport: (x, z) => {
    player.x = x;
    player.z = z;
    player.y = Math.max(getTerrainHeight(x, z), 0.3);
  },
  openNpcDialogue: (id) => {
    const dlg = quests.getDialogueForNpc(id);
    if (dlg) {
      quests.activeDialogue = dlg;
      hud.showDialogue(dlg);
    }
  },
  closeDialogue,
  collectAllWicksAndIgnite: () => {
    for (const w of WICKS) quests.collectWick(w.id);
    for (const lm of LANDMARKS) quests.discoveredLandmarks.add(lm.id);
    quests.igniteLighthouse();
    twilightMix = 1.0;
    hud.locationBanner.classList.add('hidden');
    hud.showToast('Lantern Lighthouse reignited! Golden twilight falls over the coast', 5.5);
  },
  hideLocationBanner: () => {
    hud.locationBanner.classList.add('hidden');
    hud.bannerTimer = 0;
  },
};

requestAnimationFrame(frame);
