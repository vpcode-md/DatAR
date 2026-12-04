# Référence Python : statsmodels GEE (indépendance, échangeable ; gaussien, binomial, Poisson), variance robuste et naïve.
import json, warnings, numpy as np, pandas as pd, statsmodels.api as sm
warnings.simplefilter("ignore")
d = pd.read_csv("long.csv"); app = json.load(open("long_app.json")); ok = True
fams = {"gaussian": sm.families.Gaussian(), "binomial": sm.families.Binomial(), "poisson": sm.families.Poisson()}
for fam, yy in [("gaussian", "y"), ("binomial", "yb"), ("poisson", "yc")]:
    X = d[["g", "age", "t"]].copy(); X.insert(0, "c", 1.0)
    if fam == "gaussian": X["gt"] = d.g * d.t
    for cs, cso in [("independence", sm.cov_struct.Independence()), ("exchangeable", sm.cov_struct.Exchangeable())]:
        m = sm.GEE(d[yy], X, groups=d["id"], family=fams[fam], cov_struct=cso).fit(maxiter=500, ctol=1e-12)
        a = app[f"gee_{fam}_{cs}"]; mn = sm.GEE(d[yy], X, groups=d["id"], family=fams[fam], cov_struct=cso).fit(maxiter=500, ctol=1e-12, cov_type="naive")
        dep = cso.dep_params if cs == "exchangeable" else 0
        e = max(np.abs(np.array(a["beta"]) - m.params.values).max(), np.abs(np.array(a["se"]) - m.bse.values).max(), np.abs(np.array(a["naive"]) - mn.bse.values).max(), abs(a["alpha"] - dep), abs(a["phi"] - m.scale))
        print(f"GEE {fam:9s} {cs:13s} écart max {e:.2e} {'OK' if e < 1e-5 else '*** ÉCART ***'}"); ok &= e < 1e-5
print("TOUT OK" if ok else "ÉCARTS")
