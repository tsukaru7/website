# website
The best website in the world

## Le rempart

Un jeu médiéval en 3D qui se joue avec les mains, devant une webcam. Les morts sortent du château et marchent sur le village. Le Roi des morts arrive toutes les quatre vagues.

| Geste | Effet | Au clavier et à la souris |
| --- | --- | --- |
| Poing, puis main grande ouverte | Charger, puis lancer le sort | Maintenir le clic, relâcher |
| Index et majeur levés, tenus | Ouvrir l'inventaire, bouger pour choisir, ouvrir la main | Maintenir E |
| Index levé, tenu | Feu | 1 |
| Trois doigts levés, tenus | Glace | 2 |
| Index et petit doigt levés, tenus | Foudre | 3 |
| Petit doigt levé, tenu | Tornade | 4 |
| Par l'inventaire | Trou noir | 5 |
| Deux poings, puis mains ouvertes | Météores, jauge pleine | Espace |
| Pincer, tenir et glisser | Changer l'heure du jour | Clic droit et glisser |

L'image de la caméra est analysée dans le navigateur. Elle n'est ni affichée, ni enregistrée, ni envoyée.

## Lancer en local

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000. La caméra exige `localhost` ou `https`.

Aucune installation : three.js et MediaPipe sont dans `vendor/`. Les crédits des modèles 3D sont dans `assets/CREDITS.md`.

Tests des gestes : `node --test tests/gestures.test.mjs`
