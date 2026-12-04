# Notice d'intégration — moteur OCR médical hors ligne

Cette notice s'adresse à un assistant (Claude) chargé d'intégrer la reconnaissance de documents de soins dans une autre application web. Elle dit ce que fait le moteur, comment l'appeler, ce qu'il renvoie, et ce qu'il ne faut pas casser. Le détail des algorithmes et l'historique des mesures sont dans `README.md`.

## Ce que fait le moteur

Entrée : une photo ou une capture d'écran. Sortie : des données structurées (valeurs, libellés, dates, alertes) et le texte libre. Tout s'exécute dans le navigateur, sans aucune requête réseau.

Documents reconnus aujourd'hui :

| Document | Sortie |
|---|---|
| Tickets d'analyseur de gaz du sang (RAPIDPoint 500), un ou plusieurs par photo | un jeu de paramètres par ticket, heure, identité, alertes de cohérence |
| Tableaux à en-tête de dates ou d'heures (résultats de laboratoire, feuilles horaires) | une valeur par (ligne, colonne datée), flèche haut/bas, borne, unité |
| Formulaires (captures d'écran natives) | couples libellé → valeur |
| Texte libre | blocs de paragraphes |

Exactitude mesurée sur le jeu de référence (21 images, 1 376 cellules) : 93,7 %. Ces images ont aussi servi au réglage : sur des documents nouveaux, attendre moins, et prévoir une étape de relecture humaine.

## Architecture

Cinq fichiers JavaScript sans dépendance autre que tesseract.js, chargés dans cet ordre. Chacun attache un objet global.

| Fichier | Global | Rôle | Dépend du DOM |
|---|---|---|---|
| `src/imgproc.js` | `IP` | traitement d'image (normalisation, redressement, filets, cases, découpe des tickets) | non |
| `src/layout.js` | `Layout` | mots → lignes → tableaux, formulaires, texte | non |
| `src/domain.js` | `Domain` | lexique, unités, bornes, lecture des tickets, contrôles de cohérence | non |
| `src/pipeline.js` | `Pipeline` | orchestration, moteur Tesseract, secondes passes | oui (canvas, `document`) |
| `src/app.js` | `OCRM` | interface de démonstration | oui |

Pour intégrer la fonctionnalité, reprendre les quatre premiers fichiers et remplacer `app.js` par l'interface de l'application hôte. `layout.js` et `domain.js` s'utilisent aussi sous Node (`require`), ce qui permet de rejouer la mise en page sur des mots OCR enregistrés (voir `test/replay.js`).

## Appel minimal

```js
// 1. démarrer le moteur (une fois) — charge Tesseract et les modèles depuis la page
await Pipeline.initEngine({ lang: 'fra+eng', workers: navigator.hardwareConcurrency || 2 });

// 2. traiter une image (File, Blob ou URL blob:/data:)
const img = await Pipeline.loadImage(file);
const result = await Pipeline.processImage(img, file.name, { mode: 'auto' }, (etape) => console.log(etape));

// 3. exploiter le résultat
for (const r of result.records) console.log(r.section, r.row, r.col, r.value, r.flag, r.check);
```

Options de `processImage` (toutes facultatives) :

| Option | Valeurs | Effet |
|---|---|---|
| `mode` | `'auto'` (défaut), `'table'`, `'text'`, `'page'` | `'page'` désactive la découpe en tickets ; `'text'` ne cherche pas de tableau |
| `psm` | `'11'`, `'6'`, `'3'`, `'4'` | force le mode de segmentation Tesseract (sinon choisi selon la scène) |
| `targetHeight` | nombre, défaut 30 | hauteur de caractère visée en pixels |
| `deskew` | booléen, défaut vrai | redressement rotation et perspective |
| `orientation` | booléen, défaut vrai | détection d'une image pivotée de 90° |
| `refine` | booléen, défaut vrai | secondes passes (cellules, cases, grille) |
| `secondPass` | booléen, défaut vrai | double lecture des tickets |

## Structure du résultat

```
result
├─ name, width, height
├─ sceneKind            texte : « 7 feuille(s)/ticket(s) détecté(s) », « page / écran », rotation éventuelle
├─ patient              nom lu en tête d'écran (pages), si trouvé
├─ records[]            LA sortie à utiliser en priorité (voir ci-dessous)
├─ warnings[]           alertes en clair
├─ ticketTable          { cols:[{ key:'16:11', label:'T0', labelGuess }], params:[…] } si tickets
└─ units[]              une unité par ticket, ou une seule pour une page
   ├─ ticket            { label, fields:{ Date, Heure, 'ID patient', Nom, … }, params:{ pH:{ value, unit, suspect, alt } … }, warnings }
   ├─ tables[]          { mode:'anchored'|'form'|'stream', columns[], rows[{ label, labelFixed, cells[{ text, conf }] }], records[] }
   ├─ texts[]           { text, lines[], conf }
   └─ disp, src         canvas d'affichage (image traitée, image source), réduits
```

Un enregistrement de `records` :

| Champ | Contenu |
|---|---|
| `section` | `'Gaz du sang'` (tickets), `'Formulaire'`, ou le titre de section du tableau |
| `row` | libellé normalisé (lexique) ; `rowRaw` : libellé tel que lu |
| `col` | clé de colonne : `'JJ/MM/AAAA HH:MM'`, `'HH:MM'` pour un ticket, `'Valeur'` pour un formulaire |
| `value` | chaîne ; `num` : nombre si la valeur est numérique |
| `flag` | `'H'`, `'L'` ou `null` (flèche haut/bas) |
| `unit`, `ref` | unité et borne lues |
| `conf` | confiance OCR minimale de la cellule (0–100) |
| `check` | `null`, ou la raison pour laquelle la valeur est douteuse |
| `patient`, `patientName`, `date`, `source` | tickets seulement : identifiant, nom, date, étiquette de la série |

Les valeurs sont des chaînes avec un point décimal pour les tickets et les tableaux numériques ; les cellules de texte (débits, posologies) gardent la virgule de l'écran.

## Règles à respecter dans l'application hôte

1. **Toujours montrer `check` et les `warnings` à l'utilisateur, et permettre la correction avant tout enregistrement.** Le moteur se trompe sur une valeur sur quinze environ ; les contrôles de cohérence en repèrent une partie, pas toutes. Ne jamais injecter les valeurs dans un dossier sans relecture.
2. **Ne jamais présenter une étiquette `labelGuess` comme lue.** Elle est déduite de l'ordre chronologique des tickets.
3. **Garder le traitement local.** Aucune image ni aucun résultat ne doit partir vers un serveur sans décision explicite du responsable de l'application.
4. **Traiter les images une par une** et laisser `processImage` libérer ses tampons : il consomme plusieurs centaines de Mo par image pendant le calcul. Ne pas conserver `result.units[].pre`.
5. **Appeler depuis le fil principal.** `pipeline.js` utilise des canvas et `document` ; seul Tesseract tourne dans des tâches de fond.

## Embarquer le moteur

`build.py` produit un fichier HTML unique. Le mécanisme, à reproduire si l'application hôte a sa propre chaîne de construction :

- trois blocs `<script type="application/octet-stream">` contiennent en base64 le cœur WebAssembly (`id="v-core"`), le script de tâche de fond (`id="v-worker"`) et les modèles (`id="v-lang-fra"`, `id="v-lang-eng"`) ;
- `Pipeline.workerSource()` les assemble en un Blob et intercepte `fetch` dans la tâche de fond pour servir les modèles depuis la page ; toute autre requête y est refusée ;
- la page porte une politique CSP qui interdit le réseau. L'application hôte doit autoriser `blob:`, `data:`, `'unsafe-eval'` et `'wasm-unsafe-eval'` pour les scripts et les tâches de fond.

Si l'application hôte est servie par un serveur et n'a pas besoin du fichier unique, on peut servir les fichiers de `vendor/` normalement et passer `workerPath`, `corePath` et `langPath` à `Tesseract.createWorker` dans `initEngine`. Le reste du code ne change pas.

Poids : environ 10 Mo (cœur 4 Mo, deux modèles 5 Mo). Navigateur requis : WebAssembly SIMD (Chrome ou Edge 91, Firefox 89, Safari 16.4). Seul Chrome a été testé.

## Adapter à un autre contexte

Tout ce qui est propre au métier est dans `domain.js`. Rien d'autre n'est à toucher pour changer de laboratoire ou d'appareil.

| Besoin | Où |
|---|---|
| Nouveaux libellés d'examens | `Domain.LEXICON` |
| Bornes de référence d'un autre laboratoire | `Domain.REF_RANGES` (celles du fichier viennent des écrans d'exemple) |
| Plages plausibles | `Domain.PLAUSIBLE` (tickets), `Domain.LAB_PLAUSIBLE` (tableaux) |
| Autre modèle d'analyseur | `Domain.TICKET_TEMPLATE` (sections, ordre des paramètres, décimales), `Domain.BG_PARAMS` (alias), `Domain.isBloodGasTicket` |
| Nouvelles unités | `Domain.UNITS` |
| Autre série d'étiquettes que TAG, T0, T10 … TPC | `Domain.seriesLabels` |
| Corrections apprises de l'utilisateur | `Domain.USER = { labels: { cléNormalisée: libellé }, values: { texteLu: texteCorrigé } }`, à charger avant `processImage` ; la clé d'un libellé est `Domain.key(libelléLu)` |

Pour un type de document entièrement nouveau, écrire un analyseur sur le modèle de `Domain.parseBloodGasTicket` : il reçoit les lignes de `Layout.analyze(words, rules, boxes).lines` et renvoie des champs. Le brancher dans `processImage`, à l'endroit où `u.ticket` est créé.

## Ce que les mesures ont appris (à ne pas défaire)

- Pas de flou avant OCR sur le papier ni sur les captures natives : il efface les petits caractères. Le flou de 0,7 px ne sert qu'aux photos d'écran (moiré).
- Pas de binarisation ni d'effacement des filets avant la première lecture : les deux font baisser l'exactitude.
- OCR par tuiles chevauchantes sur les grandes images : un seuil global échoue sur les écrans photographiés.
- Sur capture native, relire chaque cellule de la grille agrandie quatre fois avec 1 px de flou ; les rangées d'une seule ligne se relisent en entier, pas cellule par cellule.
- Les deux modèles `fra+eng` ensemble : le français seul est 24 % plus rapide mais nettement moins exact sur les écrans.
- La découpe des tickets jointifs n'est fiable que si un ticket isolé de la même photo donne la largeur de référence.

## Vérifier une intégration

Le banc de test rejoue les 21 images dans Chrome sans réseau et compare à la vérité terrain :

```bash
python3 build.py
python3 test/run_browser.py <images…> out=test/essai.json
python3 test/evaluate.py test/essai.json -v
```

Les images ne sont pas dans l'archive ; `run_browser.py` les attend dans le dossier indiqué par la variable `UP` en tête de script. Après toute modification de `imgproc.js`, `layout.js`, `domain.js` ou `pipeline.js`, relancer la mesure complète : beaucoup de réglages interagissent, et plusieurs changements qui semblaient bons ont fait reculer d'autres documents. Le score de référence est 93,7 % ; `README.md` donne le détail par image.

`test/groundtruth.json` et `test/make_gt2.py` contiennent des données d'identité issues des images d'exemple (patients simulés). Les retirer ou les anonymiser avant de diffuser l'archive.

## Limites connues

- Écriture manuscrite non lue.
- Photos d'écran de laboratoire : 71 à 76 % sur les gaz du sang, à cause du moiré. Préférer une capture d'écran native.
- Détection des cases de formulaire active sur les captures natives seulement.
- Environ une minute par image sur un poste à 2 cœurs ; le gain attendu avec plus de cœurs n'a pas été mesuré.
- La mémoire des corrections et la synthèse par patient sont dans `app.js` : à réécrire dans l'application hôte si elle en a besoin (`buildSynthesis` peut servir de modèle).
