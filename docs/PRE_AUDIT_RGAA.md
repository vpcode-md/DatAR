# Pré-audit d'accessibilité (RGAA 4.1) — DatAR 2026.12.11

*12/12/2026. Pré-audit interne, automatique et manuel, fait avec Playwright (Chromium) et axe-core. Il prépare un audit de conformité RGAA par un auditeur qualifié, qu'il ne remplace pas : seul cet audit permet de publier une déclaration d'accessibilité avec un taux de conformité.*

## Résumé

Les critères vérifiés sont respectés après les corrections du 12/12/2026. Restent à vérifier par un auditeur : les lecteurs d'écran réels, l'ensemble des 25 vues à 320 px, la navigation au clavier dans les grilles de données et les figures, l'espacement du texte et les documents exportés.

## Critères vérifiés

| Thème RGAA | Critère | Vérification | Résultat |
|---|---|---|---|
| 1. Images | 1.1, 1.2 | Chaque figure Plotly a un rôle `img` et une alternative (titre, type de graphique, nombre de séries) ; les valeurs sont dans le tableau ou l'export associés. | conforme (corrigé le 12/12) |
| 3. Couleurs | 3.2, 3.3 | Contrastes contrôlés par axe-core sur les vues principales, en thème clair (CI, à chaque modification). | conforme |
| 7. Scripts | 7.1, 7.3 | Boîtes de dialogue : rôle `dialog`, `aria-modal`, focus piégé dans la boîte, fermeture par Échap avec retour du focus. | conforme |
| 7. Scripts | 7.5 | Messages éphémères annoncés (`aria-live="polite"`) ; progression en `role="status"`. | conforme |
| 8. Éléments obligatoires | 8.3, 8.4, 8.7 | Langue de la page (`lang`) mise à jour quand la langue de l'interface change. | conforme |
| 8. Éléments obligatoires | 8.6 | Titre de page propre à chaque vue (« Tableaux — projet — DatAR »). | conforme (corrigé le 12/12) |
| 9. Structuration | 9.1 | Un titre de niveau 1 par vue (nom de la vue, pour les lecteurs d'écran). | conforme (corrigé le 11/12) |
| 10. Présentation | 10.7 | Focus visible sur chaque élément atteint au clavier. | conforme |
| 10. Présentation | 10.11 | À 320 px de large et à 640 px (zoom 200 % d'un écran de 1 280 px) : aucun défilement horizontal ni contenu coupé dans les vues Projet, Tableaux, Explorateur et Paramètres. Les tableaux de données gardent un défilement horizontal, comme l'autorise le critère. | conforme sur ces 4 vues (corrigé le 12/12) |
| 11. Formulaires | 11.1, 11.2 | Étiquettes des champs contrôlées par axe-core. | conforme |
| 12. Navigation | 12.6 | Zones `header`, `nav`, `main`. | conforme |
| 12. Navigation | 12.7 | Lien « Aller au contenu », premier élément atteint au clavier. | conforme (corrigé le 11/12) |
| 12. Navigation | 12.8, 12.9 | Ordre de tabulation cohérent ; aucun piège au clavier hors des boîtes de dialogue. | conforme |
| 13. Consultation | 13.1 | Aucune limite de temps. | conforme |

Les contrôles des critères 1.1, 8.6 et 10.11 sont rejoués à chaque modification par `tests/regression/regr_audit.py` ; ceux d'axe-core par `tests/regression/a11y.py`.

## À vérifier par l'auditeur

1. Restitution par des lecteurs d'écran réels (NVDA et JAWS sous Windows, VoiceOver sous macOS), en particulier des tableaux de résultats et des formulaires d'analyse.
2. Les 21 autres vues à 320 px et à 200 %.
3. La navigation au clavier dans la grille de l'Explorateur et dans les figures interactives.
4. L'espacement du texte (critère 10.12).
5. L'accessibilité des documents exportés (Word, PDF) : titres, tableaux, alternatives des figures (critère 13.3).
6. Le thème sombre (contrastes).

## Pour la déclaration d'accessibilité

Un acheteur public demandera une déclaration d'accessibilité fondée sur un audit complet (106 critères du RGAA 4.1, sur un échantillon de vues représentatif), avec un schéma pluriannuel et un plan d'action. Ce pré-audit en fournit la base technique.
