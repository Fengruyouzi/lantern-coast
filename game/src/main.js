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
const playerGpu = renderer.uploadMesh(buildCharacterMesh([0.16, 0.37, 0.56], [0.22, 0.28, 0.36]));
const boatGpu = renderer.uploadMesh(buildBoatMesh());
const wickGpu = renderer.uploadMesh(buildWickMesh());
const beamGpu = renderer.uploadMesh(buildBeaconBeamMesh());
const markerGpu = renderer.uploadMesh(buildRouteMarkerMesh());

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

  renderer.beginFrame(camera.getViewMatrix(), camera.pos, time, twilightMix, staticInfo.lighthouseTop);
  renderer.draw(terrainGpu, mat4Identity());
  renderer.draw(propsGpu, mat4Identity());

  // Rotating Windmill blades
  const hub = staticInfo.windmillHub;
  renderer.draw(bladesGpu, mat4TRS(hub, 0, [1, 1, 1], time * 0.85, 0));

  // NPCs
  for (const n of npcs) {
    const bob = Math.sin(time * 2.5 + n.x) * 0.08;
    renderer.draw(n.gpu, mat4TRS([n.x, n.y + bob, n.z], n.yaw));
  }

  // Sail skiff
  const boatBob = Math.sin(time * 2.1) * 0.14;
  renderer.draw(boatGpu, mat4TRS([player.boat.x, player.boat.y + boatBob, player.boat.z], player.boat.yaw));

  // Player character (hidden inside skiff hull while seated)
  if (!player.inBoat) {
    const bob = player.speed > 0.5 && player.grounded ? Math.abs(Math.sin(player.walkPhase)) * 0.2 : 0;
    renderer.draw(playerGpu, mat4TRS([player.x, player.y + bob, player.z], player.yaw));
  }

  // Glowing Dawn Wicks
  for (const w of wickNodes) {
    if (quests.collectedWicks.has(w.id)) continue;
    const hover = Math.sin(time * 3.0 + w.x) * 0.35;
    renderer.draw(wickGpu, mat4TRS([w.x, w.y + hover, w.z], time * 1.4), { emissive: 0.55 });
  }

  // Floating golden route guide beacons toward active target
  if (started && !quests.lighthouseLit) {
    const target = quests.getActiveTarget();
    const dx = target.x - player.x;
    const dz = target.z - player.z;
    const dist = Math.hypot(dx, dz);
    const steps = Math.min(5, Math.floor(dist / 9));
    for (let i = 1; i <= steps; i++) {
      const t = (i * 9) / dist;
      const mx = player.x + dx * t;
      const mz = player.z + dz * t;
      const my = Math.max(getTerrainHeight(mx, mz), 0.6) + 1.9 + Math.sin(time * 3 + i) * 0.25;
      renderer.draw(markerGpu, mat4TRS([mx, my, mz], time * 1.5, [1, 1, 1], Math.PI), {
        emissive: 0.72,
        alpha: 0.9,
      });
    }
  }

  // Lighthouse sweeping volumetric light beam once lit
  if (twilightMix > 0.05) {
    const top = staticInfo.lighthouseTop;
    const beamMat = mat4TRS(top, time * 0.45, [1, 1, 1], Math.PI * 0.47, 0);
    renderer.draw(beamGpu, beamMat, {
      emissive: 0.95,
      alpha: 0.34 * twilightMix,
      noCull: true,
      depthWrite: false,
    });
  }

  // Animated water pass
  renderer.draw(waterGpu, mat4Identity(), { isWater: true, alpha: 0.88 });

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
    quests.igniteLighthouse();
    twilightMix = 1.0;
    hud.showToast('Lantern Lighthouse reignited! Golden twilight falls over the coast', 5.5);
  },
};

requestAnimationFrame(frame);
