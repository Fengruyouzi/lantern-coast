import { ISLAND_RADIUS, LANDMARKS, ROAD_SEGMENTS, WICKS } from './config.js';
import { clamp, normalizeAngle } from './math3d.js';
import { getTerrainHeight } from './terrain.js';

function worldToMap(x, z, size) {
  const half = ISLAND_RADIUS * 0.92;
  return [
    ((x + half) / (half * 2)) * size,
    ((z + half) / (half * 2)) * size,
  ];
}

function buildTerrainBackdrop(size) {
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  const img = ctx.createImageData(size, size);
  const half = ISLAND_RADIUS * 0.92;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const wx = (px / size) * half * 2 - half;
      const wz = (py / size) * half * 2 - half;
      const h = getTerrainHeight(wx, wz);
      let r = 20, g = 69, b = 104;
      if (h > -0.2 && h < 0.25) {
        r = 74; g = 165; b = 182;
      } else if (h >= 0.25 && h < 1.8) {
        r = 219; g = 198; b = 148;
      } else if (h >= 1.8 && h < 8.5) {
        r = 74; g = 146; b = 82;
      } else if (h >= 8.5 && h < 14.5) {
        r = 98; g = 162; b = 90;
      } else if (h >= 14.5) {
        r = 148; g = 144; b = 132;
      }
      const idx = (py * size + px) * 4;
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle road network
  ctx.strokeStyle = 'rgba(235, 214, 168, 0.72)';
  ctx.lineWidth = Math.max(1.8, size / 95);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const poly of ROAD_SEGMENTS) {
    ctx.beginPath();
    poly.forEach(([x, z], i) => {
      const [mx, my] = worldToMap(x, z, size);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.stroke();
  }
  return off;
}

export class HudManager {
  constructor() {
    this.hud = document.getElementById('hud');
    this.questObjective = document.getElementById('quest-objective');
    this.wickCount = document.getElementById('wick-count');
    this.landmarkCount = document.getElementById('landmark-count');
    this.targetDist = document.getElementById('target-dist');
    this.compassTrack = document.getElementById('compass-track');
    this.modeLabel = document.getElementById('mode-label');
    this.staminaFill = document.getElementById('stamina-fill');
    this.interactPrompt = document.getElementById('interact-prompt');
    this.interactText = document.getElementById('interact-text');
    this.dialoguePanel = document.getElementById('dialogue-panel');
    this.dialogueAvatar = document.getElementById('dialogue-avatar');
    this.dialogueName = document.getElementById('dialogue-name');
    this.dialogueRole = document.getElementById('dialogue-role');
    this.dialogueText = document.getElementById('dialogue-text');
    this.dialogueContinue = document.getElementById('dialogue-continue');
    this.locationBanner = document.getElementById('location-banner');
    this.locationBannerTitle = document.getElementById('location-banner-title');
    this.toastBanner = document.getElementById('toast-banner');
    this.mapModal = document.getElementById('world-map-modal');

    this.miniCanvas = document.getElementById('minimap-canvas');
    this.miniCtx = this.miniCanvas.getContext('2d');
    this.miniBackdrop = buildTerrainBackdrop(this.miniCanvas.width);

    this.worldCanvas = document.getElementById('worldmap-canvas');
    this.worldCtx = this.worldCanvas.getContext('2d');
    this.worldBackdrop = buildTerrainBackdrop(this.worldCanvas.width);

    this.toastTimer = 0;
    this.bannerTimer = 0;
  }

  showHud() {
    this.hud.classList.remove('hidden');
  }

  showLocationBanner(name) {
    this.locationBannerTitle.textContent = name;
    this.locationBanner.classList.remove('hidden');
    this.bannerTimer = 3.2;
  }

  showToast(text, duration = 3.5) {
    this.toastBanner.textContent = text;
    this.toastBanner.classList.remove('hidden');
    this.toastTimer = duration;
  }

  showDialogue(dialogue) {
    this.dialogueAvatar.textContent = dialogue.npc.initial;
    this.dialogueName.textContent = dialogue.npc.name;
    this.dialogueRole.textContent = dialogue.npc.role;
    this.dialogueText.textContent = dialogue.text;
    this.dialoguePanel.classList.remove('hidden');
  }

  hideDialogue() {
    this.dialoguePanel.classList.add('hidden');
  }

  toggleWorldMap(force = null) {
    const show = force === null ? this.mapModal.classList.contains('hidden') : force;
    this.mapModal.classList.toggle('hidden', !show);
    return show;
  }

  update(dt, state) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastBanner.classList.add('hidden');
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.locationBanner.classList.add('hidden');
    }

    const { player, quests, cameraYaw, interactLabel } = state;
    const target = quests.getActiveTarget();
    const dist = Math.round(Math.hypot(target.x - player.x, target.z - player.z));

    this.questObjective.textContent = quests.getObjectiveText();
    this.wickCount.textContent = `${quests.collectedWicks.size}/${WICKS.length}`;
    this.landmarkCount.textContent = `${quests.discoveredLandmarks.size}/${LANDMARKS.length}`;
    this.targetDist.textContent = `${dist}m`;
    this.modeLabel.textContent = player.inBoat ? 'SAIL SKIFF' : player.sprinting ? 'SPRINTING' : 'ON FOOT';
    this.staminaFill.style.width = `${Math.round(player.stamina * 100)}%`;

    if (interactLabel && !quests.activeDialogue) {
      this.interactText.textContent = interactLabel;
      this.interactPrompt.classList.remove('hidden');
    } else {
      this.interactPrompt.classList.add('hidden');
    }

    this.updateCompass(player, cameraYaw, target);
    this.drawMap(this.miniCtx, this.miniBackdrop, this.miniCanvas.width, state, false);
    if (!this.mapModal.classList.contains('hidden')) {
      this.drawMap(this.worldCtx, this.worldBackdrop, this.worldCanvas.width, state, true);
    }
  }

  updateCompass(player, cameraYaw, target) {
    const marks = [
      { label: 'N', angle: 0, cls: 'cardinal' },
      { label: 'E', angle: -Math.PI / 2, cls: 'cardinal' },
      { label: 'S', angle: Math.PI, cls: 'cardinal' },
      { label: 'W', angle: Math.PI / 2, cls: 'cardinal' },
    ];
    const targetAngle = Math.atan2(-(target.x - player.x), -(target.z - player.z));
    const targetDiff = normalizeAngle(targetAngle - cameraYaw);
    const targetPct = Math.abs(targetDiff) <= 1.25 ? clamp(50 - (targetDiff / 1.25) * 48, 8, 92) : null;

    const html = [];
    for (const m of marks) {
      const diff = normalizeAngle(m.angle - cameraYaw);
      if (Math.abs(diff) > 1.25) continue;
      const pct = clamp(50 - (diff / 1.25) * 48, 6, 94);
      if (targetPct !== null && Math.abs(pct - targetPct) < 16) continue;
      html.push(`<span class="compass-mark ${m.cls}" style="left:${pct.toFixed(1)}%">${m.label}</span>`);
    }
    if (targetPct !== null) {
      html.push(`<span class="compass-mark target" style="left:${targetPct.toFixed(1)}%">◆ ${target.label.split(' ')[0]}</span>`);
    }
    this.compassTrack.innerHTML = html.join('');
  }

  drawMap(ctx, backdrop, size, state, large) {
    const { player, quests } = state;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(backdrop, 0, 0);

    const target = quests.getActiveTarget();
    const [px, py] = worldToMap(player.x, player.z, size);
    const [tx, ty] = worldToMap(target.x, target.z, size);

    // Active route dashed line
    ctx.save();
    ctx.strokeStyle = '#ffd35c';
    ctx.lineWidth = large ? 4 : 3;
    ctx.setLineDash(large ? [8, 6] : [5, 4]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.restore();

    // Uncollected Dawn Wicks
    for (const w of WICKS) {
      if (quests.collectedWicks.has(w.id)) continue;
      const [wx, wy] = worldToMap(w.x, w.z, size);
      ctx.fillStyle = '#5ef2e6';
      ctx.beginPath();
      ctx.arc(wx, wy, large ? 6 : 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0c2330';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Sail skiff marker
    const [bx, by] = worldToMap(player.boat.x, player.boat.z, size);
    ctx.fillStyle = '#f28d52';
    ctx.fillRect(bx - (large ? 5 : 3), by - (large ? 5 : 3), large ? 10 : 6, large ? 10 : 6);

    // Landmarks with labels
    ctx.font = large ? 'bold 14px "Segoe UI", sans-serif' : 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    for (const lm of LANDMARKS) {
      const [lx, ly] = worldToMap(lm.x, lm.z, size);
      ctx.fillStyle = quests.discoveredLandmarks.has(lm.id) ? '#fff6dc' : '#c6d6e4';
      ctx.beginPath();
      ctx.arc(lx, ly, large ? 7 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#091522';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.strokeStyle = '#091522';
      ctx.lineWidth = 3;
      ctx.strokeText(large ? lm.name : lm.short, lx, ly - (large ? 12 : 8));
      ctx.fillStyle = '#fff9e6';
      ctx.fillText(large ? lm.name : lm.short, lx, ly - (large ? 12 : 8));
    }

    // Player arrow
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-player.yaw + Math.PI);
    const s = large ? 9 : 6;
    ctx.fillStyle = '#ff6b4a';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.3);
    ctx.lineTo(s * 0.85, s);
    ctx.lineTo(0, s * 0.45);
    ctx.lineTo(-s * 0.85, s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
