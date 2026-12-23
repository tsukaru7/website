# website
The best website in the world

## Les mains du mage

Un bac à sable magique en 3D qui se joue avec les mains, devant une webcam. Une prairie, un donjon, une chaumière et une grange bâtis pièce par pièce : tout se casse, brûle, se tranche, et tout se répare.

| Geste | Effet | Au clavier et à la souris |
| --- | --- | --- |
| Poing, puis main grande ouverte | Préparer le sort, puis le lancer où l'on vise | Maintenir le clic, relâcher |
| Index levé, puis un trait dans l'air | Trancher tout ce que le trait barre à l'écran | Maintenir le clic droit |
| Index et majeur levés, tenus | Ouvrir la roue des sorts, bouger pour choisir, ouvrir la main | Maintenir E, ou 1 à 6 |
| Trois doigts levés, tenus | Avancer | ZQSD |
| Main au bord de l'écran | Tourner | Flèches gauche et droite |

| Sort | Poing fermé | Main ouverte |
| --- | --- | --- |
| Feu | la boule grossit | elle part, l'herbe et le bois prennent feu |
| Explosion | les cercles s'empilent dans le ciel | tout saute |
| Trou noir | il aspire | il recrache |
| Tornade | elle suit la main | elle s'éteint |
| Attraper | une pièce vole au bout de la main | elle part vers le point visé |
| Temps | tout recule et se répare | le temps repart |

L'image de la caméra est analysée dans le navigateur. Elle n'est ni affichée, ni enregistrée, ni envoyée.

## Lancer en local

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000. La caméra exige `localhost` ou `https`. Aucune installation : three.js, Rapier et MediaPipe sont dans `vendor/`. Les crédits sont dans [CREDITS.md](CREDITS.md).

Tests des gestes : `node --test tests/gestures.test.mjs`
