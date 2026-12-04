# Contribuer à DatAR — Contributing

*English summary at the end.*

Merci de votre intérêt. DatAR est un outil de recherche clinique : une erreur de calcul peut fausser une publication. Chaque contribution est donc **vérifiée par des tests automatiques** puis **relue par un mainteneur** avant d'être intégrée.

## Règles absolues

1. **Aucune donnée de patient réelle** dans le dépôt : ni dans le code, ni dans les tests, ni dans une demande (issue), ni dans une capture d'écran. Utilisez des données synthétiques (le jeu de démonstration, `sources/tests/regression/formats/`) ou générées avec une graine fixe.
2. **Aucune connexion réseau nouvelle.** L'application doit rester utilisable sans Internet. Une fonction qui appelle un LLM doit passer par le client existant (`js/98_settings.js`, objet `LLM`) et n'apparaître que si `llmOn()` est vrai. Aucun script, police ou image chargé depuis un serveur.
3. **Pas d'interdiction, des alertes.** Une analyse discutable n'est pas bloquée : elle déclenche une alerte du contrôle qualité (`js/63_qc.js`).
4. **Chaque statistique est validée** contre une référence (R, scipy, statsmodels, ou un exemple publié) dans `sources/tests/moteur/`.

## Démarche

1. **Ouvrez d'abord une demande (issue)** pour décrire le problème ou la fonction souhaitée, sauf pour une correction évidente (faute de frappe, lien).
2. **Créez une branche** depuis `main` dans votre fork : `correction/…` ou `fonction/…`.
3. **Développez** :
   - le code est dans `sources/js/` (un module par fichier, concaténés par ordre alphabétique) et `sources/app.css` ;
   - pas de framework, pas de dépendance d'exécution nouvelle sans discussion préalable (une bibliothèque doit être compatible avec l'EUPL, figée en version et intégrée au fichier) ;
   - textes de l'interface en français **et** en anglais avec `T("français", "English")` ; pour l'espagnol, l'italien et l'allemand, ajoutez la traduction du texte français dans `sources/i18n/es.json`, `it.json` et `de.json`, puis lancez `node sources/i18n/compile.js` (qui régénère `js/01_i18n.js` ; ne modifiez pas ce fichier à la main). `node sources/i18n/compile.js --missing es` liste les textes non traduits : ils s'affichent en anglais en attendant. Un relecteur de la langue concernée est bienvenu ;
   - accessibilité : étiquettes de formulaires, contrastes, navigation au clavier (vérifiée par `a11y.py`).
4. **Ajoutez ou mettez à jour les tests** :
   - moteur : `sources/tests/moteur/gen_*.js` (calcul de l'application) et `ref_*.py` / `ref_*.R` (référence) ;
   - interface : `sources/tests/regression/regr_*.py` (Playwright).
5. **Vérifiez localement** :
   ```
   cd sources && npm ci && node i18n/compile.js && python3 build.py
   python3 tests/run_ci.py interface
   ```
   (et les tests liés à votre modification ; `BROWSER=firefox` pour Firefox).
6. **Signez vos commits** (Developer Certificate of Origin, ci-dessous) : `git commit -s`.
7. **Ouvrez une demande de fusion (pull request)** vers `main` en remplissant le modèle. L'intégration continue doit être entièrement verte.
8. **Relecture** : au moins un mainteneur relit le code, vérifie la méthode statistique et les références, puis fusionne. Les modifications du moteur statistique, de la pseudonymisation, de la politique de sécurité du contenu ou du client LLM demandent la relecture d'un mainteneur désigné dans `.github/CODEOWNERS`.

## Certificat d'origine du développeur (DCO)

En signant un commit (`Signed-off-by: Prénom Nom <courriel>`, ajouté par `git commit -s`), vous certifiez, selon le *Developer Certificate of Origin 1.1* (https://developercertificate.org), que vous avez le droit de soumettre cette contribution sous la licence du projet (EUPL 1.2). En particulier :

- si vous êtes **salarié ou agent public** et que vous contribuez dans le cadre de vos fonctions, les droits patrimoniaux sur votre code appartiennent en principe à votre employeur (article L113-9 du Code de la propriété intellectuelle) : obtenez son accord avant de contribuer ;
- n'incluez pas de code copié d'un projet dont la licence est incompatible avec l'EUPL ;
- si une partie de votre contribution a été produite avec un outil d'intelligence artificielle, signalez-le dans la demande de fusion et vérifiez-la comme votre propre code.

Une vérification automatique refuse les commits non signés.

## Style

- JavaScript moderne, sans étape de compilation ; fonctions courtes ; noms explicites en français ou en anglais, cohérents avec le module.
- Aucune donnée personnelle dans les journaux (`P.log`) : décrire l'opération, jamais les valeurs d'origine sensibles.
- Les textes générés (Méthodes, Résultats) restent factuels : pas d'interprétation causale non justifiée.

## Publier une version (mainteneurs)

1. Mettre à jour `DATALAB_VERSION` (`js/82_rapport.js`, format AAAA.MM.JJ) et `CITATION.cff` (version et date), et rédiger les notes de version (texte de la page Releases : nouveautés, corrections, changements qui peuvent modifier des résultats).
2. Créer une étiquette `vX.Y.Z` sur `main`.
3. Le flux `release.yml` construit `DatAR.html`, calcule son empreinte SHA-256 et publie la version (Releases) avec ces deux fichiers.

---

## English summary

Never commit real patient data. Do not add network connections (LLM features must use the existing client and stay hidden unless `llmOn()`). Questionable analyses trigger quality-control warnings rather than being blocked. Every statistic must be validated against a reference in `sources/tests/moteur/`. Open an issue first, branch from `main`, write French and English UI strings with `T()` (and their es/it/de translations, see above), add tests, run them locally, **sign off your commits** (`git commit -s`, DCO 1.1 — if you contribute as an employee or civil servant, your employer probably owns the economic rights to your code and must agree), open a pull request using the template; CI must be green and a maintainer reviews it. Spanish, Italian and German strings live in `sources/i18n/*.json` (French text → translation); run `node sources/i18n/compile.js` after editing them.
