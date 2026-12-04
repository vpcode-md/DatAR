import json, numpy as np, pathlib, scikit_posthocs as sp, pandas as pd
from scipy import stats
a = json.load(open(pathlib.Path(__file__).parent / "mc_app.json")); w = 0
def rel(x, y): x, y = np.asarray(x, float), np.asarray(y, float); ok = np.isfinite(x) & np.isfinite(y) & (np.abs(x - y) > 1e-8); return float(np.max(np.abs(x[ok] - y[ok]) / np.maximum(1e-10, np.abs(y[ok])), initial=0))
def chk(nm, v):
    global w; w = max(w, v)
    if v > 1e-6: print(f"  ÉCART {nm:20s} {v:.2e}")
for c in a["cases"]:
    g = [np.array(x) for x in c["g"]]; k = len(g); n = [len(x) for x in g]; m = [x.mean() for x in g]; v = [x.var(ddof=1) for x in g]
    # Games-Howell (formule de référence, loi de l'étendue studentisée de scipy)
    gh = []
    for i in range(k):
        for j in range(i + 1, k):
            A, B = v[i] / n[i], v[j] / n[j]; se = np.sqrt(A + B); df = (A + B) ** 2 / (A ** 2 / (n[i] - 1) + B ** 2 / (n[j] - 1)); t = abs(m[j] - m[i]) / se
            gh.append(stats.studentized_range.sf(t * np.sqrt(2), k, df))
    chk("Games-Howell p", rel([x["p"] for x in c["gh"]], gh))
    d = pd.DataFrame({"y": np.concatenate(g), "g": np.repeat([f"G{i}" for i in range(k)], n)})
    for meth, key in (("holm", "du"), ("fdr_bh", "duBH")):
        P = sp.posthoc_dunn(d, val_col="y", group_col="g", p_adjust=meth); ref = [P.loc[f"G{j}", f"G{i}"] for i in range(k) for j in range(i + 1, k)]
        chk("Dunn " + meth, rel([x["p"] for x in c[key]], ref))
print(f"Comparaisons multiples (Python) : écart relatif max = {w:.2e} — {'OK' if w < 1e-6 else 'ÉCARTS'}")
