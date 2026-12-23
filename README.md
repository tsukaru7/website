# website
The best website in the world

## Les mains du mage

Un jeu de magie en 3D qui se joue avec les mains, devant une webcam : des vagues de golems, des colosses à trancher, dix sorts à gagner, six combos à découvrir et trois défis avec records.

Le monde, les sorts et la physique viennent de [Small Magic 2.2.1](https://github.com/alan313313/small-magic), de Blendi et Patch (licence MIT). Ce jeu en est une version modifiée, sans lien officiel avec eux. Voir [CREDITS.md](CREDITS.md).

| Geste | Effet | Au clavier et à la souris |
| --- | --- | --- |
| Main ouverte | Viser | Bouger la souris |
| Poing, puis main ouverte | Préparer le sort (ou le garder), puis le lancer | Maintenir le clic, relâcher |
| Index levé, puis un trait dans l'air | Couper tout ce que le trait croise, collines comprises | Maintenir le clic droit |
| Deux doigts en V, tenus | La roue des sorts | Maintenir E, molette, ou 1 à 0 |
| Trois doigts levés, tenus | Avancer | ZQSD |
| Main au bord de l'écran | Tourner la tête | Souris au bord de l'écran |

L'image de la caméra est analysée dans le navigateur. Elle n'est ni affichée, ni enregistrée, ni envoyée.

Il faut Chrome ou Edge à jour (WebGPU) pour que les bâtiments soient là ; sans WebGPU, le reste marche.

## Travailler dessus

Le code est dans `source/`. Ce qui a été ajouté à Small Magic est dans `source/src/jeu/`. La compilation écrit `index.html` et `assets/` à la racine, d'où GitHub Pages sert le jeu.

```bash
cd source && npm ci --ignore-scripts && npm run build && npm run serve
```

Puis ouvrir http://localhost:5550. Tests des gestes, depuis la racine : `node --test tests/gestures.test.mjs`
