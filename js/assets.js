import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Modèles KayKit (CC0). Renvoie un dictionnaire nom → objet, plus les personnages.
export async function loadAssets(onProgress = () => {}) {
  const loader = new GLTFLoader().setPath(new URL('../assets/', import.meta.url).href), names = ['village', 'ramparts', 'weapons', 'minion', 'rogue', 'warrior', 'mage'];
  let done = 0;
  const files = Object.fromEntries(await Promise.all(names.map(async n => { const g = await loader.loadAsync(n + '.glb'); onProgress(++done / names.length); return [n, g]; })));
  const props = {};
  for (const pack of ['village', 'ramparts', 'weapons']) for (const child of [...files[pack].scene.children]) props[child.name] = child;
  for (const g of Object.values(files)) g.scene.traverse(o => { if (o.isMesh) { const m = o.material; m.metalness = 0; m.roughness = .85; if (m.map) m.map.anisotropy = 4; } });
  return { props, characters: { minion: files.minion.scene, rogue: files.rogue.scene, warrior: files.warrior.scene, mage: files.mage.scene }, clips: files.minion.animations };
}
