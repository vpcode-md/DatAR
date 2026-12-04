import json, numpy as np, pathlib
from scipy import stats
from sklearn.metrics import roc_auc_score
a = json.load(open(pathlib.Path(__file__).parent / "roc_app.json")); w = 0
def chk(nm, x, y):
    global w; x, y = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(y, float)); v = float(np.max(np.abs(x - y) / np.maximum(1e-12, np.abs(y)))); w = max(w, v)
    if v > 1e-6: print(f"  ÉCART {nm:22s} {v:.2e}  app={x} ref={y}")
def psi(X, Y): return (X[:, None] > Y[None, :]) + 0.5 * (X[:, None] == Y[None, :])
def delong(X, Y):   # définition directe (O(n²)) de DeLong et al. 1988
    P = psi(X, Y); V10, V01 = P.mean(1), P.mean(0); return P.mean(), V10, V01
for c in a["cases"]:
    y = np.array(c["y"]); s = np.array(c["a"]); t = np.array(c["b"]); sg = 1 if c["dir"] == "higher" else -1
    chk("AUC (sklearn)", c["auc"], roc_auc_score(y, sg * s))
    A, V10, V01 = delong(sg * s[y == 1], sg * s[y == 0]); se = np.sqrt(V10.var(ddof=1) / len(V10) + V01.var(ddof=1) / len(V01)); chk("ES DeLong", c["se"], se)
    # Youden (seuils : milieux entre valeurs distinctes)
    u = np.unique(sg * s); th = (u[1:] + u[:-1]) / 2; se_ = np.array([(sg * s[y == 1] >= q).mean() for q in th]); sp_ = np.array([(sg * s[y == 0] < q).mean() for q in th]); J = se_ + sp_ - 1
    k = np.flatnonzero(J >= J.max() - 1e-12); k = k[np.argmax(se_[k])]; chk("Youden seuil", c["best"]["t"], sg * th[k]); chk("Youden Se/Sp", [c["best"]["se"], c["best"]["sp"]], [se_[k], sp_[k]])
    sl = c["sel"]; tp, fn, fp, tn = sl["tp"], sl["fn"], sl["fp"], sl["tn"]
    for nm, kk, nn, ci in (("IC Se", tp, tp + fn, sl["sensCI"]), ("IC Sp", tn, tn + fp, sl["specCI"]), ("IC VPP", tp, tp + fp, sl["ppvCI"]), ("IC VPN", tn, tn + fn, sl["npvCI"])):
        r = stats.binomtest(kk, nn).proportion_ci(method="exact"); chk(nm, ci, [r.low, r.high])
    # comparaison appariée
    ok = np.isfinite(s) & np.isfinite(t); s1, s2 = sg * s, (1 if np.median(t[y == 1]) >= np.median(t[y == 0]) else -1) * t
    A1, a10, a01 = delong(s1[y == 1], s1[y == 0]); A2, b10, b01 = delong(s2[y == 1], s2[y == 0]); n1, n0 = len(a10), len(a01)
    v = np.var(a10, ddof=1) / n1 + np.var(a01, ddof=1) / n0 + np.var(b10, ddof=1) / n1 + np.var(b01, ddof=1) / n0 - 2 * (np.cov(a10, b10)[0, 1] / n1 + np.cov(a01, b01)[0, 1] / n0)
    z = (A1 - A2) / np.sqrt(v); chk("DeLong apparié z", c["test"]["z"], z); chk("DeLong apparié p", c["test"]["p"], 2 * stats.norm.sf(abs(z)))
for c in a["cp"]:
    r = stats.binomtest(c["k"], c["n"]).proportion_ci(method="exact"); chk("Clopper-Pearson", c["ci"], [r.low, r.high])
print(f"ROC (Python) : écart relatif max = {w:.2e} — {'OK' if w < 1e-6 else 'ÉCARTS'}")
