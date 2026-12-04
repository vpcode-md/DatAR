# Gouvernance — Governance

## Rôles

- **Porteur du projet** : Dr Vincent Pey. Il fixe les orientations (périmètre clinique, priorités), arbitre les désaccords et désigne les mainteneurs.
- **Mainteneurs** : relisent et fusionnent les contributions, publient les versions, gèrent les signalements de sécurité. Liste dans [MAINTAINERS.md](MAINTAINERS.md).
- **Relecteurs méthodologiques** : statisticiens ou méthodologistes qui valident les modifications du moteur statistique (nouvelle méthode, changement de calcul, texte Méthodes généré).
- **Contributeurs** : toute personne qui propose une demande, une documentation, un test ou du code.

## Décisions

1. Les décisions courantes se prennent dans les demandes et les demandes de fusion, par consensus.
2. Une modification du moteur statistique demande l'accord d'un relecteur méthodologique et une validation contre une référence (R, scipy, statsmodels ou exemple publié).
3. Une modification de la confidentialité (pseudonymisation, masquage, CSP, client LLM) demande l'accord de deux mainteneurs.
4. En l'absence de consensus, le porteur du projet tranche, en expliquant sa décision.

## Principes non négociables

- Fonctionnement sans Internet et sans installation.
- Aucune donnée de patient dans le dépôt.
- But non lucratif, usage éthique (voir [DISCLAIMER.md](DISCLAIMER.md)).
- Licence EUPL 1.2 pour le code du projet.

## Devenir mainteneur

Après plusieurs contributions de qualité, un contributeur peut être proposé par un mainteneur ; le porteur du projet valide. Un mainteneur inactif depuis 12 mois passe au statut d'ancien mainteneur.

---

**English.** Project lead: Dr Vincent Pey (sets direction, settles disputes, appoints maintainers). Maintainers review, merge and release; methodological reviewers approve statistical-engine changes, which must be validated against a reference; privacy-related changes need two maintainers. Non-negotiables: offline and installation-free, no patient data in the repo, non-profit ethical use, EUPL-1.2.
