# Améliorer le moteur avec de nouvelles images

Ce document décrit la procédure à suivre quand de nouvelles images arrivent : comment les mesurer, comment corriger le moteur, et comment vérifier qu'on n'a rien cassé. Il s'adresse à la personne (ou à l'assistant) qui fait évoluer le programme.

## Ce n'est pas un entraînement au sens habituel

Le moteur n'apprend pas tout seul à partir des images. Le modèle de lecture des caractères (Tesseract) est figé ; ce qui évolue, ce sont les règles écrites autour de lui : préparation de l'image, repérage des tableaux, lexique, contrôles de cohérence.

« Entraîner » veut donc dire ici : mesurer les erreurs sur des images dont on connaît la bonne réponse, corriger une règle, mesurer à nouveau. Chaque tour de cette boucle s'appelle un cycle. Trente cycles ont porté l'exactitude de 5 % à 93,7 %.

Conséquence pratique : de nouvelles images n'améliorent rien par elles-mêmes. Elles servent à révéler des erreurs, que quelqu'un doit ensuite corriger dans le code.

## Vue d'ensemble

| Étape | Ce qu'on fait | Outil |
|---|---|---|
| 1 | Mesurer les nouvelles images telles quelles, sans rien modifier | `run_browser.py` |
| 2 | Saisir la bonne réponse pour chaque image (vérité terrain) | `make_gt2.py` |
| 3 | Calculer le score et lister les erreurs | `evaluate.py` |
| 4 | Comprendre la cause d'une erreur | `evaluate.py -v`, `replay.js` |
| 5 | Corriger une seule chose | fichiers de `src/` |
| 6 | Vérifier sur toutes les images, anciennes et nouvelles | `run_browser.py` puis `evaluate.py` |
| 7 | Garder ou annuler la correction, noter le résultat | `README.md` |

Les étapes 4 à 7 se répètent jusqu'à ce que les gains deviennent négligeables.

## Avant de commencer

Il faut sur le poste : Python 3 avec `playwright` et `rapidfuzz`, Node.js, et Google Chrome. Le chemin de Chrome et le dossier des images sont écrits en tête de `test/run_browser.py` (`executable_path` et `UP`) : les adapter au poste.

Toutes les commandes se lancent depuis le dossier `ocrapp`.

## Étape 1 — Mesurer d'abord, sans toucher au code

C'est l'étape la plus importante et la plus facile à sauter. Tant que le code n'a pas été modifié pour elles, les nouvelles images donnent le score réel du moteur sur des documents inconnus. Dès la première correction, cette information est perdue.

```bash
python3 build.py
python3 test/run_browser.py nouvelle1.jpg nouvelle2.png out=test/lot3_avant.json
```

Le script ouvre l'application dans Chrome avec le réseau coupé, traite les images et enregistre tout ce qu'elle a lu. Compter environ une minute par image.

Conserver ce fichier : il sert de point de départ pour mesurer les progrès.

## Étape 2 — Saisir la vérité terrain

La vérité terrain est la liste des valeurs qu'une personne lit sur l'image. C'est le travail le plus long et le plus délicat : une erreur de saisie fera passer une bonne lecture pour fausse, et inversement.

Elle se trouve dans `test/groundtruth.json`, produit par le script `test/make_gt2.py`. On ajoute les nouvelles images à la fin de ce script, puis on le relance :

```bash
python3 test/make_gt2.py
```

Trois formes de saisie existent, selon le document.

**Tickets de gaz du sang.** Une ligne par ticket : l'heure, puis les 24 valeurs dans l'ordre du ticket, séparées par des espaces. Le tiret bas `_` marque une valeur absente ou hors champ.

```python
tickets("nouvelle1.jpg", {
  "16:07": "7.380 38.1 185.6 22.0 -3.1 23.2 13.4 98.7 97.9 0.3 0.5 1.3 8.4 7.400 35.8 178.3 133.6 4.36 1.17 103 7.3 4.52 35.6 60.0",
})
```

**Tableaux datés** (laboratoire, feuilles horaires). Une valeur par case : libellé de la ligne, date et heure de la colonne, valeur, et la flèche si elle existe (`"H"` pour haut, `"L"` pour bas).

```python
add("nouvelle2.png", "Sodium", "25/11/2026 04:46", "136")
add("nouvelle2.png", "Hémoglobine", "25/11/2026 04:22", "12.2", "L")
series("nouvelle3.png", "FC (bpm)", "30/11/2026", {"08:00": "122", "09:00": "116"})
```

Pour une cellule de texte (débit, posologie), ajouter `kind="text"`.

**Formulaires et texte libre.**

```python
form("nouvelle4.png", {"Poids (admission)": "63,2 kg", "Taille (cm)": "160 cm"})
GT["texts"]["nouvelle4.png"] = ["Première ligne du texte", "Deuxième ligne"]
```

Règles de saisie :

- Écrire les nombres avec un point décimal pour les tickets et les tableaux de laboratoire, et recopier tel quel le texte des cellules non numériques.
- Ne saisir que ce qui est lisible sans ambiguïté sur l'image. Une valeur douteuse dans la vérité terrain fausse la mesure.
- Il n'est pas nécessaire de tout saisir. Un échantillon suffit pour les grandes feuilles, à condition de couvrir chaque type de ligne et les cas difficiles.
- Relire la saisie sur un agrandissement de l'image pour les petites polices.

## Étape 3 — Calculer le score

```bash
python3 test/evaluate.py test/lot3_avant.json
```

Le tableau affiché donne, par image :

| Colonne | Sens |
|---|---|
| exact | cases dont la valeur lue est identique à la vérité terrain (et la flèche, si elle existe) |
| trouvé | cases que le moteur a su placer dans la bonne ligne et la bonne colonne, que la valeur soit juste ou non |
| total | cases saisies dans la vérité terrain |
| rappel OCR brut | part des nombres attendus présents quelque part dans la lecture brute |

Ces trois chiffres orientent le diagnostic :

- **« trouvé » bien plus bas que « total »** : la structure est mal comprise (lignes ou colonnes manquantes, libellé mal lu). Chercher dans `layout.js`.
- **« exact » bien plus bas que « trouvé »** : la structure est bonne, mais les valeurs sont mal lues ou mal nettoyées. Chercher dans `pipeline.js` (relecture) ou `domain.js` (nettoyage).
- **« rappel OCR brut » bas** : le problème est en amont, dans la préparation de l'image. Chercher dans `imgproc.js` et le début de `pipeline.js`.

## Étape 4 — Comprendre une erreur

```bash
python3 test/evaluate.py test/lot3_avant.json -v
```

L'option `-v` liste chaque erreur avec son type :

| Type | Sens |
|---|---|
| MANQUANT | la case n'a pas été trouvée du tout |
| FAUX | trouvée, mais la valeur diffère |
| DRAPEAU | valeur juste, flèche fausse ou absente |

Chercher les erreurs qui se répètent. Dix erreurs de même forme ont presque toujours une seule cause, et c'est elle qu'il faut traiter. Une erreur isolée ne justifie généralement pas une règle nouvelle.

Pour tester une idée sans attendre, `replay.js` rejoue la compréhension de la page sur les mots déjà lus, en quelques secondes au lieu d'une minute par image :

```bash
node test/replay.js test/lot3_avant.json /tmp/essai.json nouvelle2.png
python3 test/evaluate.py /tmp/essai.json
```

Il ne rejoue ni la lecture des caractères ni les secondes passes : il sert pour les corrections de `layout.js` et `domain.js`. Toute correction qui touche l'image ou la relecture demande un passage complet par le navigateur.

## Étape 5 — Corriger une seule chose à la fois

| Symptôme | Fichier |
|---|---|
| Caractères mal lus, image mal redressée, tickets mal découpés | `src/imgproc.js`, début de `src/pipeline.js` |
| Lignes ou colonnes manquantes, cases mal rangées, formulaire non reconnu | `src/layout.js` |
| Libellé inconnu, unité déformée, flèche fausse, contrôle de cohérence | `src/domain.js` |
| Cellule douteuse non relue, ou mal relue | `src/pipeline.js` (secondes passes) |

Beaucoup de corrections ne demandent aucune programmation : ajouter un libellé à `LEXICON`, une unité à `UNITS`, une borne à `REF_RANGES`, tous dans `domain.js`.

Une seule modification par cycle. Si deux changements sont testés ensemble et que le score bouge, on ne sait pas lequel en est la cause.

Pour essayer un réglage sans modifier le code, `run_browser.py` accepte des options d'essai :

```bash
python3 test/run_browser.py nouvelle1.jpg 'exp={"denoise":0.4}' out=/tmp/essai.json
```

## Étape 6 — Vérifier sur toutes les images

```bash
python3 build.py
python3 test/run_browser.py <toutes les images> out=test/cycle31.json
python3 test/evaluate.py test/cycle31.json
```

Il faut relancer l'ensemble, pas seulement les images visées. Les réglages interagissent : au cours des trente premiers cycles, plusieurs corrections utiles à un document en ont dégradé un autre. Quelques exemples réels :

- un flou qui aidait les photos d'écran effaçait les petits caractères des tickets (16 % au lieu de 76 % sur une série) ;
- une règle pour les tickets sur fond sombre faisait prendre des écrans pour des tickets (quatre images tombées à 0 %) ;
- l'effacement des traits de tableau avant lecture faisait perdre 46 points sur la biochimie.

Sans mesure complète, aucune de ces régressions n'aurait été vue.

Pour gagner du temps, on peut vérifier d'abord sur un sous-ensemble représentatif (un ticket, une photo d'écran, une capture, un formulaire), puis lancer l'ensemble avant de valider.

## Étape 7 — Décider et noter

- Le score total monte et aucune image ne recule nettement : garder.
- Une image recule : comprendre pourquoi avant de décider. Souvent, la correction doit être restreinte au cas qu'elle visait.
- Pas de gain mesurable : annuler, même si l'idée semblait bonne. Le code reste plus simple.

Noter chaque cycle dans le tableau de `README.md` : ce qui a changé, le score avant et après. Les échecs comptent autant que les réussites : ils évitent de refaire la même fausse piste.

Un écart d'un ou deux points sur une seule image n'est pas toujours significatif : d'un passage à l'autre, de petites variations déplacent quelques cases. Juger sur le total et sur les écarts francs.

## Garder des images de côté

Le score de 93,7 % est calculé sur les images qui ont servi au réglage. Il surestime donc l'exactitude sur des documents nouveaux, sans qu'on sache de combien.

Pour le savoir, réserver une partie de chaque nouveau lot :

1. À l'arrivée d'un lot, en mettre de côté environ un tiers, choisi au hasard, sans le regarder.
2. Travailler sur les deux autres tiers comme décrit plus haut.
3. À la fin, mesurer une seule fois le tiers réservé. Ce score est l'estimation honnête.
4. Ne jamais corriger le moteur d'après les erreurs du tiers réservé. S'il le faut, ces images rejoignent le jeu de travail et un nouveau tiers est réservé dans le lot suivant.

## Quelles images apportent le plus

- Des documents d'un type nouveau (autre appareil, autre écran, autre service) plutôt que des variantes de ceux déjà couverts.
- Des conditions de prise de vue variées : angle, éclairage, distance, téléphone différent.
- Les cas qui posent problème en pratique. Une image que le moteur lit mal vaut plus que dix qu'il lit bien.
- Pour les écrans, la capture native quand elle est possible : elle est lue bien plus sûrement qu'une photo (87 à 100 % contre 71 à 76 % sur les écrans de gaz du sang).

## Confidentialité

La vérité terrain reproduit ce qui figure sur les images, y compris les identités. Avant de saisir ou de diffuser quoi que ce soit :

- n'utiliser que des patients simulés, ou des images anonymisées ;
- ne pas mettre de nom dans les noms de fichiers ni dans les commentaires des scripts ;
- retirer ou anonymiser `test/groundtruth.json` et `test/make_gt2.py` avant de transmettre l'archive.

## Quand s'arrêter

Les derniers cycles rapportent de moins en moins. Trois signes indiquent qu'il faut arrêter de régler et chercher autre chose :

- le score ne bouge plus de plus d'un point sur trois cycles ;
- les erreurs restantes sont toutes différentes les unes des autres ;
- le « rappel OCR brut » plafonne : la limite vient alors de la lecture des caractères ou de la qualité de l'image, pas des règles. Le remède est en amont (meilleure prise de vue, capture native) ou dans un changement de moteur de lecture.
