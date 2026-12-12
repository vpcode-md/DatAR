# DatAR — Données, Analyse et Recherche

*Data, Analysis & Research* — Dr Vincent Pey. Logiciel libre (EUPL 1.2), à but non lucratif.

Application d'analyse de données cliniques en un seul fichier HTML. Elle sert à :

- analyser un jeu de données (CSV, XLSX, SPSS, Stata, export REDCap), y compris des données longitudinales (mesures répétées) et des délais de survie ;
- contrôler la fusion de bases ;
- tenir un dictionnaire des variables ;
- faire de la saisie assistée (texte collé, tableau collé, OCR) ;
- pseudonymiser des données ;
- produire des tableaux et des figures au format revue, avec les méthodes et les résultats rédigés en Word et le code R ou Python correspondant.

Tout le traitement a lieu dans le navigateur : aucun fichier n'est envoyé et **l'application fonctionne sans Internet**, OCR compris. Aucune connexion n'est faite sans une action explicite de votre part. Il en existe exactement trois, toutes facultatives :
- **un LLM** que vous configurez dans les Paramètres avec votre propre clé (après vérification de la clé ; les fonctions qui exploitent la base exigent d'abord la pseudonymisation renforcée) ;
- **le moteur R (webR)** et **le moteur Python (Pyodide)** de « Exécuter et comparer », téléchargés depuis leurs sites officiels après votre accord, si vous n'utilisez pas le **pack moteurs** hors ligne publié avec chaque version. Ces moteurs tournent dans un cadre isolé de DatAR : ils ne reçoivent que le classeur et le script, et vos données ne sont envoyées nulle part.

La politique de sécurité du contenu n'autorise le chargement de scripts que depuis ces deux sites de moteurs ; elle autorise les connexions HTTPS sortantes parce que l'adresse du LLM est choisie par l'utilisateur. C'est le code de DatAR qui n'en fait aucune d'autre (vérifié par les tests : aucune requête réseau pendant une session complète).

L'application fonctionne sous **Windows, macOS et Linux**, dans **Google Chrome** et **Microsoft Edge** (testés, ainsi que les autres navigateurs Chromium) et **Firefox** (versions récentes ; la suite de tests peut tourner dans Firefox avec `BROWSER=firefox`, voir `sources/tests/LISEZMOI.md`). Elle fonctionne jusqu'à **50 000 lignes × 30 colonnes** avec des temps de quelques secondes, et reste utilisable à 100 000 lignes (voir « Performance »).

Version **2026.12.11**. L'interface, l'Aide, les tableaux, les figures et les textes Méthodes et Résultats existent en **français, anglais, espagnol, italien et allemand** (Paramètres). L'**Aide** intégrée (7. Application › Aide) décrit chaque fonction, avec un sommaire et une recherche.

## Utiliser

Ouvrez `DatAR.html` dans Chrome, Edge ou Firefox (voir `INSTALLATION.md`). Il n'y a rien à installer : le fichier contient toutes les bibliothèques et fonctionne hors ligne, y compris l'OCR (moteurs Tesseract et OCR-Medical, cœur WebAssembly, modèles français et anglais, convertisseurs PDF et TIFF intégrés). Au premier lancement, un bandeau présente l'avertissement et les conditions d'utilisation (voir plus bas).

Le menu latéral suit les étapes du travail : 1. Projet ; 2. Constituer la base ; 3. Préparer les données ; 4. Protéger ; 5. Analyser ; 6. Résultats ; 7. Application. Une description de chaque onglet s'affiche au survol.

L'onglet **Projet** propose trois entrées.

1. **Analyser un jeu de données.** Ouvrez un CSV, un XLSX (une ou plusieurs feuilles), un fichier SPSS (`.sav`, `.zsav`) ou Stata (`.dta`, Stata 7 à 18), ou un export REDCap (déposez ensemble les données brutes en CSV et le dictionnaire de données en CSV).
   - SPSS et Stata : les étiquettes de variables deviennent les libellés du dictionnaire, les étiquettes de valeurs remplacent les codes, les dates sont converties et les valeurs manquantes déclarées deviennent manquantes.
   - REDCap : les codes sont remplacés par les libellés (boutons radio, listes, oui/non, cases à cocher en colonnes Oui/Non), les dates sont converties, les bornes de validation deviennent les bornes plausibles, et chaque instrument répété devient une table de détail.
   - L'encodage (UTF-8, Windows-1252 de l'export « CSV ; » d'Excel, UTF-16) et le séparateur (`;`, `,`, tabulation, `|`) sont détectés automatiquement ; ils sont rappelés après l'import.
   - Les en-têtes en double sont renommés (`age`, `age_2`) et les colonnes sans en-tête deviennent `Colonne_N`. Les dates Excel sont lues en dates (AAAA-MM-JJ).
   - Les codes `NA`, `N/A`, `ND`, `NR`, `NC`, `.` et `-` sont traités comme des valeurs manquantes.
   - Choisissez la feuille principale et sa colonne identifiant. Par défaut, l'application ne propose qu'une colonne au nom d'identifiant (ID, IPP, numéro…) ou non numérique ; sinon elle crée `ID_ligne`.
   - Vérifiez ensuite les types de mesure dans l'explorateur, puis construisez les tableaux et les figures.
   - Dans l'explorateur, **Recoder / créer une variable** calcule aussi une durée entre deux dates (jours, semaines, mois, années, heures) ou un âge révolu ; **Restructurer (large ↔ long)** transforme `Lactate`, `Lactate_J1`, `Lactate_J3` en table de détail (une ligne par patient et par temps), ou l'inverse.
   - **Critère composite** (explorateur) crée un critère à partir de plusieurs variables : au moins un évènement, premier évènement, jours vivant et sans évènement, classement DOOR, score pondéré, rang global. Les analyses avancées de l'onglet Tableaux (sélection de variables, modèles prédictifs, classification avec ACP et UMAP, données manquantes, sous-groupes, win ratio) sont décrites plus bas.
2. **Fusionner plusieurs bases en une base unique.** La fusion part d'un **modèle vide** : un fichier (Excel ou CSV) qui ne contient que les noms des colonnes de la base finale. Déposez-le avec les fichiers à fusionner (il est reconnu parce qu'il n'a pas de ligne), déposez-le à part, ou fabriquez-le à partir des colonnes des sources. Désignez ensuite la base de référence et l'identifiant de chaque base. Une base qui utilise un autre identifiant peut être reliée par une table de correspondance (par exemple IPP → numéro d'étude).
   - La référence proposée est la base à une ligne par individu. Si la référence choisie a des identifiants répétés, l'application le signale avant d'apparier.
   - L'application crée une colonne `ID_fusion` ; les identifiants d'origine ne sont pas modifiés. Les lignes sans identifiant ne sont jamais appariées.
   - Une correspondance ambiguë (un IPP associé à deux numéros d'étude) n'est pas appliquée ; elle est listée dans le rapport.
   - Le rapport d'appariement indique le taux d'appariement, les identifiants orphelins, les doublons et les tables traitées comme tables de détail.
   - Onglet **Fusion : base unique** (étape 2 du menu) :
     - un **schéma** montre chaque fichier dans un cercle (nom, variable d'association, lignes par patient), la table de correspondance éventuelle et la base unique, reliés par des flèches qui portent le nombre de lignes appariées ; cliquer une colonne du modèle met en évidence les fichiers qui l'alimentent ;
     - chaque colonne du modèle est reliée automatiquement à la colonne de même nom (majuscules, accents, espaces et tirets bas ignorés) ; « Changer la source… » montre un **extrait des cellules** de chaque colonne (valeurs, vides, min et max, valeurs fréquentes) avant de choisir ;
     - une colonne présente dans plusieurs sources : la première fournit la valeur, les suivantes complètent ses vides, et leur **concordance** est contrôlée (accord dans une tolérance, CCC de Lin, kappa) ;
     - une source à plusieurs lignes par patient est résumée par une **règle d'agrégation** proposée selon le type (première ou dernière valeur dans l'ordre chronologique choisi, minimum, maximum, moyenne, médiane, somme, nombre, Oui si au moins une fois Oui, valeur la plus fréquente, valeurs distinctes, date la plus ancienne ou la plus récente) ;
     - les colonnes des sources absentes du modèle sont gardées, après celles du modèle ;
     - **Créer la base unique** en fait une nouvelle version des données : une seule table, une ligne par patient, au format du modèle. Les fichiers sources restent dans la version d'origine.
     - Tout choix reste modifiable ; chaque changement est inscrit au journal des associations et la base se reconstruit (les corrections déjà faites sont réappliquées).
     - Exports : base en CSV (toutes les colonnes, ou celles du modèle dans son ordre), rapport de correspondance, modèle vide. Le Classeur complet contient les feuilles `Correspondance_modele` et `Journal_associations` ; le dossier du projet, `fusion_modele/`.
   - Un projet existant à plusieurs tables peut être converti en base unique depuis la page Projet.
   - Contrôlez au besoin les variables communes dans **Contrôle de fusion**. Les indicateurs de concordance portent sur les valeurs d'origine, même après corrections, et une correspondance peut être créée à la main. Choisissez les variables à intégrer dans **Variables candidates** : les variables écartées sont exclues de la base fusionnée. Exportez enfin depuis **Exports**.
3. **Créer ou compléter une base.** Partez d'une liste de variables, d'un modèle de recueil vide ou d'une base incomplète. Dans **Saisie assistée**, vous pouvez :
   - créer un nouvel enregistrement ;
   - coller un texte, un tableau, ou déposer des images (OCR) ;
   - valider chaque valeur reconnue (Ctrl+Entrée ; ⌘+Entrée sur Mac), puis passer à l'enregistrement suivant (Ctrl+→ ; ⌘+⇧+→ sur Mac, où Ctrl+→ change de bureau).
   - pour une série datée (Lactate, Lactate_J1, Lactate_J3…), une valeur n'est proposée que pour le jour cité dans la phrase (« J1 », « à l'admission » = J0) ; sans jour précisé, elle est proposée pour la mesure initiale mais n'est pas pré-cochée.
   Les valeurs incertaines, hors liste ou hors bornes ne sont pas pré-cochées, et toute valeur corrigée à la main est revalidée avant d'être écrite.
   - **Image (OCR)** : déposez plusieurs photos, captures d'écran, PDF (une image par page) ou TIFF (une par page) ; HEIC si le navigateur le lit (Safari), sinon exportez-le en JPEG. Les images forment une **file d'attente** lue une à une : barre de progression par image et pour la file, temps restant estimé. La file continue pendant que vous travaillez dans d'autres onglets : l'indicateur « OCR k/N » en haut de l'écran la suit et y ramène. Elle peut être mise en pause après l'image en cours ; une image peut être annulée, relancée, ou tournée d'un quart de tour avant lecture. Deux moteurs, tous deux hors ligne :
     - **lecture médicale** (moteur OCR-Medical, modules dans `sources/ocr_medical/`) : redressement de l'image, tableaux de résultats datés, tickets de gaz du sang, formulaires, contrôles de cohérence ; environ une minute par image photographiée sur un poste à 2 cœurs (quelques secondes pour une capture nette). Chaque valeur lue est proposée pour une variable du projet ; une série datée (`Lactate`, `Lactate_J1`, `Lactate_J3`…) est remplie selon la date de référence J0 choisie. Sont cochées d'office les valeurs de confiance ≥ 70 %, sans alerte du moteur, dans les bornes plausibles du dictionnaire DatAR et dont la cellule est vide ; les bornes du dictionnaire sont aussi transmises aux contrôles du moteur pour les examens de son lexique. Les valeurs lues s'exportent en CSV ou s'ajoutent à une table de détail (une ligne par examen et par date) ; le texte reconnu peut être analysé comme un texte collé ;
     - **lecture rapide** (ancien moteur) : texte brut en quelques secondes, puis recherche des variables dans le texte.
   Le journal garde pour chaque valeur l'image (nom et empreinte SHA-256), le libellé lu, la colonne, la confiance et l'alerte éventuelle ; la feuille `Journal_OCR` du classeur résume chaque lecture. Aucune image n'est conservée.

**Exports › Tout exporter (un seul fichier)** produit une archive ZIP : Classeur complet (rechargeable), scripts R et Python de toutes les analyses, textes Méthodes et Résultats, dernière version figée du plan d'analyse, dictionnaire, journal et mode d'emploi (sans la table de correspondance). C'est la façon la plus simple de tout sauvegarder, en particulier dans un cadre intégré (artefact, iframe) où chaque téléchargement peut demander une autorisation.

**Exports › Classeur complet** enregistre le travail : données, dictionnaire, journal des modifications, décisions, résultats et résultats définitifs figés. Les noms de feuilles sont raccourcis et rendus uniques, et la correspondance avec les noms de tables est conservée. Rechargez ce classeur depuis l'accueil pour reprendre le travail. Avant de remplacer un projet ou de fermer la page, l'application prévient si du travail n'a pas été exporté.

**Résultats définitifs.** Un élément envoyé dans l'onglet Définitif est figé : ses chiffres ne changent plus si les données ou les options changent ensuite. La modification est signalée et un bouton permet de mettre à jour le résultat.

## Exemples (dossier `exemples/`, données fictives)

| Fichier | Mode |
|---|---|
| `1_analyse_jeu_definitif.csv` | 1. Fichier sans identifiant, séparateur « ; » et décimales avec virgule |
| `2_fusion_baseA_reference.xlsx` | 2. Base de référence (`ID_etude`) |
| `2_fusion_baseB_avec_correspondance_IPP.xlsx` | 2. Base identifiée par IPP, avec une feuille de correspondance IPP → `ID_etude` et 3 IPP orphelins |
| `2_fusion_microbiologie_detail.csv` | 2. Table de détail (plusieurs lignes par patient) |
| `2_fusion_modele_vide.csv` | 2. Modèle vide de la base unique (en-têtes seuls, dont une colonne sans source) |
| `3_modele_recueil_vide.xlsx` | 3. Modèle de recueil (en-têtes seuls) |

L'accueil propose aussi un **jeu de démonstration** synthétique. Il contient des mesures répétées en format large (`Lactate`, `Lactate_J1`, `Lactate_J3`) et en format long (table `Suivi` : SOFA et ventilation à J0, J1, J3 et J7).

## Méthodes statistiques (choix automatique)

**Variables continues.** La normalité est testée par Shapiro-Wilk dans chaque groupe (n ≥ 3, α = 0,05 réglable). Au-delà de 5 000 observations par groupe, Shapiro-Wilk n'est pas défini : la présentation passe en médiane [IQR] avec des tests non paramétriques, et une note le signale.
- Si tous les groupes sont compatibles avec la normalité : moyenne ± écart type.
  - Deux groupes : test t de Welch, réglage par défaut (« Welch toujours ») : il ne suppose pas l'égalité des variances. Avec le réglage « Automatique (Levene) » : test t de Student, ou de Welch si le test de Levene centré sur la médiane (Brown-Forsythe) est significatif.
  - Plus de deux groupes : ANOVA de Welch par défaut ; avec « Automatique (Levene) », ANOVA à un facteur, ou ANOVA de Welch dans le même cas.
  - Un projet enregistré avant la version 2026.12.11 garde son réglage (Paramètres › Analyses statistiques).
- Sinon : médiane [Q1–Q3], puis test de Mann-Whitney ou de Kruskal-Wallis.
  - Le test de Mann-Whitney est exact si l'un des groupes compte au plus 8 observations, sans ex æquo (comme scipy) ; sinon il est asymptotique, avec correction de continuité.

**Variables qualitatives.**
- χ² de Pearson, sans correction de Yates, si tous les effectifs attendus sont ≥ 5.
- Sinon, test exact de Fisher pour un tableau 2 × 2, ou Fisher-Freeman-Halton par Monte-Carlo (10 000 tirages, graine fixe).

**Données longitudinales (Tableaux › « Données longitudinales »).** Deux formats sont acceptés : large (une colonne par temps) ou long (une ligne par mesure, avec une variable temps ; par exemple une table de détail). Si un sujet a plusieurs mesures au même temps, leur moyenne est utilisée. Le groupe d'un sujet est le premier renseigné.
- Sans groupe, mesure continue :
  - 2 temps : t apparié si les différences sont compatibles avec la normalité, sinon rangs signés de Wilcoxon. Le test de Wilcoxon est exact si n ≤ 50 sans ex æquo ni différence nulle ; les différences nulles sont écartées.
  - Plus de 2 temps : ANOVA à mesures répétées si la normalité n'est rejetée à aucun temps, avec le test de sphéricité de Mauchly et la correction de Greenhouse-Geisser si la sphéricité est rejetée. Sinon, test de Friedman.
- Mesure binaire : McNemar (exact si moins de 25 paires discordantes) ou Q de Cochran. Avec un groupe, ces tests sont faits dans chaque groupe, et les groupes sont comparés à chaque temps.
- Les tests appariés portent sur les sujets mesurés à tous les temps ; le nombre de sujets exclus est indiqué.
- Avec un groupe, ou sur demande : **modèle linéaire mixte à intercept aléatoire par sujet** (REML).
  - Il comprend le temps (facteur), le groupe et leur interaction, et utilise toutes les mesures disponibles (données supposées manquantes au hasard).
  - Les effets sont testés par des tests de Wald F (codage en somme nulle), avec les degrés de liberté inter et intra-sujets de `nlme::lme`.
  - Le temps peut aussi être traité comme continu (pente) ; c'est automatique au-delà de 15 temps distincts.
  - Pour aller plus loin, Tableaux › « Modèle longitudinal avancé » (voir ci-dessous).
- Figures › « Trajectoires » trace la moyenne et son IC 95 % (ou la médiane et l'IQR) par temps et par groupe, avec les profils individuels.

**Modèle longitudinal avancé** (sur une table longue : une ligne par sujet et par mesure).
- Modèle linéaire mixte à **intercept et pente aléatoires** corrélés (covariance non structurée, REML, comme `nlme::lme(random = ~ temps | sujet)`), tests de t avec les ddl de `nlme`.
- **GEE** (corrélation de travail échangeable ou indépendante ; familles gaussienne, binomiale, Poisson ; erreurs-types robustes) : effets moyens de population, comme `statsmodels`.
- **Modèle mixte logistique ou de Poisson** à intercept aléatoire, maximum de vraisemblance par quadrature de Gauss-Hermite adaptative (15 points par défaut, comme `lme4::glmer(nAGQ = 15)`) : effets conditionnels au sujet.
- Temps continu ou en facteur, interaction temps × groupe, facteurs d'ajustement ; tests de Wald globaux pour les termes à plusieurs coefficients.

**Survie.** Temps = une durée ou deux dates ; statut = variable binaire ; horizon de troncature facultatif.
- Kaplan-Meier (médiane et IC de Brookmeyer-Crowley, survie aux temps demandés avec IC log), log-rank, durée de suivi médiane (Kaplan-Meier inversé).
- Cox (ex æquo d'Efron) brut et ajusté (au moins 10 évènements par paramètre), test des risques proportionnels sur les résidus de Schoenfeld (comme `cox.zph`), indice C de Harrell.
- Figure de Kaplan-Meier avec bandes de confiance, censures, effectifs à risque, ou incidence cumulée.

**Comparaisons multiples.** Au-delà de deux groupes : Tukey (après ANOVA), Games-Howell (après ANOVA de Welch), Dunn (après Kruskal-Wallis, p ajustés). Correction des p entre variables : Holm, Benjamini-Hochberg, Bonferroni.

**Performance diagnostique.** Courbe ROC, AUC avec IC de DeLong, seuil de Youden (ou imposé), sensibilité, spécificité, VPP et VPN avec IC exacts de Clopper-Pearson, rapports de vraisemblance ; comparaison appariée de deux marqueurs (DeLong).

**Régressions.** Linéaire (R², VIF, normalité des résidus), de Poisson et binomiale négative (IRR, durée d'exposition en décalage, contrôle de la surdispersion).

**Score de propension.** Score par régression logistique (termes quadratiques facultatifs). Méthodes : appariement 1:k au plus proche voisin sans remise (caliper 0,2 écart-type du logit), pondération IPTW stabilisée (ATE), ATT, ATC, pondération de recouvrement (overlap, ATO), stratification en quantiles (poids MMWS), ajustement sur le score, estimateur doublement robuste AIPW ; troncature des poids facultative. Diagnostics : statistique C, support commun et figure miroir des distributions, poids extrêmes, taille d'échantillon effective, différences standardisées et rapports de variances (tableau et graphique d'équilibre) ; effet sur l'issue avec IC robustes (sandwich, par paire en cas d'appariement, fonction d'influence pour l'AIPW) et E-value. Les scripts R et Python refont chaque méthode.

**Nombre de sujets nécessaires.** Deux moyennes, deux proportions, survie (Schoenfeld), corrélation, précision d'une proportion ou d'une moyenne, non-infériorité ; effectif ou puissance, perdus de vue. Accessible aussi depuis l'accueil, sans données.

**Imputation multiple.** Option des régressions logistique, linéaire, de comptage et de Cox : équations chaînées (appariement sur la moyenne prédite avec tirages bayésiens, régression logistique ou multinomiale ; l'issue est incluse dans les modèles d'imputation), 20 jeux par défaut, 10 itérations, graine fixe, règles de Rubin (ddl de Barnard-Rubin), fraction d'information manquante indiquée. Les scripts R et Python refont l'imputation avec leurs propres tirages : résultats proches, pas identiques au chiffre près.

**Diagramme de flux** (Figures) : participants de chaque source, exclusions par filtre de sous-population et par données manquantes, répartition par groupe (STROBE/CONSORT).

**Sélection de variables.** Pas à pas descendante, ascendante ou mixte. Critère AIC, BIC ou seuils de p (test du rapport de vraisemblance, ou F pour une issue numérique). Une variable qualitative compte pour un terme, comme dans `stats::step`. Lasso ou elastic net sur variables standardisées, avec λ choisi par validation croisée (λ_min, ou λ_1se, plus parcimonieux). Élimination récursive (RFE) : retrait de la variable de plus petit coefficient standardisé, taille choisie par validation croisée (AUC ou R²). Stabilité par bootstrap. Ces sélections sont exploratoires.

**Modèle prédictif.** Logistique ou linéaire, ridge, lasso, elastic net, régression logistique de Firth (vraisemblance pénalisée, p et IC par profil, comme `logistf`), forêt aléatoire (CART, hors sac, importance par permutation) et boosting de gradient (algorithme exact d'XGBoost). Performance apparente et en validation croisée à 10 plis (5 au-delà de 20 000 lignes) : AUC avec IC de DeLong, score de Brier, pente et intercept de calibration ; R², RMSE et MAE pour une issue numérique (recommandations TRIPOD).

**Exploitation d'un modèle prédictif.**
- **Valeurs de Shapley (SHAP).** Exactes : φ = β (x − moyenne) pour les régressions ; algorithme TreeSHAP « path-dependent » pour les forêts et le boosting, comme `shap.TreeExplainer` et xgboost.
- **Dépendance partielle** des principaux prédicteurs continus.
- **Courbe de décision.** Bénéfice net de Vickers sur les prédictions en validation croisée, comparé à « traiter tous » et « ne traiter personne ».
- **Score à points** (méthode de Sullivan) et **nomogramme**, pour les régressions à issue binaire.
- **Calculateur de risque** par patient, avec ses contributions SHAP.
- **Liste TRIPOD+AI** pré-remplie.

**Classification non supervisée.** Variables numériques centrées-réduites, modalités en indicatrices, distance de Gower pour les k-médoïdes. k-means (k-means++), classification hiérarchique (Ward, lien complet, moyen, simple), mélange gaussien (covariance complète, BIC), k-médoïdes (PAM), DBSCAN. Le nombre de groupes est choisi par la silhouette (BIC pour le mélange). Qualité : silhouette, Calinski-Harabasz, Davies-Bouldin ; accord entre méthodes par l'indice de Rand ajusté ; stabilité par bootstrap (Jaccard). Représentation dans le plan de l'ACP et par UMAP. Les p comparant les groupes sont descriptifs.

**Données manquantes.** Test MCAR de Little (moyennes et covariance par EM). Pour chaque variable, comparaison des autres variables entre lignes manquantes et renseignées (Mann-Whitney, χ² ou Fisher ; Holm). Décision par seuils réglables : par défaut, cas complets sous 5 % si le MCAR est plausible, imputation multiple jusqu'à 40 %, pas d'imputation au-delà. Prédicteurs choisis comme `mice::quickpred` (corrélation ≥ 0,1 avec la variable ou son indicateur de manque, au moins 25 % de cas utilisables). Imputation par équations chaînées.

**Sous-groupes.** Effet du traitement dans chaque sous-groupe (régression logistique, linéaire ou de Cox) ; p d'interaction par le rapport de vraisemblance (F pour une issue numérique) ; variables continues coupées à la médiane ou au seuil choisi.

**Critère hiérarchique.** Chaque patient traité est comparé à chaque témoin, niveau par niveau. Les délais sont comparés sur le suivi commun ; les valeurs numériques avec une marge d'égalité ; une valeur manquante vaut égalité au niveau. On en tire le win ratio de Pocock, les win odds, le bénéfice net de Buyse et la probabilité DOOR. Les IC reposent sur la variance asymptotique des statistiques U (Bebu et Lachin), et le test est celui de Finkelstein-Schoenfeld. Explorateur › « Critère composite » construit les composites usuels : au moins un évènement, premier évènement, jours vivant et sans évènement, DOOR, score pondéré, rang global.

**Régressions pondérées, à effets fixes et à erreurs robustes.** Dans les régressions logistique, linéaire, de comptage et ordinale : poids (par exemple ceux d'un score de propension ajoutés aux données), effets fixes de strate (par exemple le centre ; référence = strate la plus fréquente) et erreurs-types robustes (HC0, HC1) ou groupées par grappe (CR1, correction G/(G − 1) × (N − 1)/(N − K)). Validé contre statsmodels (WLS, GLM).

**Régression logistique ordinale** (odds proportionnels) : OR communs, seuils, poids, effets fixes, erreurs robustes ou groupées, test de Brant global et par variable ; validée contre statsmodels `OrderedModel`. Dans le score de propension, une issue ordinale ou à plus de deux modalités demande un choix explicite (modèle ordinal, score numérique ou dichotomie au seuil choisi) : jamais de dichotomisation silencieuse.

**Score de propension, compléments.** Plusieurs critères analysés avec le même score (p corrigés par Holm ou Benjamini-Hochberg) ; calibration de l'E-value (force d'association des covariables mesurées avec l'exposition et le critère) ; ajout du score et des poids aux données, pour un Tableau 1 pondéré, une régression pondérée ou un win ratio pondéré.

**Tableau 1.** Colonne « cohorte globale » et choix des groupes affichés ; DMS (multivariée de Yang et Dalton au-delà de deux modalités) ; Tableau 1 pondéré avec effectifs efficaces ; variables ordinales comparées par Mann-Whitney ou Kruskal-Wallis sur les rangs (tendance de Cochran-Armitage en option). **Comparaisons jour par jour** pour des colonnes X_J1 … X_J7 : Mann-Whitney par jour, p corrigés par Holm, figure avec astérisques.

**Win ratio pondéré et stratifié.** Masses w<sub>i</sub> × w<sub>j</sub> par paire, comparaison des seules paires d'une même strate (centre), évènement terminal (décès) départagé par le délai, patients non classables exclus ; IC asymptotiques, ou bootstrap simple ou en grappes quand il y a des poids ou des strates ; analyses de soutien et E-value à partir du win odds.

**Imputation multiple réutilisable.** Tableaux › « Générer M jeux imputés » (MICE ; 20 jeux par défaut) ; les jeux sont gardés dans le classeur (feuille `_IMPUTATIONS`). Régressions, score de propension et win ratio proposent alors « Utiliser les M jeux imputés », combinés par les règles de Rubin.

**Risques concurrents.** Incidence cumulée d'Aalen-Johansen par groupe (IC log, erreur-type par jackknife infinitésimal comme R `survfit`), test de Gray, modèle de Fine et Gray (sHR, pondération par l'inverse de la probabilité de censure, erreurs robustes) et HR cause-spécifiques ; poids, strates et erreurs groupées possibles.

**Retrait de chaque grappe.** Option du score de propension, du win ratio, des risques concurrents et des régressions pondérées : l'analyse entière est refaite sans chaque centre à tour de rôle (score et poids recalculés), avec tableau et figure.

**Diagramme alluvial.** Parcours (2 à 6 variables) ou évolution d'une variable ordinale à 2 ou 3 temps (Sankey, un diagramme par groupe), avec masses pondérées et standardisation directe sur une strate.

**Sous-populations nommées.** Le filtre d'une analyse s'enregistre sous un nom (« population principale »…), se réapplique à d'autres analyses, et chaque condition porte un motif d'exclusion lisible, repris dans le diagramme de flux et dans les Résultats.

**Autres méthodes.**
- Intervalles de confiance de Wilson pour les proportions.
- OR avec IC de Woolf (correction de Haldane si une case est nulle).
- Régression logistique, avec un garde-fou d'au moins 10 évènements par paramètre. Une séparation est signalée, et l'OR correspondant n'est pas affiché.
- Concordance de Lin, Bland-Altman et kappa de Cohen pour le contrôle de fusion.
- Tailles d'effet : d de Cohen, corrélation bisériale de rang, η², ε², V de Cramér, différence standardisée, η² partiel et W de Kendall.

**Affichage.** Les p sont donnés avec 3 décimales sous 0,10 (0,049 et non « 0,05 ») et 2 au-delà ; « < 0,001 » en dessous. Les arrondis se font « demi vers le haut », de façon identique dans les scripts R et Python. Le texte des résultats juge la significativité sur la valeur exacte de p, et non sur la valeur arrondie.

**Validation.** Le moteur a été comparé à scipy 1.18, statsmodels 0.15, scikit-learn, scikit-posthocs et R 4.3.3 (`stats`, `nlme`, `survival`, `MASS`) : écart relatif ≤ 3 × 10⁻⁷ pour toutes les statistiques et tous les p ≥ 10⁻¹⁰, modèle mixte compris. Fonctions du 29/11/2026 : survie ≤ 7 × 10⁻⁷ (`survival`), comparaisons multiples, ROC, propension, nombre de sujets et règles de Rubin ≤ 10⁻⁶, régressions ≤ 10⁻⁵ (`glm.nb`), modèle à pente aléatoire ≤ 10⁻⁶ (`nlme` ; 5 × 10⁻⁵ pour la corrélation des effets aléatoires), GEE ≤ 10⁻¹² (`statsmodels`), modèle mixte logistique et de Poisson ≤ 3 × 10⁻⁴ (référence R par intégration numérique, indépendante de la quadrature). Les imports SPSS et Stata ont été comparés à `pyreadstat` et `foreign` (12 fichiers, 0 écart). Analyses avancées : sélection pas à pas identique à `stats::step`, elastic net ≤ 2 × 10⁻⁷ et `RFECV` identique (scikit-learn), Firth ≤ 2,2 × 10⁻⁷, boosting ≤ 1,6 × 10⁻⁶ (xgboost), classifications et indices identiques à scikit-learn, scipy et R `cluster`, test de Little et win ratio identiques à des références indépendantes. Les scripts R et Python générés ont été exécutés en entier sur le jeu de démonstration (23 tableaux et 17 figures, plus 18 analyses avancées) et redonnent les valeurs de l'application. Compléments de décembre 2026 : régressions pondérées et à erreurs robustes ou groupées contre statsmodels (WLS, GLM), régression ordinale contre `OrderedModel`, Aalen-Johansen et Fine-Gray contre R `survival` (`survfit`, `finegray` + `coxph`) ; le test de Gray retrouve le log-rank sans évènement concurrent et sa calibration est vérifiée par simulation (comparaison directe à `cmprsk` : `tests/moteur/verif_cmprsk.R`). Seul le paquet R `fmsb` (radar) n'a pas pu être installé sur le banc de test. Vérifiez les scripts dans votre environnement avant une publication.

## Performance (Chrome, 50 000 lignes × 30 colonnes)

| Opération | Durée |
|---|---|
| Import CSV (lecture, types, explorateur) | ≈ 6 s |
| Clic, tri ou édition dans l'explorateur | 0,3 à 0,7 s |
| Tableau 1 (24 variables, 3 groupes) | ≈ 2,5 s |
| Modèle mixte (50 000 mesures) | ≈ 1,5 s |
| Survie (Kaplan-Meier, Cox, test PH, C de Harrell) | 0,2 à 1,2 s |
| ROC, propension (appariement), comparaisons multiples | ≈ 0,5 s |
| Modèle mixte à pente aléatoire, GEE (50 000 mesures) | 0,8 à 2,5 s |
| Modèle mixte de Poisson, quadrature 15 points (50 000 mesures) | ≈ 14 s |
| Régression logistique avec imputation multiple (20 jeux) | ≈ 15 s |
| Sélection de variables (pas à pas, lasso) | 5 à 9 s |
| Forêt aléatoire, boosting de gradient | 8 à 14 s |
| Classification (3 méthodes, ACP et UMAP) | ≈ 9 s |
| Données manquantes (Little, imputation guidée) | ≈ 5 s |
| Win ratio (25 000 × 25 000 paires) | ≈ 23 s |
| Modèle prédictif + SHAP, courbe de décision, score à points | 2 s (logistique) à 17 s (forêt) |
| Masquage pour une API (8 colonnes) | ≈ 4 s |
| Standardisation des formats (vérification ; application) | ≈ 2,5 s ; ≈ 2,5 s |
| SHAP d'une forêt étendu à 1 000 patients (workers, 2 cœurs) | ≈ 90 s |
| Fusion de 3 bases de 50 000 lignes | 0,3 s |
| Pseudonymisation | ≈ 6 s |
| Export du Classeur complet (17 Mo) | ≈ 6 s |

À 100 000 lignes, les opérations les plus lourdes prennent 10 à 15 s. Tout traitement long affiche un panneau de progression (étape en cours, pourcentage, temps restant estimé) ; les analyses longues sont calculées en arrière-plan, la page reste utilisable et le calcul peut être annulé. Au-delà de quelques milliers de lignes, l'imputation multiple et les modèles mixtes se lancent par un bouton « Lancer le calcul » (et non à chaque réglage du formulaire), et leur résultat est conservé tant que rien ne change.

## Enregistrer et suivre un projet

L'onglet Projet propose d'abord d'enregistrer le projet :
- titre, acronyme et date d'enregistrement, qui est automatique ;
- objectif, critère principal et critères secondaires ;
- méthode prévue a priori ;
- caractéristiques de l'étude : nature, temporalité, schéma, centres, unité d'analyse, population, type de données ;
- éléments facultatifs : hypothèse, marge, α, puissance, ajustements, sous-groupes, données manquantes, cadre réglementaire.

Les données s'ajoutent ensuite. Sept étapes sont suivies et datées, et un journal du projet est tenu.

L'acronyme est repris dans l'en-tête, les fichiers, les scripts, le manuscrit et le texte Méthodes. La fiche :
- adapte les conseils de choix des tests ;
- ouvre le texte Méthodes ;
- fournit le contexte des requêtes à Claude, sans aucune donnée de patient.

Pour un besoin ponctuel, on ajoute directement des données (usage rapide) et on enregistre éventuellement ensuite.

## Variables calculées et scores

L'onglet « Variables calculées » (groupe Données) ajoute une colonne à une table :
- **Formule :** IMC, surface corporelle, PAM, PaO2/FiO2, Cockcroft-Gault, CKD-EPI 2021, durées, âge, différences… ou une formule libre (`Poids / (Taille/100)^2`, `si(Sexe = "F", 0.85, 1)`…).
- **Score à points :** des conditions sur les variables, chacune avec ses points.
- **Scores usuels :** SOFA (et sous-scores), IGS II (et mortalité prédite), EuroSCORE II, qSOFA, Lee, Charlson, CHA2DS2-VASc.

Les variables, les unités et les modalités sont proposées d'après les données : vérifiez-les. Le choix pour une composante manquante est explicite. La règle va au dictionnaire, le calcul au journal, et le texte Méthodes cite les scores et leurs références. « Recalculer » réapplique la règle après une correction des données.

## Résultats : versions, gels et rapport

- **Versions.** Chaque résultat exploratoire recalculé avec d'autres options devient une nouvelle version datée (v1, v2…), avec les réglages modifiés ; les résultats retirés restent dans la chronologie.
- **Gels.** Dans Résultats définitifs, « Figer les résultats » conserve les chiffres à une date donnée ; un changement ultérieur est signalé.
- **Rapport.** « Télécharger le rapport » produit un Markdown (.zip avec les figures PNG) ou un Word : fiche du projet, dates et versions, méthodologie simplifiée et complète, tableaux puis figures, légendes facultatives (aide de l'IA seulement si l'API est connectée), code R ou Python et annexe exploratoire en option.
- **Tableaux en image.** Boutons PNG et SVG sous chaque tableau.
- **Marque « DA ».** Quelques pixels presque transparents en haut à droite des figures et des tableaux ; dans le Word, sous les notes de chaque tableau, à droite.

## Choisir le bon test

Dans l'onglet Tableaux :
- **« Quel test choisir ? »** guide par objectif et type de variable, en tenant compte de la fiche du projet et des variables choisies.
- **Le bouton « i »** de chaque test ouvre sa fiche : description, intérêt, quand l'utiliser, quand il n'est pas licite, seuils habituels, interprétation.

## Standardisation des formats

L'onglet « Standardisation » (groupe Données) vérifie, pour chaque variable de chaque table, que les valeurs suivent un format unique : dates (converties en AAAA-MM-JJ), nombres (séparateurs, unités, censures, codes 999, erreurs d'échelle), modalités (casse, oui/non, synonymes, fautes, liste du dictionnaire), identifiants (format, doublons), texte mal décodé et noms de colonnes. Les corrections sûres sont pré-cochées, les autres sont à décider ; chaque proposition est modifiable valeur par valeur. Rien n'est changé sans « Appliquer », et chaque valeur modifiée est inscrite au journal. Les unités alternatives connues sont proposées avec le bon facteur (PaO2 en kPa, glycémie en g/L, créatinine en mg/L, FiO2 en fraction, °F) ; les biologies à large étendue ne reçoivent jamais de correction × / ÷ 10 ; les zéros initiaux sont retirés quand la valeur devient autorisée (« 06 » → 6) ; les modalités proches sont proposées comme fautes de frappe probables.

**Dictionnaire.** Valeurs autorisées au format simple (`Oui;Non`) ou `code=libellé` (`1=Homme;2=Femme`) ; import d'un dictionnaire XLSX, CSV, ODS ou JSON (en-têtes et noms de variables appariés, champs non fournis conservés) ; édition en masse (filtre « Origine », cases à cocher, collage d'une plage copiée d'un tableur).

## Mes projets, dossier de projet, versions des données

- **Mes projets** (premier onglet) : tous les projets enregistrés et, pour le projet ouvert, l'inventaire de son travail : données et versions, fusions, explorations gardées et journal, analyses, gels, exports, avec les boutons pour reprendre, comparer et réexporter.
- **Dossier de projet** (Chrome, Edge) : « Relier à un dossier ». L'application y range tout et le met à jour automatiquement :
  - `projet_DatAR.json` (fiche et index) ; `classeur/` (Classeur complet, versions archivées comprises, et une copie par jour dans `historique/`) ;
  - `donnees/V1_date/` (fichiers importés et tables de travail en CSV) ; `journal/` ; `exports/` (tout ce qui est exporté).
  - `plan_analyse/` : chaque version figée du plan d'analyse statistique (Markdown et JSON, jamais réécrite) et le journal du plan.
  - `matching_insee/` : journal des décisions du statut vital, décisions par envoi, synthèse (sans nom de patient).
  - `CONFIDENTIEL/` : tous les fichiers nominatifs et les clés (table de correspondance, clé de masquage, envois et résultats INSEE, exports nominatifs). Ils ne sont jamais intégrés au classeur. Ils restent téléchargeables depuis Mes projets ; une option télécharge aussi une copie de chacun à sa création.
  - Au lancement suivant, « Ouvrir » relit le dossier ; le navigateur ne garde que le lien, aucune donnée.
  - Firefox et Safari ne peuvent pas écrire dans un dossier : ouvrez le dossier ou le classeur du projet (lecture) et enregistrez par Exports › Classeur complet.
- **Sauvegarde dans le navigateur** (facultative, désactivée par défaut ; Mes projets) : une copie complète du projet, données comprises, gardée dans ce navigateur pour reprendre le travail après un rechargement de la page. Elle est chiffrée (AES-256) avec un mot de passe que vous choisissez et qui n'est enregistré nulle part : sans lui, personne ne peut la relire, pas même vous. À n'activer que sur un poste autorisé pour des données de santé ; « Oublier » l'efface. Si le navigateur refuse ce stockage, l'option n'est pas activée et un message le signale. Le dossier du projet et le Classeur complet restent la référence.
- **Versions des données** : « Importer une nouvelle version des données » archive la version active et propose de recalculer les variables calculées, de rejouer les recodages et de réappliquer les corrections du journal. On peut rendre active une autre version et comparer deux versions.
- **Statut vital (INSEE)** : appariement des patients au fichier des personnes décédées de l'INSEE (deces.matchid.io) et validation des décès par le porteur du projet.
  1. **Préparer l'envoi.** L'identité vient des colonnes d'une table, d'un fichier d'identité séparé joint par l'identifiant d'étude, ou des deux. Seuls une référence opaque (REF_DATAR), le nom, les prénoms, le sexe, la date et la commune de naissance sont envoyés : ni l'identifiant d'étude, ni la date de chirurgie.
  2. **Soumettre** le fichier vous-même sur deces.matchid.io : DatAR ne se connecte à rien.
  3. **Charger le résultat.** DatAR contrôle, ligne à ligne, que le résultat correspond à l'envoi (références, numéros de ligne, empreinte SHA-256).
  4. **Valider** chaque candidat : comparaison du nom, des prénoms, de la date de naissance et du sexe ; confiance Forte, Moyenne ou Faible ; délai depuis la date de référence ; actions groupées ; raccourcis clavier ; synthèse à J30, J90 et 1 an avec recul suffisant.
  5. **Ajouter le statut vital** dans une **nouvelle version des données** : Statut_vital_INSEE, Deces_INSEE, Date_deces_INSEE, Date_point_INSEE, Suivi_INSEE_j, Delai_deces_INSEE_j, Deces_J30/J90/1an_INSEE. Les colonnes sont documentées au dictionnaire.

  Chaque action est inscrite au journal, au nom du porteur du projet : feuille `Journal_statut_vital` du classeur et `matching_insee/` du dossier. Lors d'un nouvel envoi, les décisions déjà prises sont reprises.
- **Explorations gardées** : dans l'Explorateur, « Garder cette exploration » (profil, filtres, commentaire, version des données) ; comparaison avec la version active ; annexe « qualité des données » du rapport.

## Paramètres, LLM et avertissement

- **Paramètres** (groupe Application), en six sections avec un sommaire : Apparence et langue, Analyses statistiques, Figures et exports, Confidentialité, Accès à un LLM, À propos. Une étiquette indique où chaque réglage est gardé : « Ce navigateur » (pour tous vos projets) ou « Avec le projet » (dans le Classeur complet).
- **Langues.** Français, anglais, espagnol, italien et allemand : interface, Aide, tableaux, figures, textes Méthodes et Résultats, rapport, plan d'analyse, listes de contrôle, analyseur de méthodes et fiches des tests. La langue des textes Méthodes et Résultats se choisit aussi dans Résultats › Définitif › « Langue de sortie ». Les traductions espagnole, italienne et allemande ont été rédigées avec l'aide d'une IA et doivent être relues par des locuteurs natifs ; la version française fait foi. Les données du projet (libellés, modalités, fiche) restent dans leur langue.
- **Aide** (7. Application) : mode d'emploi organisé comme le menu, avec un sommaire et une recherche.
- **LLM (facultatif).** Claude (Anthropic) ou tout service compatible OpenAI (OpenAI, Mistral, serveur local Ollama ou LM Studio en `http://localhost`). Tant que la clé n'est pas vérifiée (« Vérifier la clé »), aucune fonction LLM n'apparaît et aucune connexion n'est faite. Après vérification : légendes proposées, explication des termes absents de l'index de l'analyseur, assistant d'analyse. La clé n'est jamais écrite dans le projet ni dans les exports ; elle n'est gardée dans le navigateur que si vous cochez « Mémoriser ». Adresses `https://` (ou `http://localhost`) seulement.
- **Assistant d'analyse.** Il fait regarder la base au LLM : il exige d'abord la pseudonymisation renforcée, appliquée aux données actuelles. Il envoie la fiche de structure (niveau 1, aucune ligne de patient) et votre question ; chaque envoi est inscrit au journal.
- **Avertissement.** Les données traitées, en particulier médicales, restent sous la seule responsabilité de l'utilisateur et de son établissement ; le développeur ne peut en aucun cas être tenu responsable d'une fuite de données. L'application est conçue pour être installée sur les postes des unités de soins, afin de faciliter l'exploitation des données médicales à des fins altruistes et éthiques : mieux comprendre les phénomènes cliniques pour améliorer les soins. Elle ne doit jamais servir à une fuite de données. Elle ne génère aucun revenu et n'est pas un dispositif médical. Texte complet : Paramètres › Lire l'avertissement, et `DISCLAIMER.md` du dossier de publication.

## Contrôle qualité des modèles et des tests

Chaque résultat se termine par un panneau « Contrôle qualité ». Rien n'est interdit : des alertes graduées (information, attention, alerte) signalent un effectif faible, des cas exclus faute de données complètes, un petit groupe, la multiplicité des tests, des conditions d'application non remplies ; pour les modèles, le nombre d'évènements par paramètre, la colinéarité (VIF), la séparation, la calibration (Hosmer-Lemeshow), la discrimination, la surdispersion ; pour le score de propension, le recouvrement, les poids extrêmes, la taille effective et l'équilibre résiduel.


### Diagnostics des modèles, analyses de sensibilité, listes de contrôle

- **Diagnostics des modèles.** Ils s'affichent sous chaque régression : linéaire, de Poisson, binomiale négative, logistique.
  - Observations influentes : distance de Cook > 4/n, levier > 2p/n, résidus standardisés |r| > 3. Elles sont listées avec leur identifiant.
  - Graphiques : résidus contre valeurs prédites, Q-Q, distance de Cook, et calibration pour la logistique.
  - Régression linéaire : test de Breusch-Pagan studentisé ; en cas d'hétéroscédasticité, les coefficients sont aussi donnés avec des erreurs types robustes HC3.
  - Cox : résidus de Schoenfeld d'office et graphique log(−log S) selon log(t).
  - Les calculs sont vérifiés contre R et statsmodels (`tests/moteur/gen_diag.js`).
- **Analyses de sensibilité en un clic.** Le bouton « Sensibilité… » (onglet Tableaux, résultats exploratoires) propose les variantes pertinentes d'une analyse :
  - imputation multiple ou cas complets ;
  - sans les observations influentes ;
  - sans les valeurs extrêmes ;
  - autre méthode de score de propension, poids tronqués, termes quadratiques ;
  - tests non paramétriques ou de Welch.

  Chaque variante devient un élément lié à l'analyse principale. Un tableau compare les estimations, et le texte des Méthodes les décrit.
- **Liste de contrôle** (Résultats). La recommandation de publication est proposée d'après la fiche : STROBE, CONSORT 2010, STARD 2015 ou TRIPOD. Elle est préremplie d'après le projet (fiche, analyses, figures, sensibilités, journal) ; vous indiquez pour chaque item votre statut et l'endroit de l'article. Les changements sont tracés. Elle s'exporte en CSV ou Word et s'ajoute en annexe du rapport.

### Plan d'analyse statistique

L'onglet **Plan d'analyse** (groupe Analyse) rédige le plan d'analyse de chaque projet. Il est disponible avant les données, au stade du protocole, et rangé dans la fiche du projet.

- **Questionnaire pas à pas** : objectif, schéma, critère principal, structure des groupes, conditions des tests, ajustement ou confusion, sous-groupes, multiplicité, données manquantes. « Préremplir d'après la fiche » reprend la nature, le schéma et le type du critère principal.
- **À mesure des réponses** :
  - le schéma de l'analyse, avec ses points de décision ;
  - les tableaux et figures DatAR à produire ; « Préparer » ouvre l'onglet avec le type choisi ;
  - les recommandations qui fondent chaque choix ;
  - un brouillon du texte Méthodes.
- **Versions datées** : « Figer la version » date le plan, calcule son empreinte SHA-256 et note l'auteur, le relecteur et le contexte (données chargées ou non, critère principal déjà analysé ou non). Une modification ultérieure crée une nouvelle version, avec son motif ; les écarts entre versions se consultent.
- **Rapprochement** : chaque élément gardé est marqué « Prévu au plan » ou « Hors plan » (exploratoire). Le plan alimente le texte Méthodes, la liste de contrôle, le Classeur complet (feuille `Plan_analyse`), l'annexe du rapport et le dossier du projet (`plan_analyse/`).

Le plan aide à structurer l'analyse ; il ne remplace pas la relecture par un méthodologiste.

## Analyseur de méthodes

Collez le paragraphe Méthodes d'un article (en anglais ou en français) : les termes statistiques sont repérés (IPTW, Cox, MICE, ROC, E-value, Mann-Whitney…) et chacun ouvre une fiche tirée d'un index intégré, hors ligne : définition, mode d'emploi, interprétation, conditions de validité, pièges, lien vers la fiche de test de l'application. Avec un LLM vérifié, un terme absent de l'index peut être expliqué (seuls le terme et sa phrase sont envoyés).

## Masquage réversible et envoi à un tiers

L'onglet **Masquage réversible** (nommé « IA (LLM) et confidentialité » quand une clé est vérifiée) prépare ce que vous choisissez de transmettre à un tiers (API d'un LLM, statisticien extérieur) et restitue les réponses. Il reste disponible sans LLM.
- **Niveau 1 (recommandé) : fiche de structure.**
  - Elle contient les noms ou alias, la nature, les effectifs, les manquants et des résumés agrégés.
  - Les effectifs inférieurs à 5 sont masqués, et aucune ligne de patient n'est transmise.
  - L'API répond par un plan ou du code exécuté localement.
- **Niveau 2 : masquage réversible par une clé locale.**
  - Les identifiants deviennent des jetons HMAC-SHA-256.
  - Les modalités sont codées et les dates sont décalées par patient, dans leur format d'origine (AAAA-MM-JJ, JJ/MM/AAAA, AAAA/MM/JJ, JJ/MM/AA, avec heure, numéros Excel).
  - Les variables numériques passent par x' = a·x + b, avec a et b secrets ; les noms deviennent des alias et les lignes sont mélangées.
  - Les p, corrélations, AUC et OR des variables qualitatives sont inchangés.
  - Les tableaux, textes, moyennes, écarts-types, pentes, OR par unité et constantes de régression renvoyés sont restitués exactement.
- **La clé** se télécharge à part, comme la table de correspondance de la pseudonymisation. Elle n'est jamais enregistrée dans le projet.
- **Statut juridique.** Le niveau 2 reste une pseudonymisation au sens du RGPD : faites-en valider l'usage par votre DPO.

## Confidentialité

La pseudonymisation remplace les identifiants par des codes et exporte la table de correspondance dans un fichier à part, `CONFIDENTIEL_…`, à conserver sous accès restreint (avec un dossier de projet relié : dans son sous-dossier `CONFIDENTIEL/`, avec les autres fichiers nominatifs). Tant que cette table existe, les données restent des données personnelles au sens du RGPD.
- **Pseudonymisation renforcée** (onglet Pseudonymisation, étape « Renforcer »). Complément facultatif qui garde toujours la table de correspondance. Stratégies sur les quasi-identifiants, choisies une par une : âge en classes, dates en jours depuis une référence ou en mois-année, code postal réduit au département, modalités rares regroupées, valeurs extrêmes plafonnées, texte libre supprimé ; seuil de k-anonymat facultatif (suppression locale). Le journal ne garde pas les valeurs d'origine. Obligatoire seulement pour les fonctions LLM qui exploitent la base.
- **Détection des colonnes.** Elle repose sur l'intitulé normalisé (« Date de naissance », « Né(e) le », « Nom patient », « Tél. », « Code postal »…) et sur le contenu (NIR, téléphone, courriel, noms propres).
- **Masquage du texte libre.** Il ne tient compte ni de la casse ni des accents, et reconnaît le NIR et le téléphone écrits avec des espaces.
- **Contrôle avant export.** Avant d'exporter, l'application recherche les identifiants qui resteraient dans les colonnes conservées et les signale.
- **Remplacement des données du projet.** Avec « Remplacer aussi les données du projet », le journal des modifications, le rapport d'appariement et les paires de concordance sont aussi pseudonymisés.

## Modifier et reconstruire (dossier `sources/`)

```
cd sources
npm install          # bibliothèques aux versions figées (package.json)
python3 build.py     # produit dist/DatAR.html (autonome) et dist/index.html (version hébergée, bibliothèques via jsDelivr)
```

Pour corriger ou compléter une traduction : modifiez `i18n/es.json`, `it.json` ou `de.json` (texte français → traduction), puis lancez `node i18n/compile.js` avant `python3 build.py` ; `node i18n/compile.js --missing es` liste les textes non traduits (ils s'affichent alors en anglais).

| Module | Rôle |
|---|---|
| `00_util` | utilitaires, formats, dialogues accessibles |
| `10_stats` | moteur statistique (dont tests appariés, mesures répétées, modèle mixte) |
| `12_models` | survie, comparaisons multiples, ROC, régressions, propension, nombre de sujets, imputation multiple, modèles longitudinaux avancés |
| `20_data` | modèle de projet, lecture (encodage, séparateur) et export |
| `22_formats` | lecture SPSS, Stata et REDCap |
| `30_explorer` | explorateur, recodage, calculs de dates, restructuration large ↔ long |
| `40_fusion` | contrôle de fusion |
| `42_modele` | fusion vers une base unique à partir d'un modèle vide (schéma, associations, agrégation, versions) |
| `50_dico` | dictionnaire, variables non collectées |
| `55_pseudo` | pseudonymisation |
| `60_analyses` | analyses (dont données longitudinales) |
| `65_tables_ui` | interface des tableaux, export Word |
| `70_figures` | figures (dont trajectoires) |
| `80_results` | résultats exploratoires et définitifs (figés) |
| `85_code` | génération du code R et Python |
| `90_entry` | saisie assistée |
| `91_ocr` | OCR : file d'attente, conversion des documents, lecture médicale et rapide, validation vers le projet |
| `95_project` | accueil, assistants, exports |
| `23_methods_idx` | index bilingue de l'analyseur de méthodes |
| `34_calc`, `35_calcview` | variables calculées et scores |
| `56_anon` | pseudonymisation renforcée (quasi-identifiants, k-anonymat) |
| `57_api` | masquage réversible, fiche de structure, assistant LLM |
| `63_qc` | contrôle qualité des modèles et des tests |
| `68_methodes` | analyseur de méthodes |
| `97a_facade` | façade `window.DatAR` (intégration future) |
| `98_settings` | paramètres, client LLM, avertissement |
| `99_main` | navigation |
| `99a_aide` | Aide intégrée (sommaire, recherche) |
| `01_i18n` | traductions espagnole, italienne et allemande, produites par `i18n/compile.js` à partir de `i18n/es.json`, `it.json`, `de.json` (ne pas modifier à la main) |
| `13_crisk`, `63_competing` | risques concurrents (Aalen-Johansen, Gray, Fine-Gray) |
| `14_ml`, `15_cluster`, `16_missing`, `17_endpoints`, `18_predtools`, `62_advanced`, `66_advanced_ui` | analyses avancées : prédiction, classification, données manquantes, critères hiérarchiques, outils des modèles prédictifs |
| `61_diagnostics`, `64_sensibilite`, `64b_loco` | diagnostics des modèles, analyses de sensibilité, retrait de chaque grappe |
| `67_subpops`, `67_guide_ui`, `24_guide_kb` | sous-populations nommées, guide du choix des tests et fiches des tests |
| `71_sankey` | diagramme alluvial |
| `82_rapport`, `83_tabimage`, `84_checklist` | rapport, tableaux en image, listes de contrôle |
| `86_code_adv` | code R et Python des analyses avancées |
| `87_plan` | plan d'analyse statistique |
| `88_imputations` | jeux imputés réutilisables |
| `26_versions`, `27_dossier`, `94_projets`, `96_fiche` | versions des données, dossier de projet, Mes projets, fiche du projet |
| `58_insee` | statut vital (INSEE) |
| `97_worker` | calculs longs en arrière-plan |

Bibliothèques : SheetJS 0.18.5, Plotly 2.35.2, docx 8.5.0, jStat 1.9.6, JSZip 3.10.2, umap-js 1.4.0, Tesseract.js 5.1.1 (chargé à la demande, empreinte SRI vérifiée, modèles `@tesseract.js-data/fra@1.0.0` et `@tesseract.js-data/eng@1.0.0`), PDF.js 3.11.174, UTIF.js 4.1.0 et pako 1.0.11 (conversion des PDF et des TIFF). Moteur de lecture médicale : OCR-Medical (`sources/ocr_medical/`, modules repris sans modification ; voir `INTEGRATION.md` et `AMELIORATION.md` dans ce dossier).

**Tests** (dossier `sources/tests/`, voir `sources/tests/LISEZMOI.md`) :
- validation du moteur contre scipy, statsmodels et R ;
- tests de non-régression dans Chromium (et Firefox avec `BROWSER=firefox`) : audit, fonctions du 29/11/2026, corrections et méthodes de décembre 2026 (lots 1 à 4), analyses avancées, outils prédictifs, standardisation, progression, fiche projet, Tableau 1 et hors ligne, rapport, variables calculées, score de propension et contrôle qualité, paramètres et LLM simulé, Aide, accessibilité, CSP, figures ;
- `python3 tests/run_ci.py interface` (ou `moteur-python`, `moteur-r`, `interface-r`) lance une série complète et renvoie un code d'erreur en cas d'échec, comme l'intégration continue ;
- tests de bout en bout (application, R et Python) ;
- montée en charge.

## Fondations pour une version serveur

Le moteur de calcul (`sources/js/10_stats.js` à `34_calc.js`) n'utilise pas la page : `sources/serveur/moteur.js` le charge dans Node.js, et `sources/serveur/exemple_serveur.js` montre un service local à liste fermée de routes. Dans le navigateur, `window.DatAR` offre une façade stable (version, moteurs, structure du projet sans valeurs, import d'une table avec confirmation). La démarche vers un entrepôt de données de santé est décrite dans `docs/INTEGRATION_EDS.md` du dossier de publication.
