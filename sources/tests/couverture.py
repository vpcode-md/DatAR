"""Couverture des modules de calcul par les tests du moteur (audit B-06).

Lance les générateurs des tests du moteur (tests/moteur/gen*.js) sous Node avec la couverture native de V8
(NODE_V8_COVERAGE, aucune dépendance) et donne, pour chaque module de js/, la part des fonctions exécutées au moins une fois.
Usage : python3 tests/couverture.py [--seuil 60]   (code de sortie 1 si un module de calcul passe sous le seuil)
Les modules d'interface sont couverts par les tests d'interface (Playwright) et n'entrent pas dans cette mesure."""
import json, os, pathlib, subprocess, sys, tempfile, collections
HERE = pathlib.Path(__file__).resolve().parent; JS = HERE.parent / "js"
CALC = ["10_stats.js", "12_models.js", "13_crisk.js", "14_ml.js", "15_cluster.js", "16_missing.js", "17_endpoints.js", "18_predtools.js", "19_mask.js", "21_stdcheck.js", "34_calc.js"]
def main():
    seuil = float(sys.argv[sys.argv.index("--seuil") + 1]) if "--seuil" in sys.argv else None
    cov = tempfile.mkdtemp(prefix="v8cov_")
    for g in sorted((HERE / "moteur").glob("gen*.js")):
        subprocess.run(["node", g.name], cwd=g.parent, env={**os.environ, "NODE_V8_COVERAGE": cov}, capture_output=True, timeout=1800)
    seen = collections.defaultdict(dict)   # fichier -> {(début, fin, nom): exécutée}
    for f in pathlib.Path(cov).glob("*.json"):
        for r in json.loads(f.read_text()).get("result", []):
            u = r.get("url", "")
            if "/js/" not in u: continue
            name = u.rsplit("/", 1)[-1]
            for fn in r["functions"]:
                if not fn.get("functionName"): continue
                rg = fn["ranges"][0]; k = (rg["startOffset"], rg["endOffset"], fn["functionName"])
                seen[name][k] = seen[name].get(k, False) or rg["count"] > 0
    bad = []
    print(f"{'module':22s} {'fonctions':>9s} {'exécutées':>9s} {'part':>6s}")
    for m in CALC:
        d = seen.get(m)
        if not d: print(f"{m:22s} {'—':>9s} {'—':>9s}   non chargé par les tests du moteur"); bad.append(m); continue
        n, k = len(d), sum(d.values()); pc = 100 * k / n
        print(f"{m:22s} {n:9d} {k:9d} {pc:5.0f} %")
        if seuil is not None and pc < seuil: bad.append(m)
    if seuil is not None and bad: print("sous le seuil :", ", ".join(bad)); return 1
    return 0
if __name__ == "__main__": sys.exit(main())
