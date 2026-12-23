# website
The best website in the world

## La vallée

Un monde lumineux en 3D qui se contrôle avec les mains, devant une webcam.

| Geste | Effet | À la souris |
| --- | --- | --- |
| Main ouverte | Les fleurs poussent, les lucioles s'écartent | Bouger |
| Poing | Les lucioles sont aspirées | Maintenir le clic |
| Rouvrir la main | Explosion et onde de lumière | Relâcher |
| Pincer et glisser | La nuit devient le jour | Clic droit et glisser |
| Deux mains proches | Arc électrique | (caméra seulement) |

L'image de la caméra est analysée dans le navigateur. Elle n'est ni affichée, ni enregistrée, ni envoyée.

## Lancer en local

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000. La caméra exige `localhost` ou `https`.

Aucune installation : three.js et MediaPipe sont dans `vendor/`.
