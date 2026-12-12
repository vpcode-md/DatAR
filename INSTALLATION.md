# DatAR — installation et premier lancement

**DatAR — Données, Analyse et Recherche** (*Data, Analysis & Research*) est une application d'analyse de données cliniques contenue dans **un seul fichier** : `DatAR.html`.

> **Règle de fonctionnement : DatAR est indépendant d'Internet.**
> Il n'y a rien à installer, aucun droit administrateur n'est nécessaire, et l'application fonctionne entièrement **sans connexion**, OCR compris. Les données ne quittent jamais l'ordinateur : tout est calculé dans le navigateur.
> Exceptions, toutes facultatives et soumises à votre accord : un LLM que vous configurez vous-même dans les Paramètres (clé vérifiée ; sinon aucune fonction LLM n'apparaît), et le téléchargement des moteurs R et Python de « Exécuter et comparer » depuis leurs sites officiels. Pour exécuter les scripts sans Internet, utilisez le **pack moteurs** (`DatAR-moteurs.zip`) publié avec chaque version : DatAR vérifie l'empreinte de chacun de ses fichiers avant de s'en servir.
>
> **Taille des données.** Testé jusqu'à 500 000 lignes × 25 colonnes en CSV (chargement en 30 s environ, 1,3 Go de mémoire du navigateur). Prévoyez 8 Go de mémoire vive au-delà de 100 000 lignes, et le format CSV pour les très gros fichiers. Résolution d'écran conseillée : 1 280 pixels de large au moins.

---

## 1. Ce qu'il faut

| | |
|---|---|
| **Système** | **Windows** 10 ou 11, **macOS** 12 ou plus récent, ou **Linux** (toute distribution avec un navigateur récent). |
| **Navigateur** | **Google Chrome**, **Microsoft Edge** ou **Mozilla Firefox**, à jour. Brave et Chromium fonctionnent comme Chrome. Safari fonctionne et fait partie des tests automatiques, mais n'est pas pris en charge officiellement : il ne peut pas écrire dans un dossier de projet. |
| **Ordinateur** | Un poste de bureau courant. Pour les gros fichiers (50 000 lignes et plus), fermez les onglets lourds inutiles. |
| **Internet** | **Inutile.** |
| **Fichier** | `DatAR.html`, environ 22 Mo (version 2026.12.11). Un fichier tronqué lors d'une copie ne fonctionne pas. |

---

## 2. Installer (2 minutes)

1. **Copiez le dossier** de l'application à l'endroit de votre choix, de préférence sur un espace autorisé pour des données de santé (votre poste ou un lecteur réseau du service). Seul `DatAR.html` est indispensable ; le dossier `exemples/` sert à se former.
2. **Ouvrez `DatAR.html`** dans Chrome, Edge ou Firefox (voir ci-dessous selon votre système).
3. **Ajoutez-le aux favoris** (`Ctrl + D`, ou `Cmd + D` sur Mac) pour le retrouver.

### Windows

- Clic droit sur `DatAR.html` → **Ouvrir avec** → **Google Chrome** (ou **Firefox**).
- Pour que le double-clic l'ouvre toujours dans ce navigateur : clic droit → **Ouvrir avec** → **Choisir une autre application** → Chrome ou Firefox → cochez **Toujours utiliser cette application**.
- Autre possibilité : dans le navigateur, `Ctrl + O`, puis choisissez le fichier.

### macOS

- Clic droit (ou `Ctrl` + clic) sur `DatAR.html` → **Ouvrir avec** → **Google Chrome** (ou **Firefox**).
- Pour changer l'application par défaut : sélectionnez le fichier → `Cmd + I` → **Ouvrir avec** → Chrome ou Firefox → **Tout modifier…**.
- Autre possibilité : dans le navigateur, `Cmd + O`, puis choisissez le fichier.

### Linux

- Depuis le gestionnaire de fichiers : clic droit → **Ouvrir avec** → Chrome, Chromium ou Firefox.
- Ou en terminal : `firefox DatAR.html` ou `google-chrome DatAR.html`.
- Firefox installé en **Snap** (Ubuntu) ne peut lire que les fichiers de votre dossier personnel : placez `DatAR.html` dans `~/` ou un de ses sous-dossiers.

---

## 3. Premier lancement et vérification (2 minutes)

1. Un bandeau présente l'**avertissement et les conditions d'utilisation**. Lisez-les (« Lire l'avertissement complet »), puis cliquez sur **J'ai lu et j'accepte**. Le bandeau ne revient plus sur ce navigateur.
2. Sur l'écran d'accueil, cliquez sur **Jeu de démonstration (synthétique)**. Ce jeu est fictif.
3. Le message « Jeu synthétique chargé (aucune donnée réelle) » s'affiche, et le menu de gauche devient actif.
4. Ouvrez **Tableaux** : un Tableau 1 s'affiche.
5. Ouvrez **Figures** → **Trajectoires (mesures répétées)** : un graphique s'affiche.

Si ces étapes fonctionnent, l'installation est terminée.

**Facultatif, l'OCR :** dans **Saisie assistée**, onglet **Image (OCR)**, collez une capture d'écran d'un compte rendu. La reconnaissance se fait hors ligne, en quelques secondes.

---

## 4. Paramètres

Menu de gauche, groupe **Application** → **Paramètres** :

- **Apparence et langue** : thème clair ou sombre (les figures gardent un fond blanc, prêt pour une publication) ; langue : **français, anglais, espagnol, italien ou allemand** (interface, Aide, tableaux, figures, textes Méthodes et Résultats ; les traductions espagnole, italienne et allemande sont à relire, la version française fait foi) ;
- **Analyses statistiques** : comparaison des moyennes (Welch toujours, par défaut, ou automatique selon le test de Levene), seuil α, décimales, DMS dans les tableaux descriptifs ;
- **Figures et exports** : palette, police des exports, séparateur des CSV ;
- **Confidentialité** : mémoriser les fiches des projets dans ce navigateur (aucune donnée de patient) ;
- **Accès à un LLM (facultatif)** : voir ci-dessous ;
- **À propos** : version, licence, avertissement.

Une étiquette indique où chaque réglage est gardé : **« Ce navigateur »** (apparence, langue, LLM : pour tous vos projets) ou **« Avec le projet »** (réglages d'analyse et d'export : dans le Classeur complet, repris à sa réouverture).

Le mode d'emploi complet est dans **Application › Aide** (sommaire et recherche).

### LLM par clé API (facultatif)

1. Choisissez le service : **Claude (Anthropic)**, ou **Compatible OpenAI** (OpenAI, Mistral, ou un serveur local comme Ollama ou LM Studio, adresse du type `http://localhost:11434/v1`).
2. Collez la clé (un serveur local n'en demande souvent pas), puis cliquez sur **Vérifier la clé**.
3. Une fois la clé vérifiée, les fonctions LLM apparaissent : légendes proposées, explication des termes inconnus de l'analyseur de méthodes, assistant d'analyse (qui exige d'abord la pseudonymisation renforcée).
4. La clé est oubliée à la fermeture de l'onglet, sauf si vous cochez **Mémoriser la clé**. Elle n'est jamais écrite dans le projet ni dans les exports.
5. **Désactiver le LLM** retire immédiatement toutes ces fonctions.

Avant d'utiliser un LLM avec des données de patients, vérifiez avec votre établissement (DPO, sécurité informatique) que le service est autorisé.

---

## 5. Utilisation au quotidien

- **Commencer** : onglet **Projet** — *Analyser un jeu de données*, *Fusionner plusieurs bases*, *Créer ou compléter une base*. La fiche projet n'exige que le **titre**, l'**acronyme**, le **nom du porteur** et l'**objectif**.
- **Formats acceptés** : XLSX, XLS, CSV, TSV, SPSS (`.sav`, `.zsav`), Stata (`.dta`, versions 7 à 18) et export REDCap. L'encodage et le séparateur des CSV sont détectés automatiquement.
- **Mes projets** : le premier onglet liste vos projets enregistrés et, pour le projet ouvert, tout ce qui a été fait (données et versions, fusions, explorations, analyses, exports).
- **Enregistrer son travail, avec Chrome ou Edge (recommandé)** : dans **Mes projets**, « Relier à un dossier » (par exemple `Recherche/LACTA`, sur un espace autorisé). L'application y range tout et l'enregistre automatiquement. Au lancement suivant, **Mes projets › Ouvrir** relit le dossier : Chrome demande une fois d'autoriser l'accès (choisissez « Autoriser à chaque visite » pour ne plus être sollicité).
- **Enregistrer son travail, avec Firefox** : **Exports → Classeur complet**, puis placez le fichier dans le dossier du projet. Pour reprendre : **Mes projets › Ouvrir un dossier de projet** (ou « Ouvrir un classeur de projet »).
- Le Classeur complet contient données, versions archivées, dictionnaire, journal, décisions et résultats : c'est aussi la sauvegarde à garder en lieu sûr.
- **Tout exporter (un seul fichier)** : une archive ZIP avec le Classeur complet, les scripts R et Python, les textes Méthodes et Résultats, le plan d'analyse, le dictionnaire et le journal (sans la table de correspondance). Pratique pour archiver un projet ou le transmettre pseudonymisé.
- **Nouvelle extraction des mêmes données** : **Mes projets › Importer une nouvelle version des données**. L'ancienne version est gardée, on peut y revenir et comparer.
- L'application **prévient** avant de fermer l'onglet ou de remplacer un projet si du travail n'a pas été exporté.

---

## 6. Données de patients : règles de prudence

- Les données traitées restent sous **votre responsabilité** et celle de votre établissement (voir l'avertissement).
- Travaillez sur un **poste et un espace de stockage autorisés** pour des données de santé.
- Avant tout partage, utilisez l'onglet **Pseudonymisation**. Il produit :
  - le jeu pseudonymisé, partageable selon votre protocole ;
  - la table de correspondance `CONFIDENTIEL_…`, à conserver **à part, sous accès restreint**. Tant qu'elle existe, les données restent des données personnelles au sens du RGPD.
- Avec un dossier de projet, tous les fichiers nominatifs (table de correspondance, clé de masquage, fichiers envoyés à l'INSEE et reçus, exports nominatifs du statut vital) sont rassemblés dans son sous-dossier **`CONFIDENTIEL/`**. Placez le dossier du projet sur un espace autorisé, réservez l'accès de `CONFIDENTIEL/` au porteur du projet, et ne le joignez jamais aux données partagées.
- **Statut vital (INSEE)** : l'envoi à deces.matchid.io est fait par vous. Vérifiez qu'il est prévu par le cadre réglementaire de l'étude (information des patients, MR-004 ou autorisation) et validé par votre DPO.
- L'étape facultative **Renforcer** réduit le risque de ré-identification (âges en classes, dates relatives, modalités rares regroupées, k-anonymat…), en gardant la table de correspondance.
- Ne transmettez pas le **Classeur complet** d'un projet non pseudonymisé : il contient les données d'origine et le journal des modifications.

---

## 7. Dépannage

| Problème | Solution |
|---|---|
| La page s'ouvre dans Safari ou un autre navigateur | Ouvrez-la explicitement avec Chrome ou Firefox (§ 2). |
| Page blanche ou menu inactif | Vérifiez que le fichier s'appelle `DatAR.html` et qu'il fait environ 21 Mo. Rechargez avec `Ctrl + Maj + R` (`Cmd + Maj + R` sur Mac). |
| Firefox (Snap, Linux) : « fichier introuvable » | Placez `DatAR.html` dans votre dossier personnel (§ 2, Linux). |
| Les réglages ou l'avertissement reviennent à chaque ouverture | Le navigateur efface ses données à la fermeture (navigation privée, ou réglage de l'établissement). Sans conséquence sur les projets : ils sont dans le Classeur complet. |
| « ce fichier n'est pas un texte CSV » | Le fichier est en réalité un classeur Excel. Ouvrez-le dans Excel et réenregistrez-le en `.xlsx` ou en « CSV UTF-8 ». |
| Accents illisibles dans un CSV | Rare : réenregistrez depuis Excel en « CSV UTF-8 ». |
| L'OCR ne démarre pas | Il faut un navigateur récent (WebAssembly SIMD : Chrome, Edge, Firefox). Le texte collé et les tableaux collés fonctionnent partout. |
| « Dossier : accès à rétablir » | Le navigateur a oublié l'autorisation (nouveau lancement) : **Mes projets › Rétablir l'accès au dossier**, ou **Ouvrir**. Si le dossier a été déplacé, utilisez « Ouvrir un dossier de projet ». |
| « Vérification impossible » pour le LLM | Vérifiez la clé, l'adresse (`https://`, ou `http://localhost` pour un serveur local) et que le réseau de l'établissement autorise ce service. L'application reste utilisable sans LLM. |
| Lenteur sur un gros fichier | Attendu au-delà de quelques dizaines de milliers de lignes ; une barre de progression s'affiche. Fermez les onglets lourds. |
| Message « Erreur : … » en bas à droite | Les données ne sont pas modifiées. Exportez le Classeur complet, rechargez la page, puis le classeur. Signalez le message s'il se reproduit. |

---

## 8. Pour le service informatique

- **Aucune installation**, aucun service, aucune base de données, aucun envoi réseau par défaut.
- **Politique de sécurité du contenu (CSP)** du fichier local : scripts, modules (workers) et images uniquement intégrés ou `blob:`/`data:`. Les connexions (`connect-src`) sont limitées à `https:` et `http://localhost` / `127.0.0.1`, et l'application n'en ouvre **aucune** tant que l'utilisateur n'a pas configuré et vérifié un LLM. L'OCR est intégré : Tesseract.js 5.1.1 avec les modèles français et anglais, et le moteur de lecture médicale OCR-Medical.
- **Dossier de projet** (Chrome, Edge) : l'application écrit dans le dossier que l'utilisateur choisit, par l'API File System Access du navigateur, après son autorisation. Le navigateur ne garde que le lien vers ce dossier (IndexedDB) et les réglages (localStorage) : aucune donnée de patient. Le dossier, lui, contient les données du projet : il doit être sur un espace autorisé pour des données de santé.
- **Sauvegarde dans le navigateur** (facultative, désactivée par défaut) : si l'utilisateur l'active, une copie complète du projet est gardée dans IndexedDB, **chiffrée** (AES-GCM 256 bits, clé dérivée du mot de passe par PBKDF2-SHA-256, 310 000 itérations, sel aléatoire). Le mot de passe n'est enregistré nulle part et la clé ne reste en mémoire que pendant la séance. La clé API d'un LLM n'est gardée que pour l'onglet (sessionStorage), jamais dans le stockage permanent. Détails : [docs/FICHE_SECURITE.md](docs/FICHE_SECURITE.md).
- Pour interdire tout usage d'un LLM, bloquez au pare-feu les services concernés : l'application continue de fonctionner normalement.
- **Mise à jour** : remplacez `DatAR.html` par la nouvelle version. Les Classeurs complets exportés restent lisibles (y compris ceux de l'ancienne version « DataLab »).
- **Diffusion sur l'intranet** (facultatif) : `sources/build.py` produit aussi `dist/index.html`, qui charge les bibliothèques depuis jsDelivr, à héberger sur un serveur web interne.

### Reconstruire l'application à partir des sources

Prérequis : Node.js 18 ou plus (avec npm) et Python 3.8 ou plus, sous Windows, macOS ou Linux.

```
cd sources
npm install          # bibliothèques aux versions figées (package.json)
python3 build.py     # produit dist/DatAR.html (autonome) et dist/index.html (version hébergée)
```

Sous Windows, remplacez `python3` par `py` ou `python`. Copiez ensuite `sources/dist/DatAR.html` à la racine du dossier.

### Relancer les tests

Voir `sources/tests/LISEZMOI.md`. Les tests d'interface tournent dans Chromium (par défaut) ou Firefox (`BROWSER=firefox`, après `python3 -m playwright install firefox`).

---

*Méthodes statistiques et fonctions : `LISEZMOI.md` et l'Aide intégrée (Application › Aide).*
