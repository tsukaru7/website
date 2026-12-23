// Analyse la main hors du fil principal : le décor reste fluide pendant le calcul.
let make, tracker, engine = 'CPU', times = [], trial = null;
async function setup(base) {
  const { HandLandmarker } = await import(base + 'vision_bundle.js');
  const files = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' };
  make = delegate => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'hand_landmarker.task', delegate }, runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: .6, minHandPresenceConfidence: .6, minTrackingConfidence: .5,
  });
  // Processeur d'abord : la carte graphique reste libre pour le jeu.
  try { tracker = await make('CPU'); } catch { tracker = await make('GPU'); engine = 'GPU'; trial = 'fini'; }
}
// Si le processeur est trop lent, on essaie la carte graphique et on garde le plus rapide.
async function choose(ms) {
  if (trial === 'fini') return; times.push(ms); if (times.length < 24) return;
  const median = times.sort((a, b) => a - b)[12]; times = [];
  if (!trial) { if (median < 30) { trial = 'fini'; return; } const cpu = tracker; try { tracker = await make('GPU'); engine = 'GPU'; trial = { cpu, median }; } catch { tracker = cpu; trial = 'fini'; } return; }
  if (median > trial.median * .85) { tracker.close(); tracker = trial.cpu; engine = 'CPU'; } else trial.cpu.close(); trial = 'fini';
}
onmessage = async ({ data }) => {
  if (data.base) { try { await setup(data.base); postMessage({ ready: true }); } catch (error) { postMessage({ error: String(error) }); } return; }
  const start = performance.now(); let result = { landmarks: [], worldLandmarks: [] };
  try { result = tracker.detectForVideo(data.frame, data.time); } catch (error) { console.warn(error); }
  data.frame.close(); const ms = performance.now() - start, name = engine;
  if (result.landmarks.length) await choose(ms); postMessage({ landmarks: result.landmarks, worldLandmarks: result.worldLandmarks, time: data.time, engine: name });
};
