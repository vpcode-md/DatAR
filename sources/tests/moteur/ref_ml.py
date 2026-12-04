# Références Python : scikit-learn (ElasticNet, Ridge, LogisticRegression saga, RFECV, forêts aléatoires) et xgboost (arbres exacts).
import json, warnings, numpy as np, pandas as pd
from sklearn.linear_model import ElasticNet, Ridge, LogisticRegression, LinearRegression
from sklearn.feature_selection import RFECV
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import roc_auc_score, r2_score
from scipy.stats import spearmanr
import xgboost as xgb
warnings.simplefilter("ignore"); app = json.load(open("ml_app.json")); d = pd.read_csv("ml.csv"); ok = True
X = np.column_stack([d[f"x{j}"] for j in range(1, 8)] + [(d.g == "B") * 1.0, (d.g == "C") * 1.0]); y = d.y.values; yb = d.yb.values; n = len(y)
m, s = X.mean(0), X.std(0); Z = (X - m) / s
def rep(nm, e, tol):
    global ok; good = e <= tol; ok &= good; print(f"{nm:44s} écart max {e:.1e} {'OK' if good else '*** ÉCART ***'}")
# pénalisés : objectif (1/n) perte + λ[(1−α)/2‖β‖² + α‖β‖₁] sur variables standardisées
for fam in ["gaussian", "binomial"]:
    for a in [1, 0.5, 0]:
        e = 0
        for f in app["enet"][f"{fam}_{a}"]:
            lam = f["lambda"]
            if fam == "gaussian":
                mdl = (Ridge(alpha=n * lam, tol=1e-14) if a == 0 else ElasticNet(alpha=lam, l1_ratio=a, tol=1e-14, max_iter=1000000)).fit(Z, y); b, b0 = mdl.coef_, mdl.intercept_
            else:
                kw = dict(C=1 / (n * lam), tol=1e-12, max_iter=200000)
                mdl = (LogisticRegression(l1_ratio=0, solver="lbfgs", **kw) if a == 0 else LogisticRegression(l1_ratio=a, solver="saga", **kw)).fit(Z, yb); b, b0 = mdl.coef_[0], mdl.intercept_[0]
            diff = max(np.abs(np.array(f["bStd"]) - b).max(), abs(f["b0Std"] - b0))
            if fam == "binomial" and diff > 1e-4:   # saga peut s'arrêter tôt : on compare alors la valeur de l'objectif (l'application doit faire au moins aussi bien)
                pen = lambda bb: lam * ((1 - a) / 2 * (bb ** 2).sum() + a * np.abs(bb).sum()); ob = lambda c0, bb: np.mean(np.logaddexp(0, c0 + Z @ bb) - yb * (c0 + Z @ bb)) + pen(bb)
                if ob(f["b0Std"], np.array(f["bStd"])) <= ob(b0, b) + 1e-12: print(f"   λ = {lam} : scikit-learn non convergé (objectif plus élevé) ; l'application atteint un objectif plus bas"); diff = 0
            e = max(e, diff)
        rep(f"Pénalisée {fam} α = {a} (5 valeurs de λ)", e, 2e-5 if fam == "gaussian" else 1e-4)
# validation croisée de la pénalisation (mêmes plis)
lams = [0.3, 0.1, 0.03, 0.01, 0.001]
for key, fam, a, yy in [("cvGauss", "gaussian", 1, y), ("cvBin", "binomial", 0.5, yb)]:
    fo = np.array(app["cvGauss"]["folds"] if fam == "gaussian" else app["folds"]); cvm = []
    for lam in lams:
        dv = []
        for k in range(5):
            tr, te = fo != k, fo == k; mu, sd = X[tr].mean(0), X[tr].std(0); Zt, Ze = (X[tr] - mu) / sd, (X[te] - mu) / sd
            if fam == "gaussian": mdl = ElasticNet(alpha=lam, l1_ratio=a, tol=1e-14, max_iter=1000000).fit(Zt, yy[tr]); pr = mdl.predict(Ze); dv.append(np.mean((yy[te] - pr) ** 2))
            else: mdl = LogisticRegression(l1_ratio=a, solver="saga", C=1 / (tr.sum() * lam), tol=1e-12, max_iter=200000).fit(Zt, yy[tr]); pr = np.clip(mdl.predict_proba(Ze)[:, 1], 1e-12, 1 - 1e-12); dv.append(np.mean(-2 * (yy[te] * np.log(pr) + (1 - yy[te]) * np.log(1 - pr))))
        cvm.append(np.mean(dv))
    rep(f"Validation croisée {fam} (déviance par λ)", np.abs(np.array(app[key]["cvm"]) - cvm).max(), 1e-4)
# RFECV (pas de 1), mêmes plis, mêmes variables standardisées
Zs = np.array(app["Xstd"])
for key, est, yy, sc, fo in [("gauss", LinearRegression(), y, "r2", app["cvGauss"]["folds"]), ("bin", LogisticRegression(l1_ratio=0, C=np.inf, max_iter=10000, tol=1e-12), yb, "roc_auc", app["folds"])]:
    fo = np.array(fo); cv = [(np.where(fo != k)[0], np.where(fo == k)[0]) for k in range(5)]
    r = RFECV(est, step=1, cv=cv, scoring=sc).fit(Zs, yy); mean = r.cv_results_["mean_test_score"]
    e = np.abs(np.array(app["rfe"][key]["mean"]) - mean).max(); same = r.n_features_ == app["rfe"][key]["n"] and sorted(np.where(r.support_)[0].tolist()) == sorted(app["rfe"][key]["sel"])
    rep(f"RFECV {key} (scores par taille ; sélection {'identique' if same else 'DIFFÉRENTE'})", e if same else 1, 1e-6)
# boosting : xgboost, arbres exacts, mêmes paramètres et même score initial
for fam, yy in [("gaussian", y), ("binomial", yb)]:
    ybar = app["gb"][fam]["ybar"]; kw = dict(n_estimators=50, learning_rate=0.3, max_depth=3, reg_lambda=1, min_child_weight=1, gamma=0, tree_method="exact", base_score=ybar)
    mdl = (xgb.XGBRegressor(objective="reg:squarederror", **kw) if fam == "gaussian" else xgb.XGBClassifier(objective="binary:logistic", **kw)).fit(X, yy)
    pr = mdl.predict(X) if fam == "gaussian" else mdl.predict_proba(X)[:, 1]
    rep(f"Boosting {fam} vs xgboost exact (prédictions)", np.abs(np.array(app["gb"][fam]["fitted"]) - pr).max(), 1e-4)
# forêts : performance hors sac et importance (aléatoire différent : comparaison de performance, non au chiffre près)
for fam, yy in [("gaussian", y), ("binomial", yb)]:
    oobs, imps = [], []
    for seed in range(5):
        mdl = (RandomForestRegressor(n_estimators=500, max_features=1 / 3, min_samples_leaf=5, oob_score=True, random_state=seed) if fam == "gaussian" else RandomForestClassifier(n_estimators=500, max_features="sqrt", min_samples_leaf=1, oob_score=True, random_state=seed)).fit(X, yy)
        oobs.append(r2_score(yy, mdl.oob_prediction_) if fam == "gaussian" else roc_auc_score(yy, mdl.oob_decision_function_[:, 1])); imps.append(mdl.feature_importances_)
    e = abs(app["rf"][fam]["oob"] - np.mean(oobs)); rho = spearmanr(app["rf"][fam]["mdi"], np.mean(imps, 0)).statistic
    print(f"   forêt {fam} : OOB application {app['rf'][fam]['oob']:.3f} ; scikit-learn {np.mean(oobs):.3f} (± {np.std(oobs):.3f}) ; corrélation des importances {rho:.2f}")
    rep(f"Forêt {fam} : écart de performance hors sac", e, 0.02); rep(f"Forêt {fam} : 1 − corrélation des importances", 1 - rho, 0.1)
print("TOUT OK" if ok else "ÉCARTS")
