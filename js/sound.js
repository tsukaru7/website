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
    ({ fire: () => this.noise(2500, 300, .6, .35), ice: () => [1500, 1900, 2500].forEach(f => this.tone(f, f * .8, .5, .07)), storm: () => { this.noise(9000, 90, 1.3, .8); this.tone(120, 30, .8, .5); },
      wind: () => this.noise(300, 1600, 2.5, .3), hole: () => this.tone(240, 28, 2.2, .45), meteors: () => { this.noise(200, 3000, 2, .4); this.tone(60, 200, 1.5, .4, 'sawtooth'); } })[power]?.();
  }
  boom() { this.noise(1400, 50, .9, .6); this.tone(110, 28, .7, .6); }
  shatter() { [2100, 2900, 3700].forEach(f => this.tone(f * (.9 + Math.random() * .2), f * .6, .3, .05, 'triangle')); }
  kill(combo) { const scale = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22]; this.tone(330 * 2 ** (scale[Math.min(combo, 10) - 1] / 12), 340 * 2 ** (scale[Math.min(combo, 10) - 1] / 12), .6, .16, 'triangle'); }
  wave() { this.tone(110, 165, 1.4, .25, 'triangle'); }
  hit() { this.tone(90, 40, .8, .5, 'sawtooth'); }
}
