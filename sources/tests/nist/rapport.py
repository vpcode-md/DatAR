"""Écrit le compte rendu Markdown de la validation NIST StRD à partir de lre.json et des résultats bruts."""
import json, collections, datetime, sys, pathlib
L = json.load(open("lre.json")); E = L["engines"]; ENG = ["DatAR", "R", "Python"]
T = collections.defaultdict(dict)
for r in L["rows"]: T[(r["set"], r["stat"])][r["eng"]] = r["lre"]
f = lambda v: "—" if v is None else f"{v:.1f}".replace(".", ",")
LEVEL = {"SiRstv": "inférieur", "SmLs01": "inférieur", "SmLs02": "inférieur", "SmLs03": "inférieur", "AtmWtAg": "moyen", "SmLs04": "moyen", "SmLs05": "moyen", "SmLs06": "moyen", "SmLs07": "supérieur", "SmLs08": "supérieur", "SmLs09": "supérieur",
         "PiDigits": "inférieur", "Lottery": "inférieur", "Lew": "inférieur", "Mavro": "inférieur", "Michelso": "inférieur", "NumAcc1": "inférieur", "NumAcc2": "moyen", "NumAcc3": "moyen", "NumAcc4": "supérieur",
         "Norris": "inférieur", "Pontius": "inférieur", "NoInt1": "moyen", "NoInt2": "moyen", "Filip": "supérieur", "Longley": "supérieur", "Wampler1": "supérieur", "Wampler2": "supérieur", "Wampler3": "supérieur", "Wampler4": "supérieur", "Wampler5": "supérieur"}
D = json.load(open("strd.json")); NOBS = {k: len(v["y"]) for k, v in D.items()}
def table(sets, stats, labels):
    h = "| Jeu | Difficulté | n | " + " | ".join(f"{l} : DatAR | R | Python" for l in labels) + " |"
    s = "|---|---|---:|" + "|".join("---:|---:|---:" for _ in labels) + "|"
    rows = [f"| {k} | {LEVEL[k]} | {NOBS[k]} | " + " | ".join(" | ".join(f(T[(k, st)].get(e)) for e in ENG) for st in stats) + " |" for k in sets]
    return "\n".join([h, s] + rows)
U = [k for k in D if D[k]["kind"] == "univ"]; A = [k for k in D if D[k]["kind"] == "anova"]; R = [k for k in D if D[k]["kind"] == "lls"]
md = open("rapport_modele.md", encoding="utf-8").read()
md = md.replace("{{ENGINES}}", "\n".join(f"- **{e}** : {E[e]}" for e in ENG))
md = md.replace("{{T_UNIV}}", table(U, ["mean", "sd", "r1"], ["moyenne", "écart-type", "autocorrélation r(1)"]))
md = md.replace("{{T_ANOVA}}", table(A, ["F", "ss_w", "r2"], ["F", "SC intra", "R²"]))
md = md.replace("{{T_LLS}}", table(R, ["beta", "se", "resid_sd", "r2"], ["coefficients (min)", "erreurs-types (min)", "écart-type résiduel", "R²"]))
full = ["| Jeu | Statistique | DatAR | R | Python |", "|---|---|---:|---:|---:|"] + [f"| {k} | {st} | " + " | ".join(f(v.get(e)) for e in ENG) + " |" for (k, st), v in T.items()]
md = md.replace("{{T_FULL}}", "\n".join(full))
OLD = "DatAR v2026.12.02"
if OLD in E:
    keys = [("SmLs06", "F"), ("AtmWtAg", "F"), ("SmLs05", "F"), ("Longley", "beta"), ("Longley", "se"), ("Wampler1", "beta"), ("Wampler3", "beta"), ("Wampler4", "beta"), ("Wampler5", "beta"), ("Filip", "beta"), ("NoInt1", "r2"), ("NoInt2", "F"), ("NumAcc4", "r1")]
    av = ["| Jeu | Statistique | DatAR v2026.12.02 | DatAR actuel | R | Python |", "|---|---|---:|---:|---:|---:|"] + [f"| {k} | {st} | {f(T[(k, st)].get(OLD))} | {f(T[(k, st)].get('DatAR'))} | {f(T[(k, st)].get('R'))} | {f(T[(k, st)].get('Python'))} |" for k, st in keys]
    md = md.replace("{{T_AVANT}}", "\n".join(av))
open(sys.argv[1] if len(sys.argv) > 1 else "validation_NIST_StRD.md", "w", encoding="utf-8").write(md); print("ok")
