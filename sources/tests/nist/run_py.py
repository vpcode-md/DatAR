"""Références Python sur les jeux NIST StRD : numpy (moyenne, écart-type, autocorrélation lag 1), statsmodels (ANOVA à un facteur, OLS), scipy (f_oneway)."""
import json, platform, numpy as np, pandas as pd, scipy, statsmodels, statsmodels.api as sm, statsmodels.formula.api as smf
from scipy import stats
D = json.load(open("strd.json")); deg = {"Norris": 1, "Pontius": 2, "NoInt1": 1, "NoInt2": 1, "Filip": 10, "Wampler1": 5, "Wampler2": 5, "Wampler3": 5, "Wampler4": 5, "Wampler5": 5}
out = {}
for k, d in D.items():
    try:
        if d["kind"] == "univ":
            y = np.array(d["y"]); c = y - y.mean(); out[k] = {"mean": y.mean(), "sd": y.std(ddof=1), "r1": float((c[1:] * c[:-1]).sum() / (c * c).sum())}
        elif d["kind"] == "anova":
            df = pd.DataFrame({"y": d["y"], "g": d["g"]}); a = sm.stats.anova_lm(smf.ols("y ~ C(g)", df).fit(), typ=1)
            ssb, ssw = a["sum_sq"].iloc[0], a["sum_sq"].iloc[1]
            out[k] = {"df_b": a["df"].iloc[0], "df_w": a["df"].iloc[1], "ss_b": ssb, "ss_w": ssw, "ms_b": a["mean_sq"].iloc[0], "ms_w": a["mean_sq"].iloc[1], "F": a["F"].iloc[0], "r2": ssb / (ssb + ssw), "resid_sd": float(np.sqrt(a["mean_sq"].iloc[1])),
                      "F_scipy": float(stats.f_oneway(*[df.y[df.g == g].values for g in sorted(df.g.unique())]).statistic)}
        else:
            y = np.array(d["y"]); X = np.array(d["X"])
            if k == "Longley": Z = sm.add_constant(X)
            elif k.startswith("NoInt"): Z = X[:, :1]
            else: Z = np.column_stack([X[:, 0] ** p for p in range(0, deg[k] + 1)])
            f = sm.OLS(y, Z).fit()
            out[k] = {"beta": list(map(float, f.params)), "se": list(map(float, f.bse)), "resid_sd": float(np.sqrt(f.scale)), "r2": float(f.rsquared), "F": float(f.fvalue) if np.isfinite(f.fvalue) else None}
    except Exception as e: out[k] = {"error": str(e)}
json.dump({"engine": f"Python {platform.python_version()} — numpy {np.__version__}, scipy {scipy.__version__}, statsmodels {statsmodels.__version__}, pandas {pd.__version__}", "res": out}, open("res_py.json", "w"), indent=1, default=float)
print("Python ok")
