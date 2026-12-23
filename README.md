# website
The best website in the world

## La vallée

Un jeu de pouvoirs en 3D qui se joue avec les mains, devant une webcam. Des ombres traversent la vallée par vagues, un colosse arrive toutes les quatre vagues.

| Geste | Effet | Au clavier et à la souris |
| --- | --- | --- |
| Poing, puis main ouverte | Charger, puis lancer le pouvoir | Maintenir le clic, relâcher |
| Index et majeur levés | Ouvrir l'inventaire, bouger pour choisir | Maintenir E |
| Index levé | Feu | 1 |
| Trois doigts levés | Glace | 2 |
| Index et auriculaire levés | Foudre | 3 |
| Auriculaire levé | Tornade | 4 |
| Par l'inventaire | Trou noir | 5 |
| Deux poings, puis mains ouvertes | Météores, jauge pleine | Espace |
| Pincer et glisser | Changer l'heure du jour | Clic droit et glisser |

L'image de la caméra est analysée dans le navigateur. Elle n'est ni affichée, ni enregistrée, ni envoyée.

## Lancer en local

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000. La caméra exige `localhost` ou `https`.

Aucune installation : three.js et MediaPipe sont dans `vendor/`.
