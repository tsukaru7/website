// Analyse la main hors du fil principal : le décor reste fluide pendant le calcul.
let tracker;
async function setup(base) {
  const { HandLandmarker } = await import(base + 'vision_bundle.js');
  const files = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' };
  const create = delegate => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'hand_landmarker.task', delegate }, runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: .6, minHandPresenceConfidence: .6, minTrackingConfidence: .5,
  });
  try { tracker = await create('GPU'); } catch { tracker = await create('CPU'); }
}
onmessage = async ({ data }) => {
  if (data.base) { try { await setup(data.base); postMessage({ ready: true }); } catch (error) { postMessage({ error: String(error) }); } return; }
  try { const { landmarks, worldLandmarks } = tracker.detectForVideo(data.frame, data.time); postMessage({ landmarks, worldLandmarks, time: data.time }); }
  catch (error) { postMessage({ landmarks: [], worldLandmarks: [], time: data.time, warning: String(error) }); }
  data.frame.close();
};
