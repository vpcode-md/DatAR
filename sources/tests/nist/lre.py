"""Exactitude par rapport aux valeurs certifiées NIST : LRE (log relative error, McCullough 1998) = -log10(|x - c| / |c|),
-log10(|x|) si c = 0, plafonné au nombre de chiffres significatifs certifiés (15) ; 0 si l'écart dépasse la valeur."""
import json, math, sys
D = json.load(open("strd.json"))
def lre(x, c):
    if x is None or (isinstance(x, float) and not math.isfinite(x)): return None
    c = float(c) if c not in ("Infinity",) else math.inf
    if math.isinf(c): return None
    if x == c: return 15.0
    v = abs(x - c) / abs(c) if c != 0 else abs(x)
    return max(0.0, min(15.0, -math.log10(v))) if v > 0 else 15.0
ENG = {"DatAR": "res_datar.json", "R": "res_r.json", "Python": "res_py.json"}
import os
if os.path.exists("res_datar_v2026.12.02.json"): ENG["DatAR v2026.12.02"] = "res_datar_v2026.12.02.json"   # moteur avant le passage à QR (comparaison avant / après)
R = {e: json.load(open(f)) for e, f in ENG.items()}
rows = []
for k, d in D.items():
    c = d["cert"]
    for e in ENG:
        r = R[e]["res"].get(k, {})
        if "error" in r: rows.append({"set": k, "kind": d["kind"], "eng": e, "stat": "erreur", "lre": None, "note": r["error"]}); continue
        if d["kind"] == "univ":
            for s in ["mean", "sd", "r1"]: rows.append({"set": k, "kind": "univ", "eng": e, "stat": s, "lre": lre(r.get(s), c[s]) if r.get(s) is not None else None})
        elif d["kind"] == "anova":
            for s in ["ss_b", "ss_w", "ms_b", "ms_w", "F", "r2", "resid_sd"]: rows.append({"set": k, "kind": "anova", "eng": e, "stat": s, "lre": lre(r.get(s), c[s]) if r.get(s) is not None else None})
        else:
            L1 = lambda v: [] if v is None else v if isinstance(v, list) else [v]; b, se = L1(r.get("beta")), L1(r.get("se"))
            lb = [lre(b[i] if i < len(b) else None, c["beta"][i]) for i in range(len(c["beta"]))]; ls = [lre(se[i] if i < len(se) else None, c["se"][i]) for i in range(len(c["se"]))]
            rows.append({"set": k, "kind": "lls", "eng": e, "stat": "beta", "lre": min([x for x in lb if x is not None], default=None) if all(x is not None for x in lb) else None})
            rows.append({"set": k, "kind": "lls", "eng": e, "stat": "se", "lre": min([x for x in ls if x is not None], default=None) if all(x is not None for x in ls) else None})
            for s in ["resid_sd", "r2"]: rows.append({"set": k, "kind": "lls", "eng": e, "stat": s, "lre": lre(r.get(s), c[s]) if r.get(s) is not None else None})
            rows.append({"set": k, "kind": "lls", "eng": e, "stat": "F", "lre": lre(r.get("F"), c["F"]) if r.get("F") is not None and c["F"] != "Infinity" else None})
json.dump({"engines": {e: R[e]["engine"] for e in ENG}, "rows": rows}, open("lre.json", "w"), indent=1)
# résumé
import collections
T = collections.defaultdict(dict)
for r in rows: T[(r["set"], r["stat"])][r["eng"]] = r["lre"]
f = lambda v: "—" if v is None else f"{v:.1f}"
for (s, st), v in T.items(): print(f"{s:9s} {st:9s}", " ".join(f"{e.replace(' ', '_')}:{f(v.get(e))}" for e in ENG))
