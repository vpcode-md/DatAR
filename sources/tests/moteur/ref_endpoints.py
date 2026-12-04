# Référence Python indépendante (boucles explicites) : win ratio, win odds, bénéfice net, variance U (Bebu et Lachin), Finkelstein-Schoenfeld, composites.
import json, numpy as np, pandas as pd
from scipy.stats import norm
app = json.load(open("endpoints_app.json")); d = pd.read_csv("endpoints.csv"); ok = True; n = len(d)
def cmp(i, j):
    a, b = d.iloc[i], d.iloc[j]
    # niveau 1 : décès (délai), comparaison sur le suivi commun
    if a.death and b.death:
        if a.t != b.t: return (1 if a.t > b.t else -1), 0
    elif a.death and not b.death:
        if a.t <= b.t: return -1, 0
    elif b.death and not a.death:
        if b.t <= a.t: return 1, 0
    if a.hosp != b.hosp: return (-1 if a.hosp == 1 else 1), 1
    if not (np.isnan(a.score) or np.isnan(b.score)):
        if a.score - b.score > 5: return 1, 2
        if b.score - a.score > 5: return -1, 2
    return 0, -1
T = d.index[d.g == 1].tolist(); C = d.index[d.g == 0].tolist(); M = np.zeros((len(T), len(C))); lev = np.zeros((3, 2))
for p, i in enumerate(T):
    for q, j in enumerate(C):
        s, l = cmp(i, j); M[p, q] = s
        if s: lev[l, 0 if s > 0 else 1] += 1
W, L = (M == 1).sum(), (M == -1).sum(); N = M.size; tw, tl = W / N, L / N
a, b = (M == 1).mean(1), (M == -1).mean(1); c, e = (M == 1).mean(0), (M == -1).mean(0)
sww = np.var(a, ddof=1) / len(T) + np.var(c, ddof=1) / len(C); sll = np.var(b, ddof=1) / len(T) + np.var(e, ddof=1) / len(C); swl = np.cov(a, b)[0, 1] / len(T) + np.cov(c, e)[0, 1] / len(C)
wr = tw / tl; se = np.sqrt(sww / tw ** 2 + sll / tl ** 2 - 2 * swl / (tw * tl)); nb = tw - tl; wo = (tw + .5 * (1 - tw - tl)) / (tl + .5 * (1 - tw - tl))
U = np.zeros(n)
for i in range(n):
    for j in range(i + 1, n): s, _ = cmp(i, j); U[i] += s; U[j] -= s
Tst = U[d.g == 1].sum(); v = len(T) * len(C) * (U ** 2).sum() / (n * (n - 1)); fsp = 2 * norm.sf(abs(Tst / np.sqrt(v)))
A = app["W"]; vals = [(A["W"], W), (A["L"], L), (A["wr"], wr), (A["seLog"], se), (A["wrLo"], wr * np.exp(-1.959963984540054 * se)), (A["nb"], nb), (A["wo"], wo), (A["fsP"], fsp)]
e1 = max(abs(x - y) for x, y in vals); e2 = np.abs(np.array([[l["w"], l["l"]] for l in A["byLevel"]]) - lev).max()
print(f"Win ratio {wr:.3f} [IC {A['wrLo']:.3f} ; {A['wrHi']:.3f}], bénéfice net {nb:.3f}, win odds {wo:.3f}, Finkelstein-Schoenfeld p = {fsp:.4f}")
for nm, e, tol in [("Win ratio, ES, IC, bénéfice net, win odds, FS", e1, 1e-10), ("Victoires et défaites par niveau", e2, 0), ("ES asymptotique vs bootstrap (relatif)", abs(A["seLog"] - app["bootSe"]) / app["bootSe"], 0.12)]:
    g = e <= tol; ok &= g; print(f"{nm:48s} écart {e:.1e} {'OK' if g else '*** ÉCART ***'}")
anyv = np.where((d.death == 1) | (d.hosp == 1), 1, 0); free = np.where((d.death == 1) & (d.t <= 28), 0, np.clip(28 - d.vent, 0, 28))
rank = 1 + np.array([sum(1 for j in range(n) if j != i and cmp(i, j)[0] > 0) + 0.5 * sum(1 for j in range(n) if j != i and cmp(i, j)[0] == 0) for i in range(n)])
for nm, x, y in [("Composite « au moins un évènement »", app["any"], anyv), ("Jours vivant sans ventilation (J28)", app["free"], free), ("Rang global de Felker", app["rank"], rank)]:
    e = np.abs(np.array(x, float) - y).max(); g = e < 1e-9; ok &= g; print(f"{nm:48s} écart {e:.1e} {'OK' if g else '*** ÉCART ***'}")
print("TOUT OK" if ok else "ÉCARTS")
