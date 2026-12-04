# Référence : formules de mice::pool (Rubin 1987 ; Barnard et Rubin 1999 ; fmi de mice)
import json, numpy as np, pathlib
from scipy import stats
a = json.load(open(pathlib.Path(__file__).parent / "rubin_app.json")); w = 0
for c in a:
    Q, U = np.array(c["est"]), np.array(c["vr"]); m = Q.shape[0]; qb = Q.mean(0); ub = U.mean(0); b = Q.var(0, ddof=1); t = ub + (1 + 1 / m) * b
    lam = (1 + 1 / m) * b / t; riv = (1 + 1 / m) * b / ub; dfold = (m - 1) / lam ** 2; dfc = c["dfc"]; dfobs = (dfc + 1) / (dfc + 3) * dfc * (1 - lam); df = dfold * dfobs / (dfold + dfobs)
    fmi = (riv + 2 / (df + 3)) / (1 + riv); p = 2 * stats.t.sf(np.abs(qb / np.sqrt(t)), df)
    for k, ref in (("b", qb), ("t", t), ("df", df), ("fmi", fmi), ("p", p)):
        app = np.array([x[k] for x in c["pool"]]); w = max(w, float(np.max(np.abs(app - ref) / np.abs(ref))))
print(f"Règles de Rubin (Python) : écart relatif max = {w:.2e} — {'OK' if w < 1e-6 else 'ÉCARTS'}")
