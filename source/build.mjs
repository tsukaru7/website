// Compile le jeu : écrit index.html et assets/ à la racine du dépôt, d'où GitHub Pages le sert.
//   cd source && npm ci --ignore-scripts && npm run build
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
execSync(`node "${path.join(here, 'node_modules/vite/bin/vite.js')}" build --config vite.config.mjs`, { cwd: here, stdio: 'inherit' });
fs.rmSync(path.join(root, 'assets'), { recursive: true, force: true });
fs.cpSync(path.join(here, 'dist/assets'), path.join(root, 'assets'), { recursive: true });
for (const f of ['index.html', 'THIRD-PARTY-NOTICES.md']) fs.copyFileSync(path.join(here, 'dist', f), path.join(root, f));
for (const [from, to] of [['LICENSE', 'LICENSE.txt'], ['LICENCE-NOTES.md', 'LICENCE-NOTES.md'], ['vendor/three-avbd/LICENSE', 'LICENSE-three-avbd.txt'], ['vendor/three-avbd/THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md']]) fs.copyFileSync(path.join(here, from), path.join(root, to));
fs.mkdirSync(path.join(root, 'audio'), { recursive: true }); fs.writeFileSync(path.join(root, 'audio/manifest.json'), '[]\n');
