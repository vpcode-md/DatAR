# Sécurité — Security policy

## Signaler une faille

**Ne publiez pas de faille de sécurité dans une demande (issue) publique.** Utilisez le signalement privé de GitHub (onglet **Security** → **Report a vulnerability**) ou écrivez au contact ci-dessous. Décrivez le problème, la version concernée et, si possible, un moyen de le reproduire **avec des données fictives**.

Nous accusons réception sous 7 jours et visons une correction sous 30 jours pour une faille grave. Nous vous créditerons dans les notes de version si vous le souhaitez.

**Contact :** signalement privé de GitHub (onglet Security)

## Ce qui compte comme faille

- toute connexion réseau faite sans que l'utilisateur ait configuré et vérifié un LLM ;
- tout contournement de la politique de sécurité du contenu (CSP) du fichier local ;
- toute fuite de données vers un fichier, le journal ou un export où elles ne devraient pas figurer (par exemple un identifiant d'origine après pseudonymisation, une valeur d'origine dans le journal de la pseudonymisation renforcée, la clé de masquage ou la clé API dans le projet) ;
- toute exécution de code arbitraire à partir d'un fichier importé (CSV, XLSX, SPSS, Stata, REDCap, projet) ;
- toute écriture en dehors du dossier de projet choisi, ou toute copie d'un fichier CONFIDENTIEL_ dans ce dossier ;
- l'envoi au LLM, par l'assistant, de données qui n'ont pas reçu la pseudonymisation renforcée.

## Problème connu à corriger en priorité

La version de SheetJS publiée sur le registre npm (`xlsx` 0.18.5, intégrée à DatAR) a deux failles connues lors de la **lecture d'un fichier piégé** : pollution de prototype (GHSA-4r6h-8v6p-xvw6, corrigée en 0.19.3) et déni de service par expression régulière (GHSA-5pgg-2g8v-p4x9, corrigée en 0.20.2). Le risque est limité (fichiers choisis par l'utilisateur sur son poste, aucune connexion, aucun secret dans la page), mais la mise à jour est la première tâche après publication : SheetJS ne publie plus sur npm, il faut remplacer dans `sources/package.json` la ligne `"xlsx": "0.18.5"` par `"xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"`, puis `npm install`, `python3 build.py` et la suite de tests complète. N'ouvrez dans DatAR que des fichiers de provenance connue.

## Versions maintenues

Seule la dernière version publiée (page **Releases**) reçoit des correctifs.

## Vérifier un fichier téléchargé

Chaque version publie `DatAR.html` et son empreinte `DatAR.html.sha256`. Vérifiez-la avant de déployer :

- Linux : `sha256sum -c DatAR.html.sha256`
- macOS : `shasum -a 256 -c DatAR.html.sha256`
- Windows (PowerShell) : `Get-FileHash DatAR.html -Algorithm SHA256`, à comparer au contenu du fichier `.sha256`.

---

**English.** Do not report vulnerabilities in public issues: use GitHub private vulnerability reporting or the contact above, with fictitious data only. We acknowledge within 7 days and aim to fix serious issues within 30 days. Vulnerabilities include any network connection without a verified LLM, CSP bypass, data leaking into logs/exports/project files, code execution from imported files, and assistant requests without reinforced pseudonymisation. Only the latest release is maintained. Verify downloads with the published SHA-256.
