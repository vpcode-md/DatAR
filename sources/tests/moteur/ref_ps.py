import json, numpy as np, pathlib
import statsmodels.api as sm
a = json.load(open(pathlib.Path(__file__).parent / "ps_app.json")); w = 0; bad = 0
def chk(nm, x, y):
    global w; x, y = np.asarray(x, float), np.asarray(y, float); v = float(np.max(np.abs(x - y) / np.maximum(1e-10, np.abs(y)))); w = max(w, v)
    if v > 1e-6: print(f"  ÉCART {nm:24s} {v:.2e}")
def sandwich(X, y, wt, fam, cl=None):
    m = sm.GLM(y, X, family=fam, var_weights=wt).fit(tol=1e-12); mu = m.mu; U = X * (wt * (y - mu))[:, None]
    B = np.linalg.inv((X * (wt * (mu * (1 - mu) if isinstance(fam, sm.families.Binomial) else 1))[:, None]).T @ X)
    if cl is not None:
        G = np.unique(cl); Ug = np.array([U[cl == g].sum(0) for g in G]); M_ = Ug.T @ Ug * len(G) / (len(G) - 1)
    else: M_ = U.T @ U
    return m.params, np.sqrt(np.diag(B @ M_ @ B))
for c in a:
    lp, t = np.array(c["lp"]), np.array(c["t"]); cal = c["cal"]
    tr = [i for i in np.argsort(-lp, kind="stable") if t[i] == 1]; avail = [i for i in range(len(t)) if t[i] == 0]; pairs = []
    for i in tr:   # boucle naïve, comme le script R (which.min : premier minimum dans l'ordre des données)
        if not avail: break
        d = np.abs(lp[avail] - lp[i]); j = int(np.argmin(d))
        if d[j] <= cal: pairs.append([int(i), int(avail[j])]); avail.pop(j)
    if pairs != c["pairs"]: bad += 1; print("  ÉCART appariement", len(pairs), len(c["pairs"]))
    X = np.c_[np.ones(len(t)), t]
    b, se = sandwich(X, np.array(c["y"]), np.array(c["w"]), sm.families.Gaussian()); chk("linéaire pondérée β", c["lin"]["b"], b); chk("linéaire pondérée ES HC0", c["lin"]["se"], se)
    b, se = sandwich(X, np.array(c["yb"]), np.array(c["w"]), sm.families.Binomial()); chk("logistique pondérée β", c["bin"]["b"], b); chk("logistique pondérée ES HC0", c["bin"]["se"], se)
    idx = np.array(c["pairs"]).ravel(); cl = np.repeat(np.arange(len(c["pairs"])), 2)
    b, se = sandwich(X[idx], np.array(c["yb"])[idx], np.ones(len(idx)), sm.families.Binomial(), cl); chk("logistique appariée β", c["clu"]["b"], b); chk("logistique appariée ES grappes", c["clu"]["se"], se)
print(f"Score de propension (Python) : appariements identiques {len(a) - bad}/{len(a)} ; écart relatif max = {w:.2e} — {'OK' if w < 1e-6 and not bad else 'ÉCARTS'}")
