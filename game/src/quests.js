import { LANDMARKS, NPCS, WICKS } from './config.js';

export class QuestSystem {
  constructor() {
    this.stage = 'INTRO_TALK'; // INTRO_TALK | COLLECT_WICKS | IGNITE_LIGHTHOUSE | RESTORED
    this.collectedWicks = new Set();
    this.discoveredLandmarks = new Set(['market']);
    this.activeDialogue = null;
    this.lighthouseLit = false;
  }

  getDialogueForNpc(npcId) {
    const npc = NPCS.find((n) => n.id === npcId);
    if (!npc) return null;
    if (npcId === 'mara') {
      if (this.stage === 'INTRO_TALK') {
        return {
          npc,
          text: 'The sea fog grows thick tonight, courier. Three Dawn Wicks have drifted across the coast: above the Market Arch, by the Hilltop Windmill, and atop the Shipwreck Shoal. Gather all three and relight our Lighthouse!',
          onClose: () => {
            this.stage = 'COLLECT_WICKS';
          },
        };
      }
      if (this.stage === 'COLLECT_WICKS') {
        return {
          npc,
          text: `You have ${this.collectedWicks.size} of 3 Dawn Wicks. Follow the golden route markers across the island—or borrow Sailor Pip's skiff at the pier to reach Shipwreck Shoal.`,
        };
      }
      if (this.stage === 'IGNITE_LIGHTHOUSE') {
        return {
          npc,
          text: 'All three Dawn Wicks burn bright! Follow the north cliff road up to Lantern Lighthouse and ignite the beacon.',
        };
      }
      return {
        npc,
        text: 'Look at that beam cutting across the dusk! Lantern Coast is safe once more. Sail and explore as long as you wish.',
      };
    }
    if (npcId === 'pip') {
      return {
        npc,
        text: 'My sail skiff is moored right beside the end of the pier! Press E next to it to climb aboard and glide out to Shipwreck Shoal in the eastern lagoon.',
      };
    }
    return {
      npc,
      text: 'The sea wind turns the sails steady today. You will find a glowing Dawn Wick perched just north of my windmill ridge—good hunting!',
    };
  }

  collectWick(wickId) {
    if (this.collectedWicks.has(wickId)) return false;
    this.collectedWicks.add(wickId);
    if (this.stage === 'INTRO_TALK' && this.collectedWicks.size > 0) {
      this.stage = 'COLLECT_WICKS';
    }
    if (this.collectedWicks.size >= WICKS.length && !this.lighthouseLit) {
      this.stage = 'IGNITE_LIGHTHOUSE';
    }
    return true;
  }

  igniteLighthouse() {
    if (this.lighthouseLit) return false;
    this.lighthouseLit = true;
    this.stage = 'RESTORED';
    return true;
  }

  updateDiscovery(px, pz) {
    for (const lm of LANDMARKS) {
      if (!this.discoveredLandmarks.has(lm.id)) {
        if (Math.hypot(px - lm.x, pz - lm.z) < lm.discoverRadius) {
          this.discoveredLandmarks.add(lm.id);
          return lm;
        }
      }
    }
    return null;
  }

  getActiveTarget() {
    if (this.stage === 'INTRO_TALK') {
      const mara = NPCS[0];
      return { x: mara.x, z: mara.z, label: 'Keeper Mara', kind: 'npc' };
    }
    if (this.stage === 'COLLECT_WICKS') {
      const next = WICKS.find((w) => !this.collectedWicks.has(w.id));
      if (next) return { x: next.x, z: next.z, label: next.hint, kind: 'wick' };
    }
    if (this.stage === 'IGNITE_LIGHTHOUSE') {
      const lh = LANDMARKS[3];
      return { x: lh.x, z: lh.z, label: 'Lantern Lighthouse', kind: 'lighthouse' };
    }
    const lh = LANDMARKS[3];
    return { x: lh.x, z: lh.z, label: 'Coast Restored', kind: 'done' };
  }

  getObjectiveText() {
    if (this.stage === 'INTRO_TALK') return 'Speak with Keeper Mara at Harbor Market';
    if (this.stage === 'COLLECT_WICKS') {
      const next = WICKS.find((w) => !this.collectedWicks.has(w.id));
      return next ? `Collect ${next.name} at ${next.hint}` : 'Collect all Dawn Wicks';
    }
    if (this.stage === 'IGNITE_LIGHTHOUSE') return 'Climb the north cliff & ignite the Lighthouse';
    return 'Lighthouse restored! Explore freely in twilight';
  }
}
