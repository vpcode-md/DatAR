# Fiche sécurité de DatAR — pour le RSSI et le DPO

*Version 2026.12.11. Document factuel destiné aux services informatiques et aux délégués à la protection des données qui évaluent DatAR avant son déploiement. Il ne remplace ni l'analyse d'impact (AIPD) de l'établissement ni ses règles internes.*

## En bref

| Question | Réponse |
|---|---|
| Nature du logiciel | Un fichier HTML unique (`DatAR.html`, 22 Mo) ouvert dans le navigateur. Aucun serveur, aucune installation, aucun droit administrateur. |
| Où sont traitées les données ? | Dans la mémoire du navigateur, sur le poste de l'utilisateur. |
| Connexions réseau | Aucune sans action explicite de l'utilisateur. Trois connexions facultatives existent, décrites plus bas. |
| Stockage sur le poste | Mémoire du navigateur ; facultativement un dossier de projet choisi par l'utilisateur et une sauvegarde chiffrée dans le navigateur. |
| Navigateurs testés | Chrome, Edge (Chromium) et Firefox récents, sous Windows, macOS et Linux. Safari : non déclaré compatible. |
| Intégrité du fichier | Empreinte SHA-256 et attestation de provenance GitHub publiées avec chaque version ; construction reproductible. |
| Liste des composants | SBOM au format CycloneDX publié avec chaque version (`DatAR.sbom.json`). |
| Signalement des failles | Politique publiée dans `SECURITY.md` (signalement privé, accusé de réception sous 7 jours). |

## Flux de données

1. **Import** : l'utilisateur choisit ses fichiers (CSV, XLSX, SPSS, Stata, REDCap). Ils sont lus par le navigateur, sans envoi.
2. **Traitement** : statistiques, figures, textes et scripts sont calculés dans la page.
3. **Conservation**, au choix de l'utilisateur :
   - **dossier de projet** (Chrome et Edge) : DatAR y écrit le classeur, les tables en CSV, les journaux et les exports. Le navigateur ne garde que le lien vers le dossier, pas les données. Les fichiers nominatifs (table de correspondance, clé de masquage) sont rangés à part, dans un sous-dossier `CONFIDENTIEL/`, jamais dans le classeur ;
   - **sauvegarde dans le navigateur** (désactivée par défaut, activée projet par projet) : copie complète chiffrée en AES-GCM 256 bits, avec une clé dérivée d'un mot de passe choisi par l'utilisateur (PBKDF2-SHA-256, 310 000 itérations, sel aléatoire). Le mot de passe n'est enregistré nulle part ;
   - **exports** : téléchargements ordinaires, à ranger sur les espaces autorisés de l'établissement.

## Connexions réseau possibles

| Connexion | Déclenchement | Ce qui part | Ce qui arrive |
|---|---|---|---|
| LLM (Claude, service compatible OpenAI ou serveur local) | L'utilisateur saisit sa propre clé, la fait vérifier, puis utilise une fonction LLM. | Une question et, pour l'assistant d'analyse, la fiche de structure des données (variables, types, effectifs agrégés, petits effectifs masqués, aucune ligne de patient). L'envoi est refusé tant que la pseudonymisation renforcée n'a pas été appliquée aux données actuelles, et chaque texte est nettoyé (identifiants, dates, téléphones, NIR). | Une réponse texte. |
| Moteur R (webR, webr.r-wasm.org et repo.r-wasm.org) | « Exécuter et comparer » un script R, après accord, sans pack moteurs. | Rien venant des données : seules les requêtes de téléchargement du moteur et des paquets. | Le moteur et les paquets R. |
| Moteur Python (Pyodide, cdn.jsdelivr.net ; openpyxl et plotly depuis PyPI) | Idem pour un script Python. | Idem. | Le moteur et les paquets Python. |

Le **pack moteurs** (`DatAR-moteurs.zip`), publié avec chaque version, supprime les deux dernières connexions : DatAR vérifie l'empreinte SHA-256 de chacun de ses fichiers contre la référence intégrée à sa propre version, puis exécute les scripts sans aucune connexion.

Chaque connexion d'un moteur et chaque envoi au LLM sont notés dans le journal du projet, sans leur contenu.

## Mesures techniques

- **Politique de sécurité du contenu (CSP)** dans le fichier : `default-src 'none'` ; scripts seulement depuis la page et depuis les deux sites des moteurs ; images et polices seulement depuis la page. Les connexions HTTPS sortantes sont permises par la CSP parce que l'adresse du LLM est choisie par l'utilisateur ; c'est le code de DatAR qui n'en ouvre aucune autre (vérifié par les tests : aucune requête pendant une session complète).
- **Isolement des moteurs R et Python** : ils s'exécutent dans un cadre (iframe) « sandbox » sans `allow-same-origin`. Ils n'ont accès ni au document de DatAR, ni à son stockage, ni aux autres données : ils ne reçoivent que le classeur du projet et le script. Leur propre CSP limite leurs connexions aux sites des moteurs (téléchargement) ou n'en autorise aucune (pack).
- **Données importées** : tout texte affiché est échappé ; un jeu de données piégé (code HTML dans les noms de colonnes, les valeurs, le nom du fichier) a été vérifié sans exécution sur les 25 vues. Les exports CSV neutralisent les formules (`=`, `+`, `@`).
- **Clé API du LLM** : jamais écrite sur le disque ; au plus gardée pour l'onglet en cours.
- **Bibliothèques** : versions figées, intégrées au fichier, sans chargement extérieur. SheetJS 0.20.3. PDF.js 3.11 est appelé avec `isEvalSupported: false`, qui neutralise la faille CVE-2024-4367 ; sa mise à jour vers la version 4 est prévue.
- **Construction et publication** : intégration continue à chaque modification (moteur comparé à R et à Python, tests d'interface sous 3 systèmes et 2 navigateurs, accessibilité, CSP, analyse statique). La publication refuse une étiquette qui ne correspond pas à la version inscrite dans l'application.

## Points d'attention pour le déploiement

1. **Postes partagés.** Dans Chrome, toutes les pages ouvertes depuis le disque (`file://`) partagent le même stockage. DatAR n'y garde rien de lisible sans mot de passe (sauvegardes chiffrées, clé API jamais écrite), mais la liste des projets et les préférences y figurent. Sur un poste partagé, préférez la **version hébergée** (`index.html`) sur un serveur interne, à une adresse dédiée, avec la CSP en en-tête HTTP.
2. **Mémoire.** Prévoir 8 Go de mémoire vive au-delà de 100 000 lignes. Testé jusqu'à 500 000 lignes × 25 colonnes en CSV.
3. **Dossiers de projet.** Les placer sur un espace autorisé pour des données de santé.
4. **LLM.** Son usage relève de la politique de l'établissement (contrat avec le fournisseur, localisation des serveurs). Il peut être évité entièrement : sans clé vérifiée, aucune fonction LLM n'apparaît.
5. **Vérification du fichier.** Avant le déploiement : `sha256sum -c DatAR.html.sha256`, ou `gh attestation verify DatAR.html -R vpcode-md/DatAR`.

## Ce que DatAR ne fait pas

DatAR n'a pas de comptes utilisateurs, ni de gestion des droits, ni de journal d'audit centralisé : ces fonctions relèvent du poste et des espaces de stockage de l'établissement. Il ne garantit pas l'anonymisation : ses outils produisent une pseudonymisation, dont l'adéquation reste à apprécier par le responsable de traitement.
