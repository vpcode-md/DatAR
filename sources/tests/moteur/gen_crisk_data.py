# Jeu synthétique de risques concurrents (aucune donnée patient) : délai entier (ex æquo), cause 1 / 2 / censure 0, groupe, covariable, poids, centre.
import numpy as np, pandas as pd, pathlib
rng = np.random.default_rng(20261202); n = 500
centre = rng.choice(list("ABCDE"), n); groupe = rng.integers(0, 2, n); x = np.round(rng.normal(0, 1, n), 3)
cen_eff = {"A": 0, "B": .2, "C": -.2, "D": .4, "E": -.1}
l1 = 0.02 * np.exp(-0.5 * groupe + 0.3 * x + np.array([cen_eff[c] for c in centre])); l2 = 0.015 * np.exp(0.3 * groupe - 0.2 * x)
t1 = rng.exponential(1 / l1); t2 = rng.exponential(1 / l2); c = rng.uniform(5, 90, n)
t = np.minimum(np.minimum(t1, t2), c); st = np.where(t == c, 0, np.where(t1 < t2, 1, 2))
t = np.ceil(t).astype(int); st = np.where((t > 60), 0, st); t = np.minimum(t, 60)
w = np.round(rng.uniform(0.5, 2, n), 3)
lab = np.array(["Censuré", "LATA", "Décès"])[st]
pd.DataFrame({"id": [f"S{i:04d}" for i in range(n)], "centre": centre, "groupe": groupe, "x": x, "poids": w, "delai": t, "statut": st, "issue": lab}).to_csv(pathlib.Path(__file__).with_name("crisk.csv"), index=False, sep=";")
print(pd.Series(st).value_counts())
