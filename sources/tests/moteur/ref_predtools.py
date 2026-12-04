# Références indépendantes : xgboost pred_contribs (TreeSHAP du boosting), valeurs de Shapley par énumération des sous-ensembles
# (forêt, espérance conditionnelle « path-dependent »), courbe de décision et score à points recalculés en numpy.
import json, itertools, math, numpy as np, xgboost as xgb
app = json.load(open("predtools_app.json")); X = np.array(app["X"]); yb = np.array(app["yb"]); yc = np.array(app["yc"]); n, p = X.shape; ok = True
def rep(nm, e, tol):
    global ok; g = e <= tol; ok &= g; print(f"{nm:56s} écart max {e:.1e} {'OK' if g else '*** ÉCART ***'}")
for fam, y in [("binomial", yb), ("gaussian", yc)]:
    a = app["gb_" + fam]; kw = dict(n_estimators=30, learning_rate=0.3, max_depth=3, reg_lambda=1, min_child_weight=1, gamma=0, tree_method="exact", base_score=a["ybar"])
    m = (xgb.XGBClassifier(objective="binary:logistic", **kw) if fam == "binomial" else xgb.XGBRegressor(objective="reg:squarederror", **kw)).fit(X, y)
    c = m.get_booster().predict(xgb.DMatrix(X), pred_contribs=True)
    rep(f"TreeSHAP boosting {fam} vs xgboost pred_contribs", max(np.abs(c[:, :p] - np.array(a["shap"])).max(), np.abs(c[:, p] - a["base"]).max()), 1e-4)
def val(node, x, S):
    if "f" not in node: return node["v"]
    f = node["f"]
    if f in S:
        v = x[f]; go_l = node["dl"] if not np.isfinite(v) else v < node["thr"]
        return val(node["l"] if go_l else node["r"], x, S)
    return (node["l"]["c"] * val(node["l"], x, S) + node["r"]["c"] * val(node["r"], x, S)) / node["c"]
T = app["rf"]["trees"]; F = lambda x, S: np.mean([val(t, x, S) for t in T]); e = 0
for i in range(len(app["rf"]["shap"])):
    x = X[i]
    for j in range(p):
        others = [k for k in range(p) if k != j]; phi = 0
        for r in range(p):
            for S in itertools.combinations(others, r):
                w = math.factorial(r) * math.factorial(p - r - 1) / math.factorial(p); phi += w * (F(x, set(S) | {j}) - F(x, set(S)))
        e = max(e, abs(phi - app["rf"]["shap"][i][j]))
rep("TreeSHAP forêt vs Shapley exact par énumération (40 lignes)", max(e, abs(F(X[0], set()) - app["rf"]["base"])), 1e-12)
pp = np.array(app["dca"]["p"]); e = 0
for c in app["dca"]["curve"]:
    t = c["t"]; pos = pp >= t; tp = (pos & (yb == 1)).sum(); fp = (pos & (yb == 0)).sum(); nb = tp / n - fp / n * t / (1 - t); al = yb.mean() - (1 - yb.mean()) * t / (1 - t); e = max(e, abs(nb - c["nb"]), abs(al - c["all"]))
rep("Courbe de décision (bénéfice net, traiter tous)", e, 1e-12)
P = app["points"]; b = P["beta"]; cols = {"x1": (0, b[1]), "x2": (1, b[2]), "x5": (4, b[5])}; e = 0; cmin = []; rng = []; cat = {}
for t in P["terms"]:
    if t["type"] == "cont":
        j, be = cols[t["name"]]; cuts = t["cuts"]; k = np.searchsorted(cuts, X[:, j], side="right"); W = [np.median(X[k == q, j]) for q in range(len(cuts) + 1)]; cc = [be * w for w in W]
        e = max(e, max(abs(u - v["c"]) for u, v in zip(cc, t["cats"])))
    else: cc = [0, b[4]]
    cat[t["name"]] = cc; cmin.append(min(cc)); rng.append(max(cc) - min(cc))
B = sum(rng) / 20; lp0 = b[0] + sum(cmin); pts = {nm: [round((c - min(cc)) / B) for c in cc] for nm, cc in cat.items()}
e = max(e, abs(B - P["B"]), abs(lp0 - P["lp0"]), max(abs(1 / (1 + math.exp(-(lp0 + B * r["pts"]))) - r["p"]) for r in P["risk"]))
sc = np.zeros(n)
for t in P["terms"]:
    if t["type"] == "cont": j = cols[t["name"]][0]; sc += np.array(pts[t["name"]])[np.searchsorted(t["cuts"], X[:, j], side="right")]
    else: sc += np.array(pts[t["name"]])[X[:, 3].astype(int)]
same = all(int(u) == v for u, v in zip(sc, P["scores"])) and all(pts[t["name"]] == [c["pts"] for c in t["cats"]] for t in P["terms"])
rep(f"Score à points (Sullivan) : constante B, risques{' ; points identiques' if same else ' ; POINTS DIFFÉRENTS'}", e if same else 1, 1e-10)
print("TOUT OK" if ok else "ÉCARTS")
