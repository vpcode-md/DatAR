# Sécurité — Security policy

## Signaler une faille

**Ne publiez pas de faille de sécurité dans une demande (issue) publique.** Utilisez le signalement privé de GitHub (onglet **Security** → **Report a vulnerability**) ou écrivez au contact ci-dessous. Décrivez le problème, la version concernée et, si possible, un moyen de le reproduire **avec des données fictives**.

Nous accusons réception sous 7 jours et visons une correction sous 30 jours pour une faille grave. Nous vous créditerons dans les notes de version si vous le souhaitez.

**Contact :** signalement privé de GitHub (onglet Security)

## Ce qui compte comme faille

- toute connexion réseau autre que : le LLM que l'utilisateur a configuré et vérifié, et le téléchargement des moteurs R et Python de « Exécuter et comparer » après son accord ;
- tout accès du cadre isolé des moteurs R et Python aux données, au document ou au stockage de DatAR au-delà du classeur et du script qui lui sont transmis ;
- toute sauvegarde du navigateur lisible sans son mot de passe ;
- tout contournement de la politique de sécurité du contenu (CSP) du fichier local ;
- toute fuite de données vers un fichier, le journal ou un export où elles ne devraient pas figurer (par exemple un identifiant d'origine après pseudonymisation, une valeur d'origine dans le journal de la pseudonymisation renforcée, la clé de masquage ou la clé API dans le projet) ;
- toute exécution de code arbitraire à partir d'un fichier importé (CSV, XLSX, SPSS, Stata, REDCap, projet) ;
- toute écriture en dehors du dossier de projet choisi, ou toute copie d'un fichier CONFIDENTIEL_ dans ce dossier ;
- l'envoi au LLM, par l'assistant, de données qui n'ont pas reçu la pseudonymisation renforcée.

## Dépendances

SheetJS (`xlsx`) est en version 0.20.3 depuis le 11/12/2026 : les failles GHSA-4r6h-8v6p-xvw6 et GHSA-5pgg-2g8v-p4x9 de la version 0.18.5 sont corrigées. SheetJS ne publiant plus sur npm, l'archive officielle (cdn.sheetjs.com) est conservée dans `sources/vendor/` ; son contenu a été comparé à une seconde source indépendante. La liste des composants (SBOM, format CycloneDX) est produite à chaque construction : `sources/dist/DatAR.sbom.json`.

## Versions maintenues

Seule la dernière version publiée (page **Releases**) reçoit des correctifs, pendant **au moins 24 mois** après sa publication pour les failles graves (à confirmer par l'éditeur avant toute vente).

## Vulnérabilités activement exploitées (Cyber Resilience Act)

Pour une version distribuée dans le cadre d'une activité commerciale, toute vulnérabilité activement exploitée et tout incident grave sont signalés à l'ENISA par la plateforme unique de signalement : alerte précoce sous 24 heures, notification sous 72 heures, rapport final sous 14 jours après la correction (article 14 du règlement (UE) 2024/2847). Le mainteneur tient un registre daté de chaque signalement et de sa correction.

## Vérifier un fichier téléchargé

Chaque version publie `DatAR.html` et son empreinte `DatAR.html.sha256`. Vérifiez-la avant de déployer :

- Linux : `sha256sum -c DatAR.html.sha256`
- macOS : `shasum -a 256 -c DatAR.html.sha256`
- Windows (PowerShell) : `Get-FileHash DatAR.html -Algorithm SHA256`, à comparer au contenu du fichier `.sha256`.

---

**English.** Do not report vulnerabilities in public issues: use GitHub private vulnerability reporting or the contact above, with fictitious data only. We acknowledge within 7 days and aim to fix serious issues within 30 days. Vulnerabilities include any network connection without a verified LLM, CSP bypass, data leaking into logs/exports/project files, code execution from imported files, and assistant requests without reinforced pseudonymisation. Only the latest release is maintained. Verify downloads with the published SHA-256.
