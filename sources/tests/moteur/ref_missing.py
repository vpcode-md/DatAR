# Référence numpy indépendante : EM (loi normale multivariée), test MCAR de Little, quickpred (règles de mice).
import json, numpy as np
from scipy.stats import chi2
app = json.load(open("missing_app.json")); ok = True
def em(X, tol=1e-12):
    n, p = X.shape; M = np.isnan(X); mu = np.nanmean(X, 0); S = np.diag(np.nanvar(X, 0))
    for _ in range(5000):
        T1 = np.zeros(p); T2 = np.zeros((p, p))
        for i in range(n):
            m, o = M[i], ~M[i]; x = X[i].copy(); C = np.zeros((p, p))
            if m.any():
                if o.any():
                    B = S[np.ix_(m, o)] @ np.linalg.inv(S[np.ix_(o, o)]); x[m] = mu[m] + B @ (X[i, o] - mu[o]); C[np.ix_(m, m)] = S[np.ix_(m, m)] - B @ S[np.ix_(o, m)]
                else: x[m] = mu[m]; C[np.ix_(m, m)] = S[np.ix_(m, m)]
            T1 += x; T2 += np.outer(x, x) + C
        nmu = T1 / n; nS = T2 / n - np.outer(nmu, nmu); ch = max(np.abs(nmu - mu).max(), np.abs(nS - S).max()); mu, S = nmu, nS
        if ch < tol: break
    return mu, S
for m in ["mcar", "mar"]:
    a = app[m]; X = np.array([[np.nan if v is None else v for v in r] for r in a["X"]]); mu, S = em(X)
    d2 = 0; dfs = 0
    for pat in {tuple(r) for r in np.isnan(X)}:
        rows = (np.isnan(X) == np.array(pat)).all(1); o = ~np.array(pat)
        if not o.any(): continue
        dl = X[rows][:, o].mean(0) - mu[o]; d2 += rows.sum() * dl @ np.linalg.inv(S[np.ix_(o, o)]) @ dl; dfs += o.sum()
    df = dfs - X.shape[1]; pv = chi2.sf(d2, df)
    e = max(np.abs(mu - a["mu"]).max(), np.abs(S - np.array(a["sigma"])).max(), abs(d2 - a["d2"]), abs(pv - a["p"])); good = e < 1e-7 and df == a["df"]; ok &= good
    # quickpred
    R = np.isnan(X); pred = []
    for j in range(4):
        ps = []
        for k in range(4):
            if k == j: continue
            def cor(u, v):
                s = ~np.isnan(u) & ~np.isnan(v); return np.corrcoef(u[s], v[s])[0, 1] if s.sum() > 2 and u[s].std() > 0 and v[s].std() > 0 else np.nan
            r1 = abs(cor(X[:, j], X[:, k])); r2 = abs(cor(R[:, j].astype(float), X[:, k])) if R[:, j].any() else np.nan; puc = (~np.isnan(X[R[:, j], k])).mean() if R[:, j].any() else 1
            if max(np.nan_to_num(r1), np.nan_to_num(r2)) >= 0.1 and puc >= 0.25: ps.append(k)
        pred.append(ps)
    same = pred == a["pred"]; ok &= same
    print(f"{m.upper()} : EM et test de Little (d² = {d2:.3f}, ddl = {df}, p = {pv:.4f}) écart max {e:.1e} ; quickpred {'identique' if same else 'DIFFÉRENT'} {'OK' if good and same else '*** ÉCART ***'}")
print("TOUT OK" if ok else "ÉCARTS")
