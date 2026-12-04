"""Régression ordinale DatAR contre statsmodels OrderedModel (logit) : seuils, β, ES du modèle, ES sandwich (score analytique de statsmodels),
pondération entière par réplication des lignes ; test de Brant contre une implémentation numpy indépendante (Brant 1990)."""
import json, numpy as np, pathlib, warnings; warnings.filterwarnings("ignore")
import statsmodels.api as sm
from statsmodels.miscmodels.ordinal_model import OrderedModel
from scipy import stats
a = json.load(open(pathlib.Path(__file__).parent / "ordinal_app.json")); worst = 0
def chk(nm, x, y, tol=1e-4):
    global worst; x, y = np.asarray(x, float), np.asarray(y, float); v = float(np.max(np.abs(x - y) / np.maximum(1e-8, np.abs(y)))); worst = max(worst, v if tol <= 1e-4 else 0)
    print(f"  {'ÉCART ' if v > tol else 'ok    '}{nm:34s} {v:.2e}")
for ci, c in enumerate(a):
    X, y = np.array(c["X"], float), np.array(c["y"], int); w = None if c["w"] is None else np.array(c["w"], float); K = y.max() + 1; p = X.shape[1]
    print(f"cas {ci + 1} : n = {len(y)}, K = {K}, p = {p}, poids = {c['wtype']}, grappes = {'oui' if c['cl'] else 'non'}")
    if c["wtype"] in ("none", "int"):
        rep = np.ones(len(y), int) if w is None else w.astype(int); Xr, yr = np.repeat(X, rep, 0), np.repeat(y, rep)
        m = OrderedModel(yr, Xr, distr="logit").fit(method="bfgs", disp=False, maxiter=5000, gtol=1e-10)
        cut = m.params[p:]; th = np.r_[cut[0], cut[0] + np.cumsum(np.exp(cut[1:]))]
        chk("β (OrderedModel)", c["beta"], m.params[:p]); chk("seuils (OrderedModel)", c["theta"], th); chk("log-vraisemblance", [c["ll"]], [m.llf])
        if w is None: chk("ES du modèle β (OrderedModel)", c["seModel"], m.bse[:p], 1e-3)
    # sandwich : bread = inverse du hessien analytique pondéré, meat = scores individuels pondérés (indépendant de DatAR)
    th, b = np.array(c["theta"]), np.array(c["beta"]); ww = np.ones(len(y)) if w is None else w; F = lambda z: 1 / (1 + np.exp(-z)); eta = X @ b
    up = np.where(y < K - 1, th[np.minimum(y, K - 2)] - eta, np.inf); lo = np.where(y > 0, th[np.maximum(y - 1, 0)] - eta, -np.inf)
    def ll_obs(par):
        t, bb = par[:K - 1], par[K - 1:]; e = X @ bb; u = np.where(y < K - 1, t[np.minimum(y, K - 2)] - e, 50); l = np.where(y > 0, t[np.maximum(y - 1, 0)] - e, -50)
        return np.log(F(u) - F(l))
    if c["wtype"] == "real":   # poids non entiers : maximum de vraisemblance pondérée par scipy (départ éloigné)
        from scipy.optimize import minimize
        def nll(par):
            t = np.r_[par[0], par[0] + np.cumsum(np.exp(par[1:K - 1]))]; v = ll_obs(np.r_[t, par[K - 1:]]); return -np.sum(ww * v)
        r = minimize(nll, np.r_[-1, np.zeros(K - 2), np.zeros(p)], method="BFGS", options={"gtol": 1e-9, "maxiter": 10000})
        chk("β pondéré (scipy, ML pondéré)", c["beta"], r.x[K - 1:], 1e-4)
    par = np.r_[th, b]; q = len(par); h = 1e-5; S_ = np.zeros((len(y), q))
    for j in range(q): e = np.zeros(q); e[j] = h; S_[:, j] = (ll_obs(par + e) - ll_obs(par - e)) / (2 * h)
    H = np.zeros((q, q))
    for j in range(q): e = np.zeros(q); e[j] = h; H[:, j] = ((S_ * 0 + ((lambda P: np.array([(ll_obs(P + np.eye(q)[k] * h) - ll_obs(P - np.eye(q)[k] * h)) / (2 * h) for k in range(q)]).T)(par + e)) - (lambda P: np.array([(ll_obs(P + np.eye(q)[k] * h) - ll_obs(P - np.eye(q)[k] * h)) / (2 * h) for k in range(q)]).T)(par - e)) / (2 * h) * ww[:, None]).sum(0)
    B = np.linalg.inv(-H); U = S_ * ww[:, None]
    if c["cl"]:
        cl = np.array(c["cl"]); G = np.unique(cl); Ug = np.array([U[cl == g].sum(0) for g in G]); Mt = Ug.T @ Ug * len(G) / (len(G) - 1)
    else: Mt = U.T @ U
    se = np.sqrt(np.diag(B @ Mt @ B))[K - 1:]; chk("ES sandwich β" + (" (grappes)" if c["cl"] else " (HC0)"), c["se"], se, 1e-3)
    # Brant : modèles binaires 1{Y > k}
    Xc = np.c_[np.ones(len(y)), X]; fits = []
    for k in range(K - 1):
        g = sm.GLM((y > k).astype(float), Xc, family=sm.families.Binomial(), freq_weights=ww).fit(tol=1e-12); fits.append((g.params, g.fittedvalues))
    Wkl = lambda k, l: (Xc * (ww * (np.minimum(fits[k][1], fits[l][1]) - fits[k][1] * fits[l][1]))[:, None]).T @ Xc
    Vkk = [np.linalg.inv(Wkl(k, k)) for k in range(K - 1)]
    VB = np.block([[Vkk[k] @ Wkl(k, l) @ Vkk[l] if k != l else Vkk[k] for l in range(K - 1)] for k in range(K - 1)])
    sel = [k * (p + 1) + 1 + j for k in range(K - 1) for j in range(p)]; VB = VB[np.ix_(sel, sel)]; bs = np.concatenate([f[0][1:] for f in fits])
    D = np.zeros(((K - 2) * p, (K - 1) * p))
    for k in range(K - 2):
        for j in range(p): D[k * p + j, j] = 1; D[k * p + j, (k + 1) * p + j] = -1
    d = D @ bs; chi = float(d @ np.linalg.solve(D @ VB @ D.T, d)); chk("Brant χ² global", [c["brant"]["chi2"]], [chi]); chk("Brant p global", [c["brant"]["p"]], [stats.chi2.sf(chi, (K - 2) * p)])
print(f"Régression ordinale (Python) : écart relatif max (estimations) = {worst:.2e} — {'OK' if worst < 1e-4 else 'ÉCARTS'}")
