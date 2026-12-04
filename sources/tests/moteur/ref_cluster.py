# Références Python : scikit-learn (KMeans, GaussianMixture, DBSCAN, PCA, silhouette, Calinski-Harabasz, Davies-Bouldin, ARI, fiabilité de l'UMAP) et scipy (linkage).
import json, warnings, numpy as np, pandas as pd
from sklearn.cluster import KMeans, DBSCAN
from sklearn.mixture import GaussianMixture
from sklearn.decomposition import PCA
from sklearn.metrics import silhouette_score, calinski_harabasz_score, davies_bouldin_score, adjusted_rand_score
from sklearn.manifold import trustworthiness
from scipy.cluster.hierarchy import linkage, fcluster
import umap
warnings.simplefilter("ignore"); app = json.load(open("cluster_app.json")); Z = pd.read_csv("cluster.csv")[["z1", "z2", "z3", "z4"]].values; ok = True
def rep(nm, e, tol):
    global ok; g = e <= tol; ok &= g; print(f"{nm:46s} écart {e:.1e} {'OK' if g else '*** ÉCART ***'}")
km = KMeans(3, init=Z[:3], n_init=1, tol=0, algorithm="lloyd").fit(Z)
rep("k-means (mêmes centres initiaux) : ARI 1 − …", 1 - adjusted_rand_score(km.labels_, app["km"]["labels"]), 0); rep("k-means : inertie (relatif)", abs(km.inertia_ - app["km"]["inertia"]) / km.inertia_, 1e-10)
best = min((KMeans(3, n_init=1, random_state=s).fit(Z) for s in range(20)), key=lambda m: m.inertia_)
rep("k-means++ (10 départs) : inertie vs meilleur de 20", max(0, app["kmpp"]["inertia"] - best.inertia_) / best.inertia_, 1e-8)
for m in ["ward", "complete", "average", "single"]:
    L = linkage(Z, method=m); h = np.sort(L[:, 2]); lab = fcluster(L, 3, "maxclust")
    rep(f"Hiérarchique {m} : hauteurs de fusion", np.abs(np.array(app[f"h_{m}"]["heights"]) - h).max(), 1e-9); rep(f"Hiérarchique {m} : 3 groupes (1 − ARI)", 1 - adjusted_rand_score(lab, app[f"h_{m}"]["labels3"]), 0)
g0 = np.array(app["gmm"]["initLabels"]); w0 = np.bincount(g0) / len(g0); mu0 = np.array([Z[g0 == c].mean(0) for c in range(3)])
cv0 = [np.cov(Z[g0 == c].T, bias=True) + 1e-6 * np.eye(4) for c in range(3)]
gm = GaussianMixture(3, covariance_type="full", weights_init=w0, means_init=mu0, precisions_init=[np.linalg.inv(c) for c in cv0], tol=1e-10, max_iter=1000).fit(Z)
rep("Mélange gaussien : 1 − ARI", 1 - adjusted_rand_score(gm.predict(Z), app["gmm"]["labels"]), 0); rep("Mélange gaussien : BIC (relatif)", abs(gm.bic(Z) - app["gmm"]["bic"]) / abs(gm.bic(Z)), 1e-8)
db = DBSCAN(eps=0.9, min_samples=5).fit(Z); rep("DBSCAN : étiquettes identiques (écarts)", float((db.labels_ != np.array(app["db"]["labels"])).sum()), 0)
lab = np.array(app["km"]["labels"])
rep("Silhouette", abs(silhouette_score(Z, lab) - app["sil"]), 1e-12); rep("Calinski-Harabasz (relatif)", abs(calinski_harabasz_score(Z, lab) - app["chdb"]["ch"]) / app["chdb"]["ch"], 1e-12)
rep("Davies-Bouldin", abs(davies_bouldin_score(Z, lab) - app["chdb"]["db"]), 1e-12); rep("Indice de Rand ajusté", abs(adjusted_rand_score(lab, app["h_ward"]["labels3"]) - app["ari"]), 1e-12)
p = PCA(3).fit(Z); sc = p.transform(Z)[:20]
rep("ACP : variance expliquée", np.abs(p.explained_variance_ratio_ - np.array(app["pca"]["ratio"][:3])).max(), 1e-10); rep("ACP : scores (au signe près)", np.abs(np.abs(sc) - np.abs(np.array(app["pca"]["scores"]))).max(), 1e-9)
ta = trustworthiness(Z, np.array(app["umap"]), n_neighbors=15); tu = np.mean([trustworthiness(Z, umap.UMAP(n_neighbors=15, min_dist=0.1, random_state=s).fit_transform(Z), n_neighbors=15) for s in range(3)])
print(f"   UMAP : fiabilité (trustworthiness) application {ta:.3f}, umap-learn {tu:.3f}"); rep("UMAP : écart de fiabilité", abs(ta - tu), 0.02)
print("TOUT OK" if ok else "ÉCARTS")
