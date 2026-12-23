import { GestureFilter } from './gestures.js';

// Une main : x et y vont de 0 à 1 à l'écran ; tips = bouts des doigts.
const makeHand = () => ({ seen: false, lastSeen: -1e9, x: .5, y: .5, gesture: 'open', filter: new GestureFilter(), tips: Array.from({ length: 5 }, () => ({ x: .5, y: .5 })) });
export const hands = [makeHand(), makeHand()];
const TIPS = [4, 8, 12, 16, 20], PALM = [0, 5, 9, 13, 17];
// La zone utile est plus petite que l'image, pour atteindre les bords sans sortir du cadre.
const spread = v => (v - .5) * 1.35 + .5;

export async function startCamera(onProgress) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
  onProgress('Autorise la caméra dans ton navigateur…');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
  try {
    onProgress('Chargement du suivi des mains (environ 20 Mo la première fois)…');
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.srcObject = stream;
    await video.play();
    const { HandLandmarker } = await import('../vendor/mediapipe/vision_bundle.js');
    const base = new URL('../vendor/mediapipe/', import.meta.url).href;
    const fileset = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' };
    const create = delegate => HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: base + 'hand_landmarker.task', delegate }, runningMode: 'VIDEO', numHands: 2,
    });
    let tracker;
    try { tracker = await create('GPU'); } catch { tracker = await create('CPU'); }
    let lastFrame = -1;
    return now => {
      if (video.readyState < 2 || video.currentTime === lastFrame) return;
      lastFrame = video.currentTime;
      assign(tracker.detectForVideo(video, now).landmarks, video.videoWidth / video.videoHeight, now);
    };
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    throw error;
  }
}

function assign(found, aspect, now) {
  const detections = found.map(points => ({
    points,
    x: spread(1 - PALM.reduce((s, i) => s + points[i].x, 0) / 5),
    y: spread(PALM.reduce((s, i) => s + points[i].y, 0) / 5),
  }));
  // Chaque main garde son emplacement d'une image à l'autre : le plus proche gagne.
  const pairs = [];
  detections.forEach((det, d) => hands.forEach((hand, h) => pairs.push({ d, h, cost: Math.hypot(det.x - hand.x, det.y - hand.y) + (hand.seen ? 0 : 10) })));
  pairs.sort((a, b) => a.cost - b.cost);
  const usedD = new Set(), usedH = new Set();
  for (const { d, h } of pairs) {
    if (usedD.has(d) || usedH.has(h)) continue;
    usedD.add(d); usedH.add(h);
    const hand = hands[h], det = detections[d];
    if (!hand.seen) hand.filter = new GestureFilter();
    const k = hand.seen ? .5 : 1;
    hand.x += (det.x - hand.x) * k; hand.y += (det.y - hand.y) * k;
    TIPS.forEach((t, i) => {
      hand.tips[i].x += (spread(1 - det.points[t].x) - hand.tips[i].x) * k;
      hand.tips[i].y += (spread(det.points[t].y) - hand.tips[i].y) * k;
    });
    hand.gesture = hand.filter.update(det.points, aspect);
    hand.seen = true; hand.lastSeen = now;
  }
  hands.forEach((hand, h) => { if (!usedH.has(h) && now - hand.lastSeen > 250) { hand.seen = false; hand.gesture = 'open'; } });
}

// Souris ou doigt : bouger = main ouverte, clic maintenu = poing, clic droit = pincer, E = inventaire.
export function startMouse(canvas) {
  const hand = hands[0];
  const move = e => {
    hand.seen = true; hand.x = e.clientX / innerWidth; hand.y = e.clientY / innerHeight;
    hand.tips.forEach((tip, i) => { const a = -2.6 + i * .5; tip.x = hand.x + Math.cos(a) * .035; tip.y = hand.y + Math.sin(a) * .06; });
  };
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); move(e); hand.gesture = e.button === 2 ? 'pinch' : 'fist'; });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { hand.gesture = 'open'; });
  addEventListener('keydown', e => { if (e.key.toLowerCase() === 'e' && !e.repeat) hand.gesture = 'victory'; });
  addEventListener('keyup', e => { if (e.key.toLowerCase() === 'e' && hand.gesture === 'victory') hand.gesture = 'open'; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  return () => {};
}
