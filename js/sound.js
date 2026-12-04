// 간단한 WebAudio 효과음 (외부 파일 없음)
export const Sound = {
  ctx: null,
  muted: false,

  init() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  tone(f0, f1, dur, type = 'square', vol = 0.06, delay = 0) {
    if (this.muted || !this.ctx) return;
    const c = this.ctx;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(c.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  },

  jump() { this.tone(330, 660, 0.13, 'square', 0.04); },
  land() { this.tone(160, 90, 0.06, 'triangle', 0.05); },
  spring() { this.tone(260, 1300, 0.3, 'triangle', 0.08); },
  thunder() { this.tone(900, 80, 0.35, 'sawtooth', 0.05); this.tone(1400, 200, 0.2, 'square', 0.03, 0.05); },
  zap() { this.tone(1800, 300, 0.25, 'square', 0.05); this.tone(200, 60, 0.3, 'sawtooth', 0.04, 0.05); },
  crack() { this.tone(500, 120, 0.15, 'sawtooth', 0.03); },
  munch() { [0, 0.12, 0.24].forEach((d) => this.tone(220, 110, 0.08, 'square', 0.05, d)); },
  star() { this.tone(988, 988, 0.08, 'square', 0.035); this.tone(1319, 1319, 0.16, 'square', 0.035, 0.08); },
  rocket() { this.tone(120, 900, 0.9, 'sawtooth', 0.04); },
  zone() { [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.14, 'triangle', 0.05, i * 0.1)); },
  over() { this.tone(620, 110, 0.7, 'sawtooth', 0.05); },
};
