export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, duration = 0.2, gainPeak = 0.08, type = 'sine', slide = 1) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(freq * slide, now + duration);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTalk() {
    this.tone(420, 0.09, 0.05, 'triangle', 1.15);
  }

  playWick() {
    this.tone(523.25, 0.28, 0.07, 'sine');
    setTimeout(() => this.tone(659.25, 0.28, 0.07, 'sine'), 80);
    setTimeout(() => this.tone(783.99, 0.42, 0.08, 'triangle'), 160);
  }

  playLighthouse() {
    const chord = [261.63, 329.63, 392.0, 523.25];
    chord.forEach((f, i) => {
      setTimeout(() => this.tone(f, 1.4, 0.06, 'triangle'), i * 110);
    });
  }
}
