import numpy as np, pandas as pd, sys
import os as _os, pathlib as _pl
APP = (_pl.Path(__file__).resolve().parents[2] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": _os.environ["CHROME"]} if _os.environ.get("CHROME") else {}
EX = _pl.Path(__file__).resolve().parents[3] / "exemples"
rng = np.random.default_rng(1); n = int(sys.argv[1]) if len(sys.argv) > 1 else 50000
g = rng.choice(["A", "B", "C"], n, p=[.5, .3, .2]); age = np.round(60 + 15 * rng.standard_normal(n)); sexe = rng.choice(["H", "F"], n)
d = {"ID": [f"P{i:06d}" for i in range(n)], "Groupe": g, "Age": age, "Sexe": sexe, "Poids": np.round(75 + 14 * rng.standard_normal(n), 1), "Taille": np.round(170 + 9 * rng.standard_normal(n)),
     "Lactate": np.round(np.abs(2 + rng.standard_normal(n)), 1), "Lactate_J1": np.round(np.abs(1.6 + rng.standard_normal(n)), 1), "Lactate_J3": np.round(np.abs(1.2 + rng.standard_normal(n)), 1),
     "Creat": np.round(np.exp(4.4 + .4 * rng.standard_normal(n))), "CRP": np.round(np.exp(4 + rng.standard_normal(n)), 1), "PAS": np.round(130 + 20 * rng.standard_normal(n)),
     "Diabete": rng.choice(["Oui", "Non"], n, p=[.2, .8]), "HTA": rng.choice(["Oui", "Non"], n), "Choc": rng.choice(["Oui", "Non"], n, p=[.3, .7]), "Deces": rng.choice(["Oui", "Non"], n, p=[.15, .85]),
     "Gravite": rng.choice(["Faible", "Moyenne", "Élevée"], n), "Service": rng.choice([f"S{i}" for i in range(12)], n), "Date_entree": pd.to_datetime("2023-01-01") + pd.to_timedelta(rng.integers(0, 700, n), unit="D"),
     "Duree": rng.integers(1, 60, n), "Score": np.round(30 + 10 * rng.standard_normal(n)), "Hb": np.round(12 + 2 * rng.standard_normal(n), 1), "Plaq": np.round(250 + 80 * rng.standard_normal(n)),
     "Na": np.round(139 + 3 * rng.standard_normal(n)), "K": np.round(4 + .5 * rng.standard_normal(n), 1), "Glyc": np.round(6 + 2 * rng.standard_normal(n), 1), "Temp": np.round(37.5 + .8 * rng.standard_normal(n), 1),
     "FC": np.round(90 + 15 * rng.standard_normal(n)), "SpO2": np.round(95 + 3 * rng.standard_normal(n)), "Commentaire": rng.choice(["RAS", "suivi", "à revoir", None], n)}
df = pd.DataFrame(d); df.loc[rng.random(n) < .08, "Poids"] = np.nan; df.loc[rng.random(n) < .15, "Lactate_J3"] = np.nan
df["Date_entree"] = df.Date_entree.dt.strftime("%d/%m/%Y")
df.to_csv(f"p{n}.csv", sep=";", decimal=",", index=False)
# suivi long : 4 mesures par sujet
m = n // 4; ids = np.repeat(df.ID[:m].values, 4); j = np.tile([0, 1, 3, 7], m); s = np.maximum(0, np.round(6 - .4 * j + 2 * rng.standard_normal(4 * m)))
pd.DataFrame({"ID": ids, "Jour": j, "SOFA": s}).to_csv(f"suivi{n}.csv", sep=";", index=False)
print(df.shape)
