"""Régressions pondérées DatAR contre statsmodels (WLS, GLM var_weights) : coefficients à 1e-6, erreurs-types à 1e-4 (modèle, HC0, HC1, grappes CR1).
Convention : pour la logistique et Poisson, statsmodels ne corrige pas HC1 (HC1 = HC0) ; DatAR applique n/(n−p) comme pour la linéaire."""
import json, pathlib, warnings, numpy as np, pandas as pd, statsmodels.api as sm, statsmodels.formula.api as smf; warnings.filterwarnings("ignore")
H = pathlib.Path(__file__).parent; A = json.load(open(H / "wglm_app.json")); d0 = pd.read_csv(H / "../regression/fixtures_tests/fixture_winratio_synthetique.csv", sep=";"); worst = [0, 0]
for c in A:
    d = d0.dropna(subset=[c["yv"], "poids_iptw"]).copy(); d["y"] = d[c["yv"]]; ref = c.get("feRef")
    f = "y ~ groupe" + (f" + C(centre, Treatment(reference='{ref}'))" if c["fe"] else "")
    kw = {"cov_type": "cluster", "cov_kwds": {"groups": pd.factorize(d.centre)[0]}} if c["se"] == "cluster" else ({"cov_type": c["se"]} if c["se"] != "model" else {})
    if c["fam"] == "gaussian": m = smf.wls(f, data=d, weights=d.poids_iptw).fit(**kw)
    else: m = smf.glm(f, data=d, family=sm.families.Binomial() if c["fam"] == "binomial" else sm.families.Poisson(), var_weights=d.poids_iptw).fit(**kw)
    b = m.params[["Intercept", "groupe"]].values; s = m.bse[["Intercept", "groupe"]].values
    if c["se"] == "HC1" and c["fam"] != "gaussian": s = s * np.sqrt(m.nobs / (m.nobs - len(m.params)))   # statsmodels GLM : HC1 = HC0 ; DatAR : HC1 = HC0 × n/(n−p) (MacKinnon-White, comme pour la régression linéaire)
    eb = float(np.max(np.abs(np.array(c["beta"]) - b) / np.maximum(1e-8, np.abs(b)))); es = float(np.max(np.abs(np.array(c["se2"]) - s) / s)); worst = [max(worst[0], eb), max(worst[1], es)]
    tag = f'{c["fam"]:9s} {c["se"]:7s} {"EF centre" if c["fe"] else "         "}'
    print(f'  {"ÉCART " if eb > 1e-6 or es > 1e-4 else "ok    "}{tag} β {eb:.1e}  ES {es:.1e}' + (f'  (G = {c["G"]})' if c.get("G") else ""))
print(f"Régressions pondérées (Python) : écart max β {worst[0]:.1e}, ES {worst[1]:.1e} — {'OK' if worst[0] <= 1e-6 and worst[1] <= 1e-4 else 'ÉCARTS'}")
