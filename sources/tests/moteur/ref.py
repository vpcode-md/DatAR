import json, numpy as np, warnings
from scipy import stats
from statsmodels.stats.contingency_tables import mcnemar, cochrans_q
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
warnings.filterwarnings("ignore")
C = json.load(open("cases.json")); out = []
def rel(a, b):
    if a is None or b is None: return float("nan")
    a, b = float(a), float(b)
    if a == b: return 0.0
    return abs(a - b) / max(abs(b), 1e-300)
worst = {}
def chk(name, app, ref):
    e = rel(app, ref); worst[name] = max(worst.get(name, 0), e if e == e else 9); 
    if not (e < 1e-5): print("  ÉCART", name, app, ref, e)
for c in C:
    k = c["kind"]
    if k == "paired":
        x, y = np.array(c["x"]), np.array(c["y"])
        r = stats.ttest_rel(x, y); chk("t apparié t", c["t"]["t"], r.statistic); chk("t apparié p", c["t"]["p"], r.pvalue)
        w = stats.wilcoxon(x, y)  # auto, zero_method wilcox, correction False
        chk(f"Wilcoxon W", c["w"]["W"], w.statistic); chk(f"Wilcoxon p ({c['w'].get('method','')[:6]}, n={c['n']}, ex={c['ties']}, 0={c['zeros']})", c["w"]["p"], w.pvalue)
    elif k == "mcnemar":
        x, y = np.array(c["x"]), np.array(c["y"]); t = [[np.sum((x==1)&(y==1)), np.sum((x==1)&(y==0))],[np.sum((x==0)&(y==1)), np.sum((x==0)&(y==0))]]
        b, cc = t[0][1], t[1][0]; r = mcnemar(t, exact=(b+cc) < 25, correction=True); chk("McNemar p", c["r"]["p"], r.pvalue)
    elif k == "rm":
        cols = [np.array(v) for v in c["cols"]]
        f = stats.friedmanchisquare(*cols); chk("Friedman Q", c["f"]["Q"], f.statistic); chk("Friedman p", c["f"]["p"], f.pvalue)
        q = cochrans_q(np.array(c["bin"]).T, return_object=True); chk("Cochran Q", c["q"]["Q"], q.statistic); chk("Cochran p", c["q"]["p"], q.pvalue)
        from statsmodels.stats.anova import AnovaRM; import pandas as pd
        d = pd.DataFrame([{"s": i, "t": j, "v": c["cols"][j][i]} for j in range(c["k"]) for i in range(c["n"])])
        a = AnovaRM(d, "v", "s", within=["t"]).fit().anova_table; chk("ANOVA RM F", c["a"]["F"], a["F Value"].iloc[0]); chk("ANOVA RM p", c["a"]["p"], a["Pr > F"].iloc[0])
    elif k == "welch":
        pass
    elif k == "mwu":
        r = stats.mannwhitneyu(c["a"], c["b"], alternative="two-sided"); chk(f"Mann-Whitney p ({len(c['a'])}×{len(c['b'])})", c["r"]["p"], r.pvalue)
    elif k == "logit":
        from sklearn.metrics import roc_auc_score
        import statsmodels.api as sm; m = sm.Logit(c["y"], sm.add_constant(np.array(c["x"]))).fit(disp=0)
        chk("logistique β", c["beta"][1], m.params[1]); chk("logistique IC", c["ci"][1][0], np.exp(m.conf_int()[1][0])); 
        try: chk("AUC", c["auc"], roc_auc_score(c["y"], m.predict()))
        except Exception as e: print("sklearn absent", e)
    elif k == "logit2":
        print("  logistique à grande constante : séparation =", c["sep"], "convergé =", c["conv"], "β0 =", round(c["beta"][0], 2))
print("\nÉcart relatif maximal par indicateur :")
for k_, v in worst.items(): print(f"  {k_:55s} {v:.2e}")
