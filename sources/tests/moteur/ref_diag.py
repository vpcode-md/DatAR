# Références : statsmodels (OLSInfluence, GLMInfluence, het_breuschpagan robuste, cov_type="HC3").
import json, numpy as np, statsmodels.api as sm
from statsmodels.stats.diagnostic import het_breuschpagan
app = json.load(open("diag_app.json")); X = np.array(app["X"]); ok = True
def rep(nm, a, b, tol):
    global ok; e = float(np.max(np.abs(np.array(a) - np.array(b)))); g = e <= tol; ok = ok and g; print(f"{nm:<58} écart max {e:.1e} {'OK' if g else '*** ÉCART ***'}")
L = app["lin"]; f = sm.OLS(np.array(app["yc"]), X).fit(); I = f.get_influence()
rep("Linéaire : levier", L["hat"], I.hat_matrix_diag, 1e-9); rep("Linéaire : résidus standardisés", L["rstd"], I.resid_studentized_internal, 1e-8)
rep("Linéaire : distance de Cook", L["cook"], I.cooks_distance[0], 1e-9)
lm, lmp, _, _ = het_breuschpagan(f.resid, X, robust=True); rep("Breusch-Pagan studentisé : statistique", [L["bp"]["LM"]], [lm], 1e-7); rep("Breusch-Pagan studentisé : p", [L["bp"]["p"]], [lmp], 1e-9)
rep("Erreurs types HC3", L["hc3"], sm.OLS(np.array(app["yc"]), X).fit(cov_type="HC3").bse, 1e-8)
for key, y, fam in [("logit", "yb", sm.families.Binomial()), ("pois", "yp", sm.families.Poisson())]:
    g = sm.GLM(np.array(app[y]), X, family=fam).fit(tol=1e-12); G = g.get_influence(); A = app[key]
    rep(f"{key} : levier", A["hat"], G.hat_matrix_diag, 1e-6); rep(f"{key} : résidus de Pearson standardisés", A["rstd"], G.resid_studentized, 1e-5); rep(f"{key} : distance de Cook", A["cook"], G.cooks_distance[0], 1e-6)
# binomiale négative : GLMInfluence de statsmodels n'utilise pas les poids de travail μ/(1 + μ/θ) ; référence = formules de MASS::glm.nb
# (hatvalues, rstandard(type = "pearson"), cooks.distance ; dispersion 1), recalculées ici avec les μ ajustés par statsmodels (θ fixé).
th = app["nb"]["theta"]; y = np.array(app["yn"]); g = sm.GLM(y, X, family=sm.families.NegativeBinomial(alpha=1 / th)).fit(tol=1e-12); mu = g.mu; w = mu / (1 + mu / th)
h = w * np.einsum("ij,jk,ik->i", X, np.linalg.inv(X.T @ (w[:, None] * X)), X); rp = (y - mu) / np.sqrt(mu + mu ** 2 / th); A = app["nb"]
rep("nb : levier (formule de MASS::glm.nb)", A["hat"], h, 1e-6); rep("nb : résidus de Pearson standardisés", A["rstd"], rp / np.sqrt(1 - h), 1e-5); rep("nb : distance de Cook", A["cook"], (rp / (1 - h)) ** 2 * h / X.shape[1], 1e-6)
print("TOUT OK" if ok else "*** ÉCARTS ***")
