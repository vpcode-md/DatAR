# Moteur de lecture médicale (OCR-Medical)

Les fichiers `imgproc.js`, `layout.js`, `domain.js` et `pipeline.js` sont ceux du moteur OCR-Medical du Dr Vincent Pey, repris **sans modification**. Ils ont été extraits le 01/12/2026 de `OCR-Medical-hors-ligne.html`. `INTEGRATION.md` et `AMELIORATION.md` sont les notices de ce moteur.

| Fichier | SHA-256 |
|---|---|
| `imgproc.js` | 95a01005c6427c004ee9321fb33e88b8100e2039c38eaf75f7fd69416c91f3bb |
| `layout.js` | d5fe73b30b241c09abac0cf96d31982a2e089172a95e0495b05208be969a7ff5 |
| `domain.js` | 77263b8e9e947ab2830e875e16de750ce715450ffd153dfc5a69f890165efb73 |
| `pipeline.js` | 0273cb64a42400a6a425f9e87a36fb416c31693391c23e5c60cfc2bacdd97103 |

## Comment DatAR s'en sert

- `build.py` embarque les quatre fichiers dans `DatAR.html`, en blocs chargés seulement quand on lance une lecture médicale.
- Le worker Tesseract est celui de DatAR : `Pipeline.workerSource` est remplacé par `ocrResources().worker`. Ce worker sert les modèles `fra` et `eng` depuis la page et refuse toute connexion.
- Avant chaque image, les bornes plausibles du dictionnaire DatAR sont copiées dans `Domain.LAB_PLAUSIBLE` pour les examens du lexique du moteur.
- L'interface (`js/91_ocr.js`) remplace `app.js` : file d'attente, conversion des documents, validation vers le projet.

## Mettre à jour le moteur

Remplacez ces quatre fichiers par ceux du projet OCR-Medical, relancez `python3 build.py`, puis `python3 tests/regression/regr_ocr_med.py`. Le banc de mesure du moteur (images et vérité terrain) reste dans le projet OCR-Medical ; il n'est pas publié avec DatAR, car sa vérité terrain contient des identités, même simulées.
