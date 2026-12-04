# Vérifie que les scripts R et Python générés pour les analyses avancées retrouvent les résultats de l'application
# (exécuter d'abord run_adv.py, puis adv.R et adv.py en redirigeant leur sortie vers adv_R.out et adv_py.out).
import json, re, sys
app = json.load(open("app_adv.json")); out = {"R": open("adv_R.out", encoding="utf-8").read(), "Python": open("adv_py.out", encoding="utf-8").read()}
T = {t["title"]: t for t in app["tables"]}
cellre = re.compile(r"−?\d+,\d+ \[−?\d+,\d+ ; −?\d+,\d+\]")
def cells(title): return sorted({m for r in T[title]["rows"] for c in r for m in cellre.findall(c)})
attendu = {k: cells(k) for k in ["A1 pas a pas AIC descendant", "A2 pas a pas p mixte lineaire", "B2 Firth", "Q1 sous-groupes logistique", "Q2 sous-groupes Cox", "Q3 sous-groupes lineaire", "W1 win ratio"]}
attendu["A4 elastic net lineaire"] = ["0,04", "0,65"]; attendu["B3 ridge lineaire"] = ["0,494", "0,434", "0,032"]; attendu["B4 elastic net"] = ["1,020", "1,360", "3,677"]
attendu["K2 clusters mixtes"] = ["47 / 46 / 45", "0,509", "34,8", "1,600"]; attendu["I1 manquants"] = ["100,96", "74 ddl", "0,020"]
attendu["B1 logistique"] = ["1,027 [0,991 ; 1,064]", "6,75 [1,96 ; 23,2"]   # borne 23,26 (Python, application) / 23,25 (R, quantile normal exact)
for k in ["B1 logistique", "B2 Firth", "B4 elastic net"]:   # score à points (constante B, AUC) et SHAP linéaire exact
    nt = next(n for n in T[k]["notes"] if "1 point" in n); B = re.search(r"1 point = (\S+)", nt).group(1); au = re.search(r"AUC du score (\S+)", nt).group(1)
    sh = next(e for e in T[k]["extra"] if "SHAP" in e["title"]); attendu[k + " (points, SHAP)"] = [f"1 point = {B}", f"AUC du score : {au}"] + [f"{r[0]} {r[1]}" for r in sh["rows"]]
attendu["K1 clusters numeriques (Python, k-means)"] = ["13 / 10 / 6", "0,229"]
ok = True
for k, vals in attendu.items():
    for lang, txt in out.items():
        if "(Python" in k and lang == "R": continue
        sq = re.sub(r"\s+", "", txt); manque = [v for v in vals if re.sub(r"\s+", "", v) not in sq]; ok &= not manque   # colonnes alignées : espaces ignorés
        print(f"{k[:44]:46s} {lang:7s} {'OK' if not manque else '*** absent : ' + ', '.join(manque)}")
for lang, txt in out.items():
    bad = re.findall(r"(Error|Traceback|Erreur)[^\n]*", txt); ok &= not bad; print(f"{'Exécution sans erreur':46s} {lang:7s} {'OK' if not bad else bad[:2]}")
print("TOUT OK" if ok else "ÉCARTS"); sys.exit(0 if ok else 1)
