#!/usr/bin/env python3
"""Construit le « pack moteurs » de DatAR : webR (R) et Pyodide (Python) avec les paquets qu'utilisent les scripts générés,
pour « Exécuter et comparer » hors ligne.

Le pack est un fichier .zip publié à côté de DatAR.html. Son manifeste (chemin, taille et SHA-256 de chaque fichier) est écrit
dans sources/moteurs/pack_manifest.json : build.py l'intègre à DatAR.html, qui refuse tout pack dont un fichier diffère.
Construire le pack AVANT DatAR.html, dans la même version (le workflow de publication le fait dans cet ordre).

Sources, toutes officielles, avec vérification des empreintes publiées quand elles existent :
  - webR      : version publiée sur GitHub (r-wasm/webr), archive webr-<version>.tar.gz ;
  - R         : paquets compilés pour webR, dépôt https://repo.r-wasm.org (dépendances résolues depuis PACKAGES) ;
  - Pyodide   : version publiée sur GitHub (pyodide/pyodide), paquets vérifiés contre pyodide-lock.json (SHA-256) ;
  - PyPI      : openpyxl, et_xmlfile, plotly, tenacity (SHA-256 donnés par PyPI).

Usage :
  python3 scripts/construire_pack_moteurs.py                 # tout télécharger (connexion Internet nécessaire)
  python3 scripts/construire_pack_moteurs.py --webr DOSSIER --pyodide DOSSIER [--sans-paquets-r]   # archives déjà extraites
Résultat : dist/DatAR-moteurs.zip, dist/DatAR-moteurs.zip.sha256, sources/moteurs/pack_manifest.json
Python 3.8 ou plus, sans dépendance."""
import argparse, gzip, hashlib, io, json, os, pathlib, re, sys, tarfile, tempfile, urllib.request, zipfile

WEBR = "0.6.1"; PYODIDE = "0.27.7"; R_VERSION = "4.6"   # webR 0.6.1 embarque R 4.6.0 (vérifié : R.version.string)
REPO = "https://repo.r-wasm.org"
# Paquets R appelés par les scripts générés (js/85_code.js, js/86_code_adv.js) ; leurs dépendances sont ajoutées.
R_PKGS = ["readxl", "dplyr", "tidyr", "survival", "MASS", "nlme", "lme4", "cmprsk", "mice", "randomForest", "cluster", "uwot", "mclust",
          "glmnet", "ggplot2", "dbscan", "nnet", "logistf", "ggalluvial", "geepack", "fmsb", "UpSetR", "xgboost"]
# Paquets Python (Pyodide) ; leurs dépendances sont ajoutées depuis pyodide-lock.json.
PY_PKGS = ["numpy", "pandas", "micropip", "scipy", "statsmodels", "matplotlib", "scikit-learn", "xgboost"]
PYPI = [("openpyxl", "3.1.5"), ("et_xmlfile", "2.0.0"), ("plotly", "5.24.1"), ("tenacity", "9.0.0")]
BASE_R = {"R", "base", "compiler", "datasets", "graphics", "grDevices", "grid", "methods", "parallel", "splines", "stats", "stats4", "tcltk", "tools", "utils", "translations", "webr"}
WEBR_KEEP = re.compile(r"^(webr\.mjs|webr-worker\.js|R\.js|R\.wasm|libRblas\.so|libRlapack\.so|vfs/.+)$")
PY_CORE = ["pyodide.js", "pyodide.mjs", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]

def get(url, binary=True):
    req = urllib.request.Request(url, headers={"User-Agent": "DatAR-pack-moteurs"})
    with urllib.request.urlopen(req, timeout=300) as r: data = r.read()
    return data if binary else data.decode("utf-8")
def sha(b): return hashlib.sha256(b).hexdigest()
def gh_asset(repo, tag, name):
    """Télécharge un fichier d'une version GitHub et le vérifie avec l'empreinte publiée par GitHub (champ digest) si elle existe."""
    rel = json.loads(get(f"https://api.github.com/repos/{repo}/releases/tags/{tag}", False))
    a = next(x for x in rel["assets"] if x["name"] == name); data = get(a["browser_download_url"])
    d = (a.get("digest") or "").replace("sha256:", "")
    if d and d != sha(data): sys.exit(f"empreinte GitHub différente pour {name}")
    print(f"  {name} : {len(data)/1e6:.1f} Mo" + (" (empreinte GitHub vérifiée)" if d else " (pas d'empreinte publiée par GitHub)")); return data
def extract(data, mode, dest):
    with tarfile.open(fileobj=io.BytesIO(data), mode=mode) as t:
        for m in t.getmembers():
            p = pathlib.Path(dest, m.name).resolve()
            if not str(p).startswith(str(pathlib.Path(dest).resolve())): sys.exit("archive refusée : chemin hors du dossier")
        t.extractall(dest)
def parse_packages(txt):
    out, cur, key = {}, {}, None
    for line in txt.splitlines() + [""]:
        if not line.strip():
            if cur.get("Package"): out[cur["Package"]] = cur
            cur, key = {}, None; continue
        if line[0] in " \t" and key: cur[key] += " " + line.strip(); continue
        key, _, v = line.partition(":"); cur[key] = v.strip()
    return out
def deps(rec):
    s = []
    for f in ("Depends", "Imports", "LinkingTo"):
        for d in (rec.get(f) or "").split(","):
            d = re.sub(r"\(.*?\)", "", d).strip()
            if d: s.append(d)
    return s

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--webr"); ap.add_argument("--pyodide"); ap.add_argument("--sans-paquets-r", action="store_true")
    ap.add_argument("--sortie", default=str(pathlib.Path(__file__).resolve().parents[1] / "sources" / "dist"))
    a = ap.parse_args(); files = {}
    tmp = tempfile.mkdtemp(prefix="pack_")
    # ---- webR
    wdir = a.webr
    if not wdir:
        print("webR", WEBR); extract(gh_asset("r-wasm/webr", "v" + WEBR, f"webr-{WEBR}.tar.gz"), "r:gz", tmp); wdir = os.path.join(tmp, f"webr-{WEBR}")
    for root, _, fs in os.walk(wdir):
        for f in fs:
            rel = os.path.relpath(os.path.join(root, f), wdir).replace(os.sep, "/")
            if WEBR_KEEP.match(rel): files["webr/" + rel] = pathlib.Path(root, f).read_bytes()
    if "webr/webr.mjs" not in files: sys.exit("webR : webr.mjs introuvable (version navigateur attendue)")
    # ---- paquets R
    rp = []
    if not a.sans_paquets_r:
        contrib = f"bin/emscripten/contrib/{R_VERSION}"; print("paquets R :", REPO + "/" + contrib)
        txt = get(f"{REPO}/{contrib}/PACKAGES", False); av = parse_packages(txt); files[f"repo/{contrib}/PACKAGES"] = txt.encode()
        for extra in ("PACKAGES.gz", "PACKAGES.rds"):
            try: files[f"repo/{contrib}/{extra}"] = get(f"{REPO}/{contrib}/{extra}")
            except Exception: pass
        todo, seen = list(R_PKGS), set()
        while todo:
            p = todo.pop()
            if p in seen or p in BASE_R: continue
            if p not in av: print(f"  ATTENTION : {p} absent du dépôt webR (le script qui l'appelle ne pourra pas s'exécuter hors ligne)"); seen.add(p); continue
            seen.add(p); todo += deps(av[p])
        for p in sorted(x for x in seen if x in av):
            fn = f"{p}_{av[p]['Version']}.tgz"; data = get(f"{REPO}/{contrib}/{fn}")
            if av[p].get("MD5sum") and hashlib.md5(data).hexdigest() != av[p]["MD5sum"]: sys.exit(f"paquet R {fn} : somme de contrôle différente du dépôt")
            files[f"repo/{contrib}/{fn}"] = data; rp.append(f"{p} {av[p]['Version']}")
        print(f"  {len(rp)} paquets R (dépendances comprises)")
    # ---- Pyodide
    pdir = a.pyodide
    if not pdir:
        print("Pyodide", PYODIDE); extract(gh_asset("pyodide/pyodide", PYODIDE, f"pyodide-{PYODIDE}.tar.bz2"), "r:bz2", tmp); pdir = os.path.join(tmp, "pyodide")
    lock = json.loads(pathlib.Path(pdir, "pyodide-lock.json").read_text()); L = lock["packages"]; low = {k.lower(): k for k in L}
    for f in PY_CORE: files["pyodide/" + f] = pathlib.Path(pdir, f).read_bytes()
    todo, seen = list(PY_PKGS), set()
    while todo:
        k = low.get(todo.pop().lower())
        if not k or k in seen: continue
        seen.add(k); todo += L[k].get("depends", [])
    for k in sorted(seen):
        fn = L[k]["file_name"]; data = pathlib.Path(pdir, fn).read_bytes()
        if L[k].get("sha256") and sha(data) != L[k]["sha256"]: sys.exit(f"Pyodide : {fn} ne correspond pas à pyodide-lock.json")
        files["pyodide/" + fn] = data
    print(f"  {len(seen)} paquets Pyodide (dépendances comprises), vérifiés contre pyodide-lock.json")
    extra = []
    for name, ver in PYPI:
        meta = json.loads(get(f"https://pypi.org/pypi/{name}/{ver}/json", False))
        w = next(u for u in meta["urls"] if u["packagetype"] == "bdist_wheel" and u["filename"].endswith("none-any.whl"))
        data = get(w["url"])
        if sha(data) != w["digests"]["sha256"]: sys.exit(f"PyPI : {w['filename']} : empreinte différente")
        files["pyodide/extra/" + w["filename"]] = data; extra.append({"w": w["filename"]})
    print(f"  {len(extra)} roues PyPI vérifiées")
    # ---- manifeste et archive
    man = {"format": "DatAR-moteurs", "v": 1, "webr": WEBR, "pyodide": PYODIDE, "rVersion": R_VERSION, "rPackages": rp, "extra": extra,
           "files": {k: {"size": len(v), "sha256": sha(v)} for k, v in sorted(files.items())}}
    out = pathlib.Path(a.sortie); out.mkdir(parents=True, exist_ok=True); zp = out / "DatAR-moteurs.zip"
    with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        z.writestr(zipfile.ZipInfo("manifest.json", (2026, 1, 1, 0, 0, 0)), json.dumps(man, indent=1, sort_keys=True))
        for k in sorted(files): zi = zipfile.ZipInfo(k, (2026, 1, 1, 0, 0, 0)); zi.compress_type = zipfile.ZIP_DEFLATED; z.writestr(zi, files[k])
    h = sha(zp.read_bytes()); (out / "DatAR-moteurs.zip.sha256").write_text(f"{h}  DatAR-moteurs.zip\n")
    mp = pathlib.Path(__file__).resolve().parents[1] / "sources" / "moteurs" / "pack_manifest.json"; mp.parent.mkdir(exist_ok=True)
    mp.write_text(json.dumps(man, sort_keys=True, separators=(",", ":")), encoding="utf-8")
    print(f"pack : {zp} ({zp.stat().st_size/1e6:.0f} Mo, {len(files)} fichiers) ; SHA-256 {h}\nmanifeste : {mp} (à intégrer par build.py)")

if __name__ == "__main__": main()
