# Vers une version serveur branchée sur un entrepôt de données de santé (EDS)

*Document de conception. Il décrit ce qui existe déjà dans DatAR pour préparer cette évolution, et ce qu'il faudrait ajouter. Rien de ce qui suit n'est activé dans l'application actuelle, qui reste un fichier autonome hors ligne.*

## 1. Objectif

Permettre, à terme, d'exploiter directement les données d'un entrepôt de données de santé hospitalier (EDS) avec les mêmes méthodes que DatAR, sans extraction de fichiers sur les postes : les calculs tournent à côté des données, dans l'environnement sécurisé de l'entrepôt, et seuls des résultats agrégés en sortent.

Deux usages sont envisagés :

1. **DatAR « connecté »** : l'interface actuelle, hébergée sur l'intranet ou dans l'espace de travail sécurisé de l'EDS, reçoit une cohorte déjà extraite et pseudonymisée par l'entrepôt.
2. **Moteur DatAR côté serveur** : un service appelé par le portail de l'EDS (ou par un script R ou Python d'un data scientist) exécute les analyses de DatAR et renvoie des tableaux agrégés.

## 2. Ce qui existe déjà (fondations dans le code)

| Fondation | Où | Ce qu'elle permet |
|---|---|---|
| **Moteur sans DOM** | `sources/js/10_stats.js` à `34_calc.js` (S, M, ML, CL, MS, EP, PT, MK, SC, FMT, CALC, index des méthodes) | Les calculs n'utilisent ni la page ni le navigateur ; chaque module s'exporte en CommonJS (`module.exports`). |
| **Chargeur Node.js** | `sources/serveur/moteur.js` | Charge les modules de l'application tels quels dans Node 18+ : un calcul serveur donne exactement le résultat de `DatAR.html`. |
| **Exemple de service** | `sources/serveur/exemple_serveur.js` | Service HTTP local (127.0.0.1), sans dépendance, à liste fermée de routes (`/sante`, `/inventaire`, `/comparer`, `/methodes`, `/score`), refus des petits effectifs, journal sans données. **Exemple pédagogique, pas un produit.** |
| **Test des fondations** | `sources/tests/moteur/gen_serveur.js` | Vérifie que le moteur se charge hors navigateur et que le service répond comme l'application ; lancé par l'intégration continue. |
| **Façade navigateur** | `window.DatAR` (`sources/js/97a_facade.js`) | API stable et versionnée (`api: 1`) : version, moteurs, `structure()` (sans valeurs individuelles), `etat()`, `importer(nom, lignes, {cle})` avec confirmation de l'utilisateur et inscription au journal. Point d'entrée pour une page de portail qui embarquerait la version hébergée (même origine). |
| **Version hébergée** | `sources/dist/index.html` (produit par `build.py`) | Même application, bibliothèques chargées depuis un serveur avec empreintes SRI : déployable sur un serveur web interne. |
| **Pseudonymisation et renforcement** | `55_pseudo.js`, `56_anon.js` | Pseudonymisation avec table de correspondance ; quasi-identifiants (classes d'âge, dates relatives, département, modalités rares, extrêmes, texte libre) et k-anonymat. Réutilisables côté serveur pour un contrôle de sortie. |
| **Masquage réversible et fiche de structure** | `19_mask.js`, `57_api.js` | Envoi de structure seule (niveau 1) ou de données masquées par une clé locale (niveau 2), restitution exacte. |
| **Traçabilité** | journal `P.log`, versions et gels des résultats, empreintes | Chaque modification et chaque envoi sont journalisés ; les résultats définitifs sont figés et datés. |
| **Reproductibilité** | `85_code.js`, `86_code_adv.js` | Chaque analyse produit un script R et Python qui la refait : utile pour exécuter les analyses dans l'environnement de l'EDS (souvent R ou Python, par exemple sur une plateforme Jupyter ou RStudio sécurisée). |
| **Contrôle qualité** | `63_qc.js` | Alertes systématiques (effectifs, multiplicité, conditions, EPV, VIF…) réutilisables dans un rapport de sortie. |

## 3. Architecture cible proposée

```
 Entrepôt de données de santé (environnement certifié HDS)
 ┌──────────────────────────────────────────────────────────────────────┐
 │ Sources (DPI, PMSI, biologie, réanimation…) → modèle commun OMOP    │
 │        │                                                             │
 │        ▼                                                             │
 │ Connecteur DatAR (lecture seule, compte de service)                  │
 │   - requête de cohorte validée (projet autorisé, périmètre, dates)   │
 │   - pseudonymisation à la source (identifiants → codes du projet)   │
 │   - renforcement (quasi-identifiants) selon le projet                │
 │        │                                                             │
 │        ▼                                                             │
 │ Service DatAR (Node.js, moteur = modules de l'application)           │
 │   - API REST authentifiée (OIDC/SAML de l'établissement)             │
 │   - habilitations par projet ; journal d'audit inaltérable           │
 │   - calculs ; contrôle de sortie (petits effectifs, k-anonymat)      │
 │        │                                                             │
 │        ▼                                                             │
 │ Interface DatAR hébergée (même code que DatAR.html)                  │
 │   - cohorte chargée par window.DatAR.importer()                      │
 │   - exports : résultats agrégés seulement, après contrôle de sortie │
 └──────────────────────────────────────────────────────────────────────┘
```

### Briques à développer

1. **Connecteurs de données**
   - OMOP CDM (tables `person`, `visit_occurrence`, `measurement`, `condition_occurrence`, `drug_exposure`, `procedure_occurrence`) : traduction d'une cohorte en tables DatAR (une table cible par patient ou séjour, tables de détail pour les mesures répétées, déjà gérées par DatAR) ;
   - FHIR (ressources `Patient`, `Encounter`, `Observation`, `Condition`, `MedicationAdministration`) via une API FHIR de l'établissement ;
   - SQL direct (PostgreSQL, Oracle) avec des requêtes paramétrées et un compte en lecture seule ;
   - correspondance des terminologies (LOINC pour la biologie, CIM-10, CCAM, ATC) vers le dictionnaire DatAR (libellés, unités, bornes plausibles).
2. **API du service** (à partir de `exemple_serveur.js`)
   - routes explicites par analyse (comparer, Tableau 1, régression, survie, score de propension…), jamais d'exécution de code arbitraire ;
   - schémas d'entrée validés (JSON Schema), limites de taille et de temps de calcul, calculs longs en file d'attente (workers) ;
   - réponses agrégées uniquement, avec le panneau de contrôle qualité.
3. **Sécurité**
   - authentification unique de l'établissement (OIDC ou SAML), habilitations par projet et par rôle (porteur, investigateur, statisticien) ;
   - TLS de bout en bout, secrets dans un coffre (jamais dans le code) ;
   - journal d'audit : qui, quand, quel projet, quelle analyse, quel volume — sans valeur individuelle ;
   - **contrôle de sortie** : masquage des effectifs inférieurs à un seuil (5 ou 10 selon la politique de l'EDS), k-anonymat des tableaux exportés, interdiction d'exporter des lignes individuelles sans validation ;
   - tests de sécurité (analyse statique, dépendances, test d'intrusion) avant toute mise en production.
4. **Cadre réglementaire (France)**
   - hébergement certifié **HDS** pour des données de santé ;
   - traitement inscrit au registre de l'établissement, analyse d'impact (AIPD) avec le DPO ;
   - recherche n'impliquant pas la personne humaine : méthodologie de référence (par exemple **MR-004** de la CNIL) ou autorisation, déclaration sur le portail de l'EDS ou du Health Data Hub, information des patients ;
   - comité scientifique et éthique de l'EDS pour chaque projet ;
   - statut de dispositif médical à réévaluer si l'outil servait un jour à une décision clinique individuelle (ce n'est pas l'usage prévu).
5. **Déploiement**
   - conteneur (Docker ou équivalent) construit par l'intégration continue, image signée ;
   - environnements séparés (test sur données synthétiques, production dans l'EDS) ;
   - supervision et sauvegarde du journal d'audit.

## 4. Principes à garder

- **Les données restent dans l'entrepôt** ; seuls des résultats agrégés et contrôlés en sortent.
- **Un seul moteur** : l'interface hors ligne et le service serveur utilisent les mêmes modules, couverts par les mêmes tests de validation contre R et Python.
- **Pseudonymisation à la source** et renforcement selon le projet, avant tout calcul.
- **Pas d'interdiction de méthode, des alertes** : le contrôle qualité accompagne chaque résultat.
- **Le LLM reste facultatif** : s'il est utilisé côté serveur, ce doit être un modèle hébergé dans l'environnement certifié, ne recevant que la structure (niveau 1) ou des données renforcées.

## 5. Étapes possibles

1. Héberger la version `index.html` sur l'intranet et charger des extractions pseudonymisées (aucun développement).
2. Écrire un connecteur OMOP vers les tables DatAR, en lecture seule, testé sur une base OMOP synthétique (par exemple les jeux Synthea convertis en OMOP).
3. Transformer `exemple_serveur.js` en service authentifié, avec contrôle de sortie et journal d'audit.
4. Brancher l'interface hébergée sur ce service (`window.DatAR.importer`), dans l'espace de travail sécurisé de l'EDS.
5. Faire valider l'ensemble par le DPO, la sécurité des systèmes d'information et le comité de l'EDS.

---

*English summary: DatAR already contains the foundations for a server version connected to a hospital health-data warehouse: a DOM-free engine loadable in Node (`serveur/moteur.js`), an example local service with a closed list of routes and small-cell suppression (`serveur/exemple_serveur.js`, tested by `tests/moteur/gen_serveur.js`), a stable browser facade (`window.DatAR`), a hosted build, pseudonymisation and reinforcement, audit-friendly logs, R/Python script generation and systematic quality control. Missing pieces: OMOP/FHIR/SQL connectors, an authenticated API with output control and audit log, HDS hosting and the regulatory framework (DPIA, CNIL reference methodology such as MR-004, warehouse ethics committee).*
