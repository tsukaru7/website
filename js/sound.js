// Sons fabriqués à la volée : aucun fichier audio à charger.
export class Sound {
  constructor() { this.muted = false; }
  start() {
    if (this.ctx) return;
    const Context = window.AudioContext ?? window.webkitAudioContext; if (!Context) return;
    this.ctx = new Context(); this.out = this.ctx.createGain(); this.out.gain.value = .5;
    const limiter = this.ctx.createDynamicsCompressor(); this.out.connect(limiter).connect(this.ctx.destination);
    const n = this.ctx.sampleRate * 2, buffer = this.ctx.createBuffer(1, n, this.ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    // Nappe d'ambiance très discrète.
    [55, 82.5, 110.4].forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), l = this.ctx.createOscillator(), lg = this.ctx.createGain();
      o.frequency.value = f; g.gain.value = .035; l.frequency.value = .05 + i * .03; lg.gain.value = .02; l.connect(lg).connect(g.gain); o.connect(g).connect(this.out); o.start(); l.start();
    });
  }
  toggle() { this.muted = !this.muted; if (this.out) this.out.gain.setTargetAtTime(this.muted ? 0 : .5, this.ctx.currentTime, .05); return this.muted; }
  envelope(volume, length) { const g = this.ctx.createGain(), t = this.ctx.currentTime; g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(.0008, t + length); g.connect(this.out); return g; }
  tone(from, to, length, volume = .2, type = 'sine') {
    if (!this.ctx) return; const o = this.ctx.createOscillator(), t = this.ctx.currentTime;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length); o.connect(this.envelope(volume, length)); o.start(); o.stop(t + length);
  }
  noise(from, to, length, volume = .3) {
    if (!this.ctx) return; const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), t = this.ctx.currentTime;
    s.buffer = this.noiseBuffer; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
    s.connect(f).connect(this.envelope(volume, length)); s.start(t, Math.random()); s.stop(t + length);
  }
  select() { this.tone(520, 880, .14, .12, 'triangle'); }
  ready() { this.tone(660, 1320, .3, .1); }
  cast(power) {
    ({ fire: () => { this.noise(2600, 300, .6, .35); this.tone(220, 70, .4, .2); }, gather: () => { this.tone(48, 190, 2.4, .35, 'sawtooth'); this.noise(120, 2400, 2.4, .2); }, hole: () => this.tone(200, 30, 2.6, .45), wind: () => this.noise(260, 1500, 2.6, .35),
      grab: () => this.tone(140, 420, .35, .2, 'triangle'), throw: () => this.noise(900, 3000, .3, .25), time: () => { this.tone(1400, 200, .9, .15, 'triangle'); this.tone(90, 60, 1.4, .3); }, tick: () => this.tone(1900, 1500, .05, .08, 'square'), draw: () => { this.tone(1200, 2600, .6, .07); this.tone(70, 45, 1, .35); }, cut: () => { this.noise(9000, 1500, .5, .5); [2300, 3450, 4600].forEach(f => this.tone(f, f * .96, 1.5, .08)); } })[power]?.();
  }
  // Pierres qui tombent. Jamais plus d'une dizaine à la seconde.
  knock(force, wood) { const t = this.ctx?.currentTime ?? 0; if (t - (this.lastKnock ?? 0) < .07) return; this.lastKnock = t; const v = Math.min(.45, force * .035); if (wood) { this.tone(260 + Math.random() * 120, 90, .12, v, 'triangle'); this.noise(1600, 300, .12, v * .6); } else { this.noise(700 + Math.random() * 500, 60, .28 + force * .02, v); this.tone(95, 38, .25, v); } }
  big() { this.noise(5000, 35, 3, 1); this.tone(75, 20, 2.4, .9); }
  boom() { this.noise(1400, 50, .9, .6); this.tone(110, 28, .7, .6); }
}
