# Référence indépendante du masquage : restitution réimplémentée en Python (hmac, datetime), puis régressions statsmodels
# sur les données masquées, restituées avec la clé, comparées aux mêmes régressions sur les données d'origine.
import json, hmac, hashlib, datetime, numpy as np, pandas as pd, statsmodels.api as sm
key = json.load(open("mask_cle.json")); O = pd.read_csv("mask_orig.csv", sep=";", dtype=str); Mq = pd.read_csv("mask_masque.csv", sep=";", dtype=str); ok = True
def rep(nm, e, tol):
    global ok; g = e <= tol; ok &= g; print(f"{nm:62s} écart max {e:.1e} {'OK' if g else '*** ÉCART ***'}")
V = {v["col"]: v for v in key["vars"]}; A = {c: v["alias"] for c, v in V.items()}; sec = bytes.fromhex(key["secret"])
u01 = lambda lab: int.from_bytes(hmac.new(sec, lab.encode(), hashlib.sha256).digest()[:4], "big") / 2 ** 32
shift = lambda pid: int(np.floor(u01("date|" + pid) * (2 * key["dateDays"] + 1))) - key["dateDays"]
R = pd.DataFrame(); R["IPP"] = Mq[A["IPP"]].map(key["ids"])
tok_ok = all(("P" + hmac.new(sec, ("id|" + pid).encode(), hashlib.sha256).hexdigest()[:12]) == t for t, pid in key["ids"].items())
for c, v in V.items():
    x = Mq[v["alias"]]
    if v["kind"] == "affine": R[c] = [None if pd.isna(z) else round((float(z) - v["b"]) / v["a"], v["dec"]) for z in x]
    elif v["kind"].startswith("codes"): inv = {cd: lv for lv, cd in v["codes"].items()}; R[c] = x.map(inv)
    elif v["kind"] == "date":
        if "/" in str(x.iloc[0]): R[c] = [(datetime.datetime.strptime(z, "%d/%m/%Y").date() - datetime.timedelta(days=shift(pid))).strftime("%d/%m/%Y") for z, pid in zip(x, R["IPP"])]
        else: R[c] = [(datetime.date.fromisoformat(z) - datetime.timedelta(days=shift(pid))).isoformat() for z, pid in zip(x, R["IPP"])]
R = R.set_index("IPP").loc[O["IPP"]].reset_index(); bad = 0
for c in O.columns:
    for a, b in zip(O[c], R[c]):
        if pd.isna(a) and (b is None or pd.isna(b)): continue
        if c in ("Age", "Poids", "Lactate"): bad += abs(float(a) - float(b)) > 1e-9
        else: bad += str(a) != str(b)
rep(f"Restitution réimplémentée (jetons HMAC {'identiques' if tok_ok else 'DIFFÉRENTS'})", bad + (0 if tok_ok else 1), 0)
f = lambda D, c: pd.to_numeric(D[c], errors="coerce")
def ols(D, y, xs, dummies):
    X = pd.concat([f(D, x) for x in xs] + [(D[c] == l).astype(float) for c, l in dummies], axis=1); ok_ = X.notna().all(1) & f(D, y).notna()
    return sm.OLS(f(D, y)[ok_], sm.add_constant(X[ok_])).fit()
o = ols(O, "Poids", ["Age", "Lactate"], [("Sexe", "F")]); m = ols(Mq, A["Poids"], [A["Age"], A["Lactate"]], [(A["Sexe"], V["Sexe"]["codes"]["F"])])
ay, ax1, ax2 = V["Poids"]["a"], V["Age"]["a"], V["Lactate"]["a"]; bm = np.asarray(m.params); bo = np.asarray(o.params)
rest = [bm[1] * ax1 / ay, bm[2] * ax2 / ay, bm[3] / ay]; e = max(abs(r_ - b_) / max(1, abs(b_)) for r_, b_ in zip(rest, bo[1:])); e = max(e, np.abs(np.asarray(o.pvalues)[1:] - np.asarray(m.pvalues)[1:]).max())
rep("statsmodels OLS : pentes restituées, p identiques", e, 1e-9)
b0 = (bm[0] + bm[1] * V["Age"]["b"] + bm[2] * V["Lactate"]["b"] - V["Poids"]["b"]) / ay; rep("statsmodels OLS : constante restituée", abs(b0 - bo[0]) / max(1, abs(bo[0])), 1e-9)
def logit(D, y, ev, xs):
    X = pd.concat([f(D, x) for x in xs], axis=1); ok_ = X.notna().all(1)
    return sm.Logit((D[y] == ev).astype(float)[ok_], sm.add_constant(X[ok_])).fit(disp=0)
o = logit(O, "Deces", "Oui", ["Age", "Lactate"]); m = logit(Mq, A["Deces"], V["Deces"]["codes"]["Oui"], [A["Age"], A["Lactate"]])
rest = np.exp(np.asarray(m.params)[1:] * np.array([ax1, ax2])); e = max(np.abs(rest - np.exp(np.asarray(o.params)[1:])).max(), np.abs(np.asarray(o.pvalues)[1:] - np.asarray(m.pvalues)[1:]).max())
rep("statsmodels Logit : OR par unité restitués, p identiques", e, 1e-8)
pm, po_ = np.asarray(m.params), np.asarray(o.params); rep("statsmodels Logit : constante restituée", abs(pm[0] + pm[1] * V["Age"]["b"] + pm[2] * V["Lactate"]["b"] - po_[0]), 1e-8)
print("TOUT OK" if ok else "ÉCARTS")
