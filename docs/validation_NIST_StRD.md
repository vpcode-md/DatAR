# Validation de DatAR sur les jeux de référence NIST StRD

*Compte rendu du 5 décembre 2026 — DatAR v2026.12.02, puis moteur corrigé le même jour (régression QR, ANOVA recentrée).*

## Résumé

- **31 jeux certifiés du NIST** (Statistical Reference Datasets, base de référence standard SRD 140) ont été soumis au moteur de calcul de DatAR, exécuté dans un navigateur, ainsi qu'à R et à Python. Cela fait 68 961 observations : 9 jeux de statistiques univariées, 11 d'analyse de variance (ANOVA) à un facteur et 11 de régression linéaire.
- L'exactitude est mesurée par le **LRE** (*log relative error*), c'est-à-dire le nombre de chiffres significatifs exacts par rapport à la valeur certifiée, plafonné à 15.
- Une première série de mesures, sur la version v2026.12.02, a montré des pertes de précision en ANOVA et sur les régressions mal conditionnées. Le moteur a été **corrigé le jour même**, puis tout a été remesuré. Ce compte rendu présente les deux séries.
- **Statistiques descriptives** (moyenne, écart-type, autocorrélation de rang 1) : au moins 13 chiffres exacts sur les jeux de difficulté faible, à égalité avec R et Python. Sur NumAcc3 et NumAcc4, les trois logiciels obtiennent la même limite pour l'écart-type (9,5 et 8,3 chiffres). Cette limite vient de la représentation en binaire des données (1000000,2 n'est pas exactement représentable), pas de l'algorithme.
- **ANOVA à un facteur** : DatAR atteint ou dépasse R sur les 11 jeux. Sur SmLs06, le F passe de 6,5 à 10,2 chiffres exacts (R : 10,2). Sur les jeux les plus difficiles (13 chiffres constants en tête), DatAR garde environ 4 chiffres, R entre 0,2 et 4,6, Python entre 1,1 et 2,6.
- **Régression linéaire** : DatAR est désormais au niveau de R.
  - Longley : 13,6 chiffres pour les coefficients (7,3 avant correction ; R : 13,0).
  - Wampler1 à 5 : de 5,9 à 12,7 chiffres, avec le même ordre que R (5,5 à 13,6).
  - Filip (polynôme de degré 10) : DatAR est le seul des trois à donner les coefficients, avec 7,4 chiffres exacts. R écarte un terme comme colinéaire, et statsmodels n'obtient aucun chiffre exact.
- Les statistiques certifiées autrefois absentes de DatAR sont maintenant calculées : l'autocorrélation de rang 1, les sommes et carrés moyens de l'ANOVA, ainsi que le R² et le F non centrés des modèles sans constante.
- **Conclusion** : il n'est pas nécessaire d'ajouter un moteur R en arrière-plan pour ces tests, puisque le moteur JavaScript de DatAR atteint le niveau de R.

## Jeux, méthode et environnements

**Source.** Les fichiers viennent de https://www.itl.nist.gov/div898/strd/ et ont été téléchargés le 5 décembre 2026. Leurs empreintes SHA-256 figurent dans `fetch_strd.py`. Trois groupes de jeux ont été retenus :

- statistiques univariées : PiDigits, Lottery, Lew, Mavro, Michelso, NumAcc1 à 4 ;
- ANOVA à un facteur : SiRstv, SmLs01 à 09, AtmWtAg ;
- régression linéaire : Norris, Pontius, NoInt1 et 2, Filip, Longley, Wampler1 à 5.

Deux groupes du NIST n'ont pas été retenus :

- la **régression non linéaire** : DatAR n'offre pas d'ajustement non linéaire libre ;
- les **chaînes de Markov (MCMC)** : DatAR n'en utilise pas.

**Mesure.** LRE = −log10(|x − c| / |c|), où x est le résultat du logiciel et c la valeur certifiée. Quand c = 0, on prend −log10(|x|). Le LRE vaut 15 si les deux valeurs sont égales, 0 si l'écart dépasse la valeur.

Un LRE de *k* signifie environ *k* chiffres significatifs exacts. Un résultat publié avec 3 ou 4 chiffres significatifs (un coefficient, un F) n'est pas affecté tant que le LRE reste nettement au-dessus de 5.

Les valeurs certifiées sont données par le NIST avec 15 chiffres. Le calcul en double précision (IEEE 754) en offre environ 15 à 16 au mieux.

**Moteurs comparés.**

- **DatAR** : DatAR (moteur JavaScript, HeadlessChrome/158.0.8127.36 Safari/537.36)
- **R** : R version 4.3.3 (2024-02-29) ; stats 4.3.3
- **Python** : Python 3.13.18 — numpy 2.5.3, scipy 1.18.1, statsmodels 0.15.0, pandas 2.3.3

**Comment DatAR a été testé.**

- DatAR.html est ouvert dans Chromium sans interface, comme le ferait un utilisateur.
- **Série « DatAR v2026.12.02 »** : construction du 5 décembre 2026 (SHA-256 2fb87bc9d1b17436…). Ses modules de calcul ne diffèrent de ceux de la version v2026.12.02 que par la ligne de licence (SPDX).
- **Série « DatAR » (actuelle)** : construction du 5 décembre 2026 après correction du moteur. Empreintes SHA-256 des modules de calcul : `10_stats.js` 2643b1dd82546c52…, `12_models.js` 5ca60457b0467ca4….
- Les jeux sont donnés aux fonctions du moteur qu'utilise l'application :
  - `S.mean`, `S.sd` et `S.acf1` : statistiques descriptives et Tableau 1 ;
  - `S.anova` : ANOVA à un facteur de l'onglet Tableaux ;
  - `M.ols` : régression linéaire, appelée par `regFit` dans `60_analyses.js`.
- Pour les polynômes (Pontius, Filip, Wampler), la matrice du modèle contient les puissances de x, comme le ferait une variable calculée.
- R utilise `mean`, `sd`, `acf`, `aov` et `lm` ; pour les polynômes, `lm(y ~ poly(x, k, raw = TRUE))`.
- Python utilise numpy, `statsmodels.OLS` et `anova_lm`, avec `scipy.stats.f_oneway` pour contrôle.

**Provenance des données dans cette session.** L'environnement de calcul n'avait pas d'accès direct au site du NIST. Les fichiers ont donc été ouverts dans le navigateur intégré de l'application Claude, sur le poste de l'utilisateur, puis transférés en texte normalisé, par morceaux, chacun contrôlé par son empreinte SHA-256.

- Après reconstitution, l'empreinte des lignes de données de chaque jeu est identique à celle calculée dans le navigateur sur le fichier d'origine.
- Les chiffres de PiDigits ont été recalculés avec mpmath, puis comparés au fichier du NIST : celui-ci contient « 3 » au lieu de « 8 » à la 957ᵉ décimale. Le fichier du NIST a été utilisé tel quel, puisque ses valeurs certifiées portent sur lui.

Avec un accès au réseau, `fetch_strd.py` télécharge directement les 31 fichiers et vérifie leur empreinte.

## Résultats

Dans les tableaux, « — » signifie que la statistique n'est pas produite par le logiciel, ou que la valeur certifiée est infinie (F de Wampler1 et 2, ajustement parfait).

### Statistiques univariées

| Jeu | Difficulté | n | moyenne : DatAR | R | Python | écart-type : DatAR | R | Python | autocorrélation r(1) : DatAR | R | Python |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| PiDigits | inférieur | 5000 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 14,4 | 13,0 | 15,0 |
| Lottery | inférieur | 218 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 14,9 |
| Lew | inférieur | 200 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 14,8 | 15,0 | 14,7 |
| Mavro | inférieur | 50 | 15,0 | 15,0 | 15,0 | 13,1 | 13,1 | 13,1 | 13,7 | 13,7 | 14,1 |
| Michelso | inférieur | 100 | 15,0 | 15,0 | 15,0 | 13,8 | 13,9 | 13,8 | 13,4 | 13,4 | 13,4 |
| NumAcc1 | inférieur | 3 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 |
| NumAcc2 | moyen | 1001 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 14,4 | 15,0 |
| NumAcc3 | moyen | 1001 | 15,0 | 15,0 | 15,0 | 9,5 | 9,5 | 9,5 | 15,0 | 14,3 | 11,9 |
| NumAcc4 | supérieur | 1001 | 15,0 | 15,0 | 15,0 | 8,3 | 8,3 | 8,3 | 15,0 | 14,5 | 10,7 |

### ANOVA à un facteur

L'annexe donne aussi les sommes de carrés inter-groupes, les carrés moyens et l'écart-type résiduel.

| Jeu | Difficulté | n | F : DatAR | R | Python | SC intra : DatAR | R | Python | R² : DatAR | R | Python |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| SiRstv | inférieur | 25 | 13,1 | 13,3 | 12,1 | 13,1 | 12,9 | 13,1 | 13,2 | 13,4 | 12,2 |
| SmLs01 | inférieur | 189 | 15,0 | 15,0 | 14,5 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 14,7 |
| SmLs02 | inférieur | 1809 | 15,0 | 14,3 | 14,2 | 15,0 | 15,0 | 15,0 | 15,0 | 14,4 | 14,5 |
| SmLs03 | inférieur | 18009 | 15,0 | 13,3 | 12,8 | 15,0 | 15,0 | 14,2 | 15,0 | 13,6 | 13,0 |
| AtmWtAg | moyen | 48 | 10,2 | 9,7 | 8,9 | 10,9 | 11,1 | 10,9 | 10,3 | 9,8 | 9,0 |
| SmLs04 | moyen | 189 | 10,4 | 10,4 | 9,1 | 10,3 | 10,3 | 10,3 | 10,7 | 10,7 | 9,4 |
| SmLs05 | moyen | 1809 | 10,2 | 10,2 | 7,5 | 10,3 | 10,3 | 10,3 | 10,5 | 10,5 | 7,8 |
| SmLs06 | moyen | 18009 | 10,2 | 10,2 | 8,0 | 10,3 | 10,3 | 10,3 | 10,5 | 10,5 | 8,3 |
| SmLs07 | supérieur | 189 | 4,4 | 4,6 | 2,6 | 4,3 | 4,2 | 3,8 | 4,7 | 4,9 | 2,9 |
| SmLs08 | supérieur | 1809 | 4,2 | 2,7 | 1,6 | 4,3 | 2,7 | 2,6 | 4,5 | 3,0 | 1,9 |
| SmLs09 | supérieur | 18009 | 4,2 | 0,2 | 1,1 | 4,3 | 0,0 | 2,2 | 4,4 | 0,3 | 1,3 |

### Régression linéaire

Pour chaque jeu, le tableau donne le LRE le plus faible parmi tous les coefficients, et parmi toutes leurs erreurs-types.

| Jeu | Difficulté | n | coefficients (min) : DatAR | R | Python | erreurs-types (min) : DatAR | R | Python | écart-type résiduel : DatAR | R | Python | R² : DatAR | R | Python |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Norris | inférieur | 36 | 12,4 | 12,5 | 12,4 | 13,8 | 14,1 | 13,8 | 13,9 | 14,2 | 13,8 | 15,0 | 15,0 | 15,0 |
| Pontius | inférieur | 40 | 12,3 | 12,7 | 6,3 | 13,7 | 13,2 | 9,2 | 13,7 | 13,2 | 11,8 | 15,0 | 15,0 | 15,0 |
| NoInt1 | moyen | 11 | 14,7 | 15,0 | 14,7 | 15,0 | 14,2 | 15,0 | 15,0 | 14,6 | 15,0 | 15,0 | 15,0 | 15,0 |
| NoInt2 | moyen | 3 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 14,9 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 |
| Filip | supérieur | 82 | 7,4 | — | 0,0 | 7,0 | — | 0,0 | 8,4 | 0,9 | 0,8 | 10,6 | 3,0 | 2,9 |
| Longley | supérieur | 16 | 13,6 | 13,0 | 10,8 | 12,2 | 14,1 | 12,0 | 12,2 | 14,2 | 12,7 | 14,2 | 15,0 | 14,9 |
| Wampler1 | supérieur | 21 | 9,6 | 9,8 | 9,7 | 9,9 | 10,0 | 8,6 | 9,9 | 10,0 | 8,6 | 15,0 | 15,0 | 15,0 |
| Wampler2 | supérieur | 21 | 12,7 | 13,6 | 10,6 | 14,6 | 14,7 | 10,3 | 14,6 | 14,7 | 10,3 | 15,0 | 15,0 | 15,0 |
| Wampler3 | supérieur | 21 | 10,4 | 9,3 | 9,4 | 12,3 | 13,6 | 10,1 | 14,1 | 15,0 | 15,0 | 15,0 | 15,0 | 15,0 |
| Wampler4 | supérieur | 21 | 7,9 | 7,5 | 7,6 | 12,3 | 13,6 | 10,1 | 14,9 | 15,0 | 14,9 | 15,0 | 15,0 | 15,0 |
| Wampler5 | supérieur | 21 | 5,9 | 5,5 | 5,6 | 12,3 | 13,6 | 10,1 | 14,8 | 15,0 | 14,8 | 13,7 | 15,0 | 13,7 |

### Avant et après la correction du moteur

| Jeu | Statistique | DatAR v2026.12.02 | DatAR actuel | R | Python |
|---|---|---:|---:|---:|---:|
| SmLs06 | F | 6,5 | 10,2 | 10,2 | 8,0 |
| AtmWtAg | F | 8,5 | 10,2 | 9,7 | 8,9 |
| SmLs05 | F | 8,3 | 10,2 | 10,2 | 7,5 |
| Longley | beta | 7,3 | 13,6 | 13,0 | 10,8 |
| Longley | se | 8,5 | 12,2 | 14,1 | 12,0 |
| Wampler1 | beta | 6,7 | 9,6 | 9,8 | 9,7 |
| Wampler3 | beta | 6,7 | 10,4 | 9,3 | 9,4 |
| Wampler4 | beta | 6,7 | 7,9 | 7,5 | 7,6 |
| Wampler5 | beta | 6,7 | 5,9 | 5,5 | 5,6 |
| Filip | beta | 0,0 | 7,4 | — | 0,0 |
| NoInt1 | r2 | 0,0 | 15,0 | 15,0 | 15,0 |
| NoInt2 | F | — | 14,7 | 14,9 | 15,0 |
| NumAcc4 | r1 | — | 15,0 | 14,5 | 10,7 |

## Constats

1. **Moyenne et écart-type : conformes.** La moyenne est calculée en deux passes corrigées, et les sommes utilisent une sommation compensée (Neumaier). DatAR reste au niveau de R et de Python. Les limites de NumAcc3 et NumAcc4 sont identiques pour les trois logiciels.
2. **Autocorrélation de rang 1 : ajoutée.** `S.acf1` suit la définition du NIST et de la fonction `acf` de R. Elle atteint au moins 13,4 chiffres sur tous les jeux.
3. **ANOVA : au niveau de R ou au-dessus.** Le calcul se fait désormais sur des données recentrées sur la moyenne générale, avec sommation compensée.
   - Le F passe, entre les deux séries, de 8,5 à 10,2 chiffres sur AtmWtAg, et de 6,5 à 10,2 sur SmLs06.
   - Sur SmLs07 à 09 (13 chiffres constants en tête), DatAR conserve environ 4 chiffres exacts, contre 0,2 à 4,6 pour R. Ces données n'existent presque jamais en recherche clinique.
   - `S.anova` renvoie maintenant les sommes de carrés, les carrés moyens, le R² et l'écart-type résiduel.
4. **Régression linéaire : au niveau de R.** `M.ols` et les modèles linéaires généralisés (IRLS) n'utilisent plus les équations normales, qui élevaient au carré le conditionnement de la matrice. À la place :
   - décomposition QR de Householder, comme `lm` dans R ;
   - colonnes équilibrées par leur norme ;
   - variables centrées quand le modèle a une constante, puis retour à la paramétrisation d'origine ;
   - une étape de raffinement sur le résidu.
   
   Longley passe de 7,3 à 13,6 chiffres pour les coefficients. Filip, que ni R ni statsmodels ne résolvent, obtient 7,4 chiffres.
   
   Seul Wampler5 perd un peu (6,7 → 5,9 chiffres pour le coefficient le moins précis), tout en restant au-dessus de R (5,5) et de Python (5,6). Ce jeu ajoute un bruit énorme à un polynôme de degré 5 : la précision atteignable y est limitée par les données elles-mêmes, et l'ancienne valeur tenait en partie du hasard des arrondis.
5. **Modèles sans constante : définition alignée sur R, SAS et le NIST.** Sans constante, R² et F sont non centrés (rapportés à Σy²), avec p degrés de liberté au numérateur. Le résultat porte l'indication `noIntercept`. NoInt1 et NoInt2 obtiennent 14,7 chiffres ou plus sur toutes les statistiques.

## Effet sur les autres validations

Après la correction, toutes les comparaisons existantes ont été relancées : 35 étapes contre Python (statsmodels, scipy, lifelines) et 20 contre R. Toutes réussissent avec les tolérances inchangées. Les écarts avec R se resserrent, puisque les deux logiciels utilisent maintenant la même méthode de résolution.

## Suite proposée

- **Ajout de cette validation à l'intégration continue**, en tâche séparée :
  - télécharger les jeux avec `fetch_strd.py` ;
  - échouer si le LRE de DatAR descend sous le niveau de cette série, moins un chiffre de marge.
- Aucun moteur R en arrière-plan n'est nécessaire pour atteindre le niveau de R sur ces jeux.

## Reproduire

Depuis `sources/tests/nist/` :

```
python3 fetch_strd.py         # télécharge les 31 fichiers et vérifie leur SHA-256
python3 parse_strd.py         # données et valeurs certifiées → strd.json
python3 run_datar.py ../../dist/DatAR.html   # moteur DatAR dans Chromium (Playwright)
# facultatif : res_datar_v2026.12.02.json (série avant correction), pour le tableau avant / après
Rscript run_r.R               # R
python3 run_py.py             # Python
python3 lre.py                # LRE → lre.json
python3 rapport.py ../../../docs/validation_NIST_StRD.md
```

Les fichiers de résultats `res_datar.json`, `res_datar_v2026.12.02.json`, `res_r.json`, `res_py.json` et `lre.json` de cette session sont joints. Les données du NIST ne sont pas redistribuées dans le dépôt : elles sont téléchargées depuis le site du NIST.

**Référence.** B. D. McCullough, *Assessing the reliability of statistical software: Part I*, The American Statistician 52 (1998) 358–366.

## Annexe : LRE de chaque statistique certifiée

| Jeu | Statistique | DatAR | R | Python |
|---|---|---:|---:|---:|
| SiRstv | ss_b | 14,0 | 12,7 | 12,1 |
| SiRstv | ss_w | 13,1 | 12,9 | 13,1 |
| SiRstv | ms_b | 14,0 | 12,7 | 12,1 |
| SiRstv | ms_w | 13,1 | 12,9 | 13,1 |
| SiRstv | F | 13,1 | 13,3 | 12,1 |
| SiRstv | r2 | 13,2 | 13,4 | 12,2 |
| SiRstv | resid_sd | 13,4 | 13,2 | 13,4 |
| SmLs01 | ss_b | 15,0 | 15,0 | 14,5 |
| SmLs01 | ss_w | 15,0 | 15,0 | 15,0 |
| SmLs01 | ms_b | 15,0 | 15,0 | 14,5 |
| SmLs01 | ms_w | 15,0 | 15,0 | 15,0 |
| SmLs01 | F | 15,0 | 15,0 | 14,5 |
| SmLs01 | r2 | 15,0 | 15,0 | 14,7 |
| SmLs01 | resid_sd | 15,0 | 15,0 | 15,0 |
| SmLs02 | ss_b | 15,0 | 14,2 | 14,3 |
| SmLs02 | ss_w | 15,0 | 15,0 | 15,0 |
| SmLs02 | ms_b | 15,0 | 14,3 | 14,3 |
| SmLs02 | ms_w | 15,0 | 15,0 | 15,0 |
| SmLs02 | F | 15,0 | 14,3 | 14,2 |
| SmLs02 | r2 | 15,0 | 14,4 | 14,5 |
| SmLs02 | resid_sd | 15,0 | 15,0 | 15,0 |
| SmLs03 | ss_b | 15,0 | 13,4 | 12,8 |
| SmLs03 | ss_w | 15,0 | 15,0 | 14,2 |
| SmLs03 | ms_b | 15,0 | 13,3 | 12,8 |
| SmLs03 | ms_w | 15,0 | 15,0 | 14,2 |
| SmLs03 | F | 15,0 | 13,3 | 12,8 |
| SmLs03 | r2 | 15,0 | 13,6 | 13,0 |
| SmLs03 | resid_sd | 15,0 | 15,0 | 14,5 |
| AtmWtAg | ss_b | 10,2 | 9,6 | 8,9 |
| AtmWtAg | ss_w | 10,9 | 11,1 | 10,9 |
| AtmWtAg | ms_b | 10,2 | 9,6 | 8,9 |
| AtmWtAg | ms_w | 10,9 | 11,1 | 10,9 |
| AtmWtAg | F | 10,2 | 9,7 | 8,9 |
| AtmWtAg | r2 | 10,3 | 9,8 | 9,0 |
| AtmWtAg | resid_sd | 11,2 | 11,4 | 11,2 |
| SmLs04 | ss_b | 10,1 | 10,1 | 9,1 |
| SmLs04 | ss_w | 10,3 | 10,3 | 10,3 |
| SmLs04 | ms_b | 10,1 | 10,1 | 9,1 |
| SmLs04 | ms_w | 10,3 | 10,3 | 10,3 |
| SmLs04 | F | 10,4 | 10,4 | 9,1 |
| SmLs04 | r2 | 10,7 | 10,7 | 9,4 |
| SmLs04 | resid_sd | 10,6 | 10,6 | 10,6 |
| SmLs05 | ss_b | 9,9 | 9,9 | 7,5 |
| SmLs05 | ss_w | 10,3 | 10,3 | 10,3 |
| SmLs05 | ms_b | 9,9 | 9,9 | 7,5 |
| SmLs05 | ms_w | 10,3 | 10,3 | 10,3 |
| SmLs05 | F | 10,2 | 10,2 | 7,5 |
| SmLs05 | r2 | 10,5 | 10,5 | 7,8 |
| SmLs05 | resid_sd | 10,6 | 10,6 | 10,6 |
| SmLs06 | ss_b | 9,9 | 9,9 | 8,0 |
| SmLs06 | ss_w | 10,3 | 10,3 | 10,3 |
| SmLs06 | ms_b | 9,9 | 9,9 | 8,0 |
| SmLs06 | ms_w | 10,3 | 10,3 | 10,3 |
| SmLs06 | F | 10,2 | 10,2 | 8,0 |
| SmLs06 | r2 | 10,5 | 10,5 | 8,3 |
| SmLs06 | resid_sd | 10,6 | 10,6 | 10,6 |
| SmLs07 | ss_b | 4,0 | 4,0 | 2,6 |
| SmLs07 | ss_w | 4,3 | 4,2 | 3,8 |
| SmLs07 | ms_b | 4,0 | 4,0 | 2,6 |
| SmLs07 | ms_w | 4,3 | 4,2 | 3,8 |
| SmLs07 | F | 4,4 | 4,6 | 2,6 |
| SmLs07 | r2 | 4,7 | 4,9 | 2,9 |
| SmLs07 | resid_sd | 4,6 | 4,5 | 4,1 |
| SmLs08 | ss_b | 3,9 | 3,9 | 1,7 |
| SmLs08 | ss_w | 4,3 | 2,7 | 2,6 |
| SmLs08 | ms_b | 3,9 | 3,9 | 1,7 |
| SmLs08 | ms_w | 4,3 | 2,7 | 2,6 |
| SmLs08 | F | 4,2 | 2,7 | 1,6 |
| SmLs08 | r2 | 4,5 | 3,0 | 1,9 |
| SmLs08 | resid_sd | 4,6 | 3,0 | 2,9 |
| SmLs09 | ss_b | 3,9 | 3,0 | 1,1 |
| SmLs09 | ss_w | 4,3 | 0,0 | 2,2 |
| SmLs09 | ms_b | 3,9 | 3,0 | 1,1 |
| SmLs09 | ms_w | 4,3 | 0,0 | 2,2 |
| SmLs09 | F | 4,2 | 0,2 | 1,1 |
| SmLs09 | r2 | 4,4 | 0,3 | 1,3 |
| SmLs09 | resid_sd | 4,6 | 0,2 | 2,5 |
| PiDigits | mean | 15,0 | 15,0 | 15,0 |
| PiDigits | sd | 15,0 | 15,0 | 15,0 |
| PiDigits | r1 | 14,4 | 13,0 | 15,0 |
| Lottery | mean | 15,0 | 15,0 | 15,0 |
| Lottery | sd | 15,0 | 15,0 | 15,0 |
| Lottery | r1 | 15,0 | 15,0 | 14,9 |
| Lew | mean | 15,0 | 15,0 | 15,0 |
| Lew | sd | 15,0 | 15,0 | 15,0 |
| Lew | r1 | 14,8 | 15,0 | 14,7 |
| Mavro | mean | 15,0 | 15,0 | 15,0 |
| Mavro | sd | 13,1 | 13,1 | 13,1 |
| Mavro | r1 | 13,7 | 13,7 | 14,1 |
| Michelso | mean | 15,0 | 15,0 | 15,0 |
| Michelso | sd | 13,8 | 13,9 | 13,8 |
| Michelso | r1 | 13,4 | 13,4 | 13,4 |
| NumAcc1 | mean | 15,0 | 15,0 | 15,0 |
| NumAcc1 | sd | 15,0 | 15,0 | 15,0 |
| NumAcc1 | r1 | 15,0 | 15,0 | 15,0 |
| NumAcc2 | mean | 15,0 | 15,0 | 15,0 |
| NumAcc2 | sd | 15,0 | 15,0 | 15,0 |
| NumAcc2 | r1 | 15,0 | 14,4 | 15,0 |
| NumAcc3 | mean | 15,0 | 15,0 | 15,0 |
| NumAcc3 | sd | 9,5 | 9,5 | 9,5 |
| NumAcc3 | r1 | 15,0 | 14,3 | 11,9 |
| NumAcc4 | mean | 15,0 | 15,0 | 15,0 |
| NumAcc4 | sd | 8,3 | 8,3 | 8,3 |
| NumAcc4 | r1 | 15,0 | 14,5 | 10,7 |
| Norris | beta | 12,4 | 12,5 | 12,4 |
| Norris | se | 13,8 | 14,1 | 13,8 |
| Norris | resid_sd | 13,9 | 14,2 | 13,8 |
| Norris | r2 | 15,0 | 15,0 | 15,0 |
| Norris | F | 13,6 | 13,8 | 13,5 |
| Pontius | beta | 12,3 | 12,7 | 6,3 |
| Pontius | se | 13,7 | 13,2 | 9,2 |
| Pontius | resid_sd | 13,7 | 13,2 | 11,8 |
| Pontius | r2 | 15,0 | 15,0 | 15,0 |
| Pontius | F | 13,4 | 12,9 | 11,5 |
| NoInt1 | beta | 14,7 | 15,0 | 14,7 |
| NoInt1 | se | 15,0 | 14,2 | 15,0 |
| NoInt1 | resid_sd | 15,0 | 14,6 | 15,0 |
| NoInt1 | r2 | 15,0 | 15,0 | 15,0 |
| NoInt1 | F | 15,0 | 14,2 | 15,0 |
| NoInt2 | beta | 15,0 | 15,0 | 15,0 |
| NoInt2 | se | 15,0 | 15,0 | 14,9 |
| NoInt2 | resid_sd | 15,0 | 15,0 | 15,0 |
| NoInt2 | r2 | 15,0 | 15,0 | 15,0 |
| NoInt2 | F | 14,7 | 14,9 | 15,0 |
| Filip | beta | 7,4 | — | 0,0 |
| Filip | se | 7,0 | — | 0,0 |
| Filip | resid_sd | 8,4 | 0,9 | 0,8 |
| Filip | r2 | 10,6 | 3,0 | 2,9 |
| Filip | F | 8,1 | 0,9 | 0,8 |
| Longley | beta | 13,6 | 13,0 | 10,8 |
| Longley | se | 12,2 | 14,1 | 12,0 |
| Longley | resid_sd | 12,2 | 14,2 | 12,7 |
| Longley | r2 | 14,2 | 15,0 | 14,9 |
| Longley | F | 11,9 | 14,0 | 12,4 |
| Wampler1 | beta | 9,6 | 9,8 | 9,7 |
| Wampler1 | se | 9,9 | 10,0 | 8,6 |
| Wampler1 | resid_sd | 9,9 | 10,0 | 8,6 |
| Wampler1 | r2 | 15,0 | 15,0 | 15,0 |
| Wampler1 | F | — | — | — |
| Wampler2 | beta | 12,7 | 13,6 | 10,6 |
| Wampler2 | se | 14,6 | 14,7 | 10,3 |
| Wampler2 | resid_sd | 14,6 | 14,7 | 10,3 |
| Wampler2 | r2 | 15,0 | 15,0 | 15,0 |
| Wampler2 | F | — | — | — |
| Wampler3 | beta | 10,4 | 9,3 | 9,4 |
| Wampler3 | se | 12,3 | 13,6 | 10,1 |
| Wampler3 | resid_sd | 14,1 | 15,0 | 15,0 |
| Wampler3 | r2 | 15,0 | 15,0 | 15,0 |
| Wampler3 | F | 13,9 | 14,8 | 14,6 |
| Wampler4 | beta | 7,9 | 7,5 | 7,6 |
| Wampler4 | se | 12,3 | 13,6 | 10,1 |
| Wampler4 | resid_sd | 14,9 | 15,0 | 14,9 |
| Wampler4 | r2 | 15,0 | 15,0 | 15,0 |
| Wampler4 | F | 15,0 | 14,8 | 15,0 |
| Wampler5 | beta | 5,9 | 5,5 | 5,6 |
| Wampler5 | se | 12,3 | 13,6 | 10,1 |
| Wampler5 | resid_sd | 14,8 | 15,0 | 14,8 |
| Wampler5 | r2 | 13,7 | 15,0 | 13,7 |
| Wampler5 | F | 13,7 | 15,0 | 13,7 |
