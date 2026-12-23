import { GestureReader, readPose } from './gestes.js';

// Pose dessinée pour la souris : doigts tendus (1) ou repliés (0).
function drawnPose(curl) {
  const p = [{ x: 0, y: .95, z: 0 }];
  const thumb = [[-.32, .62], [-.58, .32], [-.74, .06], [-.84, -.16]], closed = [[-.3, .6], [-.46, .3], [-.3, .1], [-.05, .06]];
  thumb.forEach((t, i) => p.push({ x: t[0] + (closed[i][0] - t[0]) * curl, y: t[1] + (closed[i][1] - t[1]) * curl, z: -.2 * curl }));
  [[-.36, -.02, -.13, .86], [-.12, -.1, -.03, .98], [.13, -.04, .06, .9], [.35, .1, .16, .7]].forEach(([x, y, lean, length]) => {
    const parts = [.46, .3, .24]; let cx = x, cy = y, cz = 0, angle = 0; p.push({ x, y, z: 0 });
    for (const part of parts) { angle += curl * 1.5; cx += lean * part * (1 - curl); cy -= Math.cos(angle) * part * length; cz -= Math.sin(angle) * part * length; p.push({ x: cx, y: cy, z: cz }); }
  });
  return p;
}
const OPEN = drawnPose(0), CLOSED = drawnPose(1);

// x, y : curseur de visée, de 0 à 1. shape : 21 points centrés sur la paume.
const makeHand = () => ({ seen: false, cy: .5, frames: 0, lastSeen: -1e9, x: .5, y: .5, gesture: 'open', progress: 0, sign: null, reader: new GestureReader(), shape: OPEN.map(p => ({ ...p })), raw: { x: .5, y: .5, vx: 0, vy: 0, at: 0 } });
export const hands = [makeHand(), makeHand()];
export const stats = { mode: '', fps: 0, delay: 0, interval: 33 };

const PALM = [0, 5, 9, 13, 17], REACH_X = 1.5, TOP = .03, LOW = .985; // on atteint les bords de l'écran sans sortir du cadre de la caméra
// Hauteurs de la main dans l'image de la caméra (0 en haut, 1 en bas) qui donnent le haut et le bas de l'écran.
// Réglées pour chaque personne : « la main la plus basse » doit toujours donner le sol à ses pieds.
const DEFAULT_RANGE = { high: .24, low: .66 };
export const range = { ...DEFAULT_RANGE, set: false };
try { const kept = JSON.parse(localStorage.getItem('mains.portee')); if (kept && kept.low - kept.high > .12) Object.assign(range, kept, { set: true }); } catch { /* rien de gardé */ }
export function setRange(high, low) {
  low = Math.min(.8, Math.max(.35, low)); high = Math.max(.08, Math.min(high, low - .18));
  Object.assign(range, { high, low, set: true });
  try { localStorage.setItem('mains.portee', JSON.stringify({ high, low })); } catch { /* pas de mémoire */ }
}
const height = cy => TOP + (cy - range.high) / (range.low - range.high) * (LOW - TOP);
// Une perte plus courte que ça (flou, main rapide) passe inaperçue. S'allonge si la machine analyse lentement.
const grace = hand => Math.min(1800, Math.max(380, stats.interval * 3.2)) * (hand && hand.raw.y > .8 ? 2.6 : 1); // une main basse sort souvent du cadre : on lui laisse le temps de revenir

export async function startCamera(onProgress) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
  onProgress('Autorise la caméra dans ton navigateur…');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 }, facingMode: 'user' }, audio: false });
  try {
    onProgress('Chargement du suivi des mains (environ 20 Mo la première fois)…');
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.srcObject = stream; await video.play();
    const base = new URL('vendor/mediapipe/', document.baseURI).href;
    let engine;
    try { engine = await workerEngine(base); stats.mode = 'worker'; } catch (error) { console.info('Suivi sur le fil principal :', error); engine = await localEngine(base); stats.mode = 'local'; }
    let last = -1, busy = false, sent = 0, asked = 0;
    engine.onresult = result => {
      busy = false; const now = performance.now(); stats.delay = now - result.time; stats.engine = result.engine ?? 'GPU';
      if (sent) { stats.interval += (Math.min(900, now - sent) - stats.interval) * .25; stats.fps = 1000 / stats.interval; } sent = now;
      receive(result.landmarks, result.worldLandmarks, video.videoWidth / video.videoHeight, now);
    };
    return (now, dt) => {
      // 30 analyses par seconde suffisent : au-delà, on chargerait la machine pour rien.
      if (!busy && now - asked > 28 && video.readyState >= 2 && video.currentTime !== last) { asked = now; last = video.currentTime; busy = true; engine.send(video, performance.now()).catch(() => { busy = false; }); }
      follow(now, dt);
    };
  } catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
}

function workerEngine(base) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(base + 'worker.js');
    const engine = { onresult() {}, async send(video, time) { const frame = await createImageBitmap(video); worker.postMessage({ frame, time }, [frame]); } };
    const fail = error => { worker.terminate(); reject(error); };
    worker.onerror = fail;
    worker.onmessage = ({ data }) => { if (data.ready) resolve(engine); else if (data.error) fail(data.error); else engine.onresult(data); };
    worker.postMessage({ base });
  });
}

async function localEngine(base) {
  const { HandLandmarker } = await import(/* @vite-ignore */ base + 'vision_bundle.js');
  const files = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' };
  const create = delegate => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: base + 'hand_landmarker.task', delegate }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .6, minHandPresenceConfidence: .6 });
  let tracker; try { tracker = await create('GPU'); } catch { tracker = await create('CPU'); }
  return { onresult() {}, async send(video, time) { this.onresult({ ...tracker.detectForVideo(video, time), time }); } };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function receive(found, world, aspect, now) {
  const detections = found.map((points, i) => {
    const cx = PALM.reduce((s, k) => s + points[k].x, 0) / 5, cy = PALM.reduce((s, k) => s + points[k].y, 0) / 5;
    const size = Math.max(.02, Math.hypot((points[0].x - points[9].x) * aspect, points[0].y - points[9].y), Math.hypot((points[5].x - points[17].x) * aspect, points[5].y - points[17].y) * 1.25);
    // Zone utile réduite : on atteint les bords de l'écran sans sortir du cadre.
    return { points, world: world[i], cx, cy, size, x: clamp((.5 - cx) * REACH_X + .5, .03, .97), y: clamp(height(cy), TOP, LOW) };
  });
  const pairs = [];
  detections.forEach((det, d) => hands.forEach((hand, h) => {
    const known = now - hand.lastSeen < grace(hand); pairs.push({ d, h, cost: Math.hypot(det.x - hand.raw.x, det.y - hand.raw.y) + (known ? 0 : 10 + h) });
  }));
  pairs.sort((a, b) => a.cost - b.cost);
  const usedD = new Set(), usedH = new Set();
  for (const { d, h } of pairs) {
    if (usedD.has(d) || usedH.has(h)) continue;
    usedD.add(d); usedH.add(h); absorb(hands[h], detections[d], aspect, now);
  }
}

function absorb(hand, det, aspect, now) {
  const fresh = now - hand.lastSeen > grace(hand), raw = hand.raw;
  if (fresh) { hand.reader = new GestureReader(); hand.frames = 0; hand.seen = false; hand.gesture = 'open'; }
  hand.frames++; hand.lastSeen = now; hand.cy = det.cy; hand.size = det.size;
  if (fresh) Object.assign(raw, { x: det.x, y: det.y, vx: 0, vy: 0, at: now });
  else {
    // Filtre « One Euro » : très lissé quand la main est calme, presque direct quand elle va vite.
    const dt = clamp((now - raw.at) / 1000, .004, .2), alpha = cutoff => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    const kv = alpha(5); raw.vx += ((det.x - raw.x) / dt - raw.vx) * kv; raw.vy += ((det.y - raw.y) / dt - raw.vy) * kv;
    const k = alpha(1.5 + 13 * Math.hypot(raw.vx, raw.vy)); raw.x += (det.x - raw.x) * k; raw.y += (det.y - raw.y) * k; raw.at = now;
  }
  // Une main doit exister sur 3 images avant d'agir : élimine les fausses détections.
  if (!hand.seen && hand.frames >= (stats.interval > 90 ? 2 : hand === hands[0] ? 3 : 8)) { hand.seen = true; hand.x = raw.x; hand.y = raw.y; }
  const blend = fresh ? 1 : .6;
  hand.shape.forEach((s, i) => {
    const p = det.points[i]; s.x += (-(p.x - det.cx) * aspect / det.size - s.x) * blend; s.y += ((p.y - det.cy) / det.size - s.y) * blend; s.z += (p.z * aspect / det.size - s.z) * blend * .7;
  });
  hand.gesture = hand.reader.update(readPose(det.world, hand.reader.current), now);
  hand.progress = hand.reader.progress; hand.sign = hand.progress > 0 ? hand.reader.candidate : null;
}

// Entre deux images de la caméra, on prolonge le mouvement pour coller à la main.
export function follow(now, dt) {
  for (const hand of hands) {
    if (now - hand.lastSeen > grace(hand)) { hand.seen = false; hand.progress = 0; continue; }
    if (!hand.seen) continue;
    const ahead = clamp((now - hand.raw.at + stats.delay * .5) / 1000, 0, .06), k = 1 - Math.exp(-dt * 48);
    const speed = Math.hypot(hand.raw.vx, hand.raw.vy), lead = speed > .12 && now - hand.lastSeen < 120 ? ahead : 0;
    hand.x += (clamp(hand.raw.x + hand.raw.vx * lead, .01, .99) - hand.x) * k; hand.y += (clamp(hand.raw.y + hand.raw.vy * lead, .01, .99) - hand.y) * k;
  }
}

// Souris : clic maintenu = poing, clic droit maintenu = index, E = roue.
export function startMouse(dom) {
  const hand = hands[0]; let curl = 0;
  const move = e => { hand.seen = true; hand.lastSeen = 1e15; hand.x = clamp(e.clientX / innerWidth, 0, 1); hand.y = clamp(e.clientY / innerHeight, 0, 1); };
  addEventListener('pointermove', move);
  dom.addEventListener('pointerdown', e => { move(e); hand.gesture = e.button === 2 ? 'index' : 'fist'; });
  for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, () => { hand.gesture = 'open'; });
  addEventListener('keydown', e => { if (e.code === 'KeyE' && !e.repeat) { hand.seen = true; hand.gesture = 'victory'; } });
  addEventListener('keyup', e => { if (e.code === 'KeyE' && hand.gesture === 'victory') hand.gesture = 'open'; });
  addEventListener('contextmenu', e => e.preventDefault());
  stats.mode = 'souris';
  return (now, dt) => {
    curl += ((hand.gesture === 'fist' ? 1 : 0) - curl) * (1 - Math.exp(-dt * 18));
    const point = hand.gesture === 'index'; hand.shape.forEach((s, i) => { const k = point ? (i > 4 && i < 9 ? 0 : 1) : curl; for (const a of 'xyz') s[a] += (OPEN[i][a] + (CLOSED[i][a] - OPEN[i][a]) * k - s[a]) * .5; });
  };
}
