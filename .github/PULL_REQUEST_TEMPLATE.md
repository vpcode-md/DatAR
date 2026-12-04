## Ce que change cette demande

<!-- Décrivez la modification et la demande (issue) liée : « Corrige #12 ». -->

## Type

- [ ] Correction
- [ ] Nouvelle fonction
- [ ] Méthode statistique (nouvelle ou modifiée)
- [ ] Confidentialité (pseudonymisation, masquage, LLM, CSP)
- [ ] Documentation ou tests seulement

## Vérifications

- [ ] Aucune donnée de patient réelle (code, tests, captures)
- [ ] Aucune connexion réseau nouvelle ; une fonction LLM n'apparaît que si `llmOn()`
- [ ] Textes de l'interface en français et en anglais (`T("…", "…")`), traductions espagnole, italienne et allemande ajoutées dans `sources/i18n/` (ou signalées comme à faire), `node sources/i18n/compile.js` lancé
- [ ] Tests ajoutés ou mis à jour ; `python3 sources/tests/run_ci.py interface` réussi en local
- [ ] Méthode statistique : référence (R, scipy, statsmodels ou exemple publié) citée et test dans `sources/tests/moteur/`
- [ ] Résumé de la modification pour les notes de version (ci-dessus)
- [ ] Commits signés (`git commit -s`)
- [ ] Une partie a été produite avec un outil d'IA : oui / non (si oui, laquelle, et elle a été relue)
