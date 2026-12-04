"""Vérifie le dépôt avant chaque fusion : aucune donnée qui ressemble à des données de patients réelles, aucun secret.

Lancé par l'intégration continue (job « hygiene ») et utilisable en local : python3 scripts/verifier_depot.py
Les jeux de test et d'exemple (sources/tests/, exemples/) sont synthétiques ; ils restent contrôlés pour les secrets et la taille.
Code de sortie non nul si un problème est trouvé."""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
SKIP_DIRS = {".git", "node_modules", "dist", "__pycache__"}
SYNTH = ("sources/tests/", "exemples/")                       # données fictives, documentées
MAX_MB = 5
SECRETS = [(re.compile(r"sk-ant-[A-Za-z0-9_-]{20,}"), "clé API Anthropic"), (re.compile(r"\bsk-[A-Za-z0-9]{32,}"), "clé API"),
           (re.compile(r"-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----"), "clé privée"), (re.compile(r"\bghp_[A-Za-z0-9]{30,}"), "jeton GitHub"),
           (re.compile(r'"secret"\s*:\s*"[0-9a-f]{64}"'), "clé de masquage DatAR")]
NIR = re.compile(r"\b[12]\s?\d{2}\s?(0[1-9]|1[0-2])\s?(\d{2}|2[AB])\s?\d{3}\s?\d{3}\s?\d{2}\b")   # numéro de sécurité sociale français
BAD_NAMES = re.compile(r"(CONFIDENTIEL|correspondance|table_de_correspondance|\.sav$|\.zsav$|\.dta$)", re.I)
TEXT = {".js", ".py", ".R", ".md", ".csv", ".tsv", ".txt", ".json", ".yml", ".yaml", ".html", ".css", ".cff"}

def files():
    for p in ROOT.rglob("*"):
        if p.is_file() and not any(part in SKIP_DIRS for part in p.relative_to(ROOT).parts): yield p

problems = []
for p in files():
    rel = p.relative_to(ROOT).as_posix(); synth = rel.startswith(SYNTH)
    size = p.stat().st_size / 1e6
    if size > MAX_MB and rel != "sources/package-lock.json": problems.append(f"{rel} : fichier de {size:.1f} Mo (limite {MAX_MB} Mo ; ne versionnez pas DatAR.html ni de données)")
    if BAD_NAMES.search(p.name) and not synth: problems.append(f"{rel} : nom de fichier évoquant des données sensibles")
    if p.suffix not in TEXT: continue
    try: txt = p.read_text(encoding="utf-8")
    except UnicodeDecodeError: txt = p.read_text(encoding="latin-1")
    for rx, what in SECRETS:
        if rx.search(txt): problems.append(f"{rel} : {what} détectée")
    if not synth and p.suffix in {".csv", ".tsv", ".json", ".txt"} and NIR.search(txt): problems.append(f"{rel} : numéro ressemblant à un NIR")

if problems:
    print("Problèmes trouvés :"); print("\n".join("  - " + x for x in problems)); sys.exit(1)
print("Dépôt propre : aucun secret, aucune donnée sensible apparente, aucun fichier trop gros.")
