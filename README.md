# DatAR — Données, Analyse et Recherche

*Data, Analysis & Research* · Dr Vincent Pey · [EUPL-1.2](LICENSE) · logiciel libre à but non lucratif / non-profit free software

**Français** · [English](#english)

DatAR est une application d'analyse de données cliniques contenue dans **un seul fichier HTML**. Elle fonctionne **sans Internet** et **sans installation**, sous Windows, macOS et Linux, dans Chrome ou Firefox. Les données ne quittent jamais l'ordinateur.

Elle a été conçue pour être installée sur les postes des unités de soins, afin de faciliter l'exploitation des données médicales à des fins altruistes et éthiques : mieux comprendre les phénomènes cliniques pour améliorer les soins. Elle ne génère aucun revenu.

> **Avertissement.** Les données traitées avec DatAR restent sous la seule responsabilité de l'utilisateur et de son établissement. Le développeur ne peut en aucun cas être tenu responsable d'une fuite de données. DatAR n'est pas un dispositif médical. Lire [DISCLAIMER.md](DISCLAIMER.md) avant toute utilisation.

## Ce que fait DatAR

- **Organiser** : onglet « Mes projets », un dossier local par projet (Chrome, Edge) où tout est rangé et mis à jour automatiquement, versions successives des données comparables, explorations gardées.
- **Préparer** : import CSV, XLSX, SPSS, Stata, REDCap ; fusion de plusieurs fichiers en une base unique au format d'un modèle, avec contrôle de concordance ; dictionnaire ; standardisation des formats ; variables calculées et scores (SOFA, IGS II, EuroSCORE II…) ; saisie assistée avec lecture hors ligne des comptes rendus et résultats biologiques (OCR médical).
- **Protéger** : pseudonymisation avec table de correspondance, pseudonymisation renforcée facultative (quasi-identifiants, k-anonymat), masquage réversible ; fichiers nominatifs et clés rassemblés dans le sous-dossier `CONFIDENTIEL/` du projet.
- **Qualité des analyses** : diagnostics des modèles (observations influentes, résidus, calibration, hétéroscédasticité et erreurs types robustes), analyses de sensibilité en un clic avec tableau comparatif, listes de contrôle STROBE, CONSORT, STARD et TRIPOD préremplies d'après le projet.
- **Statut vital** : appariement au fichier des décès de l'INSEE (deces.matchid.io, soumission manuelle), validation tracée de chaque décès par le porteur du projet, intégration dans une nouvelle version des données.
- **Analyser** : Tableau 1, tests choisis automatiquement, survie, ROC, régressions, modèles mixtes et GEE, imputation multiple, score de propension (appariement, IPTW, ATT, ATC, overlap, stratification, AIPW), sélection de variables, modèles prédictifs, classification, win ratio… avec un **contrôle qualité** systématique (alertes, jamais d'interdiction).
- **Publier** : tableaux et figures au format revue, textes Méthodes et Résultats rédigés, rapport Word, scripts R et Python qui refont chaque analyse.
- **Comprendre** : analyseur de textes Méthodes (fiches hors ligne), fiches des tests, guide du choix des tests.
- **Planifier** : plan d'analyse statistique daté et versionné pour chaque projet, rapproché ensuite des analyses réalisées.
- **Langues** : interface, aide, tableaux, figures et textes Méthodes et Résultats en français, anglais, espagnol, italien et allemand. Les traductions espagnole, italienne et allemande sont à relire ; la version française fait foi.
- **LLM facultatif** : avec une clé API vérifiée (Claude ou service compatible OpenAI, y compris un serveur local), des fonctions d'aide apparaissent. Sans clé, aucune fonction LLM.
- **Connexions** : aucune sans action explicite. Les seules possibles sont le LLM configuré et le téléchargement des moteurs R et Python de « Exécuter et comparer » (remplaçable par le pack moteurs hors ligne publié avec chaque version).

## Démarrer

1. Téléchargez `DatAR.html` depuis la page **Releases** (ou construisez-le, ci-dessous).
2. Ouvrez-le dans Chrome, Edge ou Firefox. C'est tout : le fichier contient toutes ses bibliothèques et fonctionne hors ligne. Détails : [INSTALLATION.md](INSTALLATION.md).

## Construire depuis les sources

Prérequis : Node.js 18+ et Python 3.8+.

```
cd sources
npm ci
python3 build.py        # dist/DatAR.html (autonome, hors ligne) et dist/index.html (version hébergée)
```

## Tests

Le moteur statistique est validé contre R, scipy et statsmodels ; l'interface est testée dans Chromium, Firefox et WebKit, le moteur de Safari (Playwright) ; le code est contrôlé par ESLint et Prettier, les dépendances par npm audit. Voir [sources/tests/LISEZMOI.md](sources/tests/LISEZMOI.md). L'intégration continue (`.github/workflows/ci.yml`) les lance à chaque contribution.

## Développement

DatAR a été conçu et validé par le Dr Vincent Pey ; une grande partie du code a été écrite avec l'aide d'un assistant d'intelligence artificielle (Claude, Anthropic), puis relue et testée (chaîne de tests ci-dessus ; les traductions espagnole, italienne et allemande ont aussi été rédigées avec cette aide).

## Contribuer

Les contributions sont bienvenues : lisez [CONTRIBUTING.md](CONTRIBUTING.md) et le [code de conduite](CODE_OF_CONDUCT.md). Failles de sécurité : [SECURITY.md](SECURITY.md). Gouvernance : [GOVERNANCE.md](GOVERNANCE.md). **N'ajoutez jamais de données de patients réelles au dépôt.**

## Licence

DatAR est distribué sous la **Licence publique de l'Union européenne (EUPL) v. 1.2** ([LICENSE](LICENSE) ; version française officielle sur le site de la Commission européenne, Interoperable Europe). Les bibliothèques intégrées gardent leurs licences : [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). Citer DatAR : [CITATION.cff](CITATION.cff).

---

## English

DatAR is a clinical-data analysis application contained in **a single HTML file**. It works **without the Internet** and **without installation**, on Windows, macOS and Linux, in Chrome, Edge or Firefox. Data never leave the computer.

It was designed to be installed on care-unit computers, to make the analysis of medical data easier for altruistic and ethical purposes: a better understanding of clinical phenomena in order to improve care. It generates no income.

> **Disclaimer.** Data processed with DatAR remain under the sole responsibility of the user and of their institution. Under no circumstances can the developer be held liable for any data leak. DatAR is not a medical device. Read [DISCLAIMER.md](DISCLAIMER.md) before use.

**Features.** Project library with one local folder per project (Chrome, Edge) and successive, comparable data versions; vital status from the French national death register (INSEE, via deces.matchid.io, manual submission) with a fully logged validation by the project lead; data preparation (CSV, XLSX, SPSS, Stata, REDCap import; merging with agreement checks; dictionary; format standardisation; computed variables and ICU scores; assisted entry with offline OCR), protection (pseudonymisation with a correspondence table, optional reinforced pseudonymisation, reversible masking), analysis (Table 1, automatic test choice, survival, ROC, regressions, mixed models and GEE, multiple imputation, propensity scores — matching, IPTW, ATT, ATC, overlap, stratification, AIPW —, variable selection, predictive models, clustering, win ratio) with systematic **quality control** (warnings, never prohibitions), model diagnostics (influence, residuals, calibration, HC3 robust SEs), one-click sensitivity analyses and prefilled STROBE/CONSORT/STARD/TRIPOD checklists, journal-style tables and figures, generated Methods and Results text, Word report, and R and Python scripts reproducing every analysis. A Methods-text analyzer explains statistical terms offline. An LLM is optional: its functions appear only after an API key (Claude or any OpenAI-compatible service, including a local server) has been verified.

**Start.** Download `DatAR.html` from **Releases** and open it in Chrome or Firefox. **Build**: `cd sources && npm ci && python3 build.py`. **Contribute**: see [CONTRIBUTING.md](CONTRIBUTING.md). **Licence**: EUPL-1.2.

The interface, help, tables, figures and Methods/Results texts are available in French, English, Spanish, Italian and German (Settings). The Spanish, Italian and German translations should be reviewed by native speakers; the French version prevails. Much of the code was written with the help of an AI assistant (Claude, Anthropic), then reviewed and tested.
