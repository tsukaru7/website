// Les sons du jeu, fabriqués ici : la coupe, les golems, les combos, les récompenses.
// (Ceux des autres sorts viennent de sound.js, de Small Magic.)
export function createSons() {
  let ctx = null, out = null, noise = null, quiet = false;
  const wake = () => {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return;
    ctx = new C(); out = ctx.createGain(); out.gain.value = quiet ? 0 : .5; out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    const n = ctx.sampleRate * 2; noise = ctx.createBuffer(1, n, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  };
  const env = (v, len, wait = 0, attack = .004) => { const g = ctx.createGain(), t = ctx.currentTime + wait; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + len); g.connect(out); return g; };
  const tone = (from, to, len, v = .2, type = 'sine', wait = 0, attack) => { if (!ctx) return; const o = ctx.createOscillator(), t = ctx.currentTime + wait; o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len); o.connect(env(v, len, wait, attack)); o.start(t); o.stop(t + len + .02); };
  const hiss = (type, from, to, len, v = .3, wait = 0, q = .8, attack) => { if (!ctx) return; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), t = ctx.currentTime + wait; s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len); s.connect(f).connect(env(v, len, wait, attack)); s.start(t, Math.random()); s.stop(t + len + .02); };
  let lastStep = 0;
  const all = {
    draw() { tone(900, 1500, .5, .05, 'triangle'); hiss('bandpass', 3000, 6000, .5, .05); },
    cut() { hiss('bandpass', 1200, 9000, .28, .8, 0, 1.6, .06); tone(3100, 2900, 1.1, .09, 'triangle', .05); tone(4650, 4400, .9, .05, 'sine', .05); hiss('lowpass', 900, 60, 1.2, .9, .2); tone(90, 26, 1, .8, 'sine', .2); },
    hit() { hiss('lowpass', 1600, 200, .22, .4); tone(160, 60, .2, .3); },
    crumble() { hiss('lowpass', 1100, 90, .9, .6); for (let i = 0; i < 5; i++) hiss('bandpass', 300 + Math.random() * 500, 150, .12, .35, .05 + Math.random() * .6, 3); },
    step(near) { const t = performance.now(); if (t - lastStep < 140) return; lastStep = t; tone(62, 28, .5, .7 * near); hiss('lowpass', 260, 50, .4, .5 * near); },
    roar() { tone(95, 42, 1.7, .5, 'sawtooth', 0, .25); tone(61, 35, 1.9, .45, 'square', .05, .3); hiss('bandpass', 420, 160, 1.7, .5, 0, 1.2, .25); },
    hurt() { tone(300, 70, .4, .4, 'square'); hiss('lowpass', 2200, 100, .5, .5); },
    gem() { [0, 4, 7, 12].forEach((n, i) => tone(523 * 2 ** (n / 12), 523 * 2 ** (n / 12), .5, .12, 'triangle', i * .07)); },
    combo() { [0, 3, 7, 10, 15].forEach((n, i) => tone(392 * 2 ** (n / 12), 400 * 2 ** (n / 12), .8, .13, 'triangle', i * .06)); hiss('highpass', 4000, 9000, .8, .08); },
    unlock() { [0, 7, 12, 16, 19, 24].forEach((n, i) => { tone(261 * 2 ** (n / 12), 261 * 2 ** (n / 12), 1.6, .12, 'triangle', i * .11); tone(522 * 2 ** (n / 12), 522 * 2 ** (n / 12), 1.2, .04, 'sine', i * .11); }); },
    wave() { tone(146, 146, 1.5, .28, 'sawtooth', 0, .1); tone(220, 220, 1.5, .2, 'sawtooth', .12, .1); tone(293, 293, 1.7, .16, 'sawtooth', .24, .1); },
    pick() { tone(660, 990, .1, .1, 'triangle'); }, choose() { tone(520, 1040, .18, .16, 'triangle'); }, no() { tone(170, 110, .22, .2, 'square'); },
    tick() { tone(1200, 1100, .06, .12, 'square'); }, throw() { hiss('bandpass', 300, 1200, .7, .35, 0, 1, .2); },
    blade() { tone(70, 340, 1.2, .3, 'sawtooth', 0, .5); }, slam() { hiss('lowpass', 3000, 40, 2.4, 1); tone(70, 20, 2, .9); },
  };
  return { wake, set quiet(v) { quiet = v; if (out) out.gain.setTargetAtTime(v ? 0 : .5, ctx.currentTime, .05); }, get quiet() { return quiet; }, play(name, a) { if (ctx && !quiet) all[name]?.(a); } };
}
