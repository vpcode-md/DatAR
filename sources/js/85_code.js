// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Génération de code R et Python reproduisant exactement chaque analyse
   (mêmes règles de choix des tests, mêmes filtres, mêmes seuils).
   Les scripts lisent le classeur exporté par l'application (XLSX complet).
   ===================================================================== */
const R_HELPERS = String.raw`
suppressPackageStartupMessages({ library(readxl); library(dplyr) })
ALPHA <- __ALPHA__; WELCH_TOUJOURS <- __WELCH__   # paramètres identiques à l'application
NA_CODES <- c("", "NA", "N/A", "#N/A", "NaN", "nan", "ND", "nd", "N.D.", "NR", "nr", "N.R.", "NC", "nc", "N.C.", ".", "-", "—", "null", "None", "none", "na")
lire <- function(feuille) read_excel(fichier, sheet = feuille, col_types = "text", na = NA_CODES)   # tout en texte, comme l'application
arr <- function(v, d) sign(v) * floor(abs(v) * 10^d * (1 + 1e-12) + 0.5) / 10^d   # arrondi « demi vers le haut », comme l'application
fmt_n <- function(x, d = 1) vapply(x, function(v) if (is.na(v) || !is.finite(v)) "—" else { s <- formatC(arr(v, d), format = "f", digits = d, decimal.mark = __DEC__); if (arr(v, d) == 0) s <- sub("^-", "", s); sub("^-", "−", s) }, "")
fmt_p <- function(p) vapply(p, function(q) if (is.na(q)) "—" else if (q < 0.001) __PLT__ else fmt_n(q, if (q < 0.1) 3 else 2), "")
num <- function(x) suppressWarnings(as.numeric(gsub(",", ".", gsub("\\s", "", as.character(x)))))
chr <- function(x) { x <- trimws(as.character(x)); x[x %in% NA_CODES] <- NA; x }
sw_p <- function(x) { x <- x[is.finite(x)]; if (length(x) < 3 || length(x) > 5000 || length(unique(x)) < 2) return(NA_real_); shapiro.test(x)$p.value }
normal_all <- function(lst) { p <- sapply(lst, sw_p); all(!is.na(p) & p >= ALPHA) }
levene_bf <- function(lst) { lst <- lst[sapply(lst, length) > 0]; if (length(lst) < 2) return(NA_real_); y <- unlist(lst); g <- factor(rep(seq_along(lst), sapply(lst, length)))
  z <- abs(y - ave(y, g, FUN = median)); if (sum(sapply(lst, length)) - length(lst) < 1) return(NA_real_); anova(lm(z ~ g))[["Pr(>F)"]][1] }   # Brown-Forsythe
tab_test <- function(tab) {
  tab <- tab[rowSums(tab) > 0, colSums(tab) > 0, drop = FALSE]
  if (nrow(tab) < 2 || ncol(tab) < 2) return(list(p = NA_real_, test = NA_character_))
  ch <- suppressWarnings(chisq.test(tab, correct = FALSE))
  if (min(ch$expected) >= 5) return(list(p = ch$p.value, test = "Chi-2"))
  if (all(dim(tab) == 2)) return(list(p = fisher.test(tab)$p.value, test = "Fisher exact"))
  set.seed(20240101); list(p = fisher.test(tab, simulate.p.value = TRUE, B = 10000)$p.value, test = "Fisher (Monte-Carlo, B = 10000)")
}
mw_test <- function(a, b) { ties <- length(unique(c(a, b))) < length(c(a, b)); wilcox.test(a, b, exact = (!ties && min(length(a), length(b)) <= 8), correct = TRUE) }   # exact si un groupe ≤ 8 sans ex æquo (règle de scipy)
choix_test <- function(lst) {   # même règle que l'application
  if (any(sapply(lst, length) < 2)) return(NA_character_)
  nm <- all(sapply(lst, length) >= 3) && normal_all(lst)
  if (nm) { lev <- levene_bf(lst); het <- WELCH_TOUJOURS || (!is.na(lev) && lev < ALPHA)
    if (length(lst) == 2) return(if (het) "welch" else "student"); return(if (het) "welch_anova" else "anova") }
  if (length(lst) == 2) "mwu" else "kruskal"
}
run_test <- function(lst, test) {
  y <- unlist(lst); g <- factor(rep(seq_along(lst), sapply(lst, length)))
  switch(test, student = { r <- t.test(lst[[1]], lst[[2]], var.equal = TRUE); list(p = r$p.value, stat = sprintf("t(%s) = %s", fmt_n(r$parameter, 1), fmt_n(r$statistic, 2)), diff = r$conf.int, est = unname(diff(rev(r$estimate)))) },
    welch = { r <- t.test(lst[[1]], lst[[2]], var.equal = FALSE); list(p = r$p.value, stat = sprintf("t(%s) = %s", fmt_n(r$parameter, 1), fmt_n(r$statistic, 2)), diff = r$conf.int, est = unname(diff(rev(r$estimate)))) },
    mwu = { r <- mw_test(lst[[1]], lst[[2]]); U <- sum(rank(c(lst[[1]], lst[[2]]))[seq_along(lst[[1]])]) - length(lst[[1]]) * (length(lst[[1]]) + 1) / 2; list(p = r$p.value, stat = paste("U =", fmt_n(U, 1)), rrb = 2 * U / (length(lst[[1]]) * length(lst[[2]])) - 1) },
    anova = { r <- oneway.test(y ~ g, var.equal = TRUE); list(p = r$p.value, stat = sprintf("F(%s, %s) = %s", r$parameter[1], r$parameter[2], fmt_n(r$statistic, 2))) },
    welch_anova = { r <- oneway.test(y ~ g, var.equal = FALSE); list(p = r$p.value, stat = sprintf("F(%s, %s) = %s", r$parameter[1], fmt_n(r$parameter[2], 1), fmt_n(r$statistic, 2))) },
    kruskal = { r <- kruskal.test(y ~ g); list(p = r$p.value, stat = sprintf("H(%s) = %s", r$parameter, fmt_n(r$statistic, 2))) })
}
cont_test <- function(lst) { lst <- lapply(lst, function(x) x[is.finite(x)]); te <- choix_test(lst); if (is.na(te)) return(list(p = NA_real_, test = NA_character_)); list(p = run_test(lst, te)$p, test = te) }
wilson <- function(k, n) if (n == 0) c(NA, NA) else as.numeric(prop.test(k, n, correct = FALSE)$conf.int)
kappa_c <- function(a, b) { ok <- !is.na(a) & !is.na(b); a <- a[ok]; b <- b[ok]; n <- length(a); lv <- union(a, b); po <- mean(a == b)
  pe <- sum(sapply(lv, function(l) mean(a == l) * mean(b == l))); k <- (po - pe) / (1 - pe); se <- sqrt(po * (1 - po) / (n * (1 - pe)^2)); c(kappa = k, bas = k - 1.96 * se, haut = k + 1.96 * se, accord = po, n = n) }
cont_cell <- function(x, use_mean, d) { x <- x[is.finite(x)]; if (!length(x)) return("—"); if (use_mean) paste0(fmt_n(mean(x), d), " ± ", fmt_n(sd(x), d)) else paste0(fmt_n(median(x), d), " [", fmt_n(quantile(x, .25, type = 7), d), " ; ", fmt_n(quantile(x, .75, type = 7), d), "]") }
`;
const PY_HELPERS = String.raw`
import numpy as np, pandas as pd, warnings
from scipy import stats
warnings.filterwarnings("ignore", category=RuntimeWarning)
ALPHA, WELCH_TOUJOURS = __ALPHA__, __WELCH__   # paramètres identiques à l'application
DEC = __DEC__
NA_CODES = ["", "NA", "N/A", "#N/A", "NaN", "nan", "ND", "nd", "N.D.", "NR", "nr", "N.R.", "NC", "nc", "N.C.", ".", "-", "—", "null", "None", "none", "na"]
def lire(feuille):   # tout en texte, comme l'application (évite « 1.0 » au lieu de « 1 »)
    d = pd.read_excel(fichier, sheet_name=feuille, dtype=str, na_values=NA_CODES, keep_default_na=True)
    return d.apply(lambda s: s.str.strip() if s.dtype == object else s)
def fmt_n(x, d=1):
    try: x = float(x)
    except (TypeError, ValueError): return "—"
    if not np.isfinite(x): return "—"
    x = np.sign(x) * np.floor(abs(x) * 10 ** d * (1 + 1e-12) + 0.5) / 10 ** d   # arrondi « demi vers le haut », comme l'application
    s = f"{x:.{d}f}"
    if float(s) == 0: s = s.lstrip("-")
    return s.replace(".", DEC).replace("-", "−")
def fmt_p(p):
    if p is None or not np.isfinite(p): return "—"
    return __PLT__ if p < 0.001 else fmt_n(p, 3 if p < 0.1 else 2)
def num(s): return pd.to_numeric(pd.Series(s).astype(str).str.replace(r"\s", "", regex=True).str.replace(",", ".", regex=False), errors="coerce")
def chr_(s): s = pd.Series(s).astype(object); return s.where(s.notna() & ~s.astype(str).str.strip().isin(NA_CODES)).map(lambda v: v if pd.isna(v) else str(v).strip())
def sw_p(x):
    x = np.asarray(x, float); x = x[np.isfinite(x)]
    if len(x) < 3 or len(x) > 5000 or len(np.unique(x)) < 2: return np.nan
    return stats.shapiro(x).pvalue
def normal_all(lst): return all(np.isfinite(p) and p >= ALPHA for p in map(sw_p, lst))
def levene_bf(lst):
    lst = [x for x in lst if len(x)]
    return stats.levene(*lst, center="median").pvalue if len(lst) >= 2 and sum(map(len, lst)) - len(lst) >= 1 else np.nan
def tab_test(tab):
    tab = np.asarray(tab); tab = tab[tab.sum(1) > 0][:, tab.sum(0) > 0] if tab.size else tab
    if tab.ndim < 2 or tab.shape[0] < 2 or tab.shape[1] < 2: return np.nan, None
    chi2, p, dof, exp = stats.chi2_contingency(tab, correction=False)
    if exp.min() >= 5: return p, "Chi-2"
    if tab.shape == (2, 2): return stats.fisher_exact(tab)[1], "Fisher exact"
    rng = np.random.default_rng(20240101); rows = np.repeat(np.arange(tab.shape[0]), tab.sum(1)); cols = np.concatenate([np.repeat(np.arange(tab.shape[1]), r) for r in tab])
    from scipy.special import gammaln
    lp = lambda t: gammaln(t.sum(1)+1).sum() + gammaln(t.sum(0)+1).sum() - gammaln(t.sum()+1) - gammaln(t+1).sum()
    obs, cnt = lp(tab), 0
    for _ in range(10000):
        t = np.zeros_like(tab); np.add.at(t, (rows, rng.permutation(cols)), 1); cnt += lp(t) <= obs + 1e-7
    return (cnt + 1) / 10001, "Fisher (Monte-Carlo, B = 10000)"
def choix_test(lst):   # même règle que l'application
    if any(len(x) < 2 for x in lst): return None
    if all(len(x) >= 3 for x in lst) and normal_all(lst):
        lev = levene_bf(lst); het = WELCH_TOUJOURS or (np.isfinite(lev) and lev < ALPHA)
        return ("welch" if het else "student") if len(lst) == 2 else ("welch_anova" if het else "anova")
    return "mwu" if len(lst) == 2 else "kruskal"
def run_test(lst, test):
    if test in ("student", "welch"):
        r = stats.ttest_ind(lst[0], lst[1], equal_var=test == "student"); ci = r.confidence_interval()
        return {"p": r.pvalue, "stat": f"t({fmt_n(r.df, 1)}) = {fmt_n(r.statistic, 2)}", "diff": (ci.low, ci.high), "est": lst[0].mean() - lst[1].mean()}
    if test == "mwu":
        r = stats.mannwhitneyu(lst[0], lst[1], alternative="two-sided"); return {"p": r.pvalue, "stat": f"U = {fmt_n(r.statistic, 1)}", "rrb": 2 * r.statistic / (len(lst[0]) * len(lst[1])) - 1}
    if test == "anova": r = stats.f_oneway(*lst); return {"p": r.pvalue, "stat": f"F({len(lst) - 1}, {sum(map(len, lst)) - len(lst)}) = {fmt_n(r.statistic, 2)}"}
    if test == "welch_anova":
        from statsmodels.stats.oneway import anova_oneway
        r = anova_oneway(lst, use_var="unequal"); return {"p": r.pvalue, "stat": f"F({fmt_n(r.df_num, 0)}, {fmt_n(r.df_denom, 1)}) = {fmt_n(r.statistic, 2)}"}
    r = stats.kruskal(*lst); return {"p": r.pvalue, "stat": f"H({len(lst) - 1}) = {fmt_n(r.statistic, 2)}"}
def cont_test(lst):
    lst = [np.asarray(x, float)[np.isfinite(np.asarray(x, float))] for x in lst]; te = choix_test(lst)
    return (np.nan, None) if te is None else (run_test(lst, te)["p"], te)
def wilson(k, n):
    if n == 0: return (np.nan, np.nan)
    r = stats.binomtest(int(k), int(n)).proportion_ci(method="wilson"); return (r.low, r.high)
def kappa_c(a, b):
    ok = a.notna() & b.notna(); a, b = a[ok].astype(str).values, b[ok].astype(str).values; n = len(a); lv = sorted(set(a) | set(b)); po = (a == b).mean()
    pe = sum((a == l).mean() * (b == l).mean() for l in lv); k = (po - pe) / (1 - pe); se = np.sqrt(po * (1 - po) / (n * (1 - pe) ** 2)); return k, k - 1.96 * se, k + 1.96 * se, po, n
def cont_cell(x, use_mean, d):
    x = np.asarray(x, float); x = x[np.isfinite(x)]
    if not len(x): return "—"
    if use_mean: return f"{fmt_n(x.mean(), d)} ± {fmt_n(x.std(ddof=1), d)}"
    return f"{fmt_n(np.median(x), d)} [{fmt_n(np.quantile(x, .25), d)} ; {fmt_n(np.quantile(x, .75), d)}]"
`;
/* Blocs d'aides ajoutés seulement si une analyse du script en a besoin. */
const R_EXTRA = {
  crisk: String.raw`
suppressPackageStartupMessages(library(survival))
gray_test <- function(t, m, g, s = NULL) {   # test de Gray (1988), rho = 0, stratifiable : m = 1 évènement d'intérêt, 2 concurrent, 0 censure (même calcul que cmprsk::cuminc et l'application)
  lv <- unique(g); ng <- length(lv); ng1 <- ng - 1; sc <- numeric(ng1); V <- matrix(0, ng1, ng1); if (is.null(s)) s <- rep("_", length(t))
  for (st in unique(s)) { k0 <- which(s == st); o <- k0[order(t[k0])]; y <- t[o]; mm <- m[o]; ig <- match(g[o], lv); n <- length(o)
    rs <- tabulate(ig, ng); f1m <- f1 <- v3 <- numeric(ng); skmm <- skm <- rep(1, ng); v2 <- matrix(0, ng1, ng); cc <- A <- matrix(0, ng, ng); vs <- matrix(0, ng1, ng1); fm <- f <- 0; l <- 1
    while (l <= n) { u <- l; while (u < n && y[u + 1] == y[l]) u <- u + 1
      d <- matrix(0, 3, ng); for (i in l:u) d[mm[i] + 1, ig[i]] <- d[mm[i] + 1, ig[i]] + 1; nd1 <- sum(d[2, ]); nd2 <- sum(d[3, ])
      if (nd1 + nd2 > 0) { tr <- 0; tq <- 0
        for (k in 1:ng) if (rs[k] > 0) { skm[k] <- skmm[k] * (rs[k] - d[2, k] - d[3, k]) / rs[k]; f1[k] <- f1m[k] + skmm[k] * d[2, k] / rs[k]; tr <- tr + rs[k] / skmm[k]; tq <- tq + rs[k] * (1 - f1m[k]) / skmm[k] }
        f <- if (tr > 0) fm + nd1 / tr else fm; A[] <- 0
        for (i in 1:ng) { if (rs[i] <= 0) next; t1 <- rs[i] / skmm[i]; A[i, i] <- if (tr > 0) t1 * (1 - t1 / tr) else 0; if (A[i, i] != 0 && 1 - fm > 0) cc[i, i] <- cc[i, i] + A[i, i] * nd1 / (tr * (1 - fm))
          if (i < ng) for (j in (i + 1):ng) { if (rs[j] <= 0) next; A[i, j] <- if (tr > 0) -t1 * rs[j] / (skmm[j] * tr) else 0; if (A[i, j] != 0 && 1 - fm > 0) cc[i, j] <- cc[i, j] + A[i, j] * nd1 / (tr * (1 - fm)) } }
        A[lower.tri(A)] <- t(A)[lower.tri(A)]; cc[lower.tri(cc)] <- t(cc)[lower.tri(cc)]
        for (i in seq_len(ng1)) if (rs[i] > 0 && tq > 0) sc[i] <- sc[i] + d[2, i] - nd1 * rs[i] * (1 - f1m[i]) / (skmm[i] * tq)
        if (nd1 > 0) for (k in 1:ng) { if (rs[k] <= 0) next; t4 <- if (skm[k] > 0) 1 - (1 - f) / skm[k] else 1; t5 <- if (nd1 > 1 && tr * skmm[k] - 1 != 0) 1 - (nd1 - 1) / (tr * skmm[k] - 1) else 1
          t3 <- if (tr * rs[k] > 0) t5 * skmm[k] * nd1 / (tr * rs[k]) else 0; v3[k] <- v3[k] + t4^2 * t3
          for (i in seq_len(ng1)) { t1 <- A[i, k] - t4 * cc[i, k]; v2[i, k] <- v2[i, k] + t1 * t4 * t3; for (j in seq_len(i)) vs[i, j] <- vs[i, j] + t1 * (A[j, k] - t4 * cc[j, k]) * t3 } }
        if (nd2 > 0) for (k in 1:ng) { if (skm[k] <= 0 || d[3, k] <= 0) next; t4 <- (1 - f) / skm[k]; t5 <- if (d[3, k] > 1 && rs[k] - 1 > 0) 1 - (d[3, k] - 1) / (rs[k] - 1) else 1
          t3 <- t5 * skmm[k]^2 * d[3, k] / rs[k]^2; v3[k] <- v3[k] + t4^2 * t3
          for (i in seq_len(ng1)) { t1 <- t4 * cc[i, k]; v2[i, k] <- v2[i, k] - t1 * t4 * t3; for (j in seq_len(i)) vs[i, j] <- vs[i, j] + t1 * t4 * cc[j, k] * t3 } } }
      if (u < n) { for (i in l:u) rs[ig[i]] <- rs[ig[i]] - 1; if (nd1 + nd2 > 0) { fm <- f; f1m <- f1; skmm <- skm } }
      l <- u + 1 }
    for (i in seq_len(ng1)) for (j in seq_len(i)) vs[i, j] <- vs[i, j] + sum(cc[i, ] * cc[j, ] * v3 + cc[i, ] * v2[j, ] + cc[j, ] * v2[i, ])
    vs[upper.tri(vs)] <- t(vs)[upper.tri(vs)]; V <- V + vs }
  chi2 <- drop(t(sc) %*% solve(V, sc)); c(chi2 = chi2, ddl = ng1, p = pchisq(chi2, ng1, lower.tail = FALSE)) }
cif_ligne <- function(sub, nom, temps_t, d) {   # incidence cumulée d'Aalen-Johansen, IC 95 % « log » (survfit multi-états, erreur-type par jackknife infinitésimal)
  f <- survfit(Surv(.t, .ev) ~ 1, data = sub, id = .id, weights = .w); s <- summary(f, times = temps_t, extend = TRUE); j1 <- match("interet", f$states); j2 <- match("concurrent", f$states)
  cel <- function(j) ifelse(s$pstate[, j] > 0, paste0(fmt_n(100 * s$pstate[, j], d), " [", fmt_n(100 * s$lower[, j], d), " ; ", fmt_n(100 * s$upper[, j], d), "]"), "0")
  rbind(c(Groupe = nom, N = nrow(sub), Interet = sum(sub$.m == 1), Concurrent = sum(sub$.m == 2), setNames(cel(j1), paste("Incidence à", temps_t))),
        c(Groupe = "  évènement concurrent", N = "", Interet = "", Concurrent = "", setNames(cel(j2), paste("Incidence à", temps_t)))) }
hr_tab2 <- function(m) { co <- coef(m); se <- sqrt(diag(vcov(m))); z <- qnorm(.975); lo <- exp(co - z * se); hi <- exp(co + z * se); k <- adec(lo, hi, 2)
  fk <- function(x) mapply(fmt_n, x, k); data.frame(facteur = names(co), HR = fk(exp(co)), IC95 = paste0("[", fk(lo), " ; ", fk(hi), "]"), p = sapply(2 * pnorm(-abs(co / se)), fmt_p), row.names = NULL) }
`,
  mx: String.raw`
mx_print <- function(b, V, labs, terms, ratio, d, eff, dfs = NULL) {   # estimations [IC 95 %] et tests de Wald par terme (comme l'application) ; dfs : ddl inter/intra (modèle linéaire mixte)
  se <- sqrt(diag(V)); ddl <- if (is.null(dfs)) rep(Inf, length(b)) else ifelse(dfs$within, dfs$dfW, dfs$dfB); q <- qt(.975, ddl)
  lo <- b - q * se; hi <- b + q * se; p <- 2 * pt(-abs(b / se), ddl)
  if (ratio) { e <- exp(cbind(b, lo, hi)); k <- adec(e[, 2], e[, 3], 2) } else { e <- cbind(b, lo, hi); k <- adec(lo, hi, d) }
  out <- NULL
  for (tm in unique(terms)) { j <- which(terms == tm)
    if (length(j) > 1) { W <- drop(t(b[j]) %*% solve(V[j, j]) %*% b[j])
      if (is.null(dfs)) out <- rbind(out, c(tm, paste0("chi2(", length(j), ") = ", fmt_n(W, 2)), fmt_p(pchisq(W, length(j), lower.tail = FALSE))))
      else { dd <- if (any(dfs$within[j])) dfs$dfW else dfs$dfB; out <- rbind(out, c(tm, paste0("F(", length(j), ", ", dd, ") = ", fmt_n(W / length(j), 2)), fmt_p(pf(W / length(j), length(j), dd, lower.tail = FALSE)))) } }
    for (i in j) out <- rbind(out, c(labs[i], paste0(fmt_n(e[i, 1], k[i]), " [", fmt_n(e[i, 2], k[i]), " ; ", fmt_n(e[i, 3], k[i]), "]"), fmt_p(p[i]))) }
  colnames(out) <- c("Terme", eff, "p"); print(as.data.frame(out), right = FALSE, row.names = FALSE); invisible(out) }
mx_ddl <- function(X1, id) {   # ddl « inter/intra-sujets » de nlme : colonne variant à l'intérieur d'un sujet → N − n_sujets − p_intra, sinon n_sujets − p_inter − 1
  w <- apply(X1, 2, function(x) any(tapply(x, id, function(v) diff(range(v)) > 1e-12))); m <- length(unique(id))
  list(within = w[-1], dfW = nrow(X1) - m - sum(w[-1]), dfB = m - sum(!w[-1]) - 1) }
`,
  gee: String.raw`
gee_app <- function(y, X, id, fam = "gaussian", corstr = "exchangeable") {   # GEE (Liang et Zeger) comme statsmodels : échelle et corrélation par les moments (ddl = p), variance robuste (sandwich) ; geepack::geeglm est l'équivalent usuel
  lf <- switch(fam, gaussian = gaussian(), binomial = binomial(), poisson = poisson()); g <- split(seq_along(y), factor(id, levels = unique(id))); p <- ncol(X); N <- length(y)
  parts <- function(b) { eta <- drop(X %*% b); mu <- lf$linkinv(eta); a <- sqrt(lf$variance(mu)); r <- (y - mu) / a; phi <- sum(r^2) / (N - p); alpha <- 0
    if (corstr == "exchangeable") { pr <- sum(sapply(g, function(i) (sum(r[i])^2 - sum(r[i]^2)) / 2)); np <- sum(sapply(g, function(i) length(i) * (length(i) - 1) / 2)); if (np > p) alpha <- pr / phi / (np - p) }
    B <- matrix(0, p, p); U <- rep(0, p); Mm <- matrix(0, p, p)
    for (i in g) { n <- length(i); Ri <- solve((1 - alpha) * diag(n) + alpha); D <- X[i, , drop = FALSE] * lf$mu.eta(eta[i]) / a[i]; u <- drop(t(D) %*% Ri %*% r[i])
      B <- B + t(D) %*% Ri %*% D; U <- U + u; Mm <- Mm + u %o% u }
    list(B = B, U = U, M = Mm, alpha = alpha, phi = phi) }
  b <- coef(glm.fit(X, y, family = lf))
  for (it in 1:100) { P <- parts(b); d <- solve(P$B, P$U); b <- b + d; if (max(abs(d)) < 1e-10) break }
  P <- parts(b); Bi <- solve(P$B); list(b = b, V = Bi %*% P$M %*% Bi, alpha = P$alpha, phi = if (fam == "gaussian") P$phi else 1) }
`,
  glmm: String.raw`
glmm_agq <- function(y, X, id, fam = "binomial", K = 15) {   # intercept aléatoire, maximum de vraisemblance par quadrature de Gauss-Hermite adaptative (comme l'application ; lme4::glmer(nAGQ = K) en est l'équivalent)
  g <- split(seq_along(y), factor(id, levels = unique(id))); p <- ncol(X)
  j <- seq_len(K - 1); Jm <- matrix(0, K, K); Jm[cbind(j, j + 1)] <- Jm[cbind(j + 1, j)] <- sqrt(j / 2); ev <- eigen(Jm, symmetric = TRUE); gx <- ev$values; gw <- sqrt(pi) * ev$vectors[1, ]^2
  mu <- function(e) if (fam == "binomial") plogis(e) else exp(e); vr <- function(m) if (fam == "binomial") m * (1 - m) else m
  lf <- function(yy, e) if (fam == "binomial") dbinom(yy, 1, plogis(e), log = TRUE) else dpois(yy, exp(e), log = TRUE)
  nll <- function(par) { b <- par[1:p]; s <- exp(par[p + 1]); eta <- drop(X %*% b)
    -sum(sapply(g, function(i) { u <- 0
      for (k in 1:50) { e <- eta[i] + s * u; du <- (s * sum(y[i] - mu(e)) - u) / (-s^2 * sum(vr(mu(e))) - 1); u <- u - du; if (abs(du) < 1e-10) break }
      sd <- 1 / sqrt(1 + s^2 * sum(vr(mu(eta[i] + s * u)))); v <- u + sqrt(2) * sd * gx
      h <- sapply(v, function(vv) sum(lf(y[i], eta[i] + s * vv))) - v^2 / 2 + log(gw) + gx^2; mx <- max(h); mx + log(sum(exp(h - mx))) + log(sqrt(2) * sd) - 0.5 * log(2 * pi) })) }
  par <- c(coef(glm.fit(X, y, family = if (fam == "binomial") binomial() else poisson())), 0)
  par <- optim(par, nll, method = "BFGS", control = list(reltol = 1e-12, maxit = 1000, parscale = c(1 / pmax(1, apply(abs(X), 2, max)), 1)))$par
  gr <- function(x, h = 1e-5) sapply(seq_along(x), function(k) { a <- b <- x; a[k] <- a[k] + h; b[k] <- b[k] - h; (nll(a) - nll(b)) / (2 * h) })
  for (k in 1:5) { H <- optimHess(par, nll); st <- solve(H, gr(par)); if (max(abs(st)) < 1e-9) break; par <- par - st }   # affinage par Newton
  V <- solve(optimHess(par, nll)); list(b = par[1:p], V = V[1:p, 1:p, drop = FALSE], sigma = exp(par[p + 1]), ll = -nll(par)) }
`,
  mi: String.raw`
mi_simple <- function(X, types, m = 20, maxit = 10, seed = 20240101, donors = 5, pred = NULL) {   # équations chaînées autonomes (R de base + nnet) : PMM bayésien, logistique, multinomiale
  miss <- is.na(X); K <- sapply(seq_along(X), function(l) if (types[l] == "cat") max(X[[l]], na.rm = TRUE) + 1 else 0)
  preds <- function(cur, j) { P <- NULL; for (l in seq_along(cur)) { if (l == j || (!is.null(pred) && !(l %in% pred[[j]]))) next; P <- cbind(P, if (types[l] == "cat") sapply(seq_len(K[l] - 1), function(v) as.numeric(cur[[l]] == v)) else cur[[l]]) }; cbind(1, P) }
  rmv <- function(b, V) b + drop(t(chol(V + diag(1e-10, length(b)))) %*% rnorm(length(b)))
  set.seed(seed); out <- vector("list", m)
  for (c in seq_len(m)) {
    cur <- lapply(X, function(x) { o <- x[!is.na(x)]; x[is.na(x)] <- o[sample.int(length(o), sum(is.na(x)), replace = TRUE)]; x })
    for (it in seq_len(if (any(miss)) maxit else 0)) for (j in seq_along(cur)) { im <- miss[, j]; if (!any(im)) next
      Z <- preds(cur, j); io <- !im; y <- X[[j]][io]; Zo <- Z[io, , drop = FALSE]; Zm <- Z[im, , drop = FALSE]
      if (types[j] == "cont") { V <- solve(crossprod(Zo)); b <- drop(V %*% crossprod(Zo, y)); ddl <- sum(io) - ncol(Zo)
        s <- sqrt(sum((y - Zo %*% b)^2) / ddl) * sqrt(ddl / rchisq(1, ddl)); bs <- rmv(b, V * s^2); yo <- drop(Zo %*% b)
        cur[[j]][im] <- sapply(drop(Zm %*% bs), function(t) { d <- order(abs(yo - t))[seq_len(min(donors, length(yo)))]; y[d[sample.int(length(d), 1)]] })
      } else if (types[j] == "bin") { f <- suppressWarnings(glm(y ~ Zo - 1, family = binomial)); bs <- rmv(coef(f), vcov(f))
        cur[[j]][im] <- rbinom(sum(im), 1, plogis(drop(Zm %*% bs)))
      } else { f <- nnet::multinom(factor(y, levels = 0:(K[j] - 1)) ~ Zo - 1, Hess = TRUE, trace = FALSE)
        bs <- matrix(rmv(as.vector(t(coef(f))), vcov(f)), nrow = K[j] - 1, byrow = TRUE); E <- cbind(1, exp(pmin(50, Zm %*% t(bs))))
        cur[[j]][im] <- apply(E / rowSums(E), 1, function(p) sample.int(K[j], 1, prob = p) - 1) } }
    out[[c]] <- as.data.frame(cur) }
  out }
rubin <- function(est, se2, dfcom) {   # règles de Rubin, ddl de Barnard et Rubin (comme mice::pool)
  m <- length(est); Q <- do.call(rbind, est); U <- do.call(rbind, se2); qb <- colMeans(Q); ub <- colMeans(U); b <- apply(Q, 2, var); t <- ub + (1 + 1 / m) * b
  lam <- (1 + 1 / m) * b / t; dfo <- (m - 1) / lam^2; dfobs <- if (is.finite(dfcom)) (dfcom + 1) / (dfcom + 3) * dfcom * (1 - lam) else Inf
  ddl <- ifelse(is.finite(dfobs), dfo * dfobs / (dfo + dfobs), dfo); se <- sqrt(t); q <- qt(.975, ddl); riv <- (1 + 1 / m) * b / ub
  data.frame(est = qb, se = se, lo = qb - q * se, hi = qb + q * se, p = 2 * pt(-abs(qb / se), ddl), ddl = ddl, fmi = (riv + 2 / (ddl + 3)) / (1 + riv)) }
`,
  power: String.raw`
pow_t <- function(n1, n2, d, s, a, k) { df <- n1 + n2 - 2; pt(qt(1 - a / k, df), df, ncp = abs(d) / (s * sqrt(1 / n1 + 1 / n2)), lower.tail = FALSE) }   # comme power.t.test
pow_p <- function(n1, n2, p1, p2, a, k, cc = FALSE) { d <- abs(p1 - p2); if (cc) d <- max(0, d - (1 / n1 + 1 / n2) / 2); pb <- (n1 * p1 + n2 * p2) / (n1 + n2)
  pnorm((d - qnorm(1 - a / k) * sqrt(pb * (1 - pb) * (1 / n1 + 1 / n2))) / sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2)) }   # comme power.prop.test
n_pour <- function(f, cible) uniroot(function(n) f(n) - cible, c(2, 1e7), tol = 1e-10)$root
`,
  ps: String.raw`
ologit <- function(y, X, w = NULL, cl = NULL) {   # régression logistique ordinale (odds proportionnels, comme MASS::polr), y codé 0..K-1 ; IC sandwich (agrégés par grappe si cl)
  X <- as.matrix(X); n <- length(y); if (is.null(w)) w <- rep(1, n); K <- max(y) + 1; p <- ncol(X); q <- K - 1 + p
  f <- suppressWarnings(MASS::polr(factor(y, levels = 0:(K - 1)) ~ X, weights = w, method = "logistic")); par <- c(unname(f$zeta), unname(coef(f)))
  parts <- function(par) { th <- par[1:(K - 1)]; eta <- drop(X %*% par[K:q]); up <- ifelse(y < K - 1, th[pmin(y + 1, K - 1)] - eta, Inf); lo <- ifelse(y > 0, th[pmax(y, 1)] - eta, -Inf)
    Fu <- ifelse(is.finite(up), plogis(up), 1); Fl <- ifelse(is.finite(lo), plogis(lo), 0); P <- Fu - Fl; fu <- ifelse(is.finite(up), dlogis(up), 0); fl <- ifelse(is.finite(lo), dlogis(lo), 0)
    ga <- fu / P; gb <- -fl / P; haa <- ifelse(is.finite(up), fu * (1 - 2 * Fu), 0) / P - ga^2; hbb <- -ifelse(is.finite(lo), fl * (1 - 2 * Fl), 0) / P - gb^2; hab <- -ga * gb
    Da <- matrix(0, n, q); Db <- matrix(0, n, q); for (k in 1:(K - 1)) { Da[y == k - 1, k] <- 1; Db[y == k, k] <- 1 }; Da[, K:q] <- -X; Db[, K:q] <- -X
    U <- (ga * Da + gb * Db) * w; H <- crossprod(Da * (w * haa), Da) + crossprod(Db * (w * hbb), Db) + crossprod(Da * (w * hab), Db) + crossprod(Db * (w * hab), Da)
    list(U = U, H = H, ll = sum(w * log(P))) }
  for (it in 1:50) { a <- parts(par); st <- solve(-a$H, colSums(a$U)); par <- par + st; if (max(abs(st)) < 1e-11) break }
  a <- parts(par); B <- solve(-a$H); U <- a$U
  if (!is.null(cl)) { Ug <- rowsum(U, cl); G <- nrow(Ug); M <- crossprod(Ug) * G / (G - 1) } else M <- crossprod(U)
  list(b = par[K:q], se = sqrt(diag(B %*% M %*% B))[K:q], zeta = par[1:(K - 1)]) }
brant <- function(y, X, w = NULL) {   # test de Brant (1990) des odds proportionnels : modèles binaires 1{Y > k}
  X <- as.matrix(X); n <- length(y); if (is.null(w)) w <- rep(1, n); K <- max(y) + 1; p <- ncol(X); Xc <- cbind(1, X)
  fits <- lapply(0:(K - 2), function(k) { g <- suppressWarnings(glm.fit(Xc, as.integer(y > k), weights = w, family = binomial(), control = glm.control(epsilon = 1e-12, maxit = 100))); list(b = g$coefficients, mu = g$fitted.values) })
  Wkl <- function(k, l) crossprod(Xc * (w * (pmin(fits[[k]]$mu, fits[[l]]$mu) - fits[[k]]$mu * fits[[l]]$mu)), Xc); Vk <- lapply(1:(K - 1), function(k) solve(Wkl(k, k)))
  VB <- do.call(rbind, lapply(1:(K - 1), function(k) do.call(cbind, lapply(1:(K - 1), function(l) if (k == l) Vk[[k]] else Vk[[k]] %*% Wkl(k, l) %*% Vk[[l]]))))
  sel <- unlist(lapply(0:(K - 2), function(k) k * (p + 1) + 1 + 1:p)); VB <- VB[sel, sel]; bs <- unlist(lapply(fits, function(f) f$b[-1])); D <- matrix(0, (K - 2) * p, (K - 1) * p)
  for (k in 1:(K - 2)) for (j in 1:p) { D[(k - 1) * p + j, j] <- 1; D[(k - 1) * p + j, k * p + j] <- -1 }
  d <- drop(D %*% bs); chi <- drop(t(d) %*% solve(D %*% VB %*% t(D), d)); c(chi2 = chi, ddl = (K - 2) * p, p = pchisq(chi, (K - 2) * p, lower.tail = FALSE)) }
rob <- function(y, X, w, fam = "gaussian", cl = NULL) {   # régression pondérée, variance robuste « sandwich » HC0 (agrégée par grappe si cl)
  m <- suppressWarnings(glm.fit(X, y, weights = w, family = if (fam == "binomial") binomial() else gaussian(), control = glm.control(epsilon = 1e-12, maxit = 100)))
  mu <- m$fitted.values; U <- X * (w * (y - mu)); W <- w * (if (fam == "binomial") mu * (1 - mu) else 1); B <- solve(crossprod(X * sqrt(W)))
  if (!is.null(cl)) { Ug <- rowsum(U, cl); G <- nrow(Ug); M <- crossprod(Ug) * G / (G - 1) } else M <- crossprod(U)
  list(b = m$coefficients, se = sqrt(diag(B %*% M %*% B))) }
apparier <- function(lp, t, cal) {   # 1:1 sans remise, exposés par score décroissant, plus proche voisin (which.min : premier dans l'ordre des données)
  tr <- which(t == 1)[order(-lp[t == 1])]; dispo <- which(t == 0); res <- NULL
  for (i in tr) { if (!length(dispo)) break; dd <- abs(lp[dispo] - lp[i]); j <- which.min(dd); if (dd[j] <= cal) { res <- rbind(res, c(i, dispo[j])); dispo <- dispo[-j] } }
  res }
apparier_k <- function(lp, t, cal, k) {   # 1:k par tours successifs : chaque exposé reçoit son 1er voisin, puis son 2e…
  act <- which(t == 1); dispo <- which(t == 0); res <- NULL
  for (r in seq_len(k)) { tr <- act[order(-lp[act])]; nouv <- integer(0)
    for (i in tr) { if (!length(dispo)) break; dd <- abs(lp[dispo] - lp[i]); j <- which.min(dd); if (dd[j] <= cal) { res <- rbind(res, c(i, dispo[j])); dispo <- dispo[-j]; nouv <- c(nouv, i) } }
    act <- nouv; if (!length(act)) break }
  res }
`,
  reg: String.raw`
adec <- function(lo, hi, m) { w <- abs(hi - lo); ifelse(is.finite(w) & w > 0, pmin(4, pmax(m, ceiling(-log10(w)) + 1)), m) }   # décimales : bornes d'IC distinctes, comme l'application
`,
  roc: String.raw`
roc_app <- function(s, y, dir = "auto", cut = NA) {   # AUC (IC de DeLong), seuil de Youden, Se/Sp/VPP/VPN (Clopper-Pearson), comme l'application
  ok <- is.finite(s) & !is.na(y); s <- s[ok]; y <- y[ok]; x1 <- s[y == 1]; x0 <- s[y == 0]
  if (dir == "auto") dir <- if (median(x1) >= median(x0)) "higher" else "lower"; sg <- if (dir == "higher") 1 else -1
  X <- sg * x1; Y <- sg * x0; m <- length(X); n <- length(Y); Z <- c(X, Y)
  V10 <- (rank(Z)[1:m] - rank(X)) / n; V01 <- 1 - (rank(Z)[m + 1:n] - rank(Y)) / m; auc <- mean(V10); se <- sqrt(var(V10) / m + var(V01) / n)
  u <- sort(unique(sg * s)); th <- (u[-1] + u[-length(u)]) / 2   # milieux entre valeurs observées
  sens <- 1 - findInterval(th, sort(X), left.open = TRUE) / m; spec <- findInterval(th, sort(Y), left.open = TRUE) / n; J <- sens + spec - 1
  k <- which(J >= max(J) - 1e-12); k <- k[which.max(sens[k])]; t <- if (is.na(cut)) th[k] else sg * cut
  tp <- sum(X >= t); fn <- m - tp; fp <- sum(Y >= t); tn <- n - fp
  cp <- function(a, b) if (b > 0) c(a / b, as.numeric(binom.test(a, b)$conf.int)) else c(NA, NA, NA)
  list(dir = dir, n1 = m, n0 = n, auc = auc, ic = pmin(1, pmax(0, auc + c(-1, 1) * qnorm(.975) * se)), seuil = sg * t, se = cp(tp, m), sp = cp(tn, n), vpp = cp(tp, tp + fp), vpn = cp(tn, tn + fn),
       fpr = c(0, rev(1 - spec), 1), tpr = c(0, rev(sens), 1), V10 = V10, V01 = V01)
}
pc3 <- function(v) sprintf("%s [%s ; %s]", fmt_n(100 * v[1], 1), fmt_n(100 * v[2], 1), fmt_n(100 * v[3], 1))
delong_apparie <- function(s1, s2, y, d1, d2) { ok <- is.finite(s1) & is.finite(s2) & !is.na(y); a <- roc_app(s1[ok], y[ok], d1); b <- roc_app(s2[ok], y[ok], d2)
  v <- var(a$V10) / a$n1 + var(a$V01) / a$n0 + var(b$V10) / b$n1 + var(b$V01) / b$n0 - 2 * (cov(a$V10, b$V10) / a$n1 + cov(a$V01, b$V01) / a$n0); z <- (a$auc - b$auc) / sqrt(v)
  c(n = sum(ok), auc1 = a$auc, auc2 = b$auc, z = z, p = 2 * pnorm(-abs(z))) }
`,
  mc: String.raw`
apres_global <- function(lst, te, d, methode = "holm") {   # comparaisons deux à deux, comme l'application
  y <- unlist(lst); g <- factor(rep(names(lst), sapply(lst, length)), levels = names(lst)); k <- length(lst); n <- sapply(lst, length); m <- sapply(lst, mean)
  paires <- combn(k, 2); res <- NULL
  for (q in seq_len(ncol(paires))) { i <- paires[1, q]; j <- paires[2, q]
    if (te == "kruskal") { N <- length(y); r <- rank(y); tt <- table(y); Rb <- tapply(r, g, mean); se <- sqrt((N * (N + 1) / 12 - sum(tt^3 - tt) / (12 * (N - 1))) * (1 / n[i] + 1 / n[j]))
      z <- (Rb[j] - Rb[i]) / se; res <- rbind(res, data.frame(paire = paste(names(lst)[j], "vs", names(lst)[i]), stat = paste("z =", fmt_n(z, 2)), p = 2 * pnorm(-abs(z)))) }
    else if (te == "welch_anova") { a <- var(lst[[i]]) / n[i]; b <- var(lst[[j]]) / n[j]; se <- sqrt(a + b); df <- (a + b)^2 / (a^2 / (n[i] - 1) + b^2 / (n[j] - 1)); dif <- m[j] - m[i]; qc <- qtukey(.95, k, df) / sqrt(2)
      res <- rbind(res, data.frame(paire = paste(names(lst)[j], "vs", names(lst)[i]), stat = sprintf("Δ = %s [%s ; %s]", fmt_n(dif, d), fmt_n(dif - qc * se, d), fmt_n(dif + qc * se, d)), p = ptukey(abs(dif) / se * sqrt(2), k, df, lower.tail = FALSE))) } }
  if (te == "kruskal") res$p <- p.adjust(res$p, methode)
  if (te == "anova") { tk <- TukeyHSD(aov(y ~ g))$g; res <- data.frame(paire = sub("-", " vs ", rownames(tk)), stat = sprintf("Δ = %s [%s ; %s]", fmt_n(tk[, "diff"], d), fmt_n(tk[, "lwr"], d), fmt_n(tk[, "upr"], d)), p = tk[, "p adj"]) }
  res$p <- fmt_p(res$p); res }
`,
  surv: String.raw`
suppressPackageStartupMessages(library(survival))
jours <- function(x) { s <- substr(chr(x), 1, 16); d <- as.numeric(as.Date(substr(s, 1, 10), format = "%Y-%m-%d"))   # date (et heure éventuelle) → jours
  h <- suppressWarnings(as.numeric(substr(s, 12, 13))); m <- suppressWarnings(as.numeric(substr(s, 15, 16))); d + ifelse(is.na(h), 0, h) / 24 + ifelse(is.na(m), 0, m) / 1440 }
km_ligne <- function(sub, nom, temps_t, d) {   # même présentation que l'application
  f <- survfit(Surv(.t, .ev) ~ 1, data = sub); q <- quantile(f, 0.5)
  med <- if (is.na(q$quantile)) "non atteinte" else paste0(fmt_n(q$quantile, d), " [", fmt_n(q$lower, d), " ; ", if (is.na(q$upper)) "non atteinte" else fmt_n(q$upper, d), "]")
  st <- if (length(temps_t)) { s <- summary(f, times = temps_t, extend = TRUE); ifelse(s$surv == 1, "100", paste0(fmt_n(100 * s$surv, 1), " [", fmt_n(100 * s$lower, 1), " ; ", fmt_n(100 * s$upper, 1), "]")) } else character(0)
  c(Groupe = nom, N = nrow(sub), Evenements = paste0(sum(sub$.ev), " (", fmt_n(100 * mean(sub$.ev), 1), ")"), Mediane = med, setNames(st, paste("Survie à", temps_t))) }
p_eq <- function(p) { s <- fmt_p(p); if (startsWith(s, "<")) paste("p", s) else paste("p =", s) }
hr_tab <- function(m) { co <- summary(m)$coefficients; ci <- confint(m); data.frame(HR = fmt_n(exp(co[, 1]), 2), IC95 = paste0("[", fmt_n(exp(ci[, 1]), 2), " ; ", fmt_n(exp(ci[, 2]), 2), "]"), p = fmt_p(co[, "Pr(>|z|)"])) }
`
};
const PY_EXTRA = {
  crisk: String.raw`
Z975 = 1.959963984540054
def jours(x):   # date (et heure éventuelle) → jours
    s = chr_(x).str.slice(0, 16); d = pd.to_datetime(s.str.slice(0, 10), format="%Y-%m-%d", errors="coerce")
    h = pd.to_numeric(s.str.slice(11, 13), errors="coerce").fillna(0); m = pd.to_numeric(s.str.slice(14, 16), errors="coerce").fillna(0)
    return (d - pd.Timestamp("1970-01-01")).dt.total_seconds() / 86400 + h / 24 + m / 1440
def aj_cif(t, m, w, temps_t):   # incidence cumulée d'Aalen-Johansen (causes 1 et 2) et erreur-type par jackknife infinitésimal (comme survfit de R et l'application)
    t = np.asarray(t, float); m = np.asarray(m, int); w = np.asarray(w, float); T = np.unique(t); k_i = np.searchsorted(T, t)
    Y = np.bincount(k_i, weights=w, minlength=len(T))[::-1].cumsum()[::-1]; dN = np.stack([np.bincount(k_i, weights=w * (m == c), minlength=len(T)) for c in (1, 2)], 1)
    h = dN.sum(1) / Y; S = np.cumprod(1 - h); Sm = np.concatenate([[1.0], S[:-1]]); F = np.cumsum(Sm[:, None] * dN / Y[:, None], 0)
    ok = h < 1; a = np.where(ok, 1 / (Y * np.where(ok, 1 - h, 1)), 0); b = np.where(ok, h * a, 0)
    B = np.concatenate([[0], np.cumsum(b)]); BF = np.vstack([np.zeros(2), np.cumsum(b[:, None] * F, 0)]); C = np.vstack([np.zeros(2), np.cumsum(Sm[:, None] * dN / Y[:, None] ** 2, 0)])
    out = []
    for tt in temps_t:
        kt = np.searchsorted(T, tt, side="right") - 1
        if kt < 0: out.append((np.zeros(2), np.zeros(2))); continue
        mm = np.minimum(kt, k_i); D = F[kt][None, :] * B[mm + 1][:, None] - BF[mm + 1] - C[mm + 1]
        pas = k_i <= kt; D[pas & (m > 0)] -= a[k_i[pas & (m > 0)]][:, None] * (F[kt][None, :] - F[k_i[pas & (m > 0)]])
        for c in (1, 2): sel = pas & (m == c); D[sel, c - 1] += Sm[k_i[sel]] / Y[k_i[sel]]
        out.append((F[kt], np.sqrt(((w[:, None] * D) ** 2).sum(0))))
    return out
def gray_test(t, m, g, s=None):   # test de Gray (1988), rho = 0, stratifiable (même calcul que cmprsk::cuminc et l'application)
    t = np.asarray(t, float); m = np.asarray(m, int); g = np.asarray(g, object); lv = list(dict.fromkeys(g)); ng = len(lv); ng1 = ng - 1
    s = np.asarray(["_"] * len(t) if s is None else s, object); sc = np.zeros(ng1); V = np.zeros((ng1, ng1))
    for st in dict.fromkeys(s):
        k0 = np.where(s == st)[0]; o = k0[np.argsort(t[k0], kind="mergesort")]; y = t[o]; mm = m[o]; ig = np.array([lv.index(x) for x in g[o]]); n = len(o)
        rs = np.bincount(ig, minlength=ng).astype(float); f1m = np.zeros(ng); f1 = np.zeros(ng); skmm = np.ones(ng); skm = np.ones(ng); v3 = np.zeros(ng); v2 = np.zeros((ng1, ng))
        cc = np.zeros((ng, ng)); A = np.zeros((ng, ng)); vs = np.zeros((ng1, ng1)); fm = f = 0.0; l = 0
        while l < n:
            u = l
            while u + 1 < n and y[u + 1] == y[l]: u += 1
            d = np.zeros((3, ng))
            for i in range(l, u + 1): d[mm[i], ig[i]] += 1
            nd1, nd2 = d[1].sum(), d[2].sum()
            if nd1 + nd2 > 0:
                tr = tq = 0.0
                for k in range(ng):
                    if rs[k] <= 0: continue
                    skm[k] = skmm[k] * (rs[k] - d[1, k] - d[2, k]) / rs[k]; f1[k] = f1m[k] + skmm[k] * d[1, k] / rs[k]; tr += rs[k] / skmm[k]; tq += rs[k] * (1 - f1m[k]) / skmm[k]
                f = fm + nd1 / tr if tr > 0 else fm; A[:] = 0
                for i in range(ng):
                    if rs[i] <= 0: continue
                    t1 = rs[i] / skmm[i]; A[i, i] = t1 * (1 - t1 / tr) if tr > 0 else 0
                    if A[i, i] != 0 and 1 - fm > 0: cc[i, i] += A[i, i] * nd1 / (tr * (1 - fm))
                    for j in range(i + 1, ng):
                        if rs[j] <= 0: continue
                        A[i, j] = -t1 * rs[j] / (skmm[j] * tr) if tr > 0 else 0
                        if A[i, j] != 0 and 1 - fm > 0: cc[i, j] += A[i, j] * nd1 / (tr * (1 - fm))
                il = np.tril_indices(ng, -1); A[il] = A.T[il]; cc[il] = cc.T[il]
                for i in range(ng1):
                    if rs[i] > 0 and tq > 0: sc[i] += d[1, i] - nd1 * rs[i] * (1 - f1m[i]) / (skmm[i] * tq)
                if nd1 > 0:
                    for k in range(ng):
                        if rs[k] <= 0: continue
                        t4 = 1 - (1 - f) / skm[k] if skm[k] > 0 else 1.0; t5 = 1 - (nd1 - 1) / (tr * skmm[k] - 1) if nd1 > 1 and tr * skmm[k] - 1 != 0 else 1.0
                        t3 = t5 * skmm[k] * nd1 / (tr * rs[k]) if tr * rs[k] > 0 else 0.0; v3[k] += t4 * t4 * t3
                        for i in range(ng1):
                            t1 = A[i, k] - t4 * cc[i, k]; v2[i, k] += t1 * t4 * t3
                            for j in range(i + 1): vs[i, j] += t1 * (A[j, k] - t4 * cc[j, k]) * t3
                if nd2 > 0:
                    for k in range(ng):
                        if skm[k] <= 0 or d[2, k] <= 0: continue
                        t4 = (1 - f) / skm[k]; t5 = 1 - (d[2, k] - 1) / (rs[k] - 1) if d[2, k] > 1 and rs[k] - 1 > 0 else 1.0; t3 = t5 * skmm[k] ** 2 * d[2, k] / rs[k] ** 2; v3[k] += t4 * t4 * t3
                        for i in range(ng1):
                            t1 = t4 * cc[i, k]; v2[i, k] -= t1 * t4 * t3
                            for j in range(i + 1): vs[i, j] += t1 * t4 * cc[j, k] * t3
            if u < n - 1:
                for i in range(l, u + 1): rs[ig[i]] -= 1
                if nd1 + nd2 > 0: fm = f; f1m = f1.copy(); skmm = skm.copy()
            l = u + 1
        for i in range(ng1):
            for j in range(i + 1): vs[i, j] += (cc[i] * cc[j] * v3 + cc[i] * v2[j] + cc[j] * v2[i]).sum()
        iu = np.triu_indices(ng1, 1); vs[iu] = vs.T[iu]; V += vs
    chi2 = float(sc @ np.linalg.solve(V, sc)); return chi2, ng1, stats.chi2.sf(chi2, ng1)
def coxw(start, stop, ev, X, w, strata, cluster, ties="efron", robust=False):   # Cox pondéré, stratifié, (début, fin], Efron ou Breslow ; ES du modèle, robustes ou groupées (comme coxph de R et l'application)
    start = np.asarray(start, float); stop = np.asarray(stop, float); ev = np.asarray(ev, int); X = np.asarray(X, float); w = np.asarray(w, float); n, p = X.shape
    Xc = X - X.mean(0); strata = np.asarray(strata, object); cluster = np.asarray(cluster, object); efron = ties == "efron"; grp = {s: np.where(strata == s)[0] for s in dict.fromkeys(strata)}
    def ev_at(beta, keep=False):
        eta = Xc @ beta; r = np.exp(eta); wr = w * r; ll = 0.0; U = np.zeros(p); I = np.zeros((p, p)); store = {}
        for s, ix in grp.items():
            times = np.unique(stop[ix][ev[ix] == 1]); hz = np.zeros(len(times)); hzd = np.zeros(len(times)); xh = np.zeros((len(times), p)); xhd = np.zeros((len(times), p)); xbd = np.zeros((len(times), p))
            for k, tt in enumerate(times):
                rk = ix[(start[ix] < tt) & (stop[ix] >= tt)]; dk = rk[(stop[rk] == tt) & (ev[rk] == 1)]; nd = len(dk); dwt = w[dk].sum()
                S0 = wr[rk].sum(); S1 = wr[rk] @ Xc[rk]; S2 = (Xc[rk] * wr[rk][:, None]).T @ Xc[rk]; D0 = wr[dk].sum(); D1 = wr[dk] @ Xc[dk]; D2 = (Xc[dk] * wr[dk][:, None]).T @ Xc[dk]
                ll += (w[dk] * eta[dk]).sum(); U += w[dk] @ Xc[dk]; K = nd if efron and nd > 1 else 1; mw = dwt / K
                for q in range(K):
                    fr = q / nd if efron and nd > 1 else 0.0; d2 = S0 - fr * D0; s1 = (S1 - fr * D1) / d2
                    ll -= mw * np.log(d2); U -= mw * s1; I += mw * ((S2 - fr * D2) / d2 - np.outer(s1, s1))
                    hz[k] += mw / d2; hzd[k] += (1 - fr) * mw / d2; xh[k] += mw * s1 / d2; xhd[k] += (1 - fr) * mw * s1 / d2; xbd[k] += s1 / K
            store[s] = (times, hz, hzd, xh, xhd, xbd)
        return ll, U, I, store, r
    beta = np.zeros(p); ll, U, I, _, _ = ev_at(beta); ll0 = ll
    for it in range(60):
        step = np.linalg.solve(I, U); lam = 1.0
        while True:
            nb = beta + lam * step; nll = ev_at(nb)[0]
            if nll >= ll - 1e-12 * abs(ll) or lam < 1e-8: break
            lam /= 2
        beta = nb; dll = abs(nll - ll); ll, U, I, _, _ = ev_at(beta)
        if dll < 1e-12 * (abs(ll) + 1) and np.max(np.abs(lam * step)) < 1e-10: break
    ll, U, I, store, r = ev_at(beta, True); Vm = np.linalg.inv(I); Dc = {}
    for s, ix in grp.items():
        times, hz, hzd, xh, xhd, xbd = store[s]; CH = np.concatenate([[0], np.cumsum(hz)]); CX = np.vstack([np.zeros(p), np.cumsum(xh, 0)])
        for i in ix:
            kb = np.searchsorted(times, stop[i], side="right"); ka = 0 if not np.isfinite(start[i]) else np.searchsorted(times, start[i], side="right")
            sh = CH[kb] - CH[ka]; sx = CX[kb] - CX[ka]; Ui = np.zeros(p)
            if ev[i] == 1: k = kb - 1; sh += hzd[k] - hz[k]; sx = sx + xhd[k] - xh[k]; Ui = Xc[i] - xbd[k]
            Ui = Ui - r[i] * (Xc[i] * sh - sx); Dc[cluster[i]] = Dc.get(cluster[i], 0) + w[i] * (Vm @ Ui)
    Dm = np.array(list(Dc.values())); Vr = Dm.T @ Dm; V = Vr if robust else Vm
    return {"beta": beta, "se": np.sqrt(np.diag(V)), "ll": ll, "ll0": ll0, "n": len(stop), "events": int(ev.sum())}
def fg_expand(t, m, w, strata):   # Fine et Gray : un sujet ayant eu l'évènement concurrent reste à risque avec le poids G(t-)/G(T-) (Kaplan-Meier de la censure par strate, comme survival::finegray)
    t = np.asarray(t, float); m = np.asarray(m, int); w = np.asarray(w, float); strata = np.asarray(strata, object); rows = []
    for s in dict.fromkeys(strata):
        ix = np.where(strata == s)[0]; ct = np.unique(t[ix][m[ix] == 0]); Gc = []; gv = 1.0
        for c in ct:
            atr = ((t[ix] > c) | ((t[ix] == c) & (m[ix] == 0))).sum(); dc = ((t[ix] == c) & (m[ix] == 0)).sum(); gv *= 1 - dc / atr if atr > 0 else 1; Gc.append(gv)
        Gm = lambda u: 1.0 if np.searchsorted(ct, u, side="left") == 0 else Gc[np.searchsorted(ct, u, side="left") - 1]
        et = np.unique(t[ix][m[ix] == 1])
        for i in ix:
            rows.append((i, -np.inf, t[i], int(m[i] == 1), w[i]))
            if m[i] != 2: continue
            g0 = Gm(t[i]); lo = t[i]; cur = hi = None
            for u in et[et > t[i]]:
                rr = Gm(u) / g0
                if cur is not None and abs(rr - cur) > 1e-14: rows.append((i, lo, hi, 0, w[i] * cur)); lo = hi
                cur = rr; hi = u
            if cur is not None and cur > 0: rows.append((i, lo, hi, 0, w[i] * cur))
    return pd.DataFrame(rows, columns=["row", "start", "stop", "ev", "w"])
def hr_print(f, noms):
    lo = np.exp(f["beta"] - Z975 * f["se"]); hi = np.exp(f["beta"] + Z975 * f["se"]); p = 2 * stats.norm.sf(np.abs(f["beta"] / f["se"]))
    k = [adec(a, b, 2) for a, b in zip(lo, hi)]; print(pd.DataFrame({"facteur": noms, "HR": [fmt_n(v, kk) for v, kk in zip(np.exp(f["beta"]), k)], "IC95": [f"[{fmt_n(a, kk)} ; {fmt_n(b, kk)}]" for a, b, kk in zip(lo, hi, k)], "p": [fmt_p(v) for v in p]}).to_string(index=False))
`,
  mx: String.raw`
def mx_print(b, V, labs, terms, ratio, d, eff, dfs=None):   # estimations [IC 95 %] et tests de Wald par terme (comme l'application) ; dfs : ddl inter/intra (modèle linéaire mixte)
    b = np.asarray(b, float); V = np.asarray(V, float); se = np.sqrt(np.diag(V)); ddl = np.full(len(b), np.inf) if dfs is None else np.where(dfs["within"], dfs["dfW"], dfs["dfB"]).astype(float)
    q = stats.t.ppf(0.975, ddl); lo, hi = b - q * se, b + q * se; p = 2 * stats.t.sf(np.abs(b / se), ddl)
    e = np.exp(np.column_stack([b, lo, hi])) if ratio else np.column_stack([b, lo, hi]); k = [adec(a, c, 2 if ratio else d) for a, c in zip(e[:, 1], e[:, 2])]
    out = []
    for tm in dict.fromkeys(terms):
        j = [i for i, t in enumerate(terms) if t == tm]
        if len(j) > 1:
            W = float(b[j] @ np.linalg.solve(V[np.ix_(j, j)], b[j]))
            if dfs is None: out.append([tm, f"chi2({len(j)}) = {fmt_n(W, 2)}", fmt_p(stats.chi2.sf(W, len(j)))])
            else: dd = dfs["dfW"] if any(dfs["within"][i] for i in j) else dfs["dfB"]; out.append([tm, f"F({len(j)}, {dd}) = {fmt_n(W / len(j), 2)}", fmt_p(stats.f.sf(W / len(j), len(j), dd))])
        out += [[labs[i], f"{fmt_n(e[i, 0], k[i])} [{fmt_n(e[i, 1], k[i])} ; {fmt_n(e[i, 2], k[i])}]", fmt_p(p[i])] for i in j]
    res = pd.DataFrame(out, columns=["Terme", eff, "p"]); print(res.to_string(index=False)); return res
def mx_ddl(X1, ids):   # ddl « inter/intra-sujets » de nlme
    g = pd.DataFrame(X1).groupby(np.asarray(ids)); w = ((g.max() - g.min()).abs() > 1e-12).any().values; m = len(set(ids))
    return {"within": w[1:], "dfW": int(len(X1) - m - w[1:].sum()), "dfB": int(m - (~w[1:]).sum() - 1)}
`,
  glmm: String.raw`
def glmm_agq(y, X, ids, fam="binomial", K=15):   # intercept aléatoire, maximum de vraisemblance par quadrature de Gauss-Hermite adaptative (comme l'application ; équivalent R : lme4::glmer(nAGQ = K))
    from scipy.optimize import minimize
    from scipy.special import expit, gammaln, logsumexp
    import statsmodels.api as sm
    y = np.asarray(y, float); X = np.asarray(X, float); p = X.shape[1]; ids = np.asarray(ids); grp = [np.where(ids == k)[0] for k in dict.fromkeys(ids)]
    gx, gw = np.polynomial.hermite.hermgauss(K)
    mu = (lambda e: expit(e)) if fam == "binomial" else (lambda e: np.exp(e)); vr = (lambda m: m * (1 - m)) if fam == "binomial" else (lambda m: m)
    lf = (lambda yy, e: yy * e - np.logaddexp(0, e)) if fam == "binomial" else (lambda yy, e: yy * e - np.exp(e) - gammaln(yy + 1))
    def nll(par):
        b, s = par[:p], np.exp(par[p]); eta = X @ b; tot = 0.0
        for i in grp:
            u = 0.0
            for _ in range(50):
                m = mu(eta[i] + s * u); du = (s * (y[i] - m).sum() - u) / (-s * s * vr(m).sum() - 1); u -= du
                if abs(du) < 1e-10: break
            sd = 1 / np.sqrt(1 + s * s * vr(mu(eta[i] + s * u)).sum()); v = u + np.sqrt(2) * sd * gx
            h = np.array([lf(y[i], eta[i] + s * vv).sum() for vv in v]) - v * v / 2 + np.log(gw) + gx * gx
            tot += logsumexp(h) + np.log(np.sqrt(2) * sd) - 0.5 * np.log(2 * np.pi)
        return -tot
    def hess(x, h=1e-4):
        n = len(x); H = np.zeros((n, n)); f0 = nll(x)
        for i in range(n):
            for j in range(i + 1):
                if i == j: a = x.copy(); a[i] += h; c = x.copy(); c[i] -= h; H[i, i] = (nll(a) - 2 * f0 + nll(c)) / h ** 2
                else:
                    a, c, e1, e2 = x.copy(), x.copy(), x.copy(), x.copy(); a[i] += h; a[j] += h; c[i] -= h; c[j] -= h; e1[i] += h; e1[j] -= h; e2[i] -= h; e2[j] += h
                    H[i, j] = H[j, i] = (nll(a) + nll(c) - nll(e1) - nll(e2)) / (4 * h * h)
        return H
    def grad(x, h=1e-5): return np.array([(nll(x + h * np.eye(len(x))[k]) - nll(x - h * np.eye(len(x))[k])) / (2 * h) for k in range(len(x))])
    fam_sm = sm.families.Binomial() if fam == "binomial" else sm.families.Poisson()
    par = np.r_[sm.GLM(y, X, family=fam_sm).fit().params, 0.0]
    par = minimize(nll, par, method="BFGS", options={"gtol": 1e-7, "maxiter": 1000}).x
    for _ in range(5):   # affinage par Newton
        st = np.linalg.solve(hess(par), grad(par)); par = par - st
        if np.abs(st).max() < 1e-9: break
    V = np.linalg.inv(hess(par)); return {"b": par[:p], "V": V[:p, :p], "sigma": float(np.exp(par[p])), "ll": -nll(par)}
`,
  mi: String.raw`
def mi_simple(X, types, m=20, maxit=10, seed=20240101, donors=5, pred=None):   # équations chaînées autonomes (numpy + statsmodels) : PMM bayésien, logistique, multinomiale
    import statsmodels.api as sm
    rng = np.random.default_rng(seed); cols = list(X); X = {k: np.asarray(X[k], float) for k in cols}; ty = dict(zip(cols, types)); miss = {k: np.isnan(X[k]) for k in cols}
    K = {k: int(np.nanmax(X[k])) + 1 if ty[k] == "cat" else 0 for k in cols}; out = []
    def preds(cur, j):
        P = [np.ones(len(cur[j]))]
        for l in cols:
            if l == j or (pred is not None and l not in pred[j]): continue
            if ty[l] == "cat": P += [(cur[l] == v).astype(float) for v in range(1, K[l])]
            else: P.append(cur[l])
        return np.column_stack(P)
    def rmv(b, V): b = np.asarray(b, float); return b + np.linalg.cholesky(np.asarray(V, float) + 1e-10 * np.eye(len(b))) @ rng.standard_normal(len(b))
    for c in range(m):
        cur = {}
        for k in cols:
            x = X[k].copy(); x[miss[k]] = rng.choice(x[~miss[k]], miss[k].sum()); cur[k] = x
        for it in range(maxit if any(miss[k].any() for k in cols) else 0):
            for j in cols:
                im = miss[j]
                if not im.any(): continue
                Z = preds(cur, j); Zo, Zm, y = Z[~im], Z[im], X[j][~im]
                if ty[j] == "cont":
                    V = np.linalg.inv(Zo.T @ Zo); b = V @ Zo.T @ y; ddl = len(y) - Z.shape[1]
                    s = np.sqrt(((y - Zo @ b) ** 2).sum() / ddl) * np.sqrt(ddl / rng.chisquare(ddl)); bs = rmv(b, V * s * s); yo = Zo @ b
                    cur[j][im] = [y[rng.choice(np.argsort(np.abs(yo - t), kind="stable")[:donors])] for t in Zm @ bs]
                elif ty[j] == "bin":
                    f = sm.GLM(y, Zo, family=sm.families.Binomial()).fit(); bs = rmv(f.params, f.cov_params())
                    cur[j][im] = (rng.random(im.sum()) < 1 / (1 + np.exp(-(Zm @ bs)))).astype(float)
                else:
                    f = sm.MNLogit(y, Zo).fit(disp=0); p = Zo.shape[1]; bs = rmv(np.asarray(f.params).T.ravel(), f.cov_params()).reshape(K[j] - 1, p)
                    E = np.column_stack([np.ones(im.sum()), np.exp(np.minimum(50, Zm @ bs.T))]); P = E / E.sum(1, keepdims=True)
                    cur[j][im] = [rng.choice(K[j], p=pr) for pr in P]
        out.append({k: v.copy() for k, v in cur.items()})
    return out
def rubin(est, se2, dfcom):   # règles de Rubin, ddl de Barnard et Rubin (comme mice::pool)
    Q, U = np.array(est), np.array(se2); m = len(Q); qb, ub = Q.mean(0), U.mean(0); b = Q.var(0, ddof=1); t = ub + (1 + 1 / m) * b
    lam = (1 + 1 / m) * b / t; dfo = np.where(lam > 0, (m - 1) / np.maximum(lam, 1e-300) ** 2, np.inf)
    dfobs = (dfcom + 1) / (dfcom + 3) * dfcom * (1 - lam) if np.isfinite(dfcom) else np.full_like(lam, np.inf)
    ddl = np.where(np.isinf(dfo), dfobs, np.where(np.isinf(dfobs), dfo, dfo * dfobs / (dfo + dfobs))); se = np.sqrt(t); q = stats.t.ppf(0.975, ddl); riv = (1 + 1 / m) * b / ub
    return pd.DataFrame({"est": qb, "se": se, "lo": qb - q * se, "hi": qb + q * se, "p": 2 * stats.t.sf(np.abs(qb / se), ddl), "ddl": ddl, "fmi": (riv + 2 / (ddl + 3)) / (1 + riv)})
`,
  power: String.raw`
from scipy.optimize import brentq
def pow_t(n1, n2, d, s, a, k): df = n1 + n2 - 2; return stats.nct.sf(stats.t.ppf(1 - a / k, df), df, abs(d) / (s * np.sqrt(1 / n1 + 1 / n2)))   # comme power.t.test
def pow_p(n1, n2, p1, p2, a, k, cc=False):   # comme power.prop.test
    d = abs(p1 - p2)
    if cc: d = max(0, d - (1 / n1 + 1 / n2) / 2)
    pb = (n1 * p1 + n2 * p2) / (n1 + n2); return stats.norm.cdf((d - stats.norm.ppf(1 - a / k) * np.sqrt(pb * (1 - pb) * (1 / n1 + 1 / n2))) / np.sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2))
def n_pour(f, cible): return brentq(lambda n: f(n) - cible, 2, 1e7, xtol=1e-10)
`,
  ps: String.raw`
import statsmodels.api as sm
def ologit(y, X, w=None, cl=None):   # régression logistique ordinale (odds proportionnels), y codé 0..K-1 ; Newton-Raphson ; IC sandwich (agrégés par grappe si cl)
    y = np.asarray(y, int); X = np.asarray(X, float).reshape(len(y), -1); n, p = X.shape; w = np.ones(n) if w is None else np.asarray(w, float); K = y.max() + 1; q = K - 1 + p
    F = lambda z: 1 / (1 + np.exp(-z)); c = np.cumsum(np.bincount(y, weights=w, minlength=K))[:-1] / w.sum(); par = np.r_[np.log(c / (1 - c)), np.zeros(p)]
    Da = np.zeros((n, q)); Db = np.zeros((n, q)); Da[y < K - 1, y[y < K - 1]] = 1; Db[y > 0, y[y > 0] - 1] = 1; Da[:, K - 1:] = -X; Db[:, K - 1:] = -X
    def parts(par):
        th, eta = par[:K - 1], X @ par[K - 1:]; fin_u, fin_l = y < K - 1, y > 0; up = np.where(fin_u, th[np.minimum(y, K - 2)] - eta, 0); lo = np.where(fin_l, th[np.maximum(y - 1, 0)] - eta, 0)
        Fu = np.where(fin_u, F(up), 1); Fl = np.where(fin_l, F(lo), 0); P = Fu - Fl; fu = np.where(fin_u, Fu * (1 - Fu), 0); fl = np.where(fin_l, Fl * (1 - Fl), 0)
        ga, gb = fu / P, -fl / P; haa = np.where(fin_u, fu * (1 - 2 * Fu), 0) / P - ga ** 2; hbb = -np.where(fin_l, fl * (1 - 2 * Fl), 0) / P - gb ** 2; hab = -ga * gb
        U = (ga[:, None] * Da + gb[:, None] * Db) * w[:, None]; H = (Da * (w * haa)[:, None]).T @ Da + (Db * (w * hbb)[:, None]).T @ Db + (Da * (w * hab)[:, None]).T @ Db + (Db * (w * hab)[:, None]).T @ Da
        return U, H, np.sum(w * np.log(P))
    U, H, ll = parts(par)
    for _ in range(100):
        st = np.linalg.solve(-H, U.sum(0)); t_ = 1.0
        while t_ > 1e-10:
            cand = par + t_ * st
            if np.all(np.diff(cand[:K - 1]) > 0):
                U2, H2, ll2 = parts(cand)
                if ll2 >= ll - 1e-12: break
            t_ /= 2
        par, U, H, ll = cand, U2, H2, ll2
        if np.max(np.abs(t_ * st)) < 1e-11: break
    B = np.linalg.inv(-H)
    if cl is not None:
        cl = np.asarray(cl); G = np.unique(cl); Ug = np.array([U[cl == g].sum(0) for g in G]); M_ = Ug.T @ Ug * len(G) / (len(G) - 1)
    else: M_ = U.T @ U
    return par[K - 1:], np.sqrt(np.diag(B @ M_ @ B))[K - 1:], par[:K - 1]
def brant(y, X, w=None):   # test de Brant (1990) des odds proportionnels : modèles binaires 1{Y > k}
    y = np.asarray(y, int); X = np.asarray(X, float).reshape(len(y), -1); n, p = X.shape; w = np.ones(n) if w is None else np.asarray(w, float); K = y.max() + 1; Xc = np.c_[np.ones(n), X]
    fits = [sm.GLM((y > k).astype(float), Xc, family=sm.families.Binomial(), freq_weights=w).fit(tol=1e-12) for k in range(K - 1)]; mu = [f.fittedvalues for f in fits]
    Wkl = lambda k, l: (Xc * (w * (np.minimum(mu[k], mu[l]) - mu[k] * mu[l]))[:, None]).T @ Xc; Vk = [np.linalg.inv(Wkl(k, k)) for k in range(K - 1)]
    VB = np.block([[Vk[k] if k == l else Vk[k] @ Wkl(k, l) @ Vk[l] for l in range(K - 1)] for k in range(K - 1)]); sel = [k * (p + 1) + 1 + j for k in range(K - 1) for j in range(p)]; VB = VB[np.ix_(sel, sel)]
    bs = np.concatenate([f.params[1:] for f in fits]); D = np.zeros(((K - 2) * p, (K - 1) * p))
    for k in range(K - 2):
        for j in range(p): D[k * p + j, j] = 1; D[k * p + j, (k + 1) * p + j] = -1
    d = D @ bs; chi = float(d @ np.linalg.solve(D @ VB @ D.T, d)); return chi, (K - 2) * p, stats.chi2.sf(chi, (K - 2) * p)
def rob(y, X, w, fam="gaussian", cl=None):   # régression pondérée, variance robuste « sandwich » HC0 (agrégée par grappe si cl)
    y, X, w = np.asarray(y, float), np.asarray(X, float), np.asarray(w, float); F = sm.families.Binomial() if fam == "binomial" else sm.families.Gaussian()
    m = sm.GLM(y, X, family=F, var_weights=w).fit(tol=1e-12); mu = m.mu; U = X * (w * (y - mu))[:, None]; W = w * (mu * (1 - mu) if fam == "binomial" else 1); B = np.linalg.inv((X * W[:, None]).T @ X)
    if cl is not None:
        cl = np.asarray(cl); G = np.unique(cl); Ug = np.array([U[cl == g].sum(0) for g in G]); M_ = Ug.T @ Ug * len(G) / (len(G) - 1)
    else: M_ = U.T @ U
    return m.params, np.sqrt(np.diag(B @ M_ @ B))
def apparier(lp, t, cal):   # 1:1 sans remise, exposés par score décroissant, plus proche voisin (premier dans l'ordre des données)
    lp, t = np.asarray(lp, float), np.asarray(t); tr = [i for i in np.argsort(-lp, kind="stable") if t[i] == 1]; dispo = list(np.flatnonzero(t == 0)); res = []
    for i in tr:
        if not dispo: break
        dd = np.abs(lp[dispo] - lp[i]); j = int(np.argmin(dd))
        if dd[j] <= cal: res.append((i, dispo.pop(j)))
    return res
def apparier_k(lp, t, cal, k):   # 1:k par tours successifs
    lp, t = np.asarray(lp, float), np.asarray(t); act = list(np.flatnonzero(t == 1)); dispo = list(np.flatnonzero(t == 0)); res = []
    for _ in range(k):
        tr = sorted(act, key=lambda i: (-lp[i], i)); nouv = []
        for i in tr:
            if not dispo: break
            dd = np.abs(lp[dispo] - lp[i]); j = int(np.argmin(dd))
            if dd[j] <= cal: res.append((i, dispo.pop(j))); nouv.append(i)
        act = nouv
        if not act: break
    return res
`,
  reg: String.raw`
import re as _re
def adec(lo, hi, m):   # décimales : bornes d'IC distinctes, comme l'application
    w = abs(hi - lo); return int(min(4, max(m, np.ceil(-np.log10(w)) + 1))) if np.isfinite(w) and w > 0 else m
def libelle(n, inv):   # « C(x3, Treatment(reference='H'))[T.F] » → « Sexe : F vs H »
    r = _re.match(r"C\((x\d+), Treatment\(reference=['\"](.*)['\"]\)\)\[T\.(.*)\]$", n)
    return f"{inv.get(r.group(1), r.group(1))} : {r.group(3)} vs {r.group(2)}" if r else inv.get(n, n)
`,
  roc: String.raw`
def roc_app(s, y, dir="auto", cut=np.nan):   # AUC (IC de DeLong), seuil de Youden, Se/Sp/VPP/VPN (Clopper-Pearson), comme l'application
    s, y = np.asarray(s, float), np.asarray(y, float); ok = np.isfinite(s) & np.isfinite(y); s, y = s[ok], y[ok]; x1, x0 = s[y == 1], s[y == 0]
    if dir == "auto": dir = "higher" if np.median(x1) >= np.median(x0) else "lower"
    sg = 1 if dir == "higher" else -1; X, Y = sg * x1, sg * x0; m, n = len(X), len(Y); Z = np.r_[X, Y]; rz = stats.rankdata(Z)
    V10 = (rz[:m] - stats.rankdata(X)) / n; V01 = 1 - (rz[m:] - stats.rankdata(Y)) / m; auc = V10.mean(); se = np.sqrt(V10.var(ddof=1) / m + V01.var(ddof=1) / n)
    u = np.unique(sg * s); th = (u[1:] + u[:-1]) / 2; Xs, Ys = np.sort(X), np.sort(Y)
    sens = 1 - np.searchsorted(Xs, th, side="left") / m; spec = np.searchsorted(Ys, th, side="left") / n; J = sens + spec - 1
    k = np.flatnonzero(J >= J.max() - 1e-12); k = k[np.argmax(sens[k])]; t = th[k] if not np.isfinite(cut) else sg * cut
    tp = int((X >= t).sum()); fn = m - tp; fp = int((Y >= t).sum()); tn = n - fp
    def cp(a, b):
        if b == 0: return (np.nan, np.nan, np.nan)
        r = stats.binomtest(a, b).proportion_ci(method="exact"); return (a / b, r.low, r.high)
    return {"dir": dir, "n1": m, "n0": n, "auc": auc, "ic": (max(0, auc - stats.norm.ppf(.975) * se), min(1, auc + stats.norm.ppf(.975) * se)), "seuil": sg * t, "se": cp(tp, m), "sp": cp(tn, n), "vpp": cp(tp, tp + fp), "vpn": cp(tn, tn + fn),
            "fpr": np.r_[0, (1 - spec)[::-1], 1], "tpr": np.r_[0, sens[::-1], 1], "V10": V10, "V01": V01}
def pc3(v): return f"{fmt_n(100 * v[0], 1)} [{fmt_n(100 * v[1], 1)} ; {fmt_n(100 * v[2], 1)}]"
def delong_apparie(s1, s2, y, d1, d2):
    s1, s2, y = np.asarray(s1, float), np.asarray(s2, float), np.asarray(y, float); ok = np.isfinite(s1) & np.isfinite(s2) & np.isfinite(y); a = roc_app(s1[ok], y[ok], d1); b = roc_app(s2[ok], y[ok], d2)
    v = a["V10"].var(ddof=1) / a["n1"] + a["V01"].var(ddof=1) / a["n0"] + b["V10"].var(ddof=1) / b["n1"] + b["V01"].var(ddof=1) / b["n0"] - 2 * (np.cov(a["V10"], b["V10"])[0, 1] / a["n1"] + np.cov(a["V01"], b["V01"])[0, 1] / a["n0"])
    z = (a["auc"] - b["auc"]) / np.sqrt(v); return ok.sum(), a["auc"], b["auc"], z, 2 * stats.norm.sf(abs(z))
`,
  mc: String.raw`
from statsmodels.stats.multitest import multipletests
PADJ = {"holm": "holm", "BH": "fdr_bh", "bonferroni": "bonferroni"}
def apres_global(lst, noms, te, d, methode="holm"):   # comparaisons deux à deux, comme l'application
    k = len(lst); n = [len(z) for z in lst]; m = [z.mean() for z in lst]; out = []
    if te == "kruskal":
        y = np.concatenate(lst); N = len(y); r = stats.rankdata(y); _, tt = np.unique(y, return_counts=True); g = np.repeat(np.arange(k), n); Rb = [r[g == i].mean() for i in range(k)]
        for i in range(k):
            for j in range(i + 1, k):
                se = np.sqrt((N * (N + 1) / 12 - (tt ** 3 - tt).sum() / (12 * (N - 1))) * (1 / n[i] + 1 / n[j])); z = (Rb[j] - Rb[i]) / se; out.append([f"{noms[j]} vs {noms[i]}", f"z = {fmt_n(z, 2)}", 2 * stats.norm.sf(abs(z))])
        adj = multipletests([o[2] for o in out], method=PADJ[methode])[1]
        for o, a in zip(out, adj): o[2] = a
    else:
        v = [z.var(ddof=1) for z in lst]; dfe = sum(n) - k; mse = sum((ni - 1) * vi for ni, vi in zip(n, v)) / dfe
        for i in range(k):
            for j in range(i + 1, k):
                dif = m[j] - m[i]
                if te == "anova": se = np.sqrt(mse / 2 * (1 / n[i] + 1 / n[j])); df = dfe; qv = abs(dif) / se; qc = stats.studentized_range.ppf(.95, k, df); lo, hi = dif - qc * se, dif + qc * se
                else: a, b = v[i] / n[i], v[j] / n[j]; se = np.sqrt(a + b); df = (a + b) ** 2 / (a ** 2 / (n[i] - 1) + b ** 2 / (n[j] - 1)); qv = abs(dif) / se * np.sqrt(2); qc = stats.studentized_range.ppf(.95, k, df) / np.sqrt(2); lo, hi = dif - qc * se, dif + qc * se
                out.append([f"{noms[j]} vs {noms[i]}", f"Δ = {fmt_n(dif, d)} [{fmt_n(lo, d)} ; {fmt_n(hi, d)}]", stats.studentized_range.sf(qv, k, df)])
    return pd.DataFrame([(a, b, fmt_p(c)) for a, b, c in out], columns=["paire", "stat", "p"])
`,
  surv: String.raw`
import statsmodels.formula.api as smf
from statsmodels.duration.survfunc import survdiff
Z975 = 1.959963984540054
def jours(x):   # date (et heure éventuelle) → jours
    s = chr_(x).str.slice(0, 16); d = pd.to_datetime(s.str.slice(0, 10), format="%Y-%m-%d", errors="coerce")
    h = pd.to_numeric(s.str.slice(11, 13), errors="coerce").fillna(0); m = pd.to_numeric(s.str.slice(14, 16), errors="coerce").fillna(0)
    return (d - pd.Timestamp("1970-01-01")).dt.total_seconds() / 86400 + h / 24 + m / 1440
def km_fit(t, e):   # Kaplan-Meier, IC « log » (comme survfit de R et l'application)
    t = np.asarray(t, float); e = np.asarray(e, int); o = np.argsort(t, kind="mergesort"); t, e = t[o], e[o]; n = len(t)
    f = {"time": [], "nrisk": [], "ncens": [], "surv": [], "lower": [], "upper": [], "n": n, "events": int(e.sum())}; S, v = 1.0, 0.0
    ut, first, cnt = np.unique(t, return_index=True, return_counts=True)
    for u, i0, c in zip(ut, first, cnt):
        nr = n - i0; d = int(e[i0:i0 + c].sum())
        if d: S *= 1 - d / nr; v = v + d / (nr * (nr - d)) if nr > d else np.inf
        se = np.sqrt(v) if S > 0 and np.isfinite(v) else np.nan
        f["time"].append(u); f["nrisk"].append(nr); f["ncens"].append(c - d); f["surv"].append(S)
        f["lower"].append(S * np.exp(-Z975 * se) if np.isfinite(se) else np.nan); f["upper"].append(min(1, S * np.exp(Z975 * se)) if np.isfinite(se) else np.nan)
    return f
def findq(x, y, p, tol=np.sqrt(np.finfo(float).eps)):   # algorithme de survival:::findq (milieu des plateaux)
    fin = [v for v in y if np.isfinite(v)]
    if not fin or max(fin) < p: return np.nan
    xmax, seen, xs, ys = x[-1], set(), [], []
    for a, b in zip(x, y):
        k = b if np.isfinite(b) else "NA"
        if k in seen: continue
        seen.add(k); xs.append(a); ys.append(b)
    idx = [(v, i + 1) for i, v in enumerate(ys) if np.isfinite(v)]
    def ap(sh):
        kx = [a + sh for a, _ in idx]
        if p < kx[0] or p > kx[-1]: return None
        for a, (_, b) in zip(kx, idx):
            if a >= p: return b
        return None
    i1, i2 = ap(tol), ap(-tol)
    q = (xs[i1 - 1] + xs[i2 - 1]) / 2 if i1 and i2 else np.nan
    if p == 0: q = xs[0]
    if np.isfinite(ys[-1]) and abs(p - ys[-1]) < tol: q = (xs[i1 - 1] + xmax) / 2 if i1 else np.nan
    return q
def km_median(f):
    x = [0.0] + list(f["time"]); y = lambda s: [0.0] + [1 - v if np.isfinite(v) else np.nan for v in s]
    return findq(x, y(f["surv"]), .5), findq(x, y(f["lower"]), .5), findq(x, y(f["upper"]), .5)
def surv_at(f, t):
    j = max([i for i, u in enumerate(f["time"]) if u <= t], default=-1)
    return (1.0, np.nan, np.nan) if j < 0 else (f["surv"][j], f["lower"][j], f["upper"][j])
def km_ligne(t, e, nom, temps_t, d):
    f = km_fit(t, e); md, lo, hi = km_median(f)
    med = "non atteinte" if not np.isfinite(md) else f"{fmt_n(md, d)} [{fmt_n(lo, d)} ; {'non atteinte' if not np.isfinite(hi) else fmt_n(hi, d)}]"
    row = {"Groupe": nom, "N": f["n"], "Evenements": f"{f['events']} ({fmt_n(100 * f['events'] / f['n'], 1)})", "Mediane": med}
    for tt in temps_t:
        s, l, u = surv_at(f, tt); row[f"Survie à {tt}"] = "100" if s == 1 else f"{fmt_n(100 * s, 1)} [{fmt_n(100 * l, 1)} ; {fmt_n(100 * u, 1)}]"
    return row
def cox_zph(t, e, X, beta, terms):   # test des risques proportionnels (cox.zph de R ≥ 3, transformation km, Efron)
    t = np.asarray(t, float); e = np.asarray(e, int); X = np.asarray(X, float); X = X - X.mean(0); p = X.shape[1]
    f = km_fit(t, e); ft, fs = np.array(f["time"]), np.array(f["surv"])
    smin = lambda u: fs[ft < u][-1] if (ft < u).any() else 1.0
    tt = {u: 1 - smin(u) for u in np.unique(t[e == 1])}; gbar = np.mean([tt[u] for u in t[e == 1]])
    o = np.lexsort((e, -t)); t, e, X = t[o], e[o], X[o]; w = np.exp(X @ beta); n = len(t)
    U2 = np.zeros(p); I = np.zeros((2 * p, 2 * p)); S0, S1, S2 = 0.0, np.zeros(p), np.zeros((p, p)); i = 0
    while i < n:
        j = i
        while j < n and t[j] == t[i]: j += 1
        xi, wi, di = X[i:j], w[i:j], e[i:j] == 1
        S0 += wi.sum(); S1 += wi @ xi; S2 += (xi * wi[:, None]).T @ xi
        dc = int(di.sum())
        if dc:
            g = tt[t[i]] - gbar; D0 = wi[di].sum(); D1 = wi[di] @ xi[di]; D2 = (xi[di] * wi[di][:, None]).T @ xi[di]; X1 = xi[di].sum(0)
            for k in range(dc):
                fr = k / dc; s0 = S0 - fr * D0; s1 = S1 - fr * D1; V = (S2 - fr * D2) / s0 - np.outer(s1, s1) / s0 ** 2
                U2 += g * (X1 / dc - s1 / s0); I[:p, :p] += V; I[:p, p:] += g * V; I[p:, :p] += g * V; I[p:, p:] += g * g * V
        i = j
    out = []
    for nom, cols in terms + [("GLOBAL", list(range(p)))]:
        kk = list(range(p)) + [c + p for c in cols]; u = np.r_[np.zeros(p), U2[cols]]; chi = float(u @ np.linalg.solve(I[np.ix_(kk, kk)], u))
        out.append({"Terme": nom, "chi2": round(chi, 2), "ddl": len(cols), "p": fmt_p(stats.chi2.sf(chi, len(cols)))})
    return pd.DataFrame(out)
def c_harrell(t, e, eta):   # concordance de Harrell (comme concordance() de R)
    t, e, eta = np.asarray(t, float), np.asarray(e, int), np.asarray(eta, float); u = np.unique(eta); rk = np.searchsorted(u, eta) + 1; m = len(u); bit = np.zeros(m + 1)
    def add(i):
        while i <= m: bit[i] += 1; i += i & -i
    def pre(i):
        s = 0.0
        while i > 0: s += bit[i]; i -= i & -i
        return s
    o = np.argsort(-t, kind="mergesort"); conc = disc = tie = tot = 0; k = 0; n = len(t)
    while k < n:
        q = k
        while q < n and t[o[q]] == t[o[k]]: q += 1
        grp = o[k:q]
        for i in grp[e[grp] == 0]: add(rk[i]); tot += 1
        for i in grp[e[grp] == 1]: lo, le = pre(rk[i] - 1), pre(rk[i]); conc += lo; tie += le - lo; disc += tot - le
        for i in grp[e[grp] == 1]: add(rk[i]); tot += 1
        k = q
    return (conc + tie / 2) / (conc + disc + tie)
def p_eq(p): s = fmt_p(p); return f"p {s}" if s.startswith("<") else f"p = {s}"
def libelle(n, inv):   # « C(x3, Treatment(reference='H'))[T.F] » → « Sexe : F vs H »
    import re
    r = re.match(r"C\((x\d+), Treatment\(reference=['\"](.*)['\"]\)\)\[T\.(.*)\]$", n)
    return f"{inv.get(r.group(1), r.group(1))} : {r.group(3)} vs {r.group(2)}" if r else inv.get(n, n)
def hr_tab(m, inv={}):
    ci = np.asarray(m.conf_int()); return pd.DataFrame({"HR": [fmt_n(v, 2) for v in np.exp(m.params)], "IC95": [f"[{fmt_n(a, 2)} ; {fmt_n(b, 2)}]" for a, b in np.exp(ci)], "p": [fmt_p(v) for v in m.pvalues]}, index=[libelle(n, inv) for n in m.model.exog_names])
`
};
const rq = s => "`" + String(s).replace(/`/g, "") + "`";
const rs = s => JSON.stringify(String(s));
const ps = s => JSON.stringify(String(s));
const isNumLike = v => isFinite(num(v)) && String(v).trim() !== "";
function helpers(lang, needs) {
  const X = lang === "R" ? R_EXTRA : PY_EXTRA;
  const h =
    (lang === "R" ? R_HELPERS : PY_HELPERS) +
    [...(needs || [])]
      .filter(k => X[k])
      .map(k => X[k])
      .join("");
  const w = SET.welch === true || SET.welch === "1";
  return h
    .replace("__ALPHA__", String(SET.alpha))
    .replace("__WELCH__", lang === "R" ? (w ? "TRUE" : "FALSE") : w ? "True" : "False")
    .replace(/__DEC__/g, SET.lang !== "en" ? '","' : '"."')
    .replace("__PLT__", SET.lang === "fr" ? '"< 0,001"' : '"< 0.001"');
}
/** Chargement : table cible + sources à clé unique (colonnes en collision renommées « Table:col »), ou table de détail + variables de la cible.
 *  Les noms de feuilles sont ceux du classeur complet (31 caractères au plus, uniques). */
function loadCode(level, lang) {
  const f = slug(projName()) + "_complet.xlsx";
  const tc = P.tables[P.cible];
  const srcs = P.order.filter(n => P.tables[n].role === "source" && P.tables[n].unique);
  const L = [];
  const SM = sheetMap();
  const sh = n => SM[n] || n;
  if (lang === "R") {
    L.push(`fichier <- ${rs(f)}   # export « XLSX complet » de l'application`, `cible <- lire(${rs(sh(P.cible))})`);
    if (level === P.cible) {
      srcs.forEach(n => {
        const col = P.tables[n].cols.filter(c => c !== P.cle && tc.cols.includes(c));
        L.push(
          `src <- lire(${rs(sh(n))}) %>% filter(!is.na(${rq(P.cle)}))${col.length ? ` %>% rename(${col.map(c => `${rq(n + ":" + c)} = ${rq(c)}`).join(", ")})` : ""}`,
          `cible <- left_join(cible, src, by = ${rs(P.cle)}, na_matches = "never")`
        );
      });
      L.push("df <- cible");
    } else {
      const td = P.tables[level];
      const add = tc.cols.filter(c => c !== P.cle && !td.cols.includes(c));
      L.push(`df <- lire(${rs(sh(level))})`);
      if (add.length)
        L.push(
          `df <- left_join(df, cible %>% select(${rq(P.cle)}, ${add.map(rq).join(", ")}) %>% rename(${add.map(c => `${rq(P.cible + ":" + c)} = ${rq(c)}`).join(", ")}), by = ${rs(P.cle)}, na_matches = "never")`
        );
    }
  } else {
    L.push(`fichier = ${ps(f)}   # export « XLSX complet » de l'application`, `cible = lire(${ps(sh(P.cible))})`);
    if (level === P.cible) {
      srcs.forEach(n => {
        const col = P.tables[n].cols.filter(c => c !== P.cle && tc.cols.includes(c));
        L.push(
          `src = lire(${ps(sh(n))}).dropna(subset=[${ps(P.cle)}])${col.length ? `.rename(columns={${col.map(c => `${ps(c)}: ${ps(n + ":" + c)}`).join(", ")}})` : ""}`,
          `cible = cible.merge(src, on=${ps(P.cle)}, how="left")`
        );
      });
      L.push("df = cible");
    } else {
      const td = P.tables[level];
      const add = tc.cols.filter(c => c !== P.cle && !td.cols.includes(c));
      L.push(`df = lire(${ps(sh(level))})`);
      if (add.length)
        L.push(
          `df = df.merge(cible[[${[P.cle, ...add].map(ps).join(", ")}]].dropna(subset=[${ps(P.cle)}]).rename(columns={${add.map(c => `${ps(c)}: ${ps(P.cible + ":" + c)}`).join(", ")}}), on=${ps(P.cle)}, how="left")`
        );
    }
  }
  (P.recodes || []).forEach(r =>
    L.push(
      `# Variable dérivée dans l'application : ${r.name} (${r.method}${r.src2 ? " : " + r.src + " → " + r.src2 : ""}${r.param ? " : " + r.param : ""}) — incluse dans l'export ; règle au dictionnaire`
    )
  );
  (P.reshapes || []).forEach(r =>
    L.push(
      r.dir === "long"
        ? `# Table restructurée dans l'application (large → long) : ${r.table} — incluse dans l'export ; équivalent : ${lang === "R" ? "tidyr::pivot_longer()" : "pandas.wide_to_long() / melt()"}`
        : `# Colonnes restructurées (long → large) depuis ${r.table} selon ${r.tc} — incluses dans l'export (Variables_derivees) ; équivalent : ${lang === "R" ? "tidyr::pivot_wider()" : "pandas.pivot_table()"}`
    )
  );
  return L.join("\n");
}
function filterCode(filters, lang) {
  if (!filters || !filters.length) return "";
  const parts = filters.map(f => {
    const v = f.v,
      val = f.val;
    const n = isNumLike(val);
    const list = String(val)
      .split("|")
      .map(x => x.trim());
    const allNum = list.every(isNumLike);
    if (lang === "R") {
      const c = rq(v);
      switch (f.op) {
        case "=":
          return n ? `num(${c}) == ${num(val)}` : `chr(${c}) == ${rs(String(val).trim())}`;
        case "≠":
          return n ? `num(${c}) != ${num(val)}` : `chr(${c}) != ${rs(String(val).trim())}`;
        case "<":
          return `num(${c}) < ${num(val)}`;
        case "≤":
          return `num(${c}) <= ${num(val)}`;
        case ">":
          return `num(${c}) > ${num(val)}`;
        case "≥":
          return `num(${c}) >= ${num(val)}`;
        case "renseigné":
          return `!is.na(chr(${c}))`;
        case "manquant":
          return `is.na(chr(${c}))`;
        case "parmi":
          return allNum ? `num(${c}) %in% c(${list.map(num).join(", ")})` : `chr(${c}) %in% c(${list.map(rs).join(", ")})`;
      }
    } else {
      const c = `df[${ps(v)}]`;
      switch (f.op) {
        case "=":
          return n ? `(num(${c}) == ${num(val)})` : `(chr_(${c}) == ${ps(String(val).trim())})`;
        case "≠":
          return n ? `(num(${c}) != ${num(val)}) & num(${c}).notna()` : `(chr_(${c}) != ${ps(String(val).trim())}) & chr_(${c}).notna()`;
        case "<":
          return `(num(${c}) < ${num(val)})`;
        case "≤":
          return `(num(${c}) <= ${num(val)})`;
        case ">":
          return `(num(${c}) > ${num(val)})`;
        case "≥":
          return `(num(${c}) >= ${num(val)})`;
        case "renseigné":
          return `(chr_(${c}).notna())`;
        case "manquant":
          return `(chr_(${c}).isna())`;
        case "parmi":
          return allNum ? `(num(${c}).isin([${list.map(num).join(", ")}]))` : `(chr_(${c}).isin([${list.map(ps).join(", ")}]))`;
      }
    }
  });
  return lang === "R"
    ? `df <- df %>% filter(${parts.join(", ")})   # sous-population`
    : `df = df[(${parts.join(") & (")})].copy()   # sous-population`;
}
/** Métadonnées des variables transmises au script : nature, modalités (ordre de l'application), modalité principale (binaire). */
function natList(data, rows, vars) {
  return vars.map(v => {
    const vi = varInfo(data, v);
    const n = vNature(data, v);
    const lv = levels(
      vi.table,
      vi.col,
      rows.map(r => ({ [vi.col]: r[v] }))
    );
    return { v, n, lv, main: ["binaire", "nominale", "ordinale"].includes(n) && lv.length ? mainLevel(data, v, rows) : "" };
  });
}
function analysisCode(spec, lang) {
  const data = getData(spec.level || P.cible);
  const rows = applyFilters(data.rows, spec.filters);
  const o = spec.opts || {};
  const d = o.dec ?? SET.dec;
  const t = spec.type;
  const L = [];
  const vR = arr => `c(${arr.map(rs).join(", ")})`,
    vP = arr => `[${arr.map(ps).join(", ")}]`;
  const R = lang === "R";
  const glev0 = spec.group ? (groupsOf(data, rows, spec.group) || { lv: [] }).lv : [];
  const glevK = t === "desc" && Array.isArray(o.levels) && o.levels.length ? glev0.filter(l => o.levels.includes(l)) : glev0;
  const glev = glevK.length ? glevK : glev0;
  const gR = () =>
    spec.group
      ? `gg <- chr(df[[${rs(spec.group)}]]); G <- setNames(lapply(${vR(glev)}, function(l) df[!is.na(gg) & gg == l, , drop = FALSE]), ${vR(glev)})`
      : `G <- list(Total = df)`;
  const gP = () =>
    spec.group ? `gg = chr_(df[${ps(spec.group)}]); G = {l: df[(gg == l).values] for l in ${vP(glev)}}` : `G = {"Total": df}`;
  if (t === "desc") {
    const meta = natList(data, rows, spec.vars).filter(m => ["continue", "binaire", "nominale", "ordinale", "date"].includes(m.n));
    const cont = o.cont || "auto";
    const showP = spec.group && glev.length >= 2 && o.showP !== false;
    const showES = spec.group && glev.length >= 2 && !!o.effect;
    if (R)
      L.push(
        `vars <- list(${meta.map(m => `list(v = ${rs(m.v)}, nat = ${rs(m.n)}, lev = ${vR(m.lv)}, main = ${rs(m.main)})`).join(",\n             ")})`,
        `cont_mode <- ${rs(cont)}; d <- ${d}; avec_p <- ${showP ? "TRUE" : "FALSE"}; avec_es <- ${showES ? "TRUE" : "FALSE"}`,
        ...(showES
          ? [
              `# tailles d'effet : d de Cohen ou r bisérial de rang (2 groupes), eta² ou epsilon² (3 groupes ou plus), V de Cramér (qualitatives)`,
              `es_cont <- function(lst, normal) { lst <- lst[sapply(lst, length) >= 2]; k <- length(lst); if (k < 2) return("—"); a <- lst[[1]]; b <- if (k == 2) lst[[2]] else NULL; tous <- unlist(lst); n <- length(tous)`,
              `  if (k == 2 && normal) return(paste("d =", fmt_n((mean(a) - mean(b)) / sqrt(((length(a) - 1) * var(a) + (length(b) - 1) * var(b)) / (length(a) + length(b) - 2)), 2)))`,
              `  if (k == 2) { U <- unname(wilcox.test(a, b, exact = FALSE)$statistic); return(paste("r_rb =", fmt_n(2 * U / (length(a) * length(b)) - 1, 2))) }`,
              `  if (normal) { gm <- mean(tous); return(paste("eta² =", fmt_n(sum(sapply(lst, function(x) length(x) * (mean(x) - gm)^2)) / sum((tous - gm)^2), 3))) }`,
              `  H <- unname(kruskal.test(lst)$statistic); paste("epsilon² =", fmt_n(H / ((n^2 - 1) / (n + 1)), 3)) }`,
              `es_tab <- function(tab) { tab <- tab[rowSums(tab) > 0, colSums(tab) > 0, drop = FALSE]; m <- min(dim(tab)) - 1; if (m < 1) return("—"); X <- unname(suppressWarnings(chisq.test(tab, correct = FALSE))$statistic); paste("V =", fmt_n(sqrt(X / (sum(tab) * m)), 2)) }`
            ]
          : []),
        gR(),
        `out <- list(); pv <- c(); grp_cols <- function(f) if (${spec.group ? "TRUE" : "FALSE"}) sapply(G, f) else NULL`,
        `for (x in vars) {`,
        `  if (x$nat == "continue") {`,
        `    lst <- lapply(G, function(g) { z <- num(g[[x$v]]); z[is.finite(z)] }); nm <- all(sapply(lst, length) >= 3) && normal_all(lst)`,
        `    use_mean <- if (cont_mode == "auto") nm else cont_mode == "mean"; ok <- lst[sapply(lst, length) >= 2]`,
        `    tt <- if (avec_p && length(ok) >= 2) cont_test(ok) else list(p = NA, test = NA); pv[x$v] <- tt$p`,
        `    out[[length(out) + 1]] <- c(Variable = x$v, Total = cont_cell(num(df[[x$v]]), use_mean, d), grp_cols(function(g) cont_cell(num(g[[x$v]]), use_mean, d)), p = fmt_p(tt$p), if (avec_es) c(Effet = es_cont(lst, nm)), Test = tt$test)`,
        `  } else if (x$nat == "date") {`,
        `    dd <- sort(as.Date(substr(chr(df[[x$v]]), 1, 10), optional = TRUE)); out[[length(out) + 1]] <- c(Variable = paste(x$v, "(période)"), Total = if (length(dd)) paste(min(dd), "→", max(dd)) else "—", grp_cols(function(g) ""), p = "", if (avec_es) c(Effet = ""), Test = "")`,
        `  } else {`,
        `    tab <- matrix(sapply(G, function(g) { z <- chr(g[[x$v]]); sapply(x$lev, function(l) sum(z == l, na.rm = TRUE)) }), nrow = length(x$lev))`,
        `    tt <- if (avec_p) tab_test(tab) else list(p = NA, test = NA); pv[x$v] <- tt$p`,
        `    lev <- if (x$nat == "binaire" && length(x$lev) <= 2) x$main else x$lev`,
        `    cell <- function(g, l) { z <- chr(g[[x$v]]); n <- sum(!is.na(z)); k <- sum(z == l, na.rm = TRUE); if (n) paste0(k, " (", fmt_n(100 * k / n, d), ")") else "—" }`,
        `    for (l in lev) out[[length(out) + 1]] <- c(Variable = paste(x$v, "=", l), Total = cell(df, l), grp_cols(function(g) cell(g, l)), p = fmt_p(tt$p), if (avec_es) c(Effet = es_tab(tab)), Test = tt$test)`,
        `  }`,
        `}`,
        `res <- as.data.frame(do.call(rbind, out), check.names = FALSE); print(res, right = FALSE)`,
        ...(showP && o.padj && o.padj !== "none" ? [`cat("p ajustés (${o.padj}) :\\n"); print(fmt_p(p.adjust(pv, ${rs(o.padj)})))`] : []),
        `write.csv2(res, ${rs(slug(spec.title) + ".csv")}, row.names = FALSE)`
      );
    else
      L.push(
        `vars = [${meta.map(m => `(${ps(m.v)}, ${ps(m.n)}, ${vP(m.lv)}, ${ps(m.main)})`).join(",\n        ")}]`,
        `cont_mode, d, avec_p, avec_es = ${ps(cont)}, ${d}, ${showP ? "True" : "False"}, ${showES ? "True" : "False"}`,
        ...(showES
          ? [
              `# tailles d'effet : d de Cohen ou r bisérial de rang (2 groupes), eta² ou epsilon² (3 groupes ou plus), V de Cramér (qualitatives)`,
              `def es_cont(lst, normal):`,
              `    lst = [x for x in lst if len(x) >= 2]`,
              `    if len(lst) < 2: return "—"`,
              `    tous = np.concatenate(lst); n = len(tous)`,
              `    if len(lst) == 2:`,
              `        a, b = lst`,
              `        if normal: return f"d = {fmt_n((a.mean() - b.mean()) / np.sqrt(((len(a) - 1) * a.var(ddof=1) + (len(b) - 1) * b.var(ddof=1)) / (len(a) + len(b) - 2)), 2)}"`,
              `        U = stats.mannwhitneyu(a, b, alternative="two-sided", method="asymptotic").statistic; return f"r_rb = {fmt_n(2 * U / (len(a) * len(b)) - 1, 2)}"`,
              `    if normal: gm = tous.mean(); return f"eta² = {fmt_n(sum(len(x) * (x.mean() - gm) ** 2 for x in lst) / ((tous - gm) ** 2).sum(), 3)}"`,
              `    H = stats.kruskal(*lst).statistic; return f"epsilon² = {fmt_n(H / ((n ** 2 - 1) / (n + 1)), 3)}"`,
              `def es_tab(tab):`,
              `    tab = tab[tab.sum(1) > 0][:, tab.sum(0) > 0]; m = min(tab.shape) - 1`,
              `    if m < 1: return "—"`,
              `    X = stats.chi2_contingency(tab, correction=False)[0]; return f"V = {fmt_n(np.sqrt(X / (tab.sum() * m)), 2)}"`
            ]
          : []),
        gP(),
        `par_groupe = ${spec.group ? "True" : "False"}; out = []; pv = {}`,
        `for v, nat, lev, main in vars:`,
        `    if nat == "continue":`,
        `        lst = [num(g[v]).dropna().values for g in G.values()]`,
        `        nm = all(len(x) >= 3 for x in lst) and normal_all(lst)`,
        `        use_mean = nm if cont_mode == "auto" else cont_mode == "mean"; ok = [x for x in lst if len(x) >= 2]`,
        `        p, test = cont_test(ok) if avec_p and len(ok) >= 2 else (np.nan, None); pv[v] = p`,
        `        out.append({"Variable": v, "Total": cont_cell(num(df[v]).values, use_mean, d), **({k: cont_cell(x, use_mean, d) for k, x in zip(G, lst)} if par_groupe else {}), "p": fmt_p(p), **({"Effet": es_cont(lst, nm)} if avec_es else {}), "Test": test})`,
        `    elif nat == "date":`,
        `        dd = pd.to_datetime(chr_(df[v]).str.slice(0, 10), errors="coerce").dropna()`,
        `        out.append({"Variable": f"{v} (période)", "Total": f"{dd.min().date()} → {dd.max().date()}" if len(dd) else "—", **({k: "" for k in G} if par_groupe else {}), "p": "", **({"Effet": ""} if avec_es else {}), "Test": ""})`,
        `    else:`,
        `        tab = np.array([[(chr_(g[v]) == l).sum() for g in G.values()] for l in lev])`,
        `        p, test = tab_test(tab) if avec_p else (np.nan, None); pv[v] = p`,
        `        shown = [main] if nat == "binaire" and len(lev) <= 2 else lev`,
        `        def cell(g, l): z = chr_(g[v]); n = z.notna().sum(); k = (z == l).sum(); return f"{k} ({fmt_n(100 * k / n, d)})" if n else "—"`,
        `        for l in shown: out.append({"Variable": f"{v} = {l}", "Total": cell(df, l), **({k: cell(g, l) for k, g in G.items()} if par_groupe else {}), "p": fmt_p(p), **({"Effet": es_tab(tab)} if avec_es else {}), "Test": test})`,
        `res = pd.DataFrame(out); print(res.to_string(index=False))`,
        ...(showP && o.padj && o.padj !== "none"
          ? [
              `ok = {k: x for k, x in pv.items() if np.isfinite(x)}; print("p ajustés (${o.padj}) :", {k: fmt_p(a) for k, a in zip(ok, multipletests(list(ok.values()), method=PADJ[${ps(o.padj)}])[1])})`
            ]
          : []),
        `res.to_csv(${ps(slug(spec.title) + ".csv")}, sep=";", index=False, encoding="utf-8-sig")`
      );
  } else if (t === "compare") {
    const two = glev.length === 2;
    let forced = o.test && o.test !== "auto" ? o.test : "auto";
    if (forced !== "auto") {
      if (!two && (forced === "student" || forced === "welch")) forced = forced === "welch" ? "welch_anova" : "anova";
      if (two && (forced === "anova" || forced === "welch_anova")) forced = forced === "welch_anova" ? "welch" : "student";
    }
    if (R)
      L.push(
        gR(),
        `force <- ${rs(forced)}; d <- ${o.dec ?? 2}; pv <- c()`,
        `for (v in ${vR(spec.vars)}) {`,
        `  lst <- lapply(G, function(g) { z <- num(g[[v]]); z[is.finite(z)] }); te <- if (force == "auto") choix_test(lst) else force; if (is.na(te)) next; r <- run_test(lst, te)`,
        `  es <- switch(te, student = , welch = paste("d =", fmt_n((mean(lst[[1]]) - mean(lst[[2]])) / sqrt(((length(lst[[1]]) - 1) * var(lst[[1]]) + (length(lst[[2]]) - 1) * var(lst[[2]])) / (length(lst[[1]]) + length(lst[[2]]) - 2)), 2)),`,
        `    mwu = paste("r_rb =", fmt_n(r$rrb, 2)), anova = , welch_anova = { y <- unlist(lst); paste("eta2 =", fmt_n(sum(sapply(lst, function(z) length(z) * (mean(z) - mean(y))^2)) / sum((y - mean(y))^2), 3)) },`,
        `    kruskal = { n <- length(unlist(lst)); paste("eps2 =", fmt_n(kruskal.test(lst)$statistic / ((n^2 - 1) / (n + 1)), 3)) })`,
        `  cat(v, "|", paste(sprintf("%s : n = %d ; %s ± %s ; %s [%s ; %s]", names(lst), sapply(lst, length), fmt_n(sapply(lst, mean), d), fmt_n(sapply(lst, sd), d), fmt_n(sapply(lst, median), d), fmt_n(sapply(lst, quantile, .25), d), fmt_n(sapply(lst, quantile, .75), d)), collapse = " | "),`,
        `      "|", te, r$stat, "p =", fmt_p(r$p), "|", es, if (!is.null(r$diff)) paste("| différence", fmt_n(r$est, d), "[", fmt_n(r$diff[1], d), ";", fmt_n(r$diff[2], d), "]") else "",`,
        `      "| Shapiro p :", paste(fmt_p(sapply(lst, sw_p)), collapse = " / "), "| Levene (Brown-Forsythe) p =", fmt_p(levene_bf(lst)), "\\n")`,
        ...(!two && (o.posthoc || "sig") !== "none"
          ? [
              `  if (length(lst) > 2 && te %in% c("anova", "welch_anova", "kruskal") && (${(o.posthoc || "sig") === "always" ? "TRUE" : "r$p < ALPHA"})) print(apres_global(lst, te, d, ${rs(o.phadj || "holm")}), right = FALSE, row.names = FALSE)`
            ]
          : []),
        `  pv[v] <- r$p }`,
        ...(o.padj && o.padj !== "none" ? [`cat("p ajustés (${o.padj}) :\\n"); print(fmt_p(p.adjust(pv, ${rs(o.padj)})))`] : [])
      );
    else
      L.push(
        gP(),
        `force, d = ${ps(forced)}, ${o.dec ?? 2}; pv = {}`,
        `for v in ${vP(spec.vars)}:`,
        `    lst = [num(g[v]).dropna().values for g in G.values()]; te = choix_test(lst) if force == "auto" else force`,
        `    if te is None: continue`,
        `    r = run_test(lst, te)`,
        `    if te in ("student", "welch"): n1, n2 = len(lst[0]), len(lst[1]); es = f"d = {fmt_n((lst[0].mean() - lst[1].mean()) / np.sqrt(((n1 - 1) * lst[0].var(ddof=1) + (n2 - 1) * lst[1].var(ddof=1)) / (n1 + n2 - 2)), 2)}"`,
        `    elif te == "mwu": es = f"r_rb = {fmt_n(r['rrb'], 2)}"`,
        `    elif te in ("anova", "welch_anova"): y = np.concatenate(lst); es = f"eta2 = {fmt_n(sum(len(z) * (z.mean() - y.mean()) ** 2 for z in lst) / ((y - y.mean()) ** 2).sum(), 3)}"`,
        `    else: n = sum(map(len, lst)); es = f"eps2 = {fmt_n(stats.kruskal(*lst).statistic / ((n * n - 1) / (n + 1)), 3)}"`,
        `    desc = " | ".join(f"{k} : n = {len(z)} ; {fmt_n(z.mean(), d)} ± {fmt_n(z.std(ddof=1), d)} ; {fmt_n(np.median(z), d)} [{fmt_n(np.quantile(z, .25), d)} ; {fmt_n(np.quantile(z, .75), d)}]" for k, z in zip(G, lst))`,
        `    dif = f" | différence {fmt_n(r['est'], d)} [{fmt_n(r['diff'][0], d)} ; {fmt_n(r['diff'][1], d)}]" if "diff" in r else ""`,
        `    print(v, "|", desc, "|", te, r["stat"], "p =", fmt_p(r["p"]), "|", es + dif, "| Shapiro p :", " / ".join(fmt_p(sw_p(z)) for z in lst), "| Levene (Brown-Forsythe) p =", fmt_p(levene_bf(lst)))`,
        ...(!two && (o.posthoc || "sig") !== "none"
          ? [
              `    if len(lst) > 2 and te in ("anova", "welch_anova", "kruskal") and ${(o.posthoc || "sig") === "always" ? "True" : 'r["p"] < ALPHA'}: print(apres_global(lst, list(G), te, d, ${ps(o.phadj || "holm")}).to_string(index=False))`
            ]
          : []),
        `    pv[v] = r["p"]`,
        ...(o.padj && o.padj !== "none"
          ? [
              `print("p ajustés (${o.padj}) :", {k: fmt_p(a) for k, a in zip(pv, multipletests(list(pv.values()), method=PADJ[${ps(o.padj)}])[1])})`
            ]
          : [])
      );
  } else if (t === "props") {
    const meta = natList(data, rows, spec.vars);
    if (R)
      L.push(
        gR(),
        `vars <- list(${meta.map(m => `list(v = ${rs(m.v)}, lev = ${m.n === "binaire" ? rs(m.main) : vR(m.lv)})`).join(", ")})`,
        `for (x in vars) for (l in x$lev) for (k in names(G)) { y <- chr(G[[k]][[x$v]]); n <- sum(!is.na(y)); s <- sum(y == l, na.rm = TRUE); ci <- wilson(s, n)`,
        `  cat(x$v, l, k, ":", s, "/", n, "(", fmt_n(100 * s / n), "%) IC 95 %", fmt_n(100 * ci[1]), ";", fmt_n(100 * ci[2]), "\\n") }`
      );
    else
      L.push(
        gP(),
        `vars = [${meta.map(m => `(${ps(m.v)}, ${m.n === "binaire" ? vP([m.main]) : vP(m.lv)})`).join(", ")}]`,
        `for v, lev in vars:`,
        `    for l in lev:`,
        `        for k, x in G.items():`,
        `            y = chr_(x[v]); n = y.notna().sum(); s = (y == l).sum(); lo, hi = wilson(s, n)`,
        `            print(v, l, k, f": {s}/{n} ({fmt_n(100 * s / n if n else np.nan)} %) IC 95 % {fmt_n(100 * lo)} ; {fmt_n(100 * hi)}")`
      );
  } else if (t === "freq") {
    const v = spec.vars[0],
      g = spec.group,
      top = o.top || 0;
    if (R)
      L.push(
        `x <- df %>% mutate(.v = chr(.data[[${rs(v)}]])${g ? `, .g = ifelse(is.na(chr(.data[[${rs(g)}]])), "(non renseigné)", chr(.data[[${rs(g)}]]))` : ""}) %>% filter(!is.na(.v)); N <- nrow(x)`,
        g
          ? `res <- x %>% count(.g, .v, sort = TRUE) %>% group_by(.g) %>% mutate(pct_groupe = 100 * n / sum(n))${top ? ` %>% slice_head(n = ${top})` : ""} %>% ungroup() %>% mutate(pct_total = 100 * n / N)`
          : `res <- x %>% count(.v, sort = TRUE)${top ? ` %>% slice_head(n = ${top})` : ""} %>% mutate(pct_total = 100 * n / N)`,
        `res$IC95_bas <- sapply(res$n, function(k) 100 * wilson(k, N)[1]); res$IC95_haut <- sapply(res$n, function(k) 100 * wilson(k, N)[2]); print(as.data.frame(res))`
      );
    else
      L.push(
        `x = df.assign(_v=chr_(df[${ps(v)}])${g ? `, _g=chr_(df[${ps(g)}]).fillna("(non renseigné)")` : ""}).dropna(subset=["_v"]); N = len(x)`,
        g
          ? `res = x.groupby(["_g", "_v"]).size().rename("n").reset_index().sort_values(["_g", "n"], ascending=[True, False])\nres["pct_groupe"] = 100 * res.n / res.groupby("_g").n.transform("sum")${top ? `\nres = res.groupby("_g").head(${top})` : ""}`
          : `res = x["_v"].value_counts().rename("n").reset_index()${top ? `.head(${top})` : ""}`,
        `res["pct_total"] = 100 * res.n / N`,
        `ci = [wilson(k, N) for k in res.n]; res["IC95_bas"] = [100 * c[0] for c in ci]; res["IC95_haut"] = [100 * c[1] for c in ci]`,
        `print(res.to_string(index=False))`
      );
  } else if (t === "missing") {
    const vs = spec.vars.length ? spec.vars : data.vars.map(v => v.id);
    if (R)
      L.push(
        gR(),
        `vars <- ${vR(vs)}`,
        `res <- data.frame(variable = vars, manquants = sapply(vars, function(v) sum(is.na(chr(df[[v]])))), check.names = FALSE); res$pct <- round(100 * res$manquants / nrow(df), 1)`,
        spec.group
          ? `for (k in names(G)) res[[paste0(k, " n (%)")]] <- sapply(vars, function(v) { m <- sum(is.na(chr(G[[k]][[v]]))); paste0(m, " (", fmt_n(100 * m / nrow(G[[k]])), ")") })`
          : "",
        `print(res[order(-res$manquants), ], row.names = FALSE)`
      );
    else
      L.push(
        gP(),
        `vars = ${vP(vs)}`,
        `res = pd.DataFrame({"variable": vars, "manquants": [chr_(df[v]).isna().sum() for v in vars]}); res["pct"] = (100 * res.manquants / len(df)).round(1)`,
        spec.group
          ? `for k, z in G.items(): res[f"{k} n (%)"] = [f"{chr_(z[v]).isna().sum()} ({fmt_n(100 * chr_(z[v]).isna().sum() / max(1, len(z)))})" for v in vars]`
          : "",
        `print(res.sort_values("manquants", ascending=False).to_string(index=False))`
      );
  } else if (t === "contingency") {
    const rv = spec.vars[0],
      cv = spec.group;
    const ri = varInfo(data, rv),
      ci = varInfo(data, cv);
    const rl = levels(
        ri.table,
        ri.col,
        rows.map(r => ({ [ri.col]: r[rv] }))
      ),
      cl = levels(
        ci.table,
        ci.col,
        rows.map(r => ({ [ci.col]: r[cv] }))
      );
    const ri0 = rl.includes(String(o.rlev)) ? rl.indexOf(String(o.rlev)) : stdPosLevel(rl) ? rl.indexOf(stdPosLevel(rl)) : 0,
      ci0 = cl.includes(String(o.clev)) ? cl.indexOf(String(o.clev)) : 0;
    const ordR = `c(${ri0 + 1}, ${2 - ri0}), c(${ci0 + 1}, ${2 - ci0})`,
      ordP = `np.ix_([${ri0}, ${1 - ri0}], [${ci0}, ${1 - ci0}])`;
    if (R)
      L.push(
        `tab <- table(factor(chr(df[[${rs(rv)}]]), levels = ${vR(rl)}), factor(chr(df[[${rs(cv)}]]), levels = ${vR(cl)})); print(addmargins(tab)); print(round(100 * prop.table(tab, ${o.pct === "row" ? 1 : 2}), 1))`,
        `tt <- tab_test(unclass(tab)); cat(tt$test, ": p =", fmt_p(tt$p), "\\n")`,
        `t2 <- unclass(tab); t2 <- t2[rowSums(t2) > 0, colSums(t2) > 0, drop = FALSE]; cat("V de Cramér =", fmt_n(sqrt(suppressWarnings(chisq.test(t2, correct = FALSE))$statistic / (sum(t2) * (min(dim(t2)) - 1))), 2), "\\n")`,
        rl.length === 2 && cl.length === 2
          ? `a <- unclass(tab)[${ordR}]; if (any(a == 0)) a <- a + 0.5; or <- a[1, 1] * a[2, 2] / (a[1, 2] * a[2, 1]); se <- sqrt(sum(1 / a)); cat("OR de ${rl.length === 2 ? rs(rl[ri0]).slice(1, -1) : ""}, ${cl.length === 2 ? rs(cl[ci0]).slice(1, -1) + " vs " + rs(cl[1 - ci0]).slice(1, -1) : ""} =", fmt_n(or, 2), "[", fmt_n(exp(log(or) - qnorm(.975) * se), 2), ";", fmt_n(exp(log(or) + qnorm(.975) * se), 2), "]\\n")`
          : ""
      );
    else
      L.push(
        `tab = pd.crosstab(pd.Categorical(chr_(df[${ps(rv)}]), categories=${vP(rl)}), pd.Categorical(chr_(df[${ps(cv)}]), categories=${vP(cl)}), dropna=False); print(tab)`,
        `print((100 * tab / tab.sum(${o.pct === "row" ? "axis=1" : "axis=0"}).values${o.pct === "row" ? "[:, None]" : ""}).round(1))`,
        `p, test = tab_test(tab.values); print(test, "p =", fmt_p(p))`,
        `t2 = tab.values[tab.values.sum(1) > 0][:, tab.values.sum(0) > 0]; print("V de Cramér =", fmt_n(np.sqrt(stats.chi2_contingency(t2, correction=False)[0] / (t2.sum() * (min(t2.shape) - 1))), 2))`,
        rl.length === 2 && cl.length === 2
          ? `a = tab.values.astype(float)[${ordP}]; a = a + 0.5 if (a == 0).any() else a; orr = a[0, 0] * a[1, 1] / (a[0, 1] * a[1, 0]); se = np.sqrt((1 / a).sum()); print("OR =", fmt_n(orr, 2), "[", fmt_n(np.exp(np.log(orr) - stats.norm.ppf(.975) * se), 2), ";", fmt_n(np.exp(np.log(orr) + stats.norm.ppf(.975) * se), 2), "]")`
          : ""
      );
  } else if (t === "sir") {
    const g = spec.group;
    if (R)
      L.push(
        `for (m in ${vR(spec.vars)}) { x <- df %>% mutate(.m = chr(.data[[m]]), .g = ${g ? `chr(.data[[${rs(g)}]])` : '"Tous"'}) %>% filter(.m %in% c("S", "I", "R"))`,
        `  print(x %>% group_by(.g) %>% summarise(molecule = m, testes = n(), S = sum(.m == "S"), I = sum(.m == "I"), R = sum(.m == "R"), pct_R = 100 * R / testes,`,
        `    IC_bas = 100 * wilson(R, testes)[1], IC_haut = 100 * wilson(R, testes)[2], .groups = "drop")) }`
      );
    else
      L.push(
        `for m in ${vP(spec.vars)}:`,
        `    x = df.assign(_m=chr_(df[m]), _g=${g ? `chr_(df[${ps(g)}])` : '"Tous"'}); x = x[x._m.isin(["S", "I", "R"])]`,
        `    for k, z in x.groupby("_g"):`,
        `        n = len(z); r = (z._m == "R").sum(); lo, hi = wilson(r, n)`,
        `        print(k, m, "testés", n, "S", (z._m == "S").sum(), "I", (z._m == "I").sum(), "R", r, f"%R {fmt_n(100 * r / n)} [{fmt_n(100 * lo)} ; {fmt_n(100 * hi)}]")`
      );
  } else if (t === "corr") {
    const meth = o.method || "spearman";
    if (R)
      L.push(
        `vs <- ${vR(spec.vars)}; for (i in seq_along(vs)) for (j in seq_len(i - 1)) { a <- num(df[[vs[i]]]); b <- num(df[[vs[j]]]); ok <- is.finite(a) & is.finite(b)`,
        `  if (sum(ok) >= 4) { r <- suppressWarnings(cor.test(a[ok], b[ok], method = ${rs(meth)}, exact = FALSE)); cat(vs[i], "×", vs[j], ": r =", fmt_n(unname(r$estimate), 2), "; p =", fmt_p(r$p.value), "; n =", sum(ok), "\\n") } }`
      );
    else
      L.push(
        `vs = ${vP(spec.vars)}`,
        `for i in range(len(vs)):`,
        `    for j in range(i):`,
        `        a, b = num(df[vs[i]]), num(df[vs[j]]); ok = a.notna() & b.notna()`,
        `        if ok.sum() >= 4: r = stats.${meth === "spearman" ? "spearmanr" : "pearsonr"}(a[ok], b[ok]); print(vs[i], "×", vs[j], ": r =", fmt_n(r.statistic, 2), "; p =", fmt_p(r.pvalue), "; n =", ok.sum())`
      );
  } else if (t === "daily") {
    const G = groupsOf(data, rows, spec.group);
    const gl = G ? G.lv : [];
    const fam = [...dailyFamilies(spec.vars).entries()].map(([b, L]) => [b, L.map(x => x.c), L.map(x => x.day)]);
    if (R)
      L.push(
        `gr <- chr(df[[${rs(spec.group)}]]); niv <- ${vR(gl)}`,
        `familles <- list(${fam.map(([b, cs, ds]) => `${rs(b)} = list(cols = ${vR(cs)}, jours = c(${ds.join(", ")}))`).join(", ")})`,
        `for (f in names(familles)) { F <- familles[[f]]; res <- t(sapply(seq_along(F$cols), function(k) { x <- num(df[[F$cols[k]]]); a <- x[gr == niv[1] & !is.na(x)]; b <- x[gr == niv[2] & !is.na(x)]`,
        `    c(jour = F$jours[k], n1 = length(a), m1 = mean(a), sd1 = sd(a), n2 = length(b), m2 = mean(b), sd2 = sd(b), p = if (length(a) && length(b)) mw_test(a, b)$p.value else NA) }))`,
        `  res <- as.data.frame(res); res$p_holm <- p.adjust(ifelse(is.na(res$p), 1, res$p), "holm"); res$p_holm[is.na(res$p)] <- NA; cat("\n", f, "\n"); print(data.frame(jour = res$jour, n1 = res$n1, moy1 = fmt_n(res$m1, ${o.dec ?? 1}), n2 = res$n2, moy2 = fmt_n(res$m2, ${o.dec ?? 1}), p = fmt_p(res$p), p_holm = fmt_p(res$p_holm)), row.names = FALSE) }`
      );
    else
      L.push(
        `from statsmodels.stats.multitest import multipletests`,
        `gr = chr_(df[${ps(spec.group)}]); niv = ${vP(gl)}`,
        `familles = {${fam.map(([b, cs, ds]) => `${ps(b)}: (${vP(cs)}, [${ds.join(", ")}])`).join(", ")}}`,
        `for f, (cols, jours) in familles.items():`,
        `    out = []`,
        `    for c, j in zip(cols, jours):`,
        `        x = num(df[c]); a = x[(gr == niv[0]) & x.notna()].values; b = x[(gr == niv[1]) & x.notna()].values`,
        `        out.append({"jour": j, "n1": len(a), "moy1": a.mean() if len(a) else np.nan, "n2": len(b), "moy2": b.mean() if len(b) else np.nan, "p": stats.mannwhitneyu(a, b, alternative="two-sided").pvalue if len(a) and len(b) else np.nan})`,
        `    r = pd.DataFrame(out); r["p_holm"] = multipletests(r.p.fillna(1), method="holm")[1]; r.loc[r.p.isna(), "p_holm"] = np.nan; print("\n" + f); print(r.assign(moy1=r.moy1.map(lambda v: fmt_n(v, ${o.dec ?? 1})), moy2=r.moy2.map(lambda v: fmt_n(v, ${o.dec ?? 1})), p=r.p.map(fmt_p), p_holm=r.p_holm.map(fmt_p)).to_string(index=False))`
      );
  } else if (t === "reg" && o.family === "ordinal") {
    /* régression logistique ordinale à odds proportionnels (comme M.ordinalLogit), test de Brant */
    const lv = levelsOfVar(data, spec.outcome, rows);
    const se = o.se || "model";
    const des = spec.vars
      .filter(v => v !== spec.outcome && v !== o.wvar && v !== o.fe)
      .map(v => {
        const n = vNature(data, v);
        if (n === "continue") return { v, cont: true };
        const vi = varInfo(data, v);
        const lv2 = levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[v] }))
        );
        return { v, cont: false, lv: lv2, ref: lv2.includes("Non") ? "Non" : lv2[0] };
      })
      .filter(x => x.cont || x.lv.length >= 2);
    if (R)
      L.push(
        `d <- df; lv_y <- ${vR(lv)}; d$.y <- match(chr(d[[${rs(spec.outcome)}]]), lv_y) - 1   # ${lv.join(" < ")}`,
        `d$.w <- ${o.wvar ? `num(d[[${rs(o.wvar)}]])` : "1"}`,
        ...des.map(x =>
          x.cont
            ? `d[[${rs(x.v)}]] <- num(d[[${rs(x.v)}]])`
            : `d[[${rs(x.v)}]] <- relevel(factor(chr(d[[${rs(x.v)}]]), levels = ${vR(x.lv)}), ref = ${rs(x.ref)})`
        ),
        ...(o.fe ? [`d$.s <- chr(d[[${rs(o.fe)}]])`] : []),
        ...(se === "cluster" ? [`d$.g <- chr(d[[${rs(o.clvar)}]])`] : []),
        `ok <- complete.cases(d[, c(".y", ".w", ${des.map(x => rs(x.v)).join(", ")}${o.fe ? ', ".s"' : ""}${se === "cluster" ? ', ".g"' : ""})]); d <- d[ok, ]; d$.y <- match(d$.y, sort(unique(d$.y))) - 1`,
        ...(o.fe ? [`tb <- table(d$.s); d$.s <- relevel(factor(d$.s), ref = names(tb)[order(-tb, names(tb))][1])`] : []),
        `X <- model.matrix(reformulate(c(${des.map(x => rs("`" + x.v + "`")).join(", ")}${o.fe ? ', ".s"' : ""}), ".y"), d)[, -1, drop = FALSE]; r <- ologit(d$.y, X, ${o.wvar ? "d$.w" : "NULL"}, ${se === "cluster" ? "d$.g" : "NULL"})`,
        se === "model"
          ? `f <- suppressWarnings(MASS::polr(factor(d$.y) ~ X, weights = d$.w, method = "logistic", Hess = TRUE)); r$se <- sqrt(diag(vcov(f)))[seq_len(ncol(X))]   # ES fondées sur le modèle`
          : `# ES robustes (sandwich${se === "cluster" ? ", agrégées par grappe" : ""})`,
        `k <- seq_len(${des.reduce((a, x) => a + (x.cont ? 1 : x.lv.length - 1), 0)}); z <- qnorm(.975); print(data.frame(facteur = colnames(X)[k], OR = fmt_n(exp(r$b[k]), 2), IC95 = paste0("[", fmt_n(exp(r$b[k] - z * r$se[k]), 2), " ; ", fmt_n(exp(r$b[k] + z * r$se[k]), 2), "]"), p = fmt_p(2 * pnorm(-abs(r$b[k] / r$se[k])))), row.names = FALSE)`,
        `br <- brant(d$.y, X, ${o.wvar ? "d$.w" : "NULL"}); cat("Test de Brant : chi2 =", fmt_n(br[1], 2), "; ddl =", br[2], "; p =", fmt_p(br[3]), "\n")`
      );
    else
      L.push(
        `import statsmodels.api as sm, statsmodels.formula.api as smf`,
        `d = df.copy(); lv_y = ${vP(lv)}; d["_y"] = chr_(d[${ps(spec.outcome)}]).map({v: k for k, v in enumerate(lv_y)}).astype(float)   # ${lv.join(" < ")}`,
        `d["_w"] = ${o.wvar ? `num(d[${ps(o.wvar)}]).values` : "1.0"}`,
        `ren = {c: f"x{i}" for i, c in enumerate(d.columns) if not c.startswith("_")}; d = d.rename(columns=ren); terms = []`,
        ...des.map(x =>
          x.cont
            ? `d[ren[${ps(x.v)}]] = num(d[ren[${ps(x.v)}]]); terms.append(ren[${ps(x.v)}])`
            : `d[ren[${ps(x.v)}]] = pd.Categorical(chr_(d[ren[${ps(x.v)}]]), categories=${vP(x.lv)}); terms.append(f"C({ren[${ps(x.v)}]}, Treatment(reference={${ps(x.ref)}!r}))")`
        ),
        ...(o.fe ? [`d["_s"] = chr_(d[ren[${ps(o.fe)}]])`] : []),
        ...(se === "cluster" ? [`d["_g"] = chr_(d[ren[${ps(o.clvar)}]])`] : []),
        `d = d.dropna(subset=["_y", "_w"] + [ren[v] for v in ${vP(des.map(x => x.v))}]${o.fe ? ' + ["_s"]' : ""}${se === "cluster" ? ' + ["_g"]' : ""}).reset_index(drop=True); d["_y"] = np.unique(d["_y"], return_inverse=True)[1]`,
        ...(o.fe
          ? [
              `vc = d["_s"].value_counts(); ref_s = sorted(vc.index, key=lambda k: (-vc[k], k))[0]; terms.append(f"C(_s, Treatment(reference={ref_s!r}))")`
            ]
          : []),
        `import patsy; X = patsy.dmatrix(" + ".join(terms), d, return_type="dataframe").iloc[:, 1:]; b, se, _ = ologit(d["_y"].values, X.values, ${o.wvar ? 'd["_w"].values' : "None"}, ${se === "cluster" ? 'd["_g"].values' : "None"})`,
        ...(se === "model"
          ? [
              `from statsmodels.miscmodels.ordinal_model import OrderedModel   # ES fondées sur le modèle (non pondérées)`,
              `se = OrderedModel(d["_y"].values, X.values, distr="logit").fit(method="bfgs", disp=0, maxiter=5000).bse[:X.shape[1]]${o.wvar ? "   # NB : OrderedModel ne prend pas de poids ; choisissez des ES robustes pour une analyse pondérée" : ""}`
            ]
          : []),
        `inv = {v: k2 for k2, v in ren.items()}; k = ${des.reduce((a, x) => a + (x.cont ? 1 : x.lv.length - 1), 0)}; print(pd.DataFrame({"facteur": [libelle(c, inv) for c in X.columns[:k]], "OR": [fmt_n(np.exp(b[j]), 2) for j in range(k)], "IC95": [f"[{fmt_n(np.exp(b[j] - 1.959964 * se[j]), 2)} ; {fmt_n(np.exp(b[j] + 1.959964 * se[j]), 2)}]" for j in range(k)], "p": [fmt_p(2 * stats.norm.sf(abs(b[j] / se[j]))) for j in range(k)]}).to_string(index=False))`,
        `chi, ddl, pb = brant(d["_y"].values, X.values, ${o.wvar ? 'd["_w"].values' : "None"}); print("Test de Brant : chi2 =", fmt_n(chi, 2), "; ddl =", ddl, "; p =", fmt_p(pb))`
      );
  } else if ((t === "logit" || t === "reg") && wModelOn(o)) {
    /* modèle pondéré, effets fixes de strate, erreurs-types robustes ou groupées (comme M.wglm) */
    const fam = t === "logit" ? "binomial" : regFam(data, spec, o) === "linear" ? "gaussian" : "poisson";
    const ev = t === "logit" ? o.event || mainLevel(data, spec.group, rows) : null;
    const se = o.se || "model";
    const des = spec.vars
      .filter(v => v !== o.fe && v !== o.wvar)
      .map(v => {
        const n = vNature(data, v);
        if (n === "continue") return { v, cont: true };
        const vi = varInfo(data, v);
        const lv = levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[v] }))
        );
        return { v, cont: false, lv, ref: lv.includes("Non") ? "Non" : lv[0] };
      })
      .filter(x => x.cont || x.lv.length >= 2);
    const eff = fam === "gaussian" ? "beta" : fam === "binomial" ? "OR" : "IRR";
    if (R)
      L.push(
        `d <- df; d$.y <- ${t === "logit" ? `ifelse(is.na(chr(d[[${rs(spec.group)}]])), NA, as.integer(chr(d[[${rs(spec.group)}]]) == ${rs(ev)}))   # évènement : ${ev}` : `num(d[[${rs(spec.outcome)}]])`}`,
        `d$.w <- ${o.wvar ? `num(d[[${rs(o.wvar)}]])` : "1"}`,
        ...des.map(x =>
          x.cont
            ? `d[[${rs(x.v)}]] <- num(d[[${rs(x.v)}]])`
            : `d[[${rs(x.v)}]] <- relevel(factor(chr(d[[${rs(x.v)}]]), levels = ${vR(x.lv)}), ref = ${rs(x.ref)})`
        ),
        ...(o.fe ? [`d$.s <- chr(d[[${rs(o.fe)}]])`] : []),
        ...(se === "cluster" ? [`d$.g <- chr(d[[${rs(o.clvar)}]])`] : []),
        `ok <- complete.cases(d[, c(".y", ".w", ${des.map(x => rs(x.v)).join(", ")}${o.fe ? ', ".s"' : ""}${se === "cluster" ? ', ".g"' : ""})]); d <- d[ok, ]`,
        ...(o.fe
          ? [
              `tb <- table(d$.s); d$.s <- relevel(factor(d$.s), ref = names(tb)[order(-tb, names(tb))][1])   # effets fixes : référence = strate la plus fréquente`
            ]
          : []),
        `m <- suppressWarnings(glm(reformulate(c(${des.map(x => rs("`" + x.v + "`")).join(", ")}${o.fe ? ', ".s"' : ""}), ".y"), data = d, weights = .w, family = ${fam}(), control = glm.control(epsilon = 1e-12, maxit = 100)))`,
        `X <- model.matrix(m); mu <- fitted(m); n <- nrow(X); p <- ncol(X); U <- X * (d$.w * (d$.y - mu)); Wt <- d$.w * ${fam === "binomial" ? "mu * (1 - mu)" : fam === "poisson" ? "mu" : "1"}; B <- solve(crossprod(X * sqrt(Wt)))`,
        se === "model"
          ? `V <- vcov(m)`
          : se === "cluster"
            ? `Ug <- rowsum(U, d$.g); G <- nrow(Ug); V <- B %*% crossprod(Ug) %*% B * G / (G - 1) * (n - 1) / (n - p); cat(G, "grappes\n")`
            : `V <- B %*% crossprod(U) %*% B${se === "HC1" ? " * n / (n - p)" : ""}`,
        `b <- coef(m); s <- sqrt(diag(V)); k <- 2:(1 + ${des.reduce((a, x) => a + (x.cont ? 1 : x.lv.length - 1), 0)}); z <- qnorm(.975)`,
        fam === "gaussian"
          ? `print(data.frame(facteur = names(b)[k], beta = fmt_n(b[k], ${o.dec ?? 2}), IC95 = paste0("[", fmt_n(b[k] - z * s[k], ${o.dec ?? 2}), " ; ", fmt_n(b[k] + z * s[k], ${o.dec ?? 2}), "]"), ES = fmt_n(s[k], 4), p = fmt_p(2 * pnorm(-abs(b[k] / s[k])))), row.names = FALSE)`
          : `print(data.frame(facteur = names(b)[k], ${eff} = fmt_n(exp(b[k]), 2), IC95 = paste0("[", fmt_n(exp(b[k] - z * s[k]), 2), " ; ", fmt_n(exp(b[k] + z * s[k]), 2), "]"), ES = fmt_n(s[k], 4), p = fmt_p(2 * pnorm(-abs(b[k] / s[k])))), row.names = FALSE)`
      );
    else
      L.push(
        `import statsmodels.api as sm, statsmodels.formula.api as smf`,
        `d = df.copy(); d["_y"] = ${t === "logit" ? `np.where(chr_(d[${ps(spec.group)}]).isna(), np.nan, (chr_(d[${ps(spec.group)}]) == ${ps(ev)}).astype(float))   # évènement : ${ev}` : `num(d[${ps(spec.outcome)}]).values`}`,
        `d["_w"] = ${o.wvar ? `num(d[${ps(o.wvar)}]).values` : "1.0"}`,
        `ren = {c: f"x{i}" for i, c in enumerate(d.columns) if not c.startswith("_")}; d = d.rename(columns=ren); terms = []`,
        ...des.map(x =>
          x.cont
            ? `d[ren[${ps(x.v)}]] = num(d[ren[${ps(x.v)}]]); terms.append(ren[${ps(x.v)}])`
            : `d[ren[${ps(x.v)}]] = pd.Categorical(chr_(d[ren[${ps(x.v)}]]), categories=${vP(x.lv)}); terms.append(f"C({ren[${ps(x.v)}]}, Treatment(reference={${ps(x.ref)}!r}))")`
        ),
        ...(o.fe ? [`d["_s"] = chr_(d[ren[${ps(o.fe)}]])`] : []),
        ...(se === "cluster" ? [`d["_g"] = chr_(d[ren[${ps(o.clvar)}]])`] : []),
        `d = d.dropna(subset=["_y", "_w"] + [ren[v] for v in ${vP(des.map(x => x.v))}]${o.fe ? ' + ["_s"]' : ""}${se === "cluster" ? ' + ["_g"]' : ""}).reset_index(drop=True)`,
        ...(o.fe
          ? [
              `vc = d["_s"].value_counts(); ref_s = sorted(vc.index, key=lambda k: (-vc[k], k))[0]; terms.append(f"C(_s, Treatment(reference={ref_s!r}))")   # référence = strate la plus fréquente`
            ]
          : []),
        `f = "_y ~ " + " + ".join(terms); kw = ${se === "cluster" ? `{"cov_type": "cluster", "cov_kwds": {"groups": pd.factorize(d["_g"])[0]}}` : se === "model" ? "{}" : `{"cov_type": "${se === "HC1" && fam !== "gaussian" ? "HC0" : se}"}`}`,
        fam === "gaussian"
          ? `m = smf.wls(f, data=d, weights=d["_w"]).fit(**kw)`
          : `m = smf.glm(f, data=d, family=sm.families.${fam === "binomial" ? "Binomial" : "Poisson"}(), var_weights=d["_w"]).fit(**kw)`,
        `b, s = m.params, m.bse${se === "HC1" && fam !== "gaussian" ? " * np.sqrt(m.nobs / (m.nobs - len(m.params)))   # HC1 = HC0 × n/(n−p)" : ""}; k = [nm for nm in b.index if nm != "Intercept" and not nm.startswith("C(_s")]`,
        fam === "gaussian"
          ? `inv = {v: k2 for k2, v in ren.items()}; print(pd.DataFrame({"facteur": [libelle(x, inv) for x in k], "beta": [fmt_n(b[x], ${o.dec ?? 2}) for x in k], "IC95": [f"[{fmt_n(b[x] - 1.959964 * s[x], ${o.dec ?? 2})} ; {fmt_n(b[x] + 1.959964 * s[x], ${o.dec ?? 2})}]" for x in k], "ES": [fmt_n(s[x], 4) for x in k], "p": [fmt_p(2 * stats.norm.sf(abs(b[x] / s[x]))) for x in k]}).to_string(index=False))`
          : `inv = {v: k2 for k2, v in ren.items()}; print(pd.DataFrame({"facteur": [libelle(x, inv) for x in k], "${eff}": [fmt_n(np.exp(b[x]), 2) for x in k], "IC95": [f"[{fmt_n(np.exp(b[x] - 1.959964 * s[x]), 2)} ; {fmt_n(np.exp(b[x] + 1.959964 * s[x]), 2)}]" for x in k], "ES": [fmt_n(s[x], 4) for x in k], "p": [fmt_p(2 * stats.norm.sf(abs(b[x] / s[x]))) for x in k]}).to_string(index=False))`
      );
  } else if (t === "logit") {
    const y = spec.group;
    const ev = o.event || mainLevel(data, y, rows);
    const des = spec.vars
      .map(v => {
        const n = vNature(data, v);
        if (n === "continue") return { v, cont: true };
        const vi = varInfo(data, v);
        const lv = levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[v] }))
        );
        return { v, cont: false, lv, ref: lv.includes("Non") ? "Non" : lv[0] };
      })
      .filter(x => x.cont || x.lv.length >= 2);
    if (R)
      L.push(
        `df$y <- ifelse(is.na(chr(df[[${rs(y)}]])), NA, as.integer(chr(df[[${rs(y)}]]) == ${rs(ev)}))   # évènement : ${ev}`,
        ...des.map(x =>
          x.cont
            ? `df[[${rs(x.v)}]] <- num(df[[${rs(x.v)}]])`
            : `df[[${rs(x.v)}]] <- relevel(factor(chr(df[[${rs(x.v)}]]), levels = ${vR(x.lv)}), ref = ${rs(x.ref)})   # référence : ${x.ref}`
        ),
        `bt <- function(v) paste0("\\x60", v, "\\x60")`,
        `or_tab <- function(m) { co <- summary(m)$coefficients[-1, , drop = FALSE]; ci <- confint.default(m)[-1, , drop = FALSE]; e <- exp(cbind(co[, 1], ci)); k <- adec(e[, 2], e[, 3], 2); data.frame(OR = mapply(fmt_n, e[, 1], k), IC95 = paste0("[", mapply(fmt_n, e[, 2], k), " ; ", mapply(fmt_n, e[, 3], k), "]"), p = fmt_p(co[, 4])) }`,
        `for (v in ${vR(des.map(x => x.v))}) { m <- glm(reformulate(bt(v), "y"), data = df, family = binomial); print(or_tab(m)) }`,
        `m_all <- glm(reformulate(sapply(${vR(des.map(x => x.v))}, bt), "y"), data = df, family = binomial)`,
        `ev <- min(sum(m_all$y), sum(1 - m_all$y)); epv <- ev / (length(coef(m_all)) - 1); cat("Évènements (classe minoritaire) par paramètre :", fmt_n(epv, 1), "\\n")`,
        `if (epv >= 10) print(or_tab(m_all)) else cat("Modèle multivarié non présenté : moins de 10 évènements par paramètre.\\n")`
      );
    else
      L.push(
        `import statsmodels.formula.api as smf`,
        `d2 = df.copy(); d2["y"] = np.where(chr_(d2[${ps(y)}]).isna(), np.nan, (chr_(d2[${ps(y)}]) == ${ps(ev)}).astype(float))   # évènement : ${ev}`,
        `ren = {c: f"x{i}" for i, c in enumerate(d2.columns) if c != "y"}; d2 = d2.rename(columns=ren)`,
        `des = [${des.map(x => (x.cont ? `(${ps(x.v)}, "cont", None, None)` : `(${ps(x.v)}, "cat", ${vP(x.lv)}, ${ps(x.ref)})`)).join(", ")}]`,
        `terms = {}`,
        `for v, kind, lv, ref in des:`,
        `    c = ren[v]`,
        `    if kind == "cont": d2[c] = num(d2[c]); terms[v] = (c, c)`,
        `    else: d2[c] = pd.Categorical(chr_(d2[c]), categories=lv); terms[v] = (c, f"C({c}, Treatment(reference={ref!r}))")   # référence : modalité de l'application`,
        `def or_tab(m):`,
        `    e = np.exp(np.column_stack([m.params, m.conf_int()])); k = [adec(a, b, 2) for a, b in e[:, 1:]]`,
        `    return pd.DataFrame({"OR": [fmt_n(v, j) for v, j in zip(e[:, 0], k)], "IC95": [f"[{fmt_n(a, j)} ; {fmt_n(b, j)}]" for (a, b), j in zip(e[:, 1:], k)], "p": [fmt_p(v) for v in m.pvalues]}, index=m.params.index).iloc[1:]`,
        `for v, (c, tm) in terms.items():`,
        `    m = smf.logit(f"y ~ {tm}", data=d2.dropna(subset=["y", c])).fit(disp=0); print(v); print(or_tab(m))`,
        `dd = d2.dropna(subset=["y"] + [c for c, _ in terms.values()])`,
        `m_all = smf.logit("y ~ " + " + ".join(tm for _, tm in terms.values()), data=dd).fit(disp=0); epv = min(dd.y.sum(), (1 - dd.y).sum()) / (len(m_all.params) - 1); print("Évènements (classe minoritaire) par paramètre :", fmt_n(epv, 1))`,
        `print(or_tab(m_all) if epv >= 10 else "Modèle multivarié non présenté : moins de 10 évènements par paramètre.")`
      );
    if (o.mi)
      L.push(
        ...miBlock(
          data,
          rows,
          spec.vars,
          "logit",
          lang,
          R ? { ok: "!is.na(df$y)", yR: "dk$y", m: o.mim } : { ok: 'd2["y"].notna().values', yP: 'd2["y"].values', m: o.mim }
        )
      );
  } else if (t === "crisk") {
    /* risques concurrents : mêmes définitions que aCrisk (statut à 3 modalités, poids, strates, erreurs-types) */
    const CD = crData(spec, data, rows);
    const C = CD.C;
    const f = UNIT_DAYS[o.unit || "jours"] || 1;
    const H = num(o.horizon);
    const dates = (o.tmode || "duree") === "dates";
    const ts = survTimes(o);
    const dd = o.dec ?? 1;
    const show = o.show && o.show !== "auto" ? o.show : spec.vars.length ? "models" : "cif";
    const se = o.wvar && (!o.se || o.se === "model") ? "robust" : o.se || "model";
    const cl = se === "cluster" && o.clvar;
    const G = spec.group ? groupsOf(data, rows, spec.group) : null;
    const gl = G ? G.lv : [];
    const facs = [...(spec.group ? [spec.group] : []), ...spec.vars.filter(v => v !== spec.group)];
    const des = facs
      .map(v => {
        const n = vNature(data, v);
        if (n === "continue") return { v, cont: true };
        const vi = varInfo(data, v);
        const lv2 = levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[v] }))
        );
        return { v, cont: false, lv: lv2, ref: lv2.includes("Non") ? "Non" : lv2[0] };
      })
      .filter(x => x.cont || x.lv.length >= 2);
    if (R) {
      L.push(
        dates
          ? `df$.t <- (jours(df[[${rs(o.t1)}]]) - jours(df[[${rs(o.t0)}]])) / ${f}   # ${unitName(o.unit || "jours")}`
          : `df$.t <- num(df[[${rs(spec.time)}]])`,
        `df$.t[!is.na(df$.t) & df$.t < 0] <- NA`,
        `st <- chr(df[[${rs(o.status)}]]); df$.m <- ifelse(st %in% ${rs(C.ev)}, 1L, ifelse(st %in% ${vR(C.compet)}, 2L, ifelse(st %in% ${vR(C.cens)}, 0L, NA)))   # 1 = ${C.ev} ; 2 = ${C.compet.join(", ")} ; 0 = censure`,
        ...(isFinite(H) && H > 0 ? [`df$.m[!is.na(df$.t) & df$.t > ${H}] <- 0L; df$.t <- pmin(df$.t, ${H})   # horizon`] : []),
        `df$.w <- ${o.wvar ? `num(df[[${rs(o.wvar)}]])` : "1"}; df$.s <- ${o.strata ? `chr(df[[${rs(o.strata)}]])` : '"_"'}; df$.g <- ${spec.group ? `chr(df[[${rs(spec.group)}]])` : '"Ensemble"'}${cl ? `; df$.cl <- chr(df[[${rs(o.clvar)}]])` : ""}`,
        `df <- df[!is.na(df$.t) & !is.na(df$.m) & !is.na(df$.w) & df$.w > 0 & !is.na(df$.s) & !is.na(df$.g), ]; df$.id <- seq_len(nrow(df)); df$.ev <- factor(df$.m, 0:2, c("censure", "interet", "concurrent"))`
      );
      if (show === "cif")
        L.push(
          `temps_t <- c(${ts.join(", ")}); d <- ${dd}`,
          `res <- rbind(cif_ligne(df, "Ensemble", temps_t, d)${spec.group ? `, do.call(rbind, lapply(${vR(gl)}, function(l) cif_ligne(df[df$.g == l, ], l, temps_t, d)))` : ""})`,
          `print(as.data.frame(res, check.names = FALSE), right = FALSE)`,
          ...(spec.group && gl.length >= 2
            ? [
                `gt <- gray_test(df$.t, df$.m, df$.g${o.strata ? ", df$.s" : ""}); cat("Test de Gray : chi2(", gt["ddl"], ") = ", fmt_n(gt["chi2"], 2), ", p = ", fmt_p(gt["p"]), "\\n", sep = "")`,
                `if (requireNamespace("cmprsk", quietly = TRUE)) { cat("Vérification par cmprsk::cuminc :\\n"); print(cmprsk::cuminc(df$.t, df$.m, df$.g${o.strata ? ", strata = df$.s" : ""}, cencode = 0)$Tests) }`
              ]
            : []),
          `write.csv2(as.data.frame(res, check.names = FALSE), ${rs(slug(spec.title) + ".csv")}, row.names = FALSE)`
        );
      else
        L.push(
          ...des.map(x =>
            x.cont
              ? `df[[${rs(x.v)}]] <- num(df[[${rs(x.v)}]])`
              : `df[[${rs(x.v)}]] <- relevel(factor(chr(df[[${rs(x.v)}]]), levels = ${vR(x.lv)}), ref = ${rs(x.ref)})`
          ),
          `d <- df[complete.cases(df[, ${vR(des.map(x => x.v))}, drop = FALSE]), ]; fo <- ${vR(des.map(x => "`" + x.v + "`"))}${o.strata ? `; fo <- c(fo, "strata(.s)")` : ""}`,
          `fg <- finegray(reformulate(c(".", ${o.strata ? '"strata(.s)"' : ""}), "Surv(.t, .ev)"), data = d[, c(".t", ".ev", ".id", ".w", ".s", ${des.map(x => rs(x.v)).join(", ")}${cl ? ', ".cl"' : ""})], etype = "interet", weights = .w)`.replace(
            'c(".", )',
            '"."'
          ),
          `m_fg <- coxph(reformulate(fo, "Surv(fgstart, fgstop, fgstatus)"), data = fg, weights = fgwt, cluster = ${cl ? ".cl" : ".id"}, ties = "breslow")`,
          `m_cs1 <- coxph(reformulate(fo, "Surv(.t, .m == 1)"), data = d, weights = .w, ties = ${rs(o.ties || "efron")}${cl ? ", cluster = .cl" : se === "robust" ? ", robust = TRUE" : ""})`,
          `m_cs2 <- coxph(reformulate(fo, "Surv(.t, .m == 2)"), data = d, weights = .w, ties = ${rs(o.ties || "efron")}${cl ? ", cluster = .cl" : se === "robust" ? ", robust = TRUE" : ""})`,
          `cat("Fine et Gray (sHR) :\\n"); print(hr_tab2(m_fg)); cat("Cox cause-spécifique, ${C.ev} :\\n"); print(hr_tab2(m_cs1)); cat("Cox cause-spécifique, ${C.compet.join(", ")} :\\n"); print(hr_tab2(m_cs2))`
        );
    } else {
      L.push(
        dates
          ? `df["_t"] = (jours(df[${ps(o.t1)}]) - jours(df[${ps(o.t0)}])) / ${f}   # ${unitName(o.unit || "jours")}`
          : `df["_t"] = num(df[${ps(spec.time)}]).values`,
        `df.loc[df["_t"] < 0, "_t"] = np.nan`,
        `st = chr_(df[${ps(o.status)}]); df["_m"] = np.select([st == ${ps(C.ev)}, st.isin(${vP(C.compet)}), st.isin(${vP(C.cens)})], [1, 2, 0], default=-1)   # 1 = ${C.ev} ; 2 = ${C.compet.join(", ")} ; 0 = censure`,
        ...(isFinite(H) && H > 0
          ? [`df.loc[(df["_t"] > ${H}) & (df["_m"] >= 0), "_m"] = 0; df["_t"] = df["_t"].clip(upper=${H})   # horizon`]
          : []),
        `df["_w"] = ${o.wvar ? `num(df[${ps(o.wvar)}]).values` : "1.0"}; df["_s"] = ${o.strata ? `chr_(df[${ps(o.strata)}])` : '"_"'}; df["_g"] = ${spec.group ? `chr_(df[${ps(spec.group)}])` : '"Ensemble"'}${cl ? `; df["_cl"] = chr_(df[${ps(o.clvar)}])` : ""}`,
        `df = df[df["_t"].notna() & (df["_m"] >= 0) & df["_w"].notna() & (df["_w"] > 0) & df["_s"].notna() & df["_g"].notna()].reset_index(drop=True)`
      );
      if (show === "cif")
        L.push(
          `temps_t = [${ts.join(", ")}]; d = ${dd}; res = []`,
          `def cel(F, se):`,
          `    if F <= 0: return "0"`,
          `    k = np.exp(Z975 * se / F); return f"{fmt_n(100 * F, d)} [{fmt_n(100 * F / k, d)} ; {fmt_n(100 * min(1, F * k), d)}]"`,
          `for nom, sub in [("Ensemble", df)]${spec.group ? ` + [(l, df[df["_g"] == l]) for l in ${vP(gl)}]` : ""}:`,
          `    r = aj_cif(sub["_t"], sub["_m"], sub["_w"], temps_t)`,
          `    res.append({"Groupe": nom, "N": len(sub), "Interet": int((sub["_m"] == 1).sum()), "Concurrent": int((sub["_m"] == 2).sum()), **{f"Incidence à {t}": cel(F[0], s[0]) for t, (F, s) in zip(temps_t, r)}})`,
          `    res.append({"Groupe": "  évènement concurrent", "N": "", "Interet": "", "Concurrent": "", **{f"Incidence à {t}": cel(F[1], s[1]) for t, (F, s) in zip(temps_t, r)}})`,
          `res = pd.DataFrame(res); print(res.to_string(index=False))`,
          ...(spec.group && gl.length >= 2
            ? [
                `chi2, ddl, p = gray_test(df["_t"], df["_m"], df["_g"]${o.strata ? ', df["_s"]' : ""}); print(f"Test de Gray : chi2({ddl}) = {fmt_n(chi2, 2)}, p = {fmt_p(p)}")`
              ]
            : []),
          `res.to_csv(${ps(slug(spec.title) + ".csv")}, sep=";", index=False, encoding="utf-8-sig")`
        );
      else
        L.push(
          `cols, noms = [], []`,
          ...des.map(x =>
            x.cont
              ? `cols.append(num(df[${ps(x.v)}]).values); noms.append(${ps(x.v)})`
              : `x = chr_(df[${ps(x.v)}]); ` +
                x.lv
                  .filter(l => l !== x.ref)
                  .map(
                    l =>
                      `cols.append(np.where(x.isna(), np.nan, (x == ${ps(l)}).astype(float))); noms.append(${ps(x.v + " : " + l + " vs " + x.ref)})`
                  )
                  .join("; ")
          ),
          `X = np.column_stack(cols); k = ~np.isnan(X).any(1); d = df[k].reset_index(drop=True); X = X[k]; clu = ${cl ? 'd["_cl"].values' : "None"}`,
          `E = fg_expand(d["_t"], d["_m"], d["_w"], d["_s"]); r = E["row"].values`,
          `fg = coxw(E["start"], E["stop"], E["ev"], X[r], E["w"], d["_s"].values[r], (clu if clu is not None else np.arange(len(d)))[r], ties="breslow", robust=True)`,
          `cs1 = coxw(np.full(len(d), -np.inf), d["_t"], (d["_m"] == 1).astype(int), X, d["_w"], d["_s"], clu if clu is not None else np.arange(len(d)), ties=${ps(o.ties || "efron")}, robust=${se !== "model" ? "True" : "False"})`,
          `cs2 = coxw(np.full(len(d), -np.inf), d["_t"], (d["_m"] == 2).astype(int), X, d["_w"], d["_s"], clu if clu is not None else np.arange(len(d)), ties=${ps(o.ties || "efron")}, robust=${se !== "model" ? "True" : "False"})`,
          `print("Fine et Gray (sHR) :"); hr_print(fg, noms); print("Cox cause-spécifique, ${C.ev} :"); hr_print(cs1, noms); print("Cox cause-spécifique, ${C.compet.join(", ")} :"); hr_print(cs2, noms)`
        );
    }
  } else if (t === "surv") {
    L.push(...survPrep(spec, data, rows, lang));
    const show = o.show && o.show !== "auto" ? o.show : spec.vars.length ? "cox" : "km";
    const ts = survTimes(o);
    const dd = o.dec ?? 2;
    if (show === "km") {
      if (R)
        L.push(
          spec.group ? `df$.g <- chr(df[[${rs(spec.group)}]]); df <- df[!is.na(df$.g), ]` : `df$.g <- "Ensemble"`,
          `temps_t <- c(${ts.join(", ")}); d <- ${dd}`,
          `res <- rbind(km_ligne(df, "Ensemble", temps_t, d)${spec.group ? `, do.call(rbind, lapply(${vR(glev)}, function(l) km_ligne(df[df$.g == l, ], l, temps_t, d)))` : ""})`,
          `print(as.data.frame(res, check.names = FALSE), right = FALSE)`,
          ...(spec.group && glev.length >= 2
            ? [
                `lr <- survdiff(Surv(.t, .ev) ~ .g, data = df); ddl <- sum(lr$exp > 0) - 1`,
                `cat("Log-rank : chi2(", ddl, ") = ", fmt_n(lr$chisq, 2), ", p = ", fmt_p(pchisq(lr$chisq, ddl, lower.tail = FALSE)), "\\n", sep = "")`
              ]
            : []),
          `suivi <- quantile(survfit(Surv(.t, 1 - .ev) ~ 1, data = df), 0.5)$quantile; cat("Durée médiane de suivi (Kaplan-Meier inversé) :", fmt_n(suivi, d), "\\n")`,
          `write.csv2(as.data.frame(res, check.names = FALSE), ${rs(slug(spec.title) + ".csv")}, row.names = FALSE)`
        );
      else
        L.push(
          spec.group ? `df["_g"] = chr_(df[${ps(spec.group)}]); df = df[df["_g"].notna()]` : `df["_g"] = "Ensemble"`,
          `temps_t = [${ts.join(", ")}]; d = ${dd}`,
          `res = [km_ligne(df["_t"], df["_ev"], "Ensemble", temps_t, d)]${spec.group ? ` + [km_ligne(df.loc[df["_g"] == l, "_t"], df.loc[df["_g"] == l, "_ev"], l, temps_t, d) for l in ${vP(glev)}]` : ""}`,
          `res = pd.DataFrame(res); print(res.to_string(index=False))`,
          ...(spec.group && glev.length >= 2
            ? [
                `chi2, p = survdiff(df["_t"].values, df["_ev"].values.astype(int), df["_g"].values); print(f"Log-rank : chi2({df['_g'].nunique() - 1}) = {fmt_n(chi2, 2)}, {p_eq(p)}")`
              ]
            : []),
          `print("Durée médiane de suivi (Kaplan-Meier inversé) :", fmt_n(km_median(km_fit(df["_t"], 1 - df["_ev"]))[0], d))`,
          `res.to_csv(${ps(slug(spec.title) + ".csv")}, sep=";", index=False, encoding="utf-8-sig")`
        );
    } else {
      const facs = [...(spec.group ? [spec.group] : []), ...spec.vars.filter(v => v !== spec.group)];
      const des = facs
        .map(v => {
          const n = vNature(data, v);
          if (n === "continue") return { v, cont: true };
          const vi = varInfo(data, v);
          const lv = levels(
            vi.table,
            vi.col,
            rows.map(r => ({ [vi.col]: r[v] }))
          );
          return { v, cont: false, lv, ref: lv.includes("Non") ? "Non" : lv[0] };
        })
        .filter(x => x.cont || x.lv.length >= 2);
      if (R)
        L.push(
          ...des.map(x =>
            x.cont
              ? `df[[${rs(x.v)}]] <- num(df[[${rs(x.v)}]])`
              : `df[[${rs(x.v)}]] <- relevel(factor(chr(df[[${rs(x.v)}]]), levels = ${vR(x.lv)}), ref = ${rs(x.ref)})   # référence : ${x.ref}`
          ),
          `bt <- function(v) paste0("\x60", v, "\x60"); facteurs <- ${vR(des.map(x => x.v))}`,
          `for (v in facteurs) { m <- coxph(reformulate(bt(v), "Surv(.t, .ev)"), data = df, ties = "efron"); cat("\\n", v, "(brut)\\n"); print(hr_tab(m)) }`,
          `m_all <- coxph(reformulate(sapply(facteurs, bt), "Surv(.t, .ev)"), data = df, ties = "efron"); epv <- m_all$nevent / length(coef(m_all))`,
          `cat("\\nÉvènements par paramètre :", fmt_n(epv, 1), "\\n")`,
          `if (length(facteurs) > 1 && epv < 10) cat("Modèle multivarié non présenté : moins de 10 évènements par paramètre.\\n") else { if (length(facteurs) > 1) print(hr_tab(m_all))`,
          `  print(cox.zph(m_all)); cat("Concordance C de Harrell :", fmt_n(concordance(m_all)$concordance, 2), "\\n") }`
        );
      else
        L.push(
          `d2 = df.copy(); ren = {c: f"x{i}" for i, c in enumerate(d2.columns) if c not in ("_t", "_ev")}; inv = {v: k for k, v in ren.items()}; d2 = d2.rename(columns=ren)`,
          `des = [${des.map(x => (x.cont ? `(${ps(x.v)}, "cont", None, None)` : `(${ps(x.v)}, "cat", ${vP(x.lv)}, ${ps(x.ref)})`)).join(", ")}]`,
          `terms = {}`,
          `for v, kind, lv, ref in des:`,
          `    c = ren[v]`,
          `    if kind == "cont": d2[c] = num(d2[c]); terms[v] = (c, c)`,
          `    else: d2[c] = pd.Categorical(chr_(d2[c]), categories=lv); terms[v] = (c, f"C({c}, Treatment(reference={ref!r}))")   # référence : modalité de l'application`,
          `for v, (c, tm) in terms.items():`,
          `    dd = d2.dropna(subset=[c]); m = smf.phreg(f"_t ~ {tm}", data=dd, status=dd["_ev"].values, ties="efron").fit(); print("\\n" + v + " (brut)"); print(hr_tab(m, inv))`,
          `dd = d2.dropna(subset=[c for c, _ in terms.values()]); m_all = smf.phreg("_t ~ " + " + ".join(tm for _, tm in terms.values()), data=dd, status=dd["_ev"].values, ties="efron").fit()`,
          `epv = dd["_ev"].sum() / len(m_all.params); print("\\nÉvènements par paramètre :", fmt_n(epv, 1))`,
          `if len(terms) > 1 and epv < 10: print("Modèle multivarié non présenté : moins de 10 évènements par paramètre.")`,
          `else:`,
          `    if len(terms) > 1: print(hr_tab(m_all, inv))`,
          `    X = m_all.model.exog; names = m_all.model.exog_names; cols = [[j for j, n in enumerate(names) if n == c or n.startswith(f"C({c},")] for c, _ in terms.values()]`,
          `    print(cox_zph(dd["_t"].values, dd["_ev"].values, X, m_all.params, [(v, cl) for v, cl in zip(terms, cols)]).to_string(index=False))`,
          `    print("Concordance C de Harrell :", fmt_n(c_harrell(dd["_t"].values, dd["_ev"].values, X @ m_all.params), 2))`
        );
      if (o.mi)
        L.push(
          ...miBlock(
            data,
            rows,
            facs,
            "cox",
            lang,
            R
              ? { ok: "is.finite(df$.t) & df$.ev %in% c(0, 1)", m: o.mim }
              : { ok: 'np.isfinite(df["_t"].values.astype(float)) & np.isin(df["_ev"].values, [0, 1])', m: o.mim }
          )
        );
    }
  } else if (t === "mixed") {
    const model = o.model || "lmm_rs";
    const nat = vNature(data, spec.outcome);
    const bin = nat === "binaire";
    const ev = bin ? o.event || mainLevel(data, spec.outcome, rows) : null;
    let fam = model === "lmm_rs" ? "gaussian" : o.family && o.family !== "auto" ? o.family : bin ? "binomial" : "gaussian";
    if (model === "glmm" && fam === "gaussian") fam = bin ? "binomial" : "poisson";
    const D = mxDesign(data, rows, spec);
    const subj = o.subject || P.cle;
    const labs = D.desc.map(x => x.name);
    const tl = {
      time: vLabel(data, spec.time),
      group: spec.group ? vLabel(data, spec.group) : "",
      inter: T("Interaction temps × groupe", "Time × group interaction")
    };
    const terms = D.cols.map(c => (c.term.startsWith("cov:") ? vLabel(data, c.term.slice(4)) : tl[c.term]));
    const ratio = fam !== "gaussian";
    const eff = fam === "binomial" ? "OR" : fam === "poisson" ? "IRR" : "beta";
    const K = Math.max(1, Math.min(25, Math.round(num(o.nagq) || 15)));
    const dd = o.dec ?? 2;
    if (R) {
      const colx = x =>
        x.kind === "tnum"
          ? "tt"
          : x.kind === "tdum"
            ? `as.numeric(tt == ${x.lev})`
            : x.kind === "num"
              ? `num(df[[${rs(x.v)}]])`
              : x.kind === "dum"
                ? `as.numeric(chr(df[[${rs(x.v)}]]) == ${rs(x.lev)})`
                : `cols[[${x.a + 1}]] * cols[[${x.b + 1}]]`;
      L.push(
        `y <- ${bin ? `ifelse(is.na(chr(df[[${rs(spec.outcome)}]])), NA, as.numeric(chr(df[[${rs(spec.outcome)}]]) == ${rs(ev)}))   # évènement : ${ev}` : `num(df[[${rs(spec.outcome)}]])`}; tt <- num(df[[${rs(spec.time)}]]); id <- chr(df[[${rs(subj)}]])`,
        `cols <- list(); ${D.desc.map((x, j) => `cols[[${j + 1}]] <- ${colx(x)}`).join("; ")}`,
        `X <- do.call(cbind, cols); labs <- ${vR(labs)}; termes <- ${vR(terms)}`,
        `ok <- is.finite(y) & is.finite(tt) & !is.na(id) & rowSums(!is.finite(X)) == 0${fam === "poisson" ? " & y >= 0 & y == round(y)" : ""}; y <- y[ok]; tt <- tt[ok]; id <- id[ok]; X <- X[ok, , drop = FALSE]; X1 <- cbind(1, X)`,
        `cat(length(y), "mesures chez", length(unique(id)), "sujets\\n")`
      );
      if (model === "lmm_rs")
        L.push(
          `dd <- data.frame(.y = y, .t = tt, .id = factor(id, levels = unique(id)), X); names(dd)[-(1:3)] <- paste0("x", seq_len(ncol(X)))`,
          `m <- nlme::lme(reformulate(paste0("x", seq_len(ncol(X))), ".y"), random = ~ .t | .id, data = dd, method = "REML")   # intercept et pente aléatoires, covariance non structurée`,
          `mx_print(unname(nlme::fixef(m))[-1], unname(vcov(m))[-1, -1, drop = FALSE], labs, termes, FALSE, ${dd}, "beta", mx_ddl(X1, id))`,
          `print(nlme::VarCorr(m)); cat("Log-vraisemblance REML :", fmt_n(as.numeric(logLik(m)), 2), "\\n")`
        );
      else if (model === "gee")
        L.push(
          `g <- gee_app(y, X1, id, ${rs(fam)}, ${rs(o.corstr || "exchangeable")})`,
          `mx_print(g$b[-1], g$V[-1, -1, drop = FALSE], labs, termes, ${ratio ? "TRUE" : "FALSE"}, ${dd}, ${rs(eff)})`,
          `cat("alpha =", fmt_n(g$alpha, 3), "; échelle =", fmt_n(g$phi, 3), "\\n")`
        );
      else
        L.push(
          `if (requireNamespace("lme4", quietly = TRUE)) { dd <- data.frame(.y = y, .id = factor(id, levels = unique(id)), X); names(dd)[-(1:2)] <- paste0("x", seq_len(ncol(X)))`,
          `  m <- lme4::glmer(reformulate(c(paste0("x", seq_len(ncol(X))), "(1 | .id)"), ".y"), data = dd, family = ${fam}, nAGQ = ${K}); g <- list(b = unname(lme4::fixef(m)), V = as.matrix(vcov(m)), sigma = attr(lme4::VarCorr(m)$.id, "stddev"), ll = as.numeric(logLik(m)))`,
          `} else g <- glmm_agq(y, X1, id, ${rs(fam)}, ${K})   # lme4 absent : implémentation autonome (même méthode)`,
          `mx_print(g$b[-1], g$V[-1, -1, drop = FALSE], labs, termes, ${ratio ? "TRUE" : "FALSE"}, ${dd}, ${rs(eff)})`,
          `cat("Écart-type de l'intercept aléatoire :", fmt_n(g$sigma, 3), "; log-vraisemblance :", fmt_n(g$ll, 2), "\\n")`
        );
    } else {
      const colx = x =>
        x.kind === "tnum"
          ? "tt"
          : x.kind === "tdum"
            ? `(tt == ${x.lev}).astype(float)`
            : x.kind === "num"
              ? `num(df[${ps(x.v)}]).values`
              : x.kind === "dum"
                ? `np.where(chr_(df[${ps(x.v)}]).isna(), np.nan, (chr_(df[${ps(x.v)}]) == ${ps(x.lev)}).astype(float))`
                : `cols[${x.a}] * cols[${x.b}]`;
      L.push(
        `import statsmodels.api as sm`,
        `y = ${bin ? `np.where(chr_(df[${ps(spec.outcome)}]).isna(), np.nan, (chr_(df[${ps(spec.outcome)}]) == ${ps(ev)}).astype(float))   # évènement : ${ev}` : `num(df[${ps(spec.outcome)}]).values`}; tt = num(df[${ps(spec.time)}]).values; ids = chr_(df[${ps(subj)}]).values`,
        `cols = []`,
        ...D.desc.map(x => `cols.append(${colx(x)})`),
        `X = np.column_stack(cols).astype(float); labs = ${vP(labs)}; termes = ${vP(terms)}`,
        `ok = np.isfinite(y) & np.isfinite(tt) & pd.notna(ids) & np.isfinite(X).all(1)${fam === "poisson" ? " & (y >= 0) & (y == np.round(y))" : ""}; y, tt, ids, X = y[ok], tt[ok], ids[ok], X[ok]; X1 = np.column_stack([np.ones(len(y)), X])`,
        `print(len(y), "mesures chez", len(set(ids)), "sujets")`
      );
      if (model === "lmm_rs")
        L.push(
          `m = sm.MixedLM(y, X1, groups=ids, exog_re=np.column_stack([np.ones(len(y)), tt])).fit(reml=True, method=["lbfgs", "powell"])   # intercept et pente aléatoires`,
          `mx_print(m.fe_params[1:], np.asarray(m.cov_params())[1:X1.shape[1], 1:X1.shape[1]], labs, termes, False, ${dd}, "beta", mx_ddl(X1, ids))`,
          `print("Covariance des effets aléatoires :", np.round(np.asarray(m.cov_re), 4).tolist(), "; écart-type résiduel :", fmt_n(np.sqrt(m.scale), 3))`
        );
      else if (model === "gee")
        L.push(
          `fam = ${{ gaussian: "sm.families.Gaussian()", binomial: "sm.families.Binomial()", poisson: "sm.families.Poisson()" }[fam]}; cs = ${(o.corstr || "exchangeable") === "exchangeable" ? "sm.cov_struct.Exchangeable()" : "sm.cov_struct.Independence()"}`,
          `g = sm.GEE(y, X1, groups=ids, family=fam, cov_struct=cs).fit(maxiter=500, ctol=1e-12)   # variance robuste (sandwich)`,
          `mx_print(g.params[1:], np.asarray(g.cov_params())[1:, 1:], labs, termes, ${ratio ? "True" : "False"}, ${dd}, ${ps(eff)})`,
          `print("alpha =", fmt_n(getattr(cs, "dep_params", 0) or 0, 3))`
        );
      else
        L.push(
          `g = glmm_agq(y, X1, ids, ${ps(fam)}, ${K})`,
          `mx_print(g["b"][1:], g["V"][1:, 1:], labs, termes, ${ratio ? "True" : "False"}, ${dd}, ${ps(eff)})`,
          `print("Écart-type de l'intercept aléatoire :", fmt_n(g["sigma"], 3), "; log-vraisemblance :", fmt_n(g["ll"], 2))`
        );
    }
  } else if (t === "reg") {
    const fam = regFam(data, spec, o);
    const des = spec.vars
      .map(v => {
        const n = vNature(data, v);
        if (n === "continue") return { v, cont: true };
        const vi = varInfo(data, v);
        const lv = levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[v] }))
        );
        return { v, cont: false, lv, ref: lv.includes("Non") ? "Non" : lv[0] };
      })
      .filter(x => x.cont || x.lv.length >= 2);
    const offR = fam !== "linear" && o.offset ? ` + offset(log(num(${rq(o.offset)})))` : "";
    const dd = o.dec ?? 2;
    if (R)
      L.push(
        `df$.y <- num(df[[${rs(spec.outcome)}]])${fam !== "linear" ? "; df$.y[!is.na(df$.y) & (df$.y < 0 | df$.y != round(df$.y))] <- NA   # comptages entiers ≥ 0" : ""}`,
        ...(fam !== "linear" && o.offset ? [`df <- df[!is.na(num(df[[${rs(o.offset)}]])) & num(df[[${rs(o.offset)}]]) > 0, ]`] : []),
        ...des.map(x =>
          x.cont
            ? `df[[${rs(x.v)}]] <- num(df[[${rs(x.v)}]])`
            : `df[[${rs(x.v)}]] <- relevel(factor(chr(df[[${rs(x.v)}]]), levels = ${vR(x.lv)}), ref = ${rs(x.ref)})   # référence : ${x.ref}`
        ),
        `bt <- function(v) paste0("\\x60", v, "\\x60"); facteurs <- ${vR(des.map(x => x.v))}`,
        `ajuste <- function(f) ${fam === "linear" ? "lm(f, data = df)" : fam === "poisson" ? "glm(f, family = poisson, data = df)" : "MASS::glm.nb(f, data = df)"}${fam === "negbin" ? "   # MASS non attaché : il masquerait dplyr::select" : ""}`,
        fam === "linear"
          ? `tab <- function(m) { co <- summary(m)$coefficients[-1, , drop = FALSE]; ci <- confint(m)[-1, , drop = FALSE]; k <- adec(ci[, 1], ci[, 2], ${dd}); data.frame(beta = mapply(fmt_n, co[, 1], k), IC95 = paste0("[", mapply(fmt_n, ci[, 1], k), " ; ", mapply(fmt_n, ci[, 2], k), "]"), p = fmt_p(co[, 4])) }`
          : `tab <- function(m) { co <- summary(m)$coefficients[-1, , drop = FALSE]; ci <- confint.default(m)[-1, , drop = FALSE]; e <- exp(cbind(co[, 1], ci)); k <- adec(e[, 2], e[, 3], 2); data.frame(IRR = mapply(fmt_n, e[, 1], k), IC95 = paste0("[", mapply(fmt_n, e[, 2], k), " ; ", mapply(fmt_n, e[, 3], k), "]"), p = fmt_p(co[, 4])) }`,
        `for (v in facteurs) { m <- ajuste(as.formula(paste(".y ~", bt(v), ${rs(offR)}))); cat("\\n", v, "(brut)\\n"); print(tab(m)) }`,
        `m_all <- ajuste(as.formula(paste(".y ~", paste(sapply(facteurs, bt), collapse = " + "), ${rs(offR)}))); opp <- nobs(m_all) / length(coef(m_all))`,
        `cat("\\nObservations par paramètre :", fmt_n(opp, 1), "\\n"); if (length(facteurs) > 1 && opp < 10) cat("Modèle multivarié non présenté.\\n") else if (length(facteurs) > 1) print(tab(m_all))`,
        fam === "linear"
          ? `s <- summary(m_all); cat("R2 =", fmt_n(s$r.squared, 3), "; R2 ajusté =", fmt_n(s$adj.r.squared, 3), "; Shapiro résidus p =", fmt_p(sw_p(residuals(m_all))), "\\n")`
          : `cat("Pearson chi2 / ddl =", fmt_n(sum(residuals(m_all, "pearson")^2) / df.residual(m_all), 2), "; AIC =", fmt_n(AIC(m_all), 1)${fam === "negbin" ? `, "; theta =", fmt_n(m_all$theta, 3)` : ""}, "\\n")`
      );
    else
      L.push(
        `import statsmodels.api as sm, statsmodels.formula.api as smf`,
        `d2 = df.copy(); d2["_y"] = num(d2[${ps(spec.outcome)}]).values${fam !== "linear" ? `; d2.loc[(d2["_y"] < 0) | (d2["_y"] % 1 != 0), "_y"] = np.nan   # comptages entiers ≥ 0` : ""}`,
        ...(fam !== "linear" && o.offset
          ? [`d2["_off"] = np.log(num(d2[${ps(o.offset)}]).where(num(d2[${ps(o.offset)}]) > 0)).values`]
          : []),
        `ren = {c: f"x{i}" for i, c in enumerate(d2.columns) if not c.startswith("_")}; inv = {v: k for k, v in ren.items()}; d2 = d2.rename(columns=ren)`,
        `des = [${des.map(x => (x.cont ? `(${ps(x.v)}, "cont", None, None)` : `(${ps(x.v)}, "cat", ${vP(x.lv)}, ${ps(x.ref)})`)).join(", ")}]`,
        `terms = {}`,
        `for v, kind, lv, ref in des:`,
        `    c = ren[v]`,
        `    if kind == "cont": d2[c] = num(d2[c]); terms[v] = (c, c)`,
        `    else: d2[c] = pd.Categorical(chr_(d2[c]), categories=lv); terms[v] = (c, f"C({c}, Treatment(reference={ref!r}))")`,
        `def ajuste(f, dd):`,
        `    dd = dd.dropna(subset=["_y"${fam !== "linear" && o.offset ? ', "_off"' : ""}])`,
        fam === "linear"
          ? `    return smf.ols(f, data=dd).fit()`
          : fam === "poisson"
            ? `    return smf.glm(f, data=dd, family=sm.families.Poisson()${o.offset ? ', offset=dd["_off"]' : ""}).fit()`
            : `    a = smf.negativebinomial(f, data=dd${o.offset ? ', offset=dd["_off"]' : ""}).fit(disp=0).params["alpha"]   # θ = 1 / alpha (maximum de vraisemblance)
    m = smf.glm(f, data=dd, family=sm.families.NegativeBinomial(alpha=a)${o.offset ? ', offset=dd["_off"]' : ""}).fit(); m.theta = 1 / a; return m`,
        `def tab(m):`,
        `    ci = np.asarray(m.conf_int()); idx = [libelle(n, inv) for n in m.model.exog_names]`,
        fam === "linear"
          ? `    k = [adec(a, b, ${dd}) for a, b in ci]; return pd.DataFrame({"beta": [fmt_n(v, j) for v, j in zip(m.params, k)], "IC95": [f"[{fmt_n(a, j)} ; {fmt_n(b, j)}]" for (a, b), j in zip(ci, k)], "p": [fmt_p(v) for v in m.pvalues]}, index=idx).iloc[1:]`
          : `    e = np.exp(ci); k = [adec(a, b, 2) for a, b in e]; return pd.DataFrame({"IRR": [fmt_n(v, j) for v, j in zip(np.exp(m.params), k)], "IC95": [f"[{fmt_n(a, j)} ; {fmt_n(b, j)}]" for (a, b), j in zip(e, k)], "p": [fmt_p(v) for v in m.pvalues]}, index=idx).iloc[1:]`,
        `for v, (c, tm) in terms.items(): m = ajuste(f"_y ~ {tm}", d2.dropna(subset=[c])); print("\\n" + v + " (brut)"); print(tab(m))`,
        `dd = d2.dropna(subset=[c for c, _ in terms.values()]); m_all = ajuste("_y ~ " + " + ".join(tm for _, tm in terms.values()), dd); opp = m_all.nobs / len(m_all.params)`,
        `print("\\nObservations par paramètre :", fmt_n(opp, 1))`,
        `if len(terms) > 1 and opp < 10: print("Modèle multivarié non présenté.")`,
        `elif len(terms) > 1: print(tab(m_all))`,
        fam === "linear"
          ? `print("R2 =", fmt_n(m_all.rsquared, 3), "; R2 ajusté =", fmt_n(m_all.rsquared_adj, 3), "; Shapiro résidus p =", fmt_p(sw_p(m_all.resid)))`
          : `print("Pearson chi2 / ddl =", fmt_n(m_all.pearson_chi2 / m_all.df_resid, 2)${fam === "negbin" ? ', "; theta =", fmt_n(m_all.theta, 3)' : ""})`
      );
    if (o.mi) {
      const off = fam !== "linear" && o.offset;
      L.push(
        ...miBlock(
          data,
          rows,
          spec.vars,
          fam,
          lang,
          R
            ? { ok: "!is.na(df$.y)", yR: "dk$.y", offR: off ? `log(num(df[[${rs(o.offset)}]]))` : null, m: o.mim, dec: dd }
            : {
                ok: `np.isfinite(d2["_y"].values.astype(float))${off ? ' & np.isfinite(d2["_off"].values.astype(float))' : ""}`,
                yP: 'd2["_y"].values.astype(float)',
                offP: off ? 'd2["_off"].values.astype(float)' : null,
                m: o.mim,
                dec: dd
              }
        )
      );
    }
  } else if (t === "ps") {
    const ev = o.event || stdPosLevel(levelsOfVar(data, spec.group, rows)) || mainLevel(data, spec.group, rows);
    const method = PSMETH[o.method] ? o.method : "match";
    const calF = isFinite(num(o.caliper)) ? num(o.caliper) : 0.2;
    const trPct = o.trmode === "p1" ? 1 : o.trmode === "p5" ? 5 : o.trmode === "none" || o.trmode === "fixe" ? NaN : num(o.trunc);
    const tr = ["iptw", "att", "atc", "strat"].includes(method) && isFinite(trPct) && trPct > 0 ? trPct / 100 : 0;
    const trFix =
      ["iptw", "att", "atc", "strat", "overlap"].includes(method) && o.trmode === "fixe" && isFinite(num(o.trfix)) && num(o.trfix) > 0
        ? num(o.trfix)
        : 0;
    const KR = Math.max(1, Math.min(5, Math.round(num(o.ratio) || 1)));
    const KS = Math.max(2, Math.min(10, Math.round(num(o.nstrat) || 5)));
    const quad = !!o.quad;
    const des = spec.vars
      .filter(v => v !== spec.group && v !== spec.outcome)
      .map(v => {
        const n = vNature(data, v);
        if (n === "continue") return { v, cont: true };
        const vi = varInfo(data, v);
        const lv = levels(
          vi.table,
          vi.col,
          rows.map(r => ({ [vi.col]: r[v] }))
        );
        return { v, cont: false, lv, ref: lv.includes("Non") ? "Non" : lv[0] };
      })
      .filter(x => x.cont || x.lv.length >= 2);
    const om = spec.outcome ? psOutcomeMode(data, spec, rows, o, method) : null;
    const oc = om && !om.block ? spec.outcome : "";
    const ordO = !!oc && om.mode === "ord";
    const binO = !!oc && (om.mode === "bin" || om.mode === "dich");
    const oev = om && om.mode === "bin" ? o.oevent || mainLevel(data, spec.outcome, rows) : null;
    const dd = o.dec ?? 2;
    const yR = col =>
      om.mode === "dich"
        ? `ifelse(is.na(chr(${col})), NA, as.integer(chr(${col}) %in% ${vR(om.evSet)}))`
        : om.mode === "bin"
          ? `ifelse(is.na(chr(${col})), NA, as.integer(chr(${col}) == ${rs(oev)}))`
          : `num(${col})`;
    const yP = col =>
      om.mode === "dich"
        ? `np.where(chr_(${col}).isna(), np.nan, chr_(${col}).isin(${vP(om.evSet)}).astype(float))`
        : om.mode === "bin"
          ? `np.where(chr_(${col}).isna(), np.nan, (chr_(${col}) == ${ps(oev)}).astype(float))`
          : `num(${col}).values`;
    const ordR = ordO
      ? [
          `lv_y <- ${vR(om.levels)}; d$.y <- match(chr(d[[${rs(spec.outcome)}]]), lv_y) - 1; u <- !is.na(d$.y) & d$.w > 0; yk <- match(d$.y[u], sort(unique(d$.y[u]))) - 1   # issue ordinale : ${om.levels.join(" < ")}`,
          `Xe <- cbind(d$.t[u]${method === "adjust" ? ", d$.lp[u]" : ""}); r <- ologit(yk, Xe, ${method === "adjust" ? "NULL" : "d$.w[u]"}, ${method === "match" ? "d$.paire[u]" : "NULL"})`,
          `cat("Rapport de cotes commun (odds proportionnels) :", fmt_n(exp(r$b[1]), 2), "[", fmt_n(exp(r$b[1] - qnorm(.975) * r$se[1]), 2), ";", fmt_n(exp(r$b[1] + qnorm(.975) * r$se[1]), 2), "], p =", fmt_p(2 * pnorm(-abs(r$b[1] / r$se[1]))), "\\n")`,
          `br <- brant(yk, Xe, ${method === "adjust" ? "NULL" : "d$.w[u]"}); cat("Test de Brant : chi2 =", fmt_n(br[1], 2), "; ddl =", br[2], "; p =", fmt_p(br[3]), "\\n")`
        ]
      : [];
    const ordP = ordO
      ? [
          `lv_y = ${vP(om.levels)}; yy = chr_(d[ren[${ps(spec.outcome)}]]).map({v: k for k, v in enumerate(lv_y)}).astype(float).values; u = np.isfinite(yy) & (w > 0); yk = np.unique(yy[u], return_inverse=True)[1]   # issue ordinale : ${om.levels.join(" < ")}`,
          `Xe = np.c_[t[u]${method === "adjust" ? ', d["_lp"].values[u]' : ""}]; b, se, _ = ologit(yk, Xe, ${method === "adjust" ? "None" : "w[u]"}, ${method === "match" ? "paire[u]" : "None"})`,
          `print("Rapport de cotes commun (odds proportionnels) :", fmt_n(np.exp(b[0]), 2), "[", fmt_n(np.exp(b[0] - 1.959964 * se[0]), 2), ";", fmt_n(np.exp(b[0] + 1.959964 * se[0]), 2), "], p =", fmt_p(2 * stats.norm.sf(abs(b[0] / se[0]))))`,
          `chi, ddl, pb = brant(yk, Xe, ${method === "adjust" ? "None" : "w[u]"}); print("Test de Brant : chi2 =", fmt_n(chi, 2), "; ddl =", ddl, "; p =", fmt_p(pb))`
        ]
      : [];
    if (R)
      L.push(
        `df$.t <- ifelse(is.na(chr(df[[${rs(spec.group)}]])), NA, as.integer(chr(df[[${rs(spec.group)}]]) == ${rs(ev)}))   # exposé : ${ev}`,
        ...des.map(x =>
          x.cont
            ? `df[[${rs(x.v)}]] <- num(df[[${rs(x.v)}]])`
            : `df[[${rs(x.v)}]] <- relevel(factor(chr(df[[${rs(x.v)}]]), levels = ${vR(x.lv)}), ref = ${rs(x.ref)})`
        ),
        `facteurs <- ${vR(des.map(x => x.v))}; d <- df[complete.cases(df[, c(".t", facteurs)]), ]`,
        `termes <- c(paste0("\x60", facteurs, "\x60")${
          quad
            ? `, ${
                des
                  .filter(x => x.cont)
                  .map(x => rs(`I((\x60${x.v}\x60 - mean(\x60${x.v}\x60))^2)`))
                  .join(", ") || "NULL"
              }`
            : ""
        }); m <- glm(reformulate(termes, ".t"), family = binomial, data = d); X <- model.matrix(m)[, -1, drop = FALSE]; X <- X[, !grepl("^I\\\\(", colnames(X)), drop = FALSE]; d$.lp <- predict(m); d$.ps <- plogis(d$.lp)`,
        method === "match"
          ? KR === 1
            ? `cal <- ${calF} * sd(d$.lp); pr <- apparier(d$.lp, d$.t, cal); d$.w <- 0; d$.w[c(pr)] <- 1; d$.paire <- NA; d$.paire[pr[, 1]] <- seq_len(nrow(pr)); d$.paire[pr[, 2]] <- seq_len(nrow(pr)); cat(nrow(pr), "paires ; caliper =", fmt_n(cal, 3), "\\n")`
            : `cal <- ${calF} * sd(d$.lp); pr <- apparier_k(d$.lp, d$.t, cal, ${KR}); d$.w <- 0; d$.paire <- NA; mk <- table(pr[, 1]); d$.w[unique(pr[, 1])] <- 1; d$.w[pr[, 2]] <- 1 / as.numeric(mk[as.character(pr[, 1])]); d$.paire[pr[, 1]] <- pr[, 1]; d$.paire[pr[, 2]] <- pr[, 1]; cat(length(unique(pr[, 1])), "exposés appariés (1:${KR}) ; caliper =", fmt_n(cal, 3), "\\n")`
          : method === "strat"
            ? `K <- ${KS}; cuts <- unique(quantile(d$.ps, (1:(K - 1)) / K)); d$.s <- findInterval(d$.ps, cuts, left.open = TRUE); n1 <- tapply(d$.t, d$.s, sum); n0 <- tapply(1 - d$.t, d$.s, sum); ks <- as.character(d$.s); pt <- mean(d$.t)
d$.w <- as.numeric(ifelse(n1[ks] > 0 & n0[ks] > 0, (n1[ks] + n0[ks]) * ifelse(d$.t == 1, pt, 1 - pt) / ifelse(d$.t == 1, n1[ks], n0[ks]), 0))${tr ? `; k <- d$.w > 0; q <- quantile(d$.w[k], c(${tr}, ${1 - tr})); d$.w[k] <- pmin(pmax(d$.w[k], q[1]), q[2])   # troncature` : ""}`
            : method === "adjust" || method === "aipw"
              ? `d$.w <- 1   # pas de pondération : l'ajustement porte sur le modèle de l'issue`
              : `pt <- mean(d$.t); d$.w <- ${{ att: "ifelse(d$.t == 1, 1, d$.ps / (1 - d$.ps))", atc: "ifelse(d$.t == 1, (1 - d$.ps) / d$.ps, 1)", overlap: "ifelse(d$.t == 1, 1 - d$.ps, d$.ps)" }[method] || "ifelse(d$.t == 1, pt / d$.ps, (1 - pt) / (1 - d$.ps))"}${tr ? `; q <- quantile(d$.w, c(${tr}, ${1 - tr})); d$.w <- pmin(pmax(d$.w, q[1]), q[2])   # troncature` : ""}`,
        ...(trFix ? [`d$.w <- pmin(d$.w, ${trFix})   # poids plafonnés (seuil fixe)`] : []),
        ...(o.psmiss === "indicator"
          ? [
              `# NB : la méthode de l'indicateur (facteurs manquants) utilisée par l'application n'est pas reproduite ici : ce script analyse les cas complets.`
            ]
          : []),
        `bal <- t(sapply(colnames(X), function(j) { x <- X[, j]; a1 <- x[d$.t == 1]; a0 <- x[d$.t == 0]; b <- all(x %in% 0:1)`,
        `  s <- if (b) sqrt((mean(a1) * (1 - mean(a1)) + mean(a0) * (1 - mean(a0))) / 2) else sqrt((var(a1) + var(a0)) / 2); k <- d$.w > 0`,
        `  m1 <- weighted.mean(x[d$.t == 1 & k], d$.w[d$.t == 1 & k]); m0 <- weighted.mean(x[d$.t == 0 & k], d$.w[d$.t == 0 & k])`,
        `  c(avant_exp = mean(a1), avant_non = mean(a0), DMS_avant = abs(mean(a1) - mean(a0)) / s, apres_exp = m1, apres_non = m0, DMS_apres = abs(m1 - m0) / s) }))`,
        `print(round(bal, 3)); cat("DMS maximale après :", fmt_n(max(bal[, "DMS_apres"]), 2), "\\n")`,
        ...(ordO
          ? ordR
          : oc && method === "aipw"
            ? [
                `d$.y <- ${yR(`d[[${rs(oc)}]]`)}; u <- !is.na(d$.y); Xo <- cbind(1, X); fam <- ${binO ? "binomial()" : "gaussian()"}`,
                `f1 <- glm.fit(Xo[u & d$.t == 1, , drop = FALSE], d$.y[u & d$.t == 1], family = fam, control = glm.control(epsilon = 1e-12, maxit = 100)); f0 <- glm.fit(Xo[u & d$.t == 0, , drop = FALSE], d$.y[u & d$.t == 0], family = fam, control = glm.control(epsilon = 1e-12, maxit = 100))`,
                `m1 <- fam$linkinv(drop(Xo[u, ] %*% f1$coefficients)); m0 <- fam$linkinv(drop(Xo[u, ] %*% f0$coefficients)); e <- d$.ps[u]; tt <- d$.t[u]; y <- d$.y[u]`,
                `p1 <- tt * (y - m1) / e + m1; p0 <- (1 - tt) * (y - m0) / (1 - e) + m0; dif <- mean(p1) - mean(p0); inf <- p1 - p0 - dif; se <- sqrt(sum(inf^2) / (length(inf) - 1) / length(inf))   # estimateur doublement robuste (AIPW)`,
                `cat("${binO ? "Différence de risque" : "Différence moyenne"} ajustée (AIPW) :", fmt_n(${binO ? "100 * " : ""}dif, ${binO ? 1 : dd}), "[", fmt_n(${binO ? "100 * " : ""}(dif - qnorm(.975) * se), ${binO ? 1 : dd}), ";", fmt_n(${binO ? "100 * " : ""}(dif + qnorm(.975) * se), ${binO ? 1 : dd}), "], p =", fmt_p(2 * pnorm(-abs(dif / se))), "\\n")`
              ]
            : oc
              ? [
                  `d$.y <- ${yR(`d[[${rs(oc)}]]`)}; u <- !is.na(d$.y) & d$.w > 0; Xe <- cbind(1, d$.t[u]${method === "adjust" ? ", d$.lp[u]" : ""})`,
                  `r <- rob(d$.y[u], Xe, d$.w[u], "gaussian", ${method === "match" ? "d$.paire[u]" : "NULL"}); cat("${binO ? "Différence de risque" : "Différence moyenne"} ajustée :", fmt_n(${binO ? "100 * " : ""}r$b[2], ${binO ? 1 : dd}), "[", fmt_n(${binO ? "100 * " : ""}(r$b[2] - qnorm(.975) * r$se[2]), ${binO ? 1 : dd}), ";", fmt_n(${binO ? "100 * " : ""}(r$b[2] + qnorm(.975) * r$se[2]), ${binO ? 1 : dd}), "], p =", fmt_p(2 * pnorm(-abs(r$b[2] / r$se[2]))), "\\n")`,
                  ...(binO
                    ? [
                        `r <- rob(d$.y[u], Xe, d$.w[u], "binomial", ${method === "match" ? "d$.paire[u]" : "NULL"}); cat("Rapport de cotes ajusté :", fmt_n(exp(r$b[2]), 2), "[", fmt_n(exp(r$b[2] - qnorm(.975) * r$se[2]), 2), ";", fmt_n(exp(r$b[2] + qnorm(.975) * r$se[2]), 2), "], p =", fmt_p(2 * pnorm(-abs(r$b[2] / r$se[2]))), "\\n")`
                      ]
                    : [])
                ]
              : [])
      );
    else
      L.push(
        `import statsmodels.formula.api as smf`,
        `d = df.copy(); d["_t"] = np.where(chr_(d[${ps(spec.group)}]).isna(), np.nan, (chr_(d[${ps(spec.group)}]) == ${ps(ev)}).astype(float))   # exposé : ${ev}`,
        `ren = {c: f"x{i}" for i, c in enumerate(d.columns) if not c.startswith("_")}; d = d.rename(columns=ren)`,
        `des = [${des.map(x => (x.cont ? `(${ps(x.v)}, "cont", None, None)` : `(${ps(x.v)}, "cat", ${vP(x.lv)}, ${ps(x.ref)})`)).join(", ")}]`,
        `terms = []`,
        `for v, kind, lv, ref in des:`,
        `    c = ren[v]`,
        `    if kind == "cont": d[c] = num(d[c]); terms.append(c)`,
        `    else: d[c] = pd.Categorical(chr_(d[c]), categories=lv); terms.append(f"C({c}, Treatment(reference={ref!r}))")`,
        `d = d.dropna(subset=["_t"] + [ren[v] for v, *_ in des]).reset_index(drop=True)${quad ? `; terms += [f"I(({ren[v]} - {d[ren[v]].mean()!r})**2)" for v, kind, *_ in des if kind == "cont"]` : ""}; m = smf.logit("_t ~ " + " + ".join(terms), data=d).fit(disp=0)`,
        `X = m.model.exog[:, 1:]; names = m.model.exog_names[1:]; keep = [k for k, nm in enumerate(names) if not nm.startswith("I(")]; X = X[:, keep]; names = [names[k] for k in keep]; d["_lp"] = m.model.exog @ m.params; d["_ps"] = 1 / (1 + np.exp(-d["_lp"])); t = d["_t"].values`,
        method === "match"
          ? KR === 1
            ? `cal = ${calF} * d["_lp"].std(); pr = apparier(d["_lp"].values, t, cal); w = np.zeros(len(d)); paire = np.full(len(d), -1)
for k, (a, b) in enumerate(pr): w[a] = w[b] = 1; paire[a] = paire[b] = k
print(len(pr), "paires ; caliper =", fmt_n(cal, 3))`
            : `cal = ${calF} * d["_lp"].std(); pr = apparier_k(d["_lp"].values, t, cal, ${KR}); w = np.zeros(len(d)); paire = np.full(len(d), -1); from collections import Counter; mk = Counter(a for a, _ in pr)
for a, b in pr: w[a] = 1; w[b] = 1 / mk[a]; paire[a] = paire[b] = a
print(len(mk), "exposés appariés (1:${KR}) ; caliper =", fmt_n(cal, 3))`
          : method === "strat"
            ? `K = ${KS}; ps_ = d["_ps"].values; cuts = np.unique(np.quantile(ps_, np.arange(1, K) / K)); s_ = np.searchsorted(cuts, ps_, side="left"); pt = t.mean(); w = np.zeros(len(d))
for k in np.unique(s_):
    g = s_ == k; n1, n0 = (t[g] == 1).sum(), (t[g] == 0).sum()
    if n1 and n0: w[g] = np.where(t[g] == 1, (n1 + n0) * pt / n1, (n1 + n0) * (1 - pt) / n0)${
      tr
        ? `
k = w > 0; lo, hi = np.quantile(w[k], [${tr}, ${1 - tr}]); w[k] = np.clip(w[k], lo, hi)   # troncature`
        : ""
    }`
            : method === "adjust" || method === "aipw"
              ? `w = np.ones(len(d))   # pas de pondération : l'ajustement porte sur le modèle de l'issue`
              : `pt = t.mean(); ps_ = d["_ps"].values; w = ${{ att: "np.where(t == 1, 1, ps_ / (1 - ps_))", atc: "np.where(t == 1, (1 - ps_) / ps_, 1)", overlap: "np.where(t == 1, 1 - ps_, ps_)" }[method] || "np.where(t == 1, pt / ps_, (1 - pt) / (1 - ps_))"}${tr ? `; lo, hi = np.quantile(w, [${tr}, ${1 - tr}]); w = np.clip(w, lo, hi)   # troncature` : ""}`,
        ...(trFix ? [`w = np.minimum(w, ${trFix})   # poids plafonnés (seuil fixe)`] : []),
        ...(o.psmiss === "indicator"
          ? [
              `# NB : la méthode de l'indicateur (facteurs manquants) utilisée par l'application n'est pas reproduite ici : ce script analyse les cas complets.`
            ]
          : []),
        `bal = []`,
        `for j, nm in enumerate(names):`,
        `    x = X[:, j]; a1, a0 = x[t == 1], x[t == 0]; b = np.isin(x, [0, 1]).all(); k = w > 0`,
        `    s = np.sqrt((a1.mean() * (1 - a1.mean()) + a0.mean() * (1 - a0.mean())) / 2) if b else np.sqrt((a1.var(ddof=1) + a0.var(ddof=1)) / 2)`,
        `    m1 = np.average(x[(t == 1) & k], weights=w[(t == 1) & k]); m0 = np.average(x[(t == 0) & k], weights=w[(t == 0) & k])`,
        `    bal.append({"facteur": libelle(nm, {v: k2 for k2, v in ren.items()}), "avant_exp": a1.mean(), "avant_non": a0.mean(), "DMS_avant": abs(a1.mean() - a0.mean()) / s, "apres_exp": m1, "apres_non": m0, "DMS_apres": abs(m1 - m0) / s})`,
        `bal = pd.DataFrame(bal).round(3); print(bal.to_string(index=False)); print("DMS maximale après :", fmt_n(bal.DMS_apres.max(), 2))`,
        ...(ordO
          ? ordP
          : oc && method === "aipw"
            ? [
                `yy = ${yP(`d[ren[${ps(oc)}]]`)}; u = np.isfinite(yy); Xo = np.c_[np.ones(len(d)), X]; F = sm.families.Binomial() if ${binO ? "True" : "False"} else sm.families.Gaussian()`,
                `b1 = sm.GLM(yy[u & (t == 1)], Xo[u & (t == 1)], family=F).fit(tol=1e-12).params; b0 = sm.GLM(yy[u & (t == 0)], Xo[u & (t == 0)], family=F).fit(tol=1e-12).params`,
                `m1 = F.link.inverse(Xo[u] @ b1); m0 = F.link.inverse(Xo[u] @ b0); e = d["_ps"].values[u]; tt = t[u]; y = yy[u]`,
                `p1 = tt * (y - m1) / e + m1; p0 = (1 - tt) * (y - m0) / (1 - e) + m0; dif = p1.mean() - p0.mean(); inf = p1 - p0 - dif; se = np.sqrt((inf ** 2).sum() / (len(inf) - 1) / len(inf))   # AIPW`,
                `k = ${binO ? 100 : 1}; print("${binO ? "Différence de risque" : "Différence moyenne"} ajustée (AIPW) :", fmt_n(k * dif, ${binO ? 1 : dd}), "[", fmt_n(k * (dif - 1.959964 * se), ${binO ? 1 : dd}), ";", fmt_n(k * (dif + 1.959964 * se), ${binO ? 1 : dd}), "], p =", fmt_p(2 * stats.norm.sf(abs(dif / se))))`
              ]
            : oc
              ? [
                  `yy = ${yP(`d[ren[${ps(oc)}]]`)}; u = np.isfinite(yy) & (w > 0); Xe = np.c_[np.ones(u.sum()), t[u]${method === "adjust" ? ', d["_lp"].values[u]' : ""}]`,
                  `b, se = rob(yy[u], Xe, w[u], "gaussian", ${method === "match" ? "paire[u]" : "None"}); k = ${binO ? 100 : 1}; print("${binO ? "Différence de risque" : "Différence moyenne"} ajustée :", fmt_n(k * b[1], ${binO ? 1 : dd}), "[", fmt_n(k * (b[1] - 1.959964 * se[1]), ${binO ? 1 : dd}), ";", fmt_n(k * (b[1] + 1.959964 * se[1]), ${binO ? 1 : dd}), "], p =", fmt_p(2 * stats.norm.sf(abs(b[1] / se[1]))))`,
                  ...(binO
                    ? [
                        `b, se = rob(yy[u], Xe, w[u], "binomial", ${method === "match" ? "paire[u]" : "None"}); print("Rapport de cotes ajusté :", fmt_n(np.exp(b[1]), 2), "[", fmt_n(np.exp(b[1] - 1.959964 * se[1]), 2), ";", fmt_n(np.exp(b[1] + 1.959964 * se[1]), 2), "], p =", fmt_p(2 * stats.norm.sf(abs(b[1] / se[1]))))`
                      ]
                    : [])
                ]
              : [])
      );
  } else if (t === "power") {
    const I = powerInput(o);
    const a = I.alpha,
      k = I.sides,
      r = I.ratio,
      pw = I.power,
      dr = I.drop / 100;
    const N = expr =>
      R
        ? `n1 <- ${expr}; n2 <- ${r} * n1; cat("Par groupe :", ceiling(n1), "+", ceiling(n2), "; total :", ceiling(n1) + ceiling(n2)${dr ? `, "; à inclure :", ceiling(ceiling(n1) / ${1 - dr}) + ceiling(ceiling(n2) / ${1 - dr})` : ""}, "\\n")`
        : `n1 = ${expr}; n2 = ${r} * n1; print("Par groupe :", int(np.ceil(n1)), "+", int(np.ceil(n2)), "; total :", int(np.ceil(n1) + np.ceil(n2))${dr ? `, "; à inclure :", int(np.ceil(np.ceil(n1) / ${1 - dr}) + np.ceil(np.ceil(n2) / ${1 - dr}))` : ""})`;
    const tot = expr =>
      R
        ? `n <- ${expr}; cat("Nombre de sujets :", ceiling(n)${dr ? `, "; à inclure :", ceiling(ceiling(n) / ${1 - dr})` : ""}, "\\n")`
        : `n = ${expr}; print("Nombre de sujets :", int(np.ceil(n))${dr ? `, "; à inclure :", int(np.ceil(np.ceil(n) / ${1 - dr}))` : ""})`;
    const za = R
        ? `qnorm(${1 - a / (I.design === "surv" || I.design === "corr" ? 2 : k)})`
        : `stats.norm.ppf(${1 - a / (I.design === "surv" || I.design === "corr" ? 2 : k)})`,
      zb = R ? `qnorm(${pw})` : `stats.norm.ppf(${pw})`;
    const pwr = expr =>
      R ? `cat("Puissance :", fmt_n(100 * (${expr}), 1), "%\\n")` : `print("Puissance :", fmt_n(100 * (${expr}), 1), "%")`;
    const PN = R ? "pnorm" : "stats.norm.cdf",
      SQ = R ? "sqrt" : "np.sqrt",
      LG = R ? "log" : "np.log",
      AT = R ? "atanh" : "np.arctanh";
    const fT = R
      ? `function(n) pow_t(n, ${r} * n, ${I.delta}, ${I.sd}, ${a}, ${k})`
      : `lambda n: pow_t(n, ${r} * n, ${I.delta}, ${I.sd}, ${a}, ${k})`;
    const fP = R
      ? `function(n) pow_p(n, ${r} * n, ${I.p1}, ${I.p2}, ${a}, ${k}, ${I.cc ? "TRUE" : "FALSE"})`
      : `lambda n: pow_p(n, ${r} * n, ${I.p1}, ${I.p2}, ${a}, ${k}, ${I.cc ? "True" : "False"})`;
    const seNIp = `${SQ}(${I.p1} * ${1 - I.p1} / n + ${I.p2} * ${1 - I.p2} / (${r} * n))`,
      seNIm = `${I.sd} * ${SQ}(1 / n + 1 / (${r} * n))`,
      z1a = R ? `qnorm(${1 - a})` : `stats.norm.ppf(${1 - a})`;
    const fNIp = R
      ? `function(n) pnorm((${I.p2} - ${I.p1} + ${I.margin}) / ${seNIp} - ${z1a})`
      : `lambda n: stats.norm.cdf((${I.p2} - ${I.p1} + ${I.margin}) / ${seNIp} - ${z1a})`;
    const fNIm = R
      ? `function(n) pnorm((${I.delta} + ${I.margin}) / (${seNIm}) - ${z1a})`
      : `lambda n: stats.norm.cdf((${I.delta} + ${I.margin}) / (${seNIm}) - ${z1a})`;
    const pa = 1 / (1 + r);
    L.push(`# ${PWDES[I.design]}`);
    switch (I.design) {
      case "means":
        L.push(I.mode === "power" ? pwr(`pow_t(${I.n1}, ${r * I.n1}, ${I.delta}, ${I.sd}, ${a}, ${k})`) : N(`n_pour(${fT}, ${pw})`));
        break;
      case "props":
        L.push(
          I.mode === "power"
            ? pwr(`pow_p(${I.n1}, ${r * I.n1}, ${I.p1}, ${I.p2}, ${a}, ${k}, ${I.cc ? (R ? "TRUE" : "True") : R ? "FALSE" : "False"})`)
            : N(`n_pour(${fP}, ${pw})`)
        );
        break;
      case "surv":
        L.push(
          I.mode === "power"
            ? pwr(`${PN}(${SQ}(${I.n1} * ${pa} * ${1 - pa}) * abs(${LG}(${I.hr})) - ${za})`)
            : R
              ? `D <- (${za} + ${zb})^2 / (${pa} * ${1 - pa} * log(${I.hr})^2); cat("Évènements :", ceiling(D), "\\n")`
              : `D = (${za} + ${zb}) ** 2 / (${pa} * ${1 - pa} * np.log(${I.hr}) ** 2); print("Évènements :", int(np.ceil(D)))`,
          ...(I.mode === "power" ? [] : [tot(`D / ${I.pev}`)])
        );
        break;
      case "corr":
        L.push(
          I.mode === "power"
            ? pwr(`${PN}(${AT}(${Math.abs(I.r)}) * ${SQ}(${I.n1} - 3) - ${za})`)
            : tot(R ? `((${za} + ${zb}) / atanh(${Math.abs(I.r)}))^2 + 3` : `((${za} + ${zb}) / np.arctanh(${Math.abs(I.r)})) ** 2 + 3`)
        );
        break;
      case "prec_prop":
        L.push(
          tot(
            R
              ? `qnorm(${1 - a / 2})^2 * ${I.p1} * ${1 - I.p1} / ${I.half}^2`
              : `stats.norm.ppf(${1 - a / 2}) ** 2 * ${I.p1} * ${1 - I.p1} / ${I.half} ** 2`
          )
        );
        break;
      case "prec_mean":
        L.push(tot(R ? `(qnorm(${1 - a / 2}) * ${I.sd} / ${I.half})^2` : `(stats.norm.ppf(${1 - a / 2}) * ${I.sd} / ${I.half}) ** 2`));
        break;
      case "ni_props":
        L.push(I.mode === "power" ? pwr(`(${fNIp})(${I.n1})`) : N(`n_pour(${fNIp}, ${pw})`));
        break;
      case "ni_means":
        L.push(I.mode === "power" ? pwr(`(${fNIm})(${I.n1})`) : N(`n_pour(${fNIm}, ${pw})`));
        break;
    }
  } else if (t === "roc") {
    const ev = o.event || mainLevel(data, spec.group, rows);
    const cut = spec.vars.length === 1 && isFinite(num(o.cut)) ? num(o.cut) : null;
    const dir = o.dir || "auto";
    const dd = o.dec ?? 2;
    const dirs = spec.vars.map(v => {
      const f = M.roc(
        rows.map(r => num(r[v])),
        rocData(spec, data, rows).y,
        dir
      );
      return f.dir || "higher";
    });
    if (R)
      L.push(
        `df$.y <- ifelse(is.na(chr(df[[${rs(spec.group)}]])), NA, as.integer(chr(df[[${rs(spec.group)}]]) == ${rs(ev)}))   # malade : ${ev}`,
        `marqueurs <- ${vR(spec.vars)}; d <- ${dd}; res <- NULL`,
        `for (v in marqueurs) { r <- roc_app(num(df[[v]]), df$.y, ${rs(dir)}, ${cut === null ? "NA" : cut})`,
        `  res <- rbind(res, data.frame(Marqueur = v, n = paste(r$n1, "/", r$n0), AUC = sprintf("%s [%s ; %s]", fmt_n(r$auc, 2), fmt_n(r$ic[1], 2), fmt_n(r$ic[2], 2)), Seuil = paste(if (r$dir == "lower") "<=" else ">=", fmt_n(r$seuil, d)),`,
        `                               Se = pc3(r$se), Sp = pc3(r$sp), VPP = pc3(r$vpp), VPN = pc3(r$vpn), check.names = FALSE)) }`,
        `print(res, right = FALSE, row.names = FALSE)`,
        ...spec.vars
          .slice(1)
          .map(
            (v, i) =>
              `t <- delong_apparie(num(df[[${rs(spec.vars[0])}]]), num(df[[${rs(v)}]]), df$.y, ${rs(dirs[0])}, ${rs(dirs[i + 1])}); cat("DeLong apparié ${spec.vars[0]} vs ${v} : n =", t["n"], "AUC", fmt_n(t["auc1"], 2), "vs", fmt_n(t["auc2"], 2), "p =", fmt_p(t["p"]), "\\n")`
          ),
        `write.csv2(res, ${rs(slug(spec.title) + ".csv")}, row.names = FALSE)`
      );
    else
      L.push(
        `df["_y"] = np.where(chr_(df[${ps(spec.group)}]).isna(), np.nan, (chr_(df[${ps(spec.group)}]) == ${ps(ev)}).astype(float))   # malade : ${ev}`,
        `d = ${dd}; res = []`,
        `for v in ${vP(spec.vars)}:`,
        `    r = roc_app(num(df[v]).values, df["_y"].values, ${ps(dir)}, ${cut === null ? "np.nan" : cut})`,
        `    res.append({"Marqueur": v, "n": f"{r['n1']} / {r['n0']}", "AUC": f"{fmt_n(r['auc'], 2)} [{fmt_n(r['ic'][0], 2)} ; {fmt_n(r['ic'][1], 2)}]", "Seuil": ("<= " if r["dir"] == "lower" else ">= ") + fmt_n(r["seuil"], d), "Se": pc3(r["se"]), "Sp": pc3(r["sp"]), "VPP": pc3(r["vpp"]), "VPN": pc3(r["vpn"])})`,
        `res = pd.DataFrame(res); print(res.to_string(index=False))`,
        ...spec.vars
          .slice(1)
          .map(
            (v, i) =>
              `n, a1, a2, z, p = delong_apparie(num(df[${ps(spec.vars[0])}]), num(df[${ps(v)}]), df["_y"], ${ps(dirs[0])}, ${ps(dirs[i + 1])}); print("DeLong apparié ${spec.vars[0]} vs ${v} : n =", n, "AUC", fmt_n(a1, 2), "vs", fmt_n(a2, 2), "p =", fmt_p(p))`
          ),
        `res.to_csv(${ps(slug(spec.title) + ".csv")}, sep=";", index=False, encoding="utf-8-sig")`
      );
  } else if (t === "concord") {
    const a = spec.vars[0],
      b = spec.group;
    const cont = vNature(data, a) === "continue";
    if (cont) {
      if (R)
        L.push(
          `x <- num(df[[${rs(a)}]]); y <- num(df[[${rs(b)}]]); ok <- is.finite(x) & is.finite(y); x <- x[ok]; y <- y[ok]; n <- length(x)`,
          `sx2 <- mean((x - mean(x))^2); sy2 <- mean((y - mean(y))^2); s12 <- mean((x - mean(x)) * (y - mean(y))); p <- 2 * s12 / (sx2 + sy2 + (mean(x) - mean(y))^2); r <- s12 / sqrt(sx2 * sy2); u <- (mean(x) - mean(y)) / (sx2 * sy2)^0.25`,
          `se <- sqrt(((1 - r^2) * p^2 * (1 - p^2) / r^2 + 2 * p^3 * (1 - p) * u^2 / r - 0.5 * p^4 * u^4 / r^2) / (n - 2)) / (1 - p^2); z <- atanh(p)   # Lin (1989, 2000)`,
          `dd <- x - y; cat("CCC de Lin =", fmt_n(p, 3), "[", fmt_n(tanh(z - qnorm(.975) * se), 3), ";", fmt_n(tanh(z + qnorm(.975) * se), 3), "] ; biais =", fmt_n(mean(dd), 2), "; limites d'agrément =", fmt_n(mean(dd) - 1.96 * sd(dd), 2), "à", fmt_n(mean(dd) + 1.96 * sd(dd), 2), "; n =", n, "\\n")`
        );
      else
        L.push(
          `x, y = num(df[${ps(a)}]), num(df[${ps(b)}]); ok = x.notna() & y.notna(); x, y = x[ok].values, y[ok].values; n = len(x)`,
          `sx2, sy2 = x.var(), y.var(); s12 = ((x - x.mean()) * (y - y.mean())).mean(); p = 2 * s12 / (sx2 + sy2 + (x.mean() - y.mean()) ** 2); r = s12 / np.sqrt(sx2 * sy2); u = (x.mean() - y.mean()) / (sx2 * sy2) ** 0.25`,
          `se = np.sqrt(((1 - r**2) * p**2 * (1 - p**2) / r**2 + 2 * p**3 * (1 - p) * u**2 / r - 0.5 * p**4 * u**4 / r**2) / (n - 2)) / (1 - p**2); z = np.arctanh(p)   # Lin (1989, 2000)`,
          `dd = x - y; print("CCC de Lin =", fmt_n(p, 3), "[", fmt_n(np.tanh(z - stats.norm.ppf(.975) * se), 3), ";", fmt_n(np.tanh(z + stats.norm.ppf(.975) * se), 3), "] ; biais =", fmt_n(dd.mean(), 2), "; limites d'agrément =", fmt_n(dd.mean() - 1.96 * dd.std(ddof=1), 2), "à", fmt_n(dd.mean() + 1.96 * dd.std(ddof=1), 2), "; n =", n)`
        );
    } else {
      if (R)
        L.push(
          `k <- kappa_c(chr(df[[${rs(a)}]]), chr(df[[${rs(b)}]])); cat("Kappa de Cohen =", fmt_n(k["kappa"], 3), "[", fmt_n(k["bas"], 3), ";", fmt_n(k["haut"], 3), "] ; accord =", fmt_n(100 * k["accord"]), "% ; n =", k["n"], "\\n")`
        );
      else
        L.push(
          `k, lo, hi, po, n = kappa_c(chr_(df[${ps(a)}]), chr_(df[${ps(b)}])); print("Kappa de Cohen =", fmt_n(k, 3), "[", fmt_n(lo, 3), ";", fmt_n(hi, 3), "] ; accord =", fmt_n(100 * po), "% ; n =", n)`
        );
    }
  } else if (ADV_TYPES.includes(t)) {
    L.push(advCode(spec, lang));
  } else if (t === "long") L.push(...longCode(spec, lang));
  else L.push("# Tableau manuel : pas de calcul.");
  return L.filter(x => x !== "").join("\n");
}
/** Code R / Python des données longitudinales : même mise en forme (une valeur par sujet et par temps, moyenne des doublons), même règle de choix des tests. */
function longCode(spec, lang) {
  const o = spec.opts || {};
  const fmt = o.format || (spec.time ? "long" : "wide");
  const method = o.method || "auto";
  const out = [];
  const data = getData(spec.level || P.cible);
  const key = o.subject || P.cle;
  const hasKey = data.vars.some(v => v.id === key);
  const g = spec.group;
  const glev = g ? (groupsOf(data, applyFilters(data.rows, spec.filters), g) || { lv: [] }).lv : [];
  const outcomes = fmt === "wide" ? [null] : spec.vars;
  const R = lang === "R";
  const vR = a => `c(${a.map(rs).join(", ")})`,
    vP = a => `[${a.map(ps).join(", ")}]`;
  out.push(
    R
      ? `suppressPackageStartupMessages({ library(tidyr); library(nlme) })`
      : `from statsmodels.stats.contingency_tables import mcnemar, cochrans_q\nimport statsmodels.formula.api as smf, re`
  );
  if (!R)
    out.push(`def mauchly_gg(M):   # sphéricité de Mauchly (comme R) et epsilon de Greenhouse-Geisser
    n, k = M.shape; q = k - 1; C = np.array([[1] * j + [-j] + [0] * (k - j - 1) for j in range(1, k)], float); C = C / np.sqrt((C ** 2).sum(1))[:, None]
    S = np.cov(M @ C.T, rowvar=False); tr = np.trace(S); gg = min(1, tr ** 2 / (q * np.trace(S @ S))); W = np.linalg.det(S) / (tr / q) ** q; nd = n - 1; f = 1 - (2 * q * q + q + 2) / (6 * q * nd)
    x2 = -nd * f * np.log(W); df = q * (q + 1) / 2 - 1; w2 = (q + 2) * (q - 1) * (q - 2) * (2 * q ** 3 + 6 * q * q + 3 * k + 2) / (288 * (nd * q * f) ** 2)
    P1, P2 = stats.chi2.sf(x2, df), stats.chi2.sf(x2, df + 4); return W, P1 + w2 * (P2 - P1), gg
def wald_bw(res, data, subj):   # tests de Wald F par terme, ddl inter/intra-sujets comme nlme::lme
    names = res.model.exog_names; X = res.model.exog; b = res.fe_params.values; V = res.cov_params().loc[names, names].values
    gid = data[subj].values; N, m = len(gid), len(set(gid)); within = [np.any(pd.Series(X[:, j]).groupby(gid).nunique().values > 1) for j in range(X.shape[1])]
    dfW = N - m - sum(w for j, w in enumerate(within) if j > 0); dfB = m - sum(not w for j, w in enumerate(within) if j > 0) - 1; terms = {}
    for j, nm in enumerate(names[1:], 1): terms.setdefault(re.sub(r"\\[.*?\\]", "", nm), []).append(j)
    for t, idx in terms.items():
        bb = b[idx]; F = bb @ np.linalg.solve(V[np.ix_(idx, idx)], bb) / len(idx); df = dfW if any(within[j] for j in idx) else dfB
        print(f"  {t} : F({len(idx)}, {df}) = {fmt_n(F, 2)} ; p = {fmt_p(stats.f.sf(F, len(idx), df))}")`);
  for (const oc of outcomes) {
    const L = longData(spec, oc);
    if (L.times.length < 2 || (L.nat !== "continue" && L.nat !== "binaire")) continue;
    const times = fmt === "wide" ? spec.vars : L.times;
    const bin = L.bin;
    const many = L.times.length > 15;
    const doLmm = !bin && (method === "lmm" || method === "lmm_slope" || (method === "auto" && (g || many)));
    const slope = method === "lmm_slope" || many;
    const lab = fmt === "wide" ? o.label || "Mesure" : oc;
    out.push(R ? `\n# ---- ${lab} ----` : `\n# ---- ${lab} ----`);
    if (R) {
      const idE = hasKey ? `chr(.data[[${rs(key)}]])` : `as.character(row_number())`;
      const gE = g ? `chr(.data[[${rs(g)}]])` : `NA_character_`;
      const yE = v => (bin ? `ifelse(is.na(chr(${v})), NA_integer_, as.integer(chr(${v}) == ${rs(L.ev)}))` : `num(${v})`);
      if (fmt === "wide")
        out.push(
          `tps <- ${vR(times)}   # une colonne par temps, dans l'ordre`,
          `L <- df %>% mutate(.id = ${idE}, .g = ${gE}) %>% mutate(across(all_of(tps), ~ ${yE(".x")})) %>% select(.id, .g, all_of(tps)) %>% pivot_longer(all_of(tps), names_to = "temps", values_to = "y")`
        );
      else
        out.push(
          `tps <- ${vR(times)}   # ordre des temps de l'application`,
          `L <- df %>% transmute(.id = ${idE}, temps = chr(.data[[${rs(spec.time)}]]), y = ${yE(`.data[[${rs(oc)}]]`)}, .g = ${gE}) %>% filter(!is.na(.id), !is.na(temps))`
        );
      out.push(
        `L$temps <- factor(L$temps, levels = tps); L <- L %>% filter(!is.na(temps))`,
        `gs <- L %>% filter(!is.na(.g)) %>% group_by(.id) %>% summarise(g = first(.g), .groups = "drop"); L <- L %>% select(-.g) %>% left_join(gs, by = ".id")   # groupe : premier renseigné`,
        `A <- L %>% filter(!is.na(y)) %>% group_by(.id, g, temps) %>% summarise(y = ${bin ? "as.integer(mean(y) >= 0.5)" : "mean(y)"}, .groups = "drop")   # doublons sujet × temps : ${bin ? "modalité majoritaire" : "moyenne"}`,
        `W <- A %>% pivot_wider(names_from = temps, values_from = y); for (tt in tps) if (!tt %in% names(W)) W[[tt]] <- NA_real_`,
        `print(A %>% group_by(g, temps) %>% summarise(n = n(), ${bin ? "pct = 100 * mean(y)" : "moyenne = mean(y), et = sd(y), mediane = median(y), q1 = quantile(y, .25), q3 = quantile(y, .75)"}, .groups = "drop"), n = Inf)`
      );
      if (doLmm)
        out.push(
          `options(contrasts = c("contr.sum", "contr.poly"))   # codage en somme nulle, comme l'application`,
          `Lm <- L %>% filter(!is.na(y)${g ? ", !is.na(g)" : ""}) %>% mutate(.id = factor(.id)${g ? `, g = factor(g, levels = ${vR(glev)})` : ""})`,
          slope
            ? `tn <- suppressWarnings(as.numeric(as.character(Lm$temps))); if (anyNA(tn)) tn <- as.integer(Lm$temps) - 1; Lm$tnum <- tn   # temps continu (pente)`
            : "",
          `m <- lme(${slope ? "y ~ tnum" : "y ~ temps"}${g ? (slope ? " * g" : " * g") : ""}, random = ~ 1 | .id, data = Lm, method = "REML")`,
          `print(anova(m, type = "marginal"))   # tests de Wald F (marginaux), ddl comme dans l'application`,
          `vc <- as.numeric(VarCorr(m)[, "Variance"]); cat("CCI =", fmt_n(vc[1] / sum(vc), 2), "; sigma =", fmt_n(sqrt(vc[2]), 2), "; tau =", fmt_n(sqrt(vc[1]), 2), "\\n")`,
          `options(contrasts = c("contr.treatment", "contr.poly"))`
        );
      else {
        out.push(
          `grps <- ${g ? vR(glev) : "NA"}`,
          `for (gr in grps) { Wg <- if (is.na(gr)) W else W[!is.na(W$g) & W$g == gr, ]; M <- as.matrix(Wg[, tps, drop = FALSE]); lab <- if (is.na(gr)) "Effet du temps" else paste("Effet du temps —", gr)`
        );
        if (bin && times.length === 2)
          out.push(
            `  ok <- is.finite(M[, 1]) & is.finite(M[, 2]); b <- sum(M[ok, 1] == 1 & M[ok, 2] == 0); c <- sum(M[ok, 1] == 0 & M[ok, 2] == 1)`,
            `  p <- if (b + c == 0) 1 else if (b + c < 25) binom.test(min(b, c), b + c)$p.value else mcnemar.test(matrix(c(sum(M[ok, 1] == 1 & M[ok, 2] == 1), c, b, sum(M[ok, 1] == 0 & M[ok, 2] == 0)), 2), correct = TRUE)$p.value`,
            `  cat(lab, "(McNemar) : paires discordantes", b, "/", c, "; p =", fmt_p(p), "\\n") }`
          );
        else if (bin)
          out.push(
            `  Mc <- M[complete.cases(M), , drop = FALSE]; k <- ncol(Mc); Cj <- colSums(Mc); Ri <- rowSums(Mc); N <- sum(Mc); Q <- (k - 1) * (k * sum(Cj^2) - N^2) / (k * N - sum(Ri^2))`,
            `  cat(lab, "(Q de Cochran) : Q(", k - 1, ") =", fmt_n(Q, 2), "; p =", fmt_p(pchisq(Q, k - 1, lower.tail = FALSE)), "; n =", nrow(Mc), "\\n") }`
          );
        else if (times.length === 2)
          out.push(
            `  ok <- is.finite(M[, 1]) & is.finite(M[, 2]); x1 <- M[ok, 1]; x2 <- M[ok, 2]; dd <- x2 - x1`,
            `  par <- ${method === "paired_t" ? "TRUE" : method === "auto" ? "{ p0 <- sw_p(dd); !is.na(p0) && p0 >= ALPHA }" : "FALSE"}`,
            `  if (par) { r <- t.test(x2, x1, paired = TRUE); cat(lab, "(t apparié) : différence", fmt_n(unname(r$estimate), 2), "[", fmt_n(r$conf.int[1], 2), ";", fmt_n(r$conf.int[2], 2), "] ; t(", r$parameter, ") =", fmt_n(r$statistic, 2), "; p =", fmt_p(r$p.value), "\\n") }`,
            `  else { nz <- dd[dd != 0]; ex <- length(nz) <= 50 && !any(duplicated(abs(nz))) && all(dd != 0); r <- suppressWarnings(wilcox.test(x2, x1, paired = TRUE, exact = ex, correct = FALSE)); cat(lab, "(rangs signés de Wilcoxon) : V =", r$statistic, "; p =", fmt_p(r$p.value), "; différences nulles écartées :", sum(dd == 0), "\\n") } }`
          );
        else
          out.push(
            `  Mc <- M[complete.cases(M), , drop = FALSE]`,
            `  par <- ${method === "rm_anova" ? "TRUE" : method === "auto" ? "all(sapply(seq_len(ncol(Mc)), function(j) { p0 <- sw_p(Mc[, j]); !is.na(p0) && p0 >= ALPHA }))" : "FALSE"}`,
            `  if (par) { fit <- lm(Mc ~ 1); a <- anova(fit, X = ~1, test = "Spherical"); mt <- mauchly.test(fit, X = ~1); gg <- mt$p.value < ALPHA`,
            `    cat(lab, "(ANOVA à mesures répétées) : F =", fmt_n(a$F[1], 2), "; p =", fmt_p(if (gg) a[["G-G Pr"]][1] else a[["Pr(>F)"]][1]), if (gg) "(Greenhouse-Geisser)" else "", "; Mauchly W =", fmt_n(unname(mt$statistic), 3), "p =", fmt_p(mt$p.value), "; n =", nrow(Mc), "\\n") }`,
            `  else { r <- friedman.test(Mc); cat(lab, "(Friedman) : chi2(", r$parameter, ") =", fmt_n(r$statistic, 2), "; p =", fmt_p(r$p.value), "; n =", nrow(Mc), "\\n") } }`
          );
        if (bin && g)
          out.push(
            `for (tt in tps) { z <- W[!is.na(W$g) & is.finite(W[[tt]]), ]; tab <- table(factor(z[[tt]], levels = c(1, 0)), factor(z$g, levels = ${vR(glev)})); r <- tab_test(unclass(tab)); cat("Comparaison des groupes —", tt, "(", r$test, ") : p =", fmt_p(r$p), "\\n") }`
          );
      }
    } else {
      const idE = hasKey ? `chr_(df[${ps(key)}])` : `pd.Series(np.arange(len(df)).astype(str), index=df.index)`;
      const gE = g ? `chr_(df[${ps(g)}])` : `pd.Series(np.nan, index=df.index, dtype=object)`;
      const yE = v => (bin ? `np.where(chr_(${v}).isna(), np.nan, (chr_(${v}) == ${ps(L.ev)}).astype(float))` : `num(${v}).values`);
      if (fmt === "wide")
        out.push(
          `temps = ${vP(times)}   # une colonne par temps, dans l'ordre`,
          `L = pd.concat([pd.DataFrame({"_id": ${idE}.values, "g": ${gE}.values, "temps": t, "y": ${yE("df[t]")}}) for t in temps], ignore_index=True)`
        );
      else
        out.push(
          `temps = ${vP(times)}   # ordre des temps de l'application`,
          `L = pd.DataFrame({"_id": ${idE}.values, "temps": chr_(df[${ps(spec.time)}]).values, "y": ${yE(`df[${ps(oc)}]`)}, "g": ${gE}.values}).dropna(subset=["_id", "temps"])`
        );
      out.push(
        `L = L[L.temps.isin(temps)].copy(); gfirst = L.dropna(subset=["g"]).groupby("_id", sort=False).g.first(); L["g"] = L["_id"].map(gfirst)   # groupe : premier renseigné`,
        `A = L.dropna(subset=["y"]).groupby(["_id", "temps"], sort=False).y.mean()${bin ? ".ge(0.5).astype(float)" : ""}   # doublons sujet × temps : ${bin ? "modalité majoritaire" : "moyenne"}`,
        `W = A.unstack("temps").reindex(columns=temps); W["g"] = W.index.map(gfirst)`,
        `Ad = A.reset_index(); Ad["g"] = Ad["_id"].map(gfirst); print(Ad.groupby(["g", "temps"], dropna=False, sort=False).y.agg(${bin ? `n="count", pct=lambda s: 100 * s.mean()` : `n="count", moyenne="mean", et="std", mediane="median", q1=lambda s: s.quantile(.25), q3=lambda s: s.quantile(.75)`}).to_string())`
      );
      if (doLmm)
        out.push(
          `Lm = L.dropna(subset=["y"${g ? ', "g"' : ""}]).copy(); Lm["temps"] = pd.Categorical(Lm.temps, categories=temps)${g ? `; Lm["g"] = pd.Categorical(Lm.g, categories=${vP(glev)})` : ""}`,
          slope
            ? `tn = pd.to_numeric(Lm.temps.astype(str), errors="coerce"); Lm["tnum"] = tn if tn.notna().all() else Lm.temps.cat.codes.astype(float)   # temps continu (pente)`
            : "",
          `res = smf.mixedlm(${ps(slope ? "y ~ tnum" + (g ? " * C(g, Sum)" : "") : "y ~ C(temps, Sum)" + (g ? " * C(g, Sum)" : ""))}, Lm, groups=Lm["_id"]).fit(reml=True)   # intercept aléatoire, REML`,
          `print(${ps(lab)}, "— modèle mixte"); wald_bw(res, Lm, "_id"); tau2, s2 = float(res.cov_re.iloc[0, 0]), res.scale; print("  CCI =", fmt_n(tau2 / (tau2 + s2), 2), "; sigma =", fmt_n(np.sqrt(s2), 2), "; tau =", fmt_n(np.sqrt(tau2), 2))`
        );
      else {
        out.push(
          `for gr in ${g ? vP(glev) : "[None]"}:`,
          `    Wg = W if gr is None else W[W.g == gr]; M = Wg[temps].astype(float).values; lab = "Effet du temps" if gr is None else f"Effet du temps — {gr}"`
        );
        if (bin && times.length === 2)
          out.push(
            `    ok = np.isfinite(M).all(1); a, b = M[ok, 0], M[ok, 1]; t = [[((a == 1) & (b == 1)).sum(), ((a == 1) & (b == 0)).sum()], [((a == 0) & (b == 1)).sum(), ((a == 0) & (b == 0)).sum()]]; nd = t[0][1] + t[1][0]`,
            `    p = 1.0 if nd == 0 or (nd >= 25 and t[0][1] == t[1][0]) else mcnemar(t, exact=nd < 25, correction=True).pvalue; print(lab, "(McNemar) : paires discordantes", t[0][1], "/", t[1][0], "; p =", fmt_p(p))`
          );
        else if (bin)
          out.push(
            `    Mc = M[np.isfinite(M).all(1)]; r = cochrans_q(Mc); print(lab, f"(Q de Cochran) : Q({Mc.shape[1] - 1}) = {fmt_n(r.statistic, 2)} ; p = {fmt_p(r.pvalue)} ; n = {len(Mc)}")`
          );
        else if (times.length === 2)
          out.push(
            `    ok = np.isfinite(M).all(1); x1, x2 = M[ok, 0], M[ok, 1]; dd = x2 - x1`,
            `    par = ${method === "paired_t" ? "True" : method === "auto" ? "np.isfinite(sw_p(dd)) and sw_p(dd) >= ALPHA" : "False"}`,
            `    if par: r = stats.ttest_rel(x2, x1); ci = r.confidence_interval(); print(lab, f"(t apparié) : différence {fmt_n(dd.mean(), 2)} [{fmt_n(ci.low, 2)} ; {fmt_n(ci.high, 2)}] ; t({r.df}) = {fmt_n(r.statistic, 2)} ; p = {fmt_p(r.pvalue)}")`,
            `    else: r = stats.wilcoxon(x2, x1); print(lab, f"(rangs signés de Wilcoxon) : W = {fmt_n(r.statistic, 1)} ; p = {fmt_p(r.pvalue)} ; différences nulles écartées : {(dd == 0).sum()}")`
          );
        else
          out.push(
            `    Mc = M[np.isfinite(M).all(1)]`,
            `    par = ${method === "rm_anova" ? "True" : method === "auto" ? "all(np.isfinite(sw_p(Mc[:, j])) and sw_p(Mc[:, j]) >= ALPHA for j in range(Mc.shape[1]))" : "False"}`,
            `    if par:`,
            `        n, k = Mc.shape; gm = Mc.mean(); ssT = n * ((Mc.mean(0) - gm) ** 2).sum(); ssS = k * ((Mc.mean(1) - gm) ** 2).sum(); ssE = ((Mc - gm) ** 2).sum() - ssT - ssS; d1, d2 = k - 1, (n - 1) * (k - 1); F = (ssT / d1) / (ssE / d2)`,
            `        W_, pM, gg = mauchly_gg(Mc) if k > 2 else (np.nan, np.nan, 1.0); useg = np.isfinite(pM) and pM < ALPHA; p = stats.f.sf(F, d1 * gg, d2 * gg) if useg else stats.f.sf(F, d1, d2)`,
            `        print(lab, f"(ANOVA à mesures répétées{', Greenhouse-Geisser' if useg else ''}) : F = {fmt_n(F, 2)} ; p = {fmt_p(p)} ; Mauchly W = {fmt_n(W_, 3)} p = {fmt_p(pM)} ; n = {n}")`,
            `    else: r = stats.friedmanchisquare(*Mc.T); print(lab, f"(Friedman) : chi2({Mc.shape[1] - 1}) = {fmt_n(r.statistic, 2)} ; p = {fmt_p(r.pvalue)} ; n = {len(Mc)}")`
          );
        if (bin && g)
          out.push(
            `for t in temps:`,
            `    z = W[W[t].notna() & W.g.notna()]; tab = np.array([[((z[t] == v) & (z.g == l)).sum() for l in ${vP(glev)}] for v in (1, 0)]); p, te = tab_test(tab); print("Comparaison des groupes —", t, f"({te}) : p = {fmt_p(p)}")`
          );
      }
    }
  }
  return out.filter(x => x !== "");
}
function figureCode(spec, lang) {
  if (spec.ftype === "antab" && spec.an)
    return [
      `# Figure « ${spec.title} » : produite par l'application à partir de l'analyse ci-dessous, que le script recalcule.`,
      filterCode(spec.an.filters, lang),
      analysisCode(spec.an, lang)
    ]
      .filter(Boolean)
      .join("\n");
  const ft = spec.ftype;
  const x = spec.x,
    y = spec.y,
    g = spec.group,
    vs = spec.vars;
  const o = spec.opts || {};
  const mm = (SIZES[o.size || "1.5"] || SIZES["1.5"])[0];
  const out = slug(spec.title);
  const data = getData(spec.level || P.cible);
  const rows = applyFilters(data.rows, spec.filters);
  const ev = g && ft === "forest" ? mainLevel(data, g, rows) : "Oui";
  const radCont = ft === "radar" && vs.length && vs.every(v => vNature(data, v) === "continue");
  const mains = ft === "radar" && !radCont ? vs.map(v => mainLevel(data, v, rows)) : [];
  const vP = arr => `[${arr.map(ps).join(", ")}]`;
  if (lang === "R") {
    const L = [
      "suppressPackageStartupMessages(library(ggplot2))",
      `theme_revue <- theme_classic(base_size = 9, base_family = "sans") + theme(axis.line = element_line(linewidth = .4), legend.position = "bottom")`,
      `pal <- c(${pal().map(rs).join(", ")})`
    ];
    const save = `ggsave(${rs(out + ".png")}, p, width = ${mm}, height = ${Math.round(mm * 0.72)}, units = "mm", dpi = 300); ggsave(${rs(out + ".svg")}, p, width = ${mm}, height = ${Math.round(mm * 0.72)}, units = "mm")`;
    switch (ft) {
      case "hist":
        L.push(
          `d <- df %>% mutate(x = num(${rq(x)})) %>% filter(is.finite(x)); m <- mean(d$x); s <- sd(d$x); md <- median(d$x)`,
          `bw <- 2 * IQR(d$x) / length(d$x)^(1/3)   # Freedman-Diaconis`,
          `p <- ggplot(d, aes(x${g ? `, fill = ${rq(g)}` : ""})) + geom_histogram(binwidth = bw, colour = "white"${g ? ', alpha = .6, position = "identity"' : ", fill = pal[1]"}) +`,
          `  geom_vline(xintercept = m) + geom_vline(xintercept = c(m - s, m + s), linetype = "dotted") + geom_vline(xintercept = md, linetype = "dashed") + scale_fill_manual(values = pal) + labs(x = ${rs(x)}, y = "Effectif") + theme_revue`,
          save
        );
        break;
      case "dist":
        L.push(
          `d <- df %>% mutate(y = num(${rq(x)}), g = as.character(${g ? rq(g) : '"Tous"'})) %>% filter(is.finite(y), !is.na(g))`,
          o.plot === "box"
            ? `p <- ggplot(d, aes(g, y)) + geom_boxplot(outlier.colour = "#d1495b", fill = NA) + geom_jitter(width = .15, alpha = .45, size = .8, colour = pal[1]) + labs(x = NULL, y = ${rs(x)}) + theme_revue`
            : o.plot === "violin"
              ? `p <- ggplot(d, aes(g, y)) + geom_violin(fill = NA) + geom_boxplot(width = .12, outlier.shape = NA) + geom_jitter(width = .1, alpha = .4, size = .8, colour = pal[1]) + labs(x = NULL, y = ${rs(x)}) + theme_revue`
              : `p <- ggplot(d, aes(g, y)) + ${o.points !== false ? "geom_jitter(width = .2, alpha = .45, size = .8, colour = pal[1]) + " : ""}stat_summary(fun.data = ${{ meansd: "mean_sdl, fun.args = list(mult = 1)", meansem: "mean_se", meanci: "mean_cl_normal", medianiqr: "median_hilow, fun.args = list(conf.int = .5)" }[o.stat || "meansd"]}, geom = "pointrange", shape = 18, size = .6) + labs(x = NULL, y = ${rs(x)}) + theme_revue   # nécessite Hmisc`,
          save
        );
        break;
      case "bar":
        L.push(
          `d <- df %>% filter(!is.na(${rq(x)})) %>% count(${g ? rq(g) + ", " : ""}${rq(x)}) %>% ${g ? `group_by(${rq(g)}) %>% ` : ""}mutate(pct = 100 * n / sum(n), lo = 100 * mapply(function(k, N) wilson(k, N)[1], n, sum(n)), hi = 100 * mapply(function(k, N) wilson(k, N)[2], n, sum(n))) %>% ungroup()`,
          `p <- ggplot(d, aes(${rq(x)}, ${o.mode === "count" ? "n" : "pct"}${g ? `, fill = ${rq(g)}` : ""})) + geom_col(position = ${o.barmode === "stack" ? '"stack"' : "position_dodge(.9)"}${g ? "" : ", fill = pal[1]"})${o.mode === "count" || o.barmode === "stack" ? "" : " + geom_errorbar(aes(ymin = lo, ymax = hi), position = position_dodge(.9), width = .25)"} + scale_fill_manual(values = pal) + labs(x = NULL, y = ${o.mode === "count" ? '"Effectif"' : '"%"'}) + theme_revue`,
          save
        );
        break;
      case "pie":
        L.push(
          `d <- df %>% filter(!is.na(${rq(x)})) %>% count(${rq(x)}) %>% mutate(pct = 100 * n / sum(n))`,
          `p <- ggplot(d, aes(x = ${o.donut ? 2 : 1}, y = n, fill = ${rq(x)})) + geom_col(colour = "white") + coord_polar(theta = "y") + ${o.donut ? "xlim(.5, 2.5) + " : ""}scale_fill_manual(values = pal) + theme_void()`,
          save
        );
        break;
      case "radar":
        L.push(
          radCont
            ? `# Radar : moyenne du groupe rapportée à l'étendue min–max de l'échantillon (comme l'application) — package fmsb`
            : `# Radar : % de la modalité principale par groupe (package fmsb)`,
          `library(fmsb)`,
          `vars <- c(${vs.map(rs).join(", ")}); G <- ${g ? `split(df, chr(df[[${rs(g)}]]))` : "list(Tous = df)"}`,
          radCont
            ? `m <- t(sapply(G, function(z) sapply(vars, function(v) { a <- num(df[[v]]); r <- range(a, na.rm = TRUE); 100 * (mean(num(z[[v]]), na.rm = TRUE) - r[1]) / diff(r) })))`
            : `mains <- c(${mains.map(rs).join(", ")}); m <- t(sapply(G, function(z) mapply(function(v, l) 100 * mean(chr(z[[v]]) == l, na.rm = TRUE), vars, mains)))`,
          `png(${rs(out + ".png")}, width = ${mm}, height = ${mm}, units = "mm", res = 300); radarchart(as.data.frame(rbind(rep(100, length(vars)), rep(0, length(vars)), m)), pcol = pal[seq_len(nrow(m))], plwd = 2, axistype = 1, caxislabels = paste(seq(0, 100, 25), "%")); legend("bottomleft", legend = rownames(m), col = pal, lwd = 2, bty = "n"); dev.off()`
        );
        break;
      case "alluvial":
        if (o.amode === "sankey") {
          L.push(...sankeyCode(spec, "R", out, save));
          break;
        }
        L.push(
          `library(ggalluvial)`,
          `d <- df %>% mutate(across(all_of(c(${vs.map(rs).join(", ")})), ~ ifelse(is.na(.x), "(non renseigné)", as.character(.x)))) %>% count(${vs.map(rq).join(", ")})`,
          `p <- ggplot(d, aes(y = n, ${vs.map((v, i) => `axis${i + 1} = ${rq(v)}`).join(", ")})) + geom_alluvium(aes(fill = ${rq(o.colorBy && vs.includes(o.colorBy) ? o.colorBy : vs[0])}), width = 1/12, alpha = .7) + geom_stratum(width = 1/12, fill = "grey90", colour = "grey30") +`,
          `  geom_text(stat = "stratum", aes(label = after_stat(stratum)), size = 2.5) + scale_x_discrete(limits = c(${vs.map(rs).join(", ")}), expand = c(.08, .08)) + scale_fill_manual(values = pal) + labs(y = "Effectif") + theme_revue`,
          save
        );
        break;
      case "heatmap":
        L.push(
          o.hmode === "sir"
            ? `d <- bind_rows(lapply(c(${vs.map(rs).join(", ")}), function(m) df %>% filter(as.character(.data[[m]]) %in% c("S", "I", "R")) %>% group_by(g = ${rq(x)}) %>% summarise(molecule = m, n = n(), pctR = ifelse(n() >= 5, 100 * mean(.data[[m]] == "R"), NA), .groups = "drop")))\np <- ggplot(d, aes(molecule, g, fill = pctR)) + geom_tile(colour = "white") + geom_text(aes(label = ifelse(is.na(pctR), "—", paste0(round(pctR), " %"))), size = 2.5) + scale_fill_gradient(low = "#f4f8fd", high = "#0b4f9c", na.value = "grey95", limits = c(0, 100)) + labs(x = NULL, y = NULL, fill = "% R") + theme_revue`
            : `d <- df %>% filter(!is.na(${rq(x)}), !is.na(${rq(g)})) %>% count(${rq(x)}, ${rq(g)}) %>% group_by(${rq(x)}) %>% mutate(pct = 100 * n / sum(n))\np <- ggplot(d, aes(${rq(g)}, ${rq(x)}, fill = pct)) + geom_tile(colour = "white") + geom_text(aes(label = paste0(round(pct), " %")), size = 2.5) + scale_fill_gradient(low = "#f4f8fd", high = "#0b4f9c", limits = c(0, 100)) + theme_revue`,
          save
        );
        break;
      case "scatter":
        L.push(
          `d <- df %>% mutate(x = num(${rq(x)}), y = num(${rq(y)})) %>% filter(is.finite(x), is.finite(y))`,
          `p <- ggplot(d, aes(x, y${g ? `, colour = ${rq(g)}` : ""})) + geom_point(alpha = .7, size = 1.2${g ? "" : ", colour = pal[1]"}) + geom_smooth(aes(group = 1), method = "lm", se = FALSE, colour = "black", linewidth = .5) + scale_colour_manual(values = pal) + labs(x = ${rs(x)}, y = ${rs(y)}) + theme_revue`,
          `cor.test(d$x, d$y, method = "spearman", exact = FALSE)`,
          save
        );
        break;
      case "ba":
        L.push(
          `d <- df %>% mutate(a = num(${rq(x)}), b = num(${rq(y)})) %>% filter(is.finite(a), is.finite(b)) %>% mutate(m = (a + b) / 2, dd = a - b); bias <- mean(d$dd); s <- sd(d$dd)`,
          `p <- ggplot(d, aes(m, dd)) + geom_point(colour = pal[1], alpha = .7) + geom_hline(yintercept = bias) + geom_hline(yintercept = bias + c(-1.96, 1.96) * s, linetype = "dashed") + labs(x = "Moyenne des deux mesures", y = "Différence") + theme_revue`,
          save
        );
        break;
      case "forest":
        L.push(
          `df$y <- ifelse(is.na(chr(df[[${rs(g)}]])), NA, as.integer(chr(df[[${rs(g)}]]) == ${rs(ev)}))   # évènement : ${ev}`,
          ...vs
            .filter(v => vNature(data, v) !== "continue")
            .map(v => {
              const vi = varInfo(data, v);
              const lv = levels(
                vi.table,
                vi.col,
                rows.map(r => ({ [vi.col]: r[v] }))
              );
              return `df[[${rs(v)}]] <- relevel(factor(chr(df[[${rs(v)}]]), levels = c(${lv.map(rs).join(", ")})), ref = ${rs(lv.includes("Non") ? "Non" : lv[0])})`;
            }),
          ...vs.filter(v => vNature(data, v) === "continue").map(v => `df[[${rs(v)}]] <- num(df[[${rs(v)}]])`),
          `res <- bind_rows(lapply(c(${vs.map(rs).join(", ")}), function(v) { m <- glm(reformulate(paste0("\\x60", v, "\\x60"), "y"), data = df, family = binomial); ci <- exp(confint.default(m))[-1, , drop = FALSE]; data.frame(terme = rownames(ci), or = exp(coef(m))[-1], lo = ci[, 1], hi = ci[, 2]) }))`,
          `p <- ggplot(res, aes(or, reorder(terme, or))) + geom_point(shape = 15) + geom_errorbarh(aes(xmin = lo, xmax = hi), height = 0) + geom_vline(xintercept = 1, linetype = "dashed") + scale_x_log10() + labs(x = "Rapport de cotes brut (IC 95 %)", y = NULL) + theme_revue`,
          save
        );
        break;
      case "upset":
        L.push(
          `library(UpSetR)`,
          `m <- as.data.frame(lapply(df[c(${vs.map(rs).join(", ")})], function(z) as.integer(as.character(z) == "Oui")))`,
          `png(${rs(out + ".png")}, width = ${mm}, height = ${Math.round(mm * 0.72)}, units = "mm", res = 300); print(upset(m, nsets = ${vs.length}, nintersects = 12, order.by = "freq")); dev.off()`
        );
        break;
      case "missmap":
        L.push(
          `library(tidyr)`,
          `d <- df %>% mutate(ligne = row_number()) %>% mutate(across(-ligne, ~ is.na(.x))) %>% pivot_longer(-ligne, names_to = "variable", values_to = "manquant")`,
          `p <- ggplot(d, aes(ligne, variable, fill = manquant)) + geom_raster() + scale_fill_manual(values = c("FALSE" = "#257de0", "TRUE" = "#f1f1f1"), labels = c("renseigné", "manquant")) + labs(x = "Lignes", y = NULL, fill = NULL) + theme_revue + theme(axis.text.y = element_text(size = 5))`,
          save
        );
        break;
      case "timeline":
        L.push(
          `jours <- ${o.dmin ?? -2}:${o.dmax ?? 14}; N <- nrow(read_excel(fichier, sheet = ${rs(P.cible)}))`,
          `d <- bind_rows(lapply(jours, function(j) df %>% filter(num(${rq(x)}) <= 24 * (j + 1), num(${rq(x)}) + 24 * num(${rq(y)}) >= 24 * j) %>% group_by(classe = ${rq(g)}) %>% summarise(jour = j, pct = 100 * n_distinct(${rq(P.cle)}) / N, .groups = "drop")))`,
          `p <- ggplot(d, aes(jour, pct, colour = classe)) + geom_line() + geom_point(size = .8) + geom_vline(xintercept = 0, linetype = "dashed") + scale_colour_manual(values = rep(pal, 3)) + labs(x = "Jour relatif à T0", y = "% des évènements") + theme_revue`,
          save
        );
        break;
      case "flow":
        L.push(
          `cat("Base d'analyse :", nrow(df), "enregistrements\\n")`,
          ...(spec.filters || []).map(
            f =>
              `n0 <- nrow(df); ${filterCode([f], "R").replace(/   # sous-population$/, "")}; cat("Exclus (critère « ${filterText(data, [f]).replace(/"/g, "'")} » non rempli) :", n0 - nrow(df), "→", nrow(df), "retenus\\n")`
          ),
          ...(vs.length
            ? [
                `n0 <- nrow(df); df <- df[complete.cases(df[, ${`c(${vs.map(rs).join(", ")})`}]), ]; cat("Données manquantes :", n0 - nrow(df), "→ analysés :", nrow(df), "\\n")`
              ]
            : []),
          ...(g ? [`print(table(chr(df[[${rs(g)}]]), useNA = "ifany"))`] : []),
          `# Le diagramme lui-même s'exporte depuis l'application (PNG 300 dpi ou SVG).`
        );
        break;
      case "psdist":
        L.push(
          analysisCode({ ...spec, kind: "table", type: "ps", outcome: "" }, "R"),
          `br <- seq(0, 1, by = .05); h <- function(g, w) sapply(seq_len(20), function(k) sum(w[d$.t == g & pmin(19, floor(d$.ps * 20)) == k - 1]))`,
          `b <- data.frame(x = rep((br[-1] + br[-21]) / 2, 2), n = c(h(1, rep(1, nrow(d))), -h(0, rep(1, nrow(d)))), nw = c(h(1, d$.w), -h(0, d$.w)), g = rep(c("exposés", "non exposés"), each = 20))`,
          `p <- ggplot(b, aes(x)) + geom_col(aes(y = n, fill = g), width = .05, alpha = .4) + geom_step(aes(y = nw, colour = g), direction = "mid") + scale_fill_manual(values = pal[1:2]) + scale_colour_manual(values = pal[1:2]) + labs(x = "Score de propension", y = "Effectif (exposés en haut, non exposés en bas)", fill = NULL, colour = NULL) + theme_revue`,
          save
        );
        break;
      case "love":
        L.push(
          analysisCode({ ...spec, kind: "table", type: "ps", outcome: "" }, "R"),
          `b <- data.frame(f = rownames(bal), avant = bal[, "DMS_avant"], apres = bal[, "DMS_apres"]); b$f <- factor(b$f, levels = rev(b$f))`,
          `p <- ggplot(b) + geom_vline(xintercept = .1, linetype = "dashed") + geom_point(aes(avant, f, colour = "avant"), shape = 1, size = 2) + geom_point(aes(apres, f, colour = "après"), size = 2) +`,
          `  scale_colour_manual(values = c(avant = pal[2], "après" = pal[1])) + labs(x = "Différence moyenne standardisée (valeur absolue)", y = NULL, colour = NULL) + theme_revue`,
          save
        );
        break;
      case "roc": {
        const ev2 = o.event || mainLevel(data, g, rows);
        L.push(
          `df$.y <- ifelse(is.na(chr(df[[${rs(g)}]])), NA, as.integer(chr(df[[${rs(g)}]]) == ${rs(ev2)}))   # malade : ${ev2}`,
          `d <- do.call(rbind, lapply(${`c(${vs.map(rs).join(", ")})`}, function(v) { r <- roc_app(num(df[[v]]), df$.y, ${rs(o.dir || "auto")}); data.frame(fpr = r$fpr, tpr = r$tpr, m = sprintf("%s (AUC %s [%s ; %s])", v, fmt_n(r$auc, 2), fmt_n(r$ic[1], 2), fmt_n(r$ic[2], 2))) }))`,
          `p <- ggplot(d, aes(fpr, tpr, colour = m)) + geom_abline(linetype = "dotted", colour = "grey60") + geom_step(direction = "hv", linewidth = .6) + coord_equal(xlim = c(0, 1), ylim = c(0, 1)) +`,
          `  scale_colour_manual(values = pal) + labs(x = "1 - spécificité", y = "Sensibilité", colour = NULL) + theme_revue + theme(legend.position = c(.98, .02), legend.justification = c(1, 0))`,
          save
        );
        break;
      }
      case "km": {
        const kr = kmCodeInfo(spec);
        L.push(
          ...survPrep(spec, data, rows, "R"),
          g ? `df$.g <- chr(df[[${rs(g)}]]); df <- df[!is.na(df$.g), ]` : `df$.g <- "Ensemble"`,
          `f <- survfit(Surv(.t, .ev) ~ .g, data = df); st <- if (is.null(f$strata)) rep("Ensemble", length(f$time)) else rep(sub("^\\\\.g=", "", names(f$strata)), f$strata)`,
          `k <- ${kr.k}; tr <- function(s) ${kr.cum ? "k * (1 - s)" : "k * s"}`,
          `d <- rbind(data.frame(time = 0, s = 1, lo = 1, hi = 1, cens = 0, g = unique(st)), data.frame(time = f$time, s = f$surv, lo = f$lower, hi = f$upper, cens = f$n.censor, g = st))`,
          `marches <- function(z) { z <- z[order(z$time), ]; n <- nrow(z); data.frame(time = c(z$time[1], rep(z$time[-1], each = 2)), lo = rep(z$lo, each = 2)[1:(2 * n - 1)], hi = rep(z$hi, each = 2)[1:(2 * n - 1)], g = z$g[1]) }`,
          `pas <- ${kr.step}; graduations <- seq(0, max(df$.t), by = pas); risque <- summary(f, times = graduations, extend = TRUE); nr <- data.frame(t = risque$time, n = risque$n.risk, g = if (is.null(risque$strata)) "Ensemble" else sub("^\\\\.g=", "", as.character(risque$strata)))`,
          `ng <- length(unique(nr$g)); nr$y <- -0.30 * k - (match(nr$g, unique(nr$g)) - 1) * 0.07 * k`,
          `p <- ggplot(d, aes(time, tr(s), colour = g)) + ${kr.ci ? `geom_ribbon(data = do.call(rbind, lapply(split(d, d$g), marches)), aes(x = time, ymin = tr(lo), ymax = tr(hi), fill = g), inherit.aes = FALSE, alpha = .15, colour = NA) + scale_fill_manual(values = pal, guide = "none") + ` : ""}geom_step(linewidth = .6)${kr.cens ? ` + geom_point(data = subset(d, cens > 0), shape = 3, size = 1.5)` : ""} +`,
          `  scale_colour_manual(values = pal) + scale_x_continuous(breaks = graduations) + coord_cartesian(ylim = c(0, 1.02 * k), clip = "off") + labs(x = ${rs(kr.xlab)}, y = ${rs(kr.ylab)}, colour = NULL) + theme_revue${kr.risk ? ` +` : ""}`,
          ...(kr.risk
            ? [
                `  annotate("text", x = nr$t, y = nr$y, label = nr$n, size = 2.6) + annotate("text", x = -0.04 * max(graduations), y = unique(nr$y), label = unique(nr$g), hjust = 1, size = 2.6) +`,
                `  theme(plot.margin = margin(5, 5, 22 + 14 * ng, 60), legend.position = c(.02, ${kr.cum ? ".98" : ".02"}), legend.justification = c(0, ${kr.cum ? "1" : "0"}))`
              ]
            : []),
          ...(kr.p
            ? [
                `lr <- survdiff(Surv(.t, .ev) ~ .g, data = df); p <- p + annotate("text", x = max(df$.t), y = ${kr.cum ? "k" : "0.03 * k"}, hjust = 1, size = 3, label = paste("Log-rank :", p_eq(pchisq(lr$chisq, sum(lr$exp > 0) - 1, lower.tail = FALSE))))`
              ]
            : []),
          save.replace(/height = \d+/g, `height = ${kr.hmm}`)
        );
        break;
      }
      case "traj": {
        const sp = {
          ...spec,
          type: "long",
          vars: (o.format || "wide") === "wide" ? vs : y ? [y] : [],
          time: (o.format || "wide") === "long" ? x : "",
          opts: { format: o.format || "wide" }
        };
        const Ld = longData(sp, (o.format || "wide") === "wide" ? null : y);
        const bin = Ld.bin;
        const idE = data.vars.some(v => v.id === P.cle) ? `chr(.data[[${rs(P.cle)}]])` : `as.character(row_number())`;
        const gE = g ? `chr(.data[[${rs(g)}]])` : `"Tous"`;
        const yE = v => (bin ? `as.integer(chr(${v}) == ${rs(Ld.ev)})` : `num(${v})`);
        L.push(
          `library(tidyr)`,
          (o.format || "wide") === "wide"
            ? `tps <- c(${vs.map(rs).join(", ")}); L <- df %>% mutate(.id = ${idE}, g = ${gE}) %>% mutate(across(all_of(tps), ~ ${yE(".x")})) %>% select(.id, g, all_of(tps)) %>% pivot_longer(all_of(tps), names_to = "temps", values_to = "y")`
            : `tps <- c(${Ld.times.map(rs).join(", ")}); L <- df %>% transmute(.id = ${idE}, temps = chr(.data[[${rs(x)}]]), y = ${yE(`.data[[${rs(y)}]]`)}, g = ${gE})`,
          `L <- L %>% filter(!is.na(.id), !is.na(y), temps %in% tps) %>% mutate(temps = factor(temps, levels = tps), x = as.integer(temps)) %>% group_by(.id, g, temps, x) %>% summarise(y = mean(y), .groups = "drop")`,
          `S <- L %>% group_by(g, temps, x) %>% summarise(n = n(), m = ${bin ? "100 * mean(y)" : o.tstat === "medianiqr" ? "median(y)" : "mean(y)"}, lo = ${bin ? "100 * wilson(sum(y), n())[1]" : o.tstat === "medianiqr" ? "quantile(y, .25)" : o.tstat === "meansd" ? "mean(y) - sd(y)" : "mean(y) - qt(.975, n() - 1) * sd(y) / sqrt(n())"}, hi = ${bin ? "100 * wilson(sum(y), n())[2]" : o.tstat === "medianiqr" ? "quantile(y, .75)" : o.tstat === "meansd" ? "mean(y) + sd(y)" : "mean(y) + qt(.975, n() - 1) * sd(y) / sqrt(n())"}, .groups = "drop")`,
          `p <- ggplot(S, aes(x, m, colour = g)) + ${o.spaghetti !== false && !bin ? `geom_line(data = L %>% group_by(g) %>% filter(.id %in% head(unique(.id), 150)) %>% ungroup(), aes(x, y, group = .id), alpha = .2, linewidth = .3) + ` : ""}geom_line(linewidth = .8) + geom_point(size = 2) + geom_errorbar(aes(ymin = lo, ymax = hi), width = .08) +`,
          `  scale_x_continuous(breaks = seq_along(tps), labels = tps) + scale_colour_manual(values = pal) + labs(x = "Temps", y = ${rs(bin ? "% " + Ld.ev : Ld.label)}, colour = NULL) + theme_revue`,
          save
        );
        break;
      }
      default:
        L.push("# Figure manuelle : pas de code.");
    }
    return L.join("\n");
  }
  const L = [
    "import matplotlib",
    "matplotlib.use('Agg')",
    "import matplotlib.pyplot as plt",
    `plt.rcParams.update({"font.family": "sans-serif", "font.size": 8, "axes.spines.top": False, "axes.spines.right": False})`,
    `pal = [${pal().map(ps).join(", ")}]`,
    `W, H = ${(mm / 25.4).toFixed(2)}, ${((mm * 0.72) / 25.4).toFixed(2)}   # pouces`
  ];
  const save = `fig.tight_layout(); fig.savefig(${ps(out + ".png")}, dpi=300); fig.savefig(${ps(out + ".svg")})`;
  switch (ft) {
    case "hist":
      L.push(
        `x = num(df[${ps(x)}]).dropna().values; q1, q3 = np.quantile(x, [.25, .75]); bw = 2 * (q3 - q1) / len(x) ** (1/3); nb = max(5, int(np.ceil((x.max() - x.min()) / bw))) if bw > 0 else 10`,
        g
          ? `fig, ax = plt.subplots(figsize=(W, H)); bins = np.linspace(x.min(), x.max(), nb + 1)\nfor i, (k, z) in enumerate(df.assign(_g=chr_(df[${ps(g)}])).dropna(subset=["_g"]).groupby("_g")): ax.hist(num(z[${ps(x)}]).dropna(), bins=bins, color=pal[i % len(pal)], alpha=.6, edgecolor="white", label=k)\nax.legend(frameon=False, fontsize=6)`
          : `fig, ax = plt.subplots(figsize=(W, H)); ax.hist(x, bins=nb, color=pal[0], edgecolor="white")`,
        `m, s, md = x.mean(), x.std(ddof=1), np.median(x); ax.axvline(m, color="k"); [ax.axvline(v, color="k", ls=":") for v in (m - s, m + s)]; ax.axvline(md, color="k", ls="--")`,
        `ax.set_xlabel(${ps(x)}); ax.set_ylabel("Effectif")`,
        save
      );
      break;
    case "dist":
      L.push(
        `groups = ${g ? `sorted(chr_(df[${ps(g)}]).dropna().unique())` : `["Tous"]`}`,
        `vals = [num(df[(chr_(df[${ps(g || x)}]) == k).values][${ps(x)}]).dropna().values for k in groups] if ${g ? "True" : "False"} else [num(df[${ps(x)}]).dropna().values]`,
        `fig, ax = plt.subplots(figsize=(W, H)); rng = np.random.default_rng(17)`,
        o.plot === "box"
          ? `ax.boxplot(vals, flierprops={"markeredgecolor": "#d1495b"}); ax.set_xticks(range(1, len(groups) + 1), groups)   # (tick_labels selon la version de matplotlib)`
          : o.plot === "violin"
            ? `ax.violinplot(vals, showmedians=True); ax.set_xticks(range(1, len(groups) + 1), groups)`
            : `for i, v in enumerate(vals):\n    ${o.points !== false ? "ax.scatter(i + 1 + (rng.random(len(v)) - .5) * .4, v, s=4, alpha=.45, color=pal[i % len(pal)])\n    " : ""}${{ meansd: "c, lo, hi = v.mean(), v.mean() - v.std(ddof=1), v.mean() + v.std(ddof=1)", meansem: "c = v.mean(); e = v.std(ddof=1) / np.sqrt(len(v)); lo, hi = c - e, c + e", meanci: "c = v.mean(); e = stats.t.ppf(.975, len(v) - 1) * v.std(ddof=1) / np.sqrt(len(v)); lo, hi = c - e, c + e", medianiqr: "c = np.median(v); lo, hi = np.quantile(v, [.25, .75])" }[o.stat || "meansd"]}\n    ax.errorbar(i + 1, c, yerr=[[c - lo], [hi - c]], fmt="D", color="k", capsize=4)\nax.set_xticks(range(1, len(groups) + 1), groups)`,
        `ax.set_ylabel(${ps(x)})`,
        save
      );
      break;
    case "bar":
      L.push(
        `x = df[df[${ps(x)}].notna()]`,
        g
          ? `t = pd.crosstab(x[${ps(x)}], x[${ps(g)}]${o.mode === "count" ? "" : ', normalize="columns"'})${o.mode === "count" ? "" : " * 100"}`
          : `t = x[${ps(x)}].value_counts(${o.mode === "count" ? "" : "normalize=True"})${o.mode === "count" ? "" : " * 100"}`,
        `fig, ax = plt.subplots(figsize=(W, H)); t.plot.bar(ax=ax, ${g ? `stacked=${o.barmode === "stack" ? "True" : "False"}, color=pal` : "color=pal[0]"}, edgecolor="white"); ax.set_ylabel(${o.mode === "count" ? '"Effectif"' : '"%"'}); ax.set_xlabel("")`,
        save
      );
      break;
    case "pie":
      L.push(
        `c = df[${ps(x)}].dropna().astype(str).value_counts()`,
        `fig, ax = plt.subplots(figsize=(W, W)); ax.pie(c.values, labels=c.index, colors=pal, autopct="%1.0f %%", startangle=90, counterclock=False, wedgeprops={"width": ${o.donut ? 0.5 : 1}, "edgecolor": "white"})`,
        save
      );
      break;
    case "radar":
      L.push(
        `vars = [${vs.map(ps).join(", ")}]; G = ${g ? `{k: z for k, z in df.groupby(df[${ps(g)}].astype(str))}` : `{"Tous": df}`}`,
        `ang = np.linspace(0, 2 * np.pi, len(vars), endpoint=False).tolist(); ang += ang[:1]`,
        `fig, ax = plt.subplots(figsize=(W, W), subplot_kw={"polar": True})`,
        `for i, (k, z) in enumerate(G.items()):`,
        radCont
          ? `    r = [100 * (num(z[v]).mean() - num(df[v]).min()) / (num(df[v]).max() - num(df[v]).min()) for v in vars]; r += r[:1]   # moyenne rapportée à l'étendue min–max`
          : `    mains = ${vP(mains)}; r = [100 * (chr_(z[v]) == l).sum() / max(1, chr_(z[v]).notna().sum()) for v, l in zip(vars, mains)]; r += r[:1]`,
        `    ax.plot(ang, r, color=pal[i % len(pal)], lw=2, label=k); ax.fill(ang, r, color=pal[i % len(pal)], alpha=.12)`,
        `ax.set_xticks(ang[:-1], vars); ax.set_ylim(0, 100); ax.legend(loc="lower left", bbox_to_anchor=(-.1, -.15), frameon=False)`,
        save
      );
      break;
    case "alluvial":
      if (o.amode === "sankey") {
        L.push(...sankeyCode(spec, "py", out, ""));
        break;
      }
      L.push(
        `import plotly.express as px   # diagramme alluvial (catégories parallèles)`,
        `d = df[[${vs.map(ps).join(", ")}]].fillna("(non renseigné)").astype(str)`,
        `codes = d[${ps(o.colorBy && vs.includes(o.colorBy) ? o.colorBy : vs[0])}].astype("category").cat.codes`,
        `fig = px.parallel_categories(d, color=codes, color_continuous_scale=pal[:max(2, codes.max() + 1)])`,
        `fig.write_html(${ps(out + ".html")})   # export image : fig.write_image(...) (nécessite kaleido)`
      );
      break;
    case "heatmap":
      L.push(
        o.hmode === "sir"
          ? `mols = [${vs.map(ps).join(", ")}]; fams = sorted(df[${ps(x)}].dropna().astype(str).unique())\nz = np.array([[ (lambda t: 100 * (t == "R").mean() if len(t) >= 5 else np.nan)(df.loc[(df[${ps(x)}].astype(str) == f) & df[m].astype(str).isin(["S", "I", "R"]), m].astype(str)) for m in mols] for f in fams])\nfig, ax = plt.subplots(figsize=(W, H)); im = ax.imshow(z, cmap="Blues", vmin=0, vmax=100); ax.set_xticks(range(len(mols)), mols, rotation=45, ha="right"); ax.set_yticks(range(len(fams)), fams)\n[ax.text(j, i, "—" if np.isnan(z[i, j]) else f"{z[i, j]:.0f} %", ha="center", va="center", fontsize=6) for i in range(len(fams)) for j in range(len(mols))]; fig.colorbar(im, label="% R")`
          : `t = pd.crosstab(df[${ps(x)}], df[${ps(g)}], normalize="index") * 100\nfig, ax = plt.subplots(figsize=(W, H)); im = ax.imshow(t.values, cmap="Blues", vmin=0, vmax=100); ax.set_xticks(range(t.shape[1]), t.columns, rotation=45, ha="right"); ax.set_yticks(range(t.shape[0]), t.index)\n[ax.text(j, i, f"{t.values[i, j]:.0f} %", ha="center", va="center", fontsize=6) for i in range(t.shape[0]) for j in range(t.shape[1])]`,
        save
      );
      break;
    case "scatter":
      L.push(
        `a, b = num(df[${ps(x)}]), num(df[${ps(y)}]); ok = a.notna() & b.notna()`,
        `fig, ax = plt.subplots(figsize=(W, H)); ax.scatter(a[ok], b[ok], s=8, alpha=.7, color=pal[0]); k, c = np.polyfit(a[ok], b[ok], 1); xs = np.array([a[ok].min(), a[ok].max()]); ax.plot(xs, c + k * xs, color="k", lw=1)`,
        `print(stats.spearmanr(a[ok], b[ok])); ax.set_xlabel(${ps(x)}); ax.set_ylabel(${ps(y)})`,
        save
      );
      break;
    case "ba":
      L.push(
        `a, b = num(df[${ps(x)}]), num(df[${ps(y)}]); ok = a.notna() & b.notna(); m, d = (a[ok] + b[ok]) / 2, a[ok] - b[ok]`,
        `fig, ax = plt.subplots(figsize=(W, H)); ax.scatter(m, d, s=8, color=pal[0]); ax.axhline(d.mean(), color="k"); [ax.axhline(d.mean() + z * d.std(ddof=1), color="k", ls="--") for z in (-1.96, 1.96)]`,
        `ax.set_xlabel("Moyenne des deux mesures"); ax.set_ylabel("Différence")`,
        save
      );
      break;
    case "forest":
      L.push(
        `import statsmodels.formula.api as smf`,
        `df["y"] = np.where(chr_(df[${ps(g)}]).isna(), np.nan, (chr_(df[${ps(g)}]) == ${ps(ev)}).astype(float)); rows = []   # évènement : ${ev}`,
        `cont = ${vP(vs.filter(v => vNature(data, v) === "continue"))}; refs = {${vs
          .filter(v => vNature(data, v) !== "continue")
          .map(v => {
            const vi = varInfo(data, v);
            const lv = levels(
              vi.table,
              vi.col,
              rows.map(r => ({ [vi.col]: r[v] }))
            );
            return `${ps(v)}: ${ps(lv.includes("Non") ? "Non" : lv[0])}`;
          })
          .join(", ")}}`,
        `for v in [${vs.map(ps).join(", ")}]:`,
        `    v2 = "x_" + str(abs(hash(v))); d2 = df.assign(**{v2: num(df[v]) if v in cont else chr_(df[v])}).dropna(subset=["y", v2]); f = f"y ~ {v2}" if v in cont else f"y ~ C({v2}, Treatment(reference={refs[v]!r}))"`,
        `    m = smf.logit(f, data=d2).fit(disp=0); ci = np.exp(m.conf_int()); rows += [(k, np.exp(m.params[k]), ci.loc[k, 0], ci.loc[k, 1]) for k in m.params.index[1:]]`,
        `r = pd.DataFrame(rows, columns=["terme", "or", "lo", "hi"]); fig, ax = plt.subplots(figsize=(W, H)); yy = np.arange(len(r))[::-1]`,
        `ax.errorbar(r["or"], yy, xerr=[r["or"] - r.lo, r.hi - r["or"]], fmt="s", color="k"); ax.axvline(1, ls="--", color="k"); ax.set_xscale("log"); ax.set_yticks(yy, r.terme); ax.set_xlabel("Rapport de cotes brut (IC 95 %)")`,
        save
      );
      break;
    case "upset":
      L.push(
        `vars = [${vs.map(ps).join(", ")}]; combo = df[vars].apply(lambda r: " + ".join(v for v in vars if str(r[v]) == "Oui"), axis=1)`,
        `c = combo[combo != ""].value_counts().head(12)`,
        `fig, ax = plt.subplots(figsize=(W, H)); c[::-1].plot.barh(ax=ax, color=pal[0]); ax.set_xlabel("Effectif")   # pour un vrai UpSet : package upsetplot`,
        save
      );
      break;
    case "missmap":
      L.push(
        `fig, ax = plt.subplots(figsize=(W, H * 1.6)); ax.imshow(df.isna().T.values, aspect="auto", cmap=matplotlib.colors.ListedColormap(["#257de0", "#f1f1f1"]), interpolation="nearest")`,
        `ax.set_yticks(range(df.shape[1]), df.columns, fontsize=4); ax.set_xlabel("Lignes")`,
        save
      );
      break;
    case "timeline":
      L.push(
        `N = len(pd.read_excel(fichier, sheet_name=${ps(P.cible)})); jours = range(${o.dmin ?? -2}, ${(o.dmax ?? 14) + 1})`,
        `fig, ax = plt.subplots(figsize=(W, H))`,
        `for i, (k, z) in enumerate(df.groupby(${ps(g)})):`,
        `    s, du = num(z[${ps(x)}]), num(z[${ps(y)}])`,
        `    ax.plot(list(jours), [100 * z[(s <= 24 * (j + 1)) & (s + 24 * du >= 24 * j)][${ps(P.cle)}].nunique() / N for j in jours], label=k, color=pal[i % len(pal)])`,
        `ax.axvline(0, ls="--", color="k"); ax.set_xlabel("Jour relatif à T0"); ax.set_ylabel("% des évènements"); ax.legend(frameon=False, fontsize=6)`,
        save
      );
      break;
    case "flow":
      L.push(
        `print("Base d'analyse :", len(df), "enregistrements")`,
        ...(spec.filters || []).map(
          f =>
            `n0 = len(df); ${filterCode([f], "py").replace(/   # sous-population$/, "")}; print("Exclus (critère « ${filterText(data, [f]).replace(/"/g, "'")} » non rempli) :", n0 - len(df), "→", len(df), "retenus")`
        ),
        ...(vs.length
          ? [
              `n0 = len(df); df = df.dropna(subset=[${vs.map(ps).join(", ")}]); print("Données manquantes :", n0 - len(df), "→ analysés :", len(df))`
            ]
          : []),
        ...(g ? [`print(chr_(df[${ps(g)}]).value_counts(dropna=False))`] : []),
        `# Le diagramme lui-même s'exporte depuis l'application (PNG 300 dpi ou SVG).`
      );
      break;
    case "psdist":
      L.push(
        analysisCode({ ...spec, kind: "table", type: "ps", outcome: "" }, "py"),
        `fig, ax = plt.subplots(figsize=(W, H)); ps_ = d["_ps"].values; bi = np.minimum(19, np.floor(ps_ * 20)).astype(int); xs = (np.arange(20) + .5) / 20`,
        `h = lambda g, ww: np.array([ww[(t == g) & (bi == k)].sum() for k in range(20)]); one = np.ones(len(d))`,
        `ax.bar(xs, h(1, one), width=.05, color=pal[0], alpha=.4, label="exposés"); ax.bar(xs, -h(0, one), width=.05, color=pal[1], alpha=.4, label="non exposés"); ax.step(xs, h(1, w), where="mid", color=pal[0]); ax.step(xs, -h(0, w), where="mid", color=pal[1])`,
        `ax.set_xlabel("Score de propension"); ax.set_ylabel("Effectif (exposés en haut, non exposés en bas)"); ax.legend(frameon=False, fontsize=7)`,
        save
      );
      break;
    case "love":
      L.push(
        analysisCode({ ...spec, kind: "table", type: "ps", outcome: "" }, "py"),
        `fig, ax = plt.subplots(figsize=(W, H)); yy = np.arange(len(bal))[::-1]`,
        `ax.axvline(.1, ls="--", color="k", lw=.8); ax.plot(bal.DMS_avant, yy, "o", mfc="none", color=pal[1], label="avant"); ax.plot(bal.DMS_apres, yy, "o", color=pal[0], label="après")`,
        `ax.set_yticks(yy, bal.facteur); ax.set_xlabel("Différence moyenne standardisée (valeur absolue)"); ax.legend(frameon=False, fontsize=7)`,
        save
      );
      break;
    case "roc": {
      const ev2 = o.event || mainLevel(data, g, rows);
      L.push(
        `df["_y"] = np.where(chr_(df[${ps(g)}]).isna(), np.nan, (chr_(df[${ps(g)}]) == ${ps(ev2)}).astype(float))   # malade : ${ev2}`,
        `fig, ax = plt.subplots(figsize=(W, W * .92)); ax.plot([0, 1], [0, 1], ":", color="grey")`,
        `for i, v in enumerate(${vP(vs)}):`,
        `    r = roc_app(num(df[v]).values, df["_y"].values, ${ps(o.dir || "auto")}); ax.step(r["fpr"], r["tpr"], where="post", color=pal[i % len(pal)], lw=1.2, label=f"{v} (AUC {fmt_n(r['auc'], 2)} [{fmt_n(r['ic'][0], 2)} ; {fmt_n(r['ic'][1], 2)}])")`,
        `ax.set_xlim(0, 1); ax.set_ylim(0, 1); ax.set_aspect("equal"); ax.set_xlabel("1 − spécificité"); ax.set_ylabel("Sensibilité"); ax.legend(frameon=False, fontsize=7, loc="lower right")`,
        save
      );
      break;
    }
    case "km": {
      const kr = kmCodeInfo(spec);
      L.push(
        ...survPrep(spec, data, rows, "py"),
        g ? `df["_g"] = chr_(df[${ps(g)}]); df = df[df["_g"].notna()]` : `df["_g"] = "Ensemble"`,
        `k = ${kr.k}; tr = lambda s: ${kr.cum ? "k * (1 - np.asarray(s))" : "k * np.asarray(s)"}; pas = ${kr.step}; grad = np.arange(0, df["_t"].max() + 1e-9, pas)`,
        `fig, ax = plt.subplots(figsize=(W, ${(kr.hmm / 25.4).toFixed(2)}))`,
        `groupes = ${g ? vP(kr.levels) : `["Ensemble"]`}`,
        `for i, gr in enumerate(groupes):`,
        `    z = df[df["_g"] == gr]; f = km_fit(z["_t"], z["_ev"]); x = [0.0] + list(f["time"]); c = pal[i % len(pal)]`,
        `    ax.step(x, tr([1.0] + f["surv"]), where="post", color=c, lw=1.2, label=gr)`,
        ...(kr.ci ? [`    ax.fill_between(x, tr([1.0] + f["lower"]), tr([1.0] + f["upper"]), step="post", color=c, alpha=.15, lw=0)`] : []),
        ...(kr.cens
          ? [
              `    ct = [u for u, nc in zip(f["time"], f["ncens"]) if nc]; ax.plot(ct, tr([s for s, nc in zip(f["surv"], f["ncens"]) if nc]), "|", color=c, ms=6)`
            ]
          : []),
        ...(kr.risk
          ? [
              `    nr = [(z["_t"] >= u).sum() for u in grad]`,
              `    for u, n in zip(grad, nr): ax.text(u, -0.30 - 0.08 * i, str(n), transform=ax.get_xaxis_transform(), ha="center", fontsize=7)`,
              `    ax.text(-0.06, -0.30 - 0.08 * i, gr, transform=ax.transAxes, ha="right", fontsize=7, color=c)`
            ]
          : []),
        ...(kr.risk ? [`ax.text(-0.06, -0.22, "Effectifs à risque", transform=ax.transAxes, ha="right", fontsize=7, weight="bold")`] : []),
        ...(kr.p
          ? [
              `chi2, p = survdiff(df["_t"].values, df["_ev"].values, df["_g"].values); ax.text(.98, ${kr.cum ? ".98" : ".03"}, f"Log-rank : {p_eq(p)}", transform=ax.transAxes, ha="right", va=${kr.cum ? '"top"' : '"bottom"'}, fontsize=8)`
            ]
          : []),
        `ax.set_ylim(0, 1.02 * k); ax.set_xlim(0, df["_t"].max() * 1.02); ax.set_xticks(grad); ax.set_xlabel(${ps(kr.xlab)}); ax.set_ylabel(${ps(kr.ylab)}); ax.legend(frameon=False, fontsize=7, loc=${kr.cum ? '"upper left"' : '"lower left"'})`,
        save
      );
      break;
    }
    case "traj": {
      const fw = (o.format || "wide") === "wide";
      const sp = { ...spec, type: "long", vars: fw ? vs : y ? [y] : [], time: fw ? "" : x, opts: { format: o.format || "wide" } };
      const Ld = longData(sp, fw ? null : y);
      const bin = Ld.bin;
      const idE = data.vars.some(v => v.id === P.cle) ? `chr_(df[${ps(P.cle)}]).values` : `np.arange(len(df)).astype(str)`;
      const gE = g ? `chr_(df[${ps(g)}]).fillna("?").values` : `"Tous"`;
      const yE = v => (bin ? `np.where(chr_(${v}).isna(), np.nan, (chr_(${v}) == ${ps(Ld.ev)}).astype(float))` : `num(${v}).values`);
      L.push(
        fw
          ? `temps = ${vP(vs)}; L = pd.concat([pd.DataFrame({"_id": ${idE}, "g": ${gE}, "temps": t, "y": ${yE("df[t]")}}) for t in temps], ignore_index=True)`
          : `temps = ${vP(Ld.times)}; L = pd.DataFrame({"_id": ${idE}, "g": ${gE}, "temps": chr_(df[${ps(x)}]).values, "y": ${yE(`df[${ps(y)}]`)}})`,
        `L = L[L.temps.isin(temps)].dropna(subset=["_id", "y"]).groupby(["g", "_id", "temps"], sort=False).y.mean().reset_index(); L["x"] = L.temps.map({t: i for i, t in enumerate(temps)})`,
        `fig, ax = plt.subplots(figsize=(W, H))`,
        `for i, (k, z) in enumerate(L.groupby("g")):`,
        o.spaghetti !== false && !bin
          ? `    for _, s in z[z._id.isin(z._id.unique()[:150])].groupby("_id"): ax.plot(s.sort_values("x").x, s.sort_values("x").y, color=pal[i % len(pal)], alpha=.2, lw=.4)`
          : "",
        `    st = z.groupby("x").y.agg(["mean", "std", "count", "median", lambda s: s.quantile(.25), lambda s: s.quantile(.75)]); st.columns = ["m", "s", "n", "med", "q1", "q3"]`,
        bin
          ? `    c = 100 * st.m; ci = np.array([wilson(round(a * b), b) for a, b in zip(st.m, st.n)]) * 100; lo, hi = c - ci[:, 0], ci[:, 1] - c`
          : o.tstat === "medianiqr"
            ? `    c = st.med; lo, hi = c - st.q1, st.q3 - c`
            : o.tstat === "meansd"
              ? `    c = st.m; lo = hi = st.s`
              : `    c = st.m; e = stats.t.ppf(.975, st.n - 1) * st.s / np.sqrt(st.n); lo = hi = e`,
        `    ax.errorbar(st.index, c, yerr=[lo, hi], fmt="o-", color=pal[i % len(pal)], capsize=3, label=k)`,
        `ax.set_xticks(range(len(temps)), temps); ax.set_xlabel("Temps"); ax.set_ylabel(${ps(bin ? "% " + Ld.ev : Ld.label)}); ax.legend(frameon=False, fontsize=6)`,
        save
      );
      break;
    }
    default:
      L.push("# Figure manuelle : pas de code.");
  }
  return L.filter(x => x !== "").join("\n");
}
/** Temps (durée ou dates, unité), statut (évènement = modalité de l'application), horizon : mêmes règles que survData(). */
function survPrep(spec, data, rows, lang) {
  const o = spec.opts || {};
  const ev = o.event || (o.status ? mainLevel(data, o.status, rows) : "");
  const f = UNIT_DAYS[o.unit || "jours"] || 1;
  const H = num(o.horizon);
  const dates = (o.tmode || "duree") === "dates";
  if (lang === "R")
    return [
      dates
        ? `df$.t <- (jours(df[[${rs(o.t1)}]]) - jours(df[[${rs(o.t0)}]])) / ${f}   # ${unitName(o.unit || "jours")}`
        : `df$.t <- num(df[[${rs(spec.time)}]])`,
      `df$.ev <- ifelse(is.na(chr(df[[${rs(o.status)}]])), NA, as.integer(chr(df[[${rs(o.status)}]]) == ${rs(ev)}))   # évènement : ${ev}`,
      `df$.t[!is.na(df$.t) & df$.t < 0] <- NA`,
      ...(isFinite(H) && H > 0 ? [`df$.ev[!is.na(df$.t) & df$.t > ${H}] <- 0; df$.t <- pmin(df$.t, ${H})   # horizon`] : []),
      `df <- df[!is.na(df$.t) & !is.na(df$.ev), ]`
    ];
  return [
    dates
      ? `df["_t"] = (jours(df[${ps(o.t1)}]) - jours(df[${ps(o.t0)}])) / ${f}   # ${unitName(o.unit || "jours")}`
      : `df["_t"] = num(df[${ps(spec.time)}]).values`,
    `df["_ev"] = np.where(chr_(df[${ps(o.status)}]).isna(), np.nan, (chr_(df[${ps(o.status)}]) == ${ps(ev)}).astype(float))   # évènement : ${ev}`,
    `df.loc[df["_t"] < 0, "_t"] = np.nan`,
    ...(isFinite(H) && H > 0 ? [`df.loc[df["_t"] > ${H}, "_ev"] = 0; df["_t"] = df["_t"].clip(upper=${H})   # horizon`] : []),
    `df = df[df["_t"].notna() & df["_ev"].notna()].copy(); df["_ev"] = df["_ev"].astype(int)`
  ];
}
/** Paramètres d'une figure de Kaplan-Meier, identiques au rendu de l'application (graduations, échelle, libellés). */
function kmCodeInfo(spec) {
  const o = spec.opts || {};
  const data = getData(spec.level || P.cible);
  const rows = applyFilters(data.rows, spec.filters);
  const SD = survData(spec, data, rows);
  const KG = spec.group ? groupsOf(data, rows, spec.group) : null;
  const tmax = Math.max(0, ...SD.time.filter((t, i) => isFinite(t) && (SD.status[i] === 0 || SD.status[i] === 1)));
  const cum = o.kmscale === "cuminc";
  const k = o.kmpct !== false ? 100 : 1;
  const mm = (SIZES[o.size || "1.5"] || SIZES["1.5"])[0];
  const nb = KG ? KG.lv.length : 1;
  return {
    step: niceStep(tmax / 5),
    cum,
    k,
    ci: !!o.kmci,
    cens: o.kmcens !== false,
    risk: o.kmrisk !== false,
    p: !!(KG && KG.lv.length >= 2 && o.kmp !== false),
    levels: KG ? KG.lv : [],
    xlab: (o.xlab || T("Temps depuis l'inclusion", "Time since inclusion")) + (SD.unitLab ? ` (${SD.unitLab})` : ""),
    ylab:
      (cum ? T("Incidence cumulée", "Cumulative incidence") : T("Probabilité de survie", "Survival probability")) +
      (k === 100 ? " (%)" : ""),
    hmm: Math.round(mm * 0.72 + (o.kmrisk !== false ? 6 * (nb + 1) : 0))
  };
}
/** Imputation multiple dans les scripts : implémentation autonome (mêmes modèles d'imputation que l'application, tirages différents).
 *  kind : logit | linear | poisson | negbin | cox ; x : { ok, yR, yP (issue), offR, offP, m }. Lignes R ou Python, gardées par la même règle de 10 par paramètre. */
function miBlock(data, rows, vars, kind, lang, x) {
  const R = lang === "R";
  const rs = s => JSON.stringify(String(s));
  const items = [];
  for (const v of vars) {
    if (vNature(data, v) === "continue") {
      items.push({ v, type: "cont", lab: [designCols(data, rows, v)[0].name] });
      continue;
    }
    const vi = varInfo(data, v);
    const lv = levels(
      vi.table,
      vi.col,
      rows.map(r => ({ [vi.col]: r[v] }))
    );
    if (lv.length < 2) continue;
    const ref = lv.includes("Non") ? "Non" : lv[0];
    const ord = [ref, ...lv.filter(l => l !== ref)];
    items.push({ v, type: ord.length === 2 ? "bin" : "cat", ord, lab: ord.slice(1).map(l => `${vLabel(data, v)} : ${l} vs ${ref}`) });
  }
  if (items.length < 2) return [];
  const m = Math.max(2, Math.min(100, Math.round(num(x.m) || 20)));
  const labs = items.flatMap(it => it.lab);
  const p = labs.length;
  const ratio = kind !== "linear";
  const cox = kind === "cox";
  const outT = cox ? ["bin", "cont"] : [kind === "logit" ? "bin" : "cont"];
  const types = [...outT, ...items.map(it => it.type)];
  const head = [
    `# Imputation multiple des facteurs manquants : équations chaînées (PMM bayésien pour les variables numériques, régression logistique ou multinomiale pour les qualitatives, l'issue${cox ? " (statut et risque cumulé de Nelson-Aalen)" : ""} incluse), ${m} jeux, 10 itérations ; règles de Rubin.`,
    `# Implémentation autonome : les tirages aléatoires diffèrent de ceux de l'application ; estimations proches, non identiques au chiffre près.`
  ];
  const lab = ratio ? (cox ? "HR" : kind === "logit" ? "OR" : "IRR") : "beta";
  if (R) {
    const cols = items.map((it, j) =>
      it.type === "cont"
        ? `v${j + 1} = num(dk[[${rs(it.v)}]])`
        : `v${j + 1} = match(chr(dk[[${rs(it.v)}]]), ${"c(" + it.ord.map(rs).join(", ") + ")"}) - 1`
    );
    const dsg = items.flatMap((it, j) =>
      it.type === "cont" ? [`d$v${j + 1}`] : it.ord.slice(1).map((_, q) => `as.numeric(d$v${j + 1} == ${q + 1})`)
    );
    const fit = cox
      ? `coxph(Surv(dk$.t, dk$.ev) ~ X, ties = "efron")`
      : kind === "logit"
        ? `glm(d$.o ~ X, family = binomial)`
        : kind === "linear"
          ? `lm(d$.o ~ X)`
          : kind === "poisson"
            ? `glm(d$.o ~ X, family = poisson${x.offR ? ", offset = offv" : ""})`
            : `MASS::glm.nb(d$.o ~ X${x.offR ? " + offset(offv)" : ""})`;
    const ix = cox ? "" : "[-1]";
    return [
      ...head,
      `ok <- ${x.ok}; dk <- df[ok, ]${x.offR ? `; offv <- ${x.offR}[ok]` : ""}`,
      `mi_X <- data.frame(${cox ? `.ev = dk$.ev, .H = { sf <- survfit(Surv(.t, .ev) ~ 1, data = dk); cumsum(sf$n.event / sf$n.risk)[match(dk$.t, sf$time)] }` : `.o = ${x.yR}`}, ${cols.join(", ")})`,
      `crit <- ${cox ? "sum(dk$.ev == 1)" : kind === "logit" ? "min(sum(dk$y == 1), sum(dk$y == 0))" : "nrow(dk)"} / ${cox || kind === "logit" ? p : p + 1}   # ${cox || kind === "logit" ? "évènements" : "observations"} par paramètre, toutes observations`,
      `if (crit < 10) cat("Imputation multiple non réalisée : moins de 10 par paramètre.\\n") else {`,
      `  imp <- mi_simple(mi_X, ${"c(" + types.map(rs).join(", ") + ")"}, m = ${m})`,
      `  fits <- lapply(imp, function(d) { X <- cbind(${dsg.join(", ")}); ${fit} })`,
      `  pool <- rubin(lapply(fits, function(f) unname(coef(f))${ix}), lapply(fits, function(f) unname(diag(vcov(f)))${ix}), ${cox ? "Inf" : `nrow(dk) - ${p} - 1`})`,
      ratio
        ? `  e <- exp(pool[, c("est", "lo", "hi")]); k <- adec(e$lo, e$hi, 2)`
        : `  e <- pool[, c("est", "lo", "hi")]; k <- adec(e$lo, e$hi, ${x.dec ?? 2})`,
      `  res <- data.frame(Facteur = ${"c(" + labs.map(rs).join(", ") + ")"}, ${lab} = mapply(fmt_n, e$est, k), IC95 = paste0("[", mapply(fmt_n, e$lo, k), " ; ", mapply(fmt_n, e$hi, k), "]"), p = fmt_p(pool$p), check.names = FALSE)`,
      `  cat("\\nModèle ajusté après imputation multiple (", sum(!complete.cases(mi_X)), " observation(s) incomplète(s) sur ", nrow(mi_X), ")\\n", sep = ""); print(res, right = FALSE, row.names = FALSE)`,
      `  cat("Fraction d'information manquante maximale :", fmt_n(100 * max(pool$fmi), 0), "%\\n") }`
    ];
  }
  const cols = items.map((it, j) =>
    it.type === "cont"
      ? `"v${j + 1}": num(df[${rs(it.v)}]).values[ok]`
      : `"v${j + 1}": chr_(df[${rs(it.v)}]).map(${"{" + it.ord.map((l, q) => `${rs(l)}: ${q}`).join(", ") + "}"}).astype(float).values[ok]`
  );
  const dsg = items.flatMap((it, j) =>
    it.type === "cont" ? [`d["v${j + 1}"]`] : it.ord.slice(1).map((_, q) => `(d["v${j + 1}"] == ${q + 1}).astype(float)`)
  );
  const fit = cox
    ? `sm.PHReg(tk, X, status=ek, ties="efron").fit()`
    : kind === "logit"
      ? `sm.GLM(d["_o"], sm.add_constant(X), family=sm.families.Binomial()).fit()`
      : kind === "linear"
        ? `sm.OLS(d["_o"], sm.add_constant(X)).fit()`
        : kind === "poisson"
          ? `sm.GLM(d["_o"], sm.add_constant(X), family=sm.families.Poisson()${x.offP ? ", offset=offv" : ""}).fit()`
          : `sm.GLM(d["_o"], sm.add_constant(X), family=sm.families.NegativeBinomial(alpha=sm.NegativeBinomial(d["_o"], sm.add_constant(X)${x.offP ? ", offset=offv" : ""}).fit(disp=0).params[-1])${x.offP ? ", offset=offv" : ""}).fit()`;
  const ix = cox ? "" : "[1:]";
  const outc = cox
    ? `"_ev": ek, "_H": (lambda u, ne, nr: np.cumsum(ne / nr)[np.searchsorted(u, tk)])(*(lambda u: (u, np.array([ek[tk == v].sum() for v in u]), np.array([(tk >= v).sum() for v in u])))(np.unique(tk)))`
    : `"_o": ${x.yP}[ok]`;
  return [
    `import statsmodels.api as sm`,
    ...head,
    `ok = ${x.ok}${x.offP ? `; offv = ${x.offP}[ok]` : ""}${cox ? `; tk = df["_t"].values[ok].astype(float); ek = df["_ev"].values[ok].astype(float)` : ""}`,
    `mi_X = {${outc}, ${cols.join(", ")}}`,
    `crit = ${cox ? "ek.sum()" : kind === "logit" ? `min(mi_X["_o"].sum(), (1 - mi_X["_o"]).sum())` : "ok.sum()"} / ${cox || kind === "logit" ? p : p + 1}   # ${cox || kind === "logit" ? "évènements" : "observations"} par paramètre, toutes observations`,
    `if crit < 10: print("Imputation multiple non réalisée : moins de 10 par paramètre.")`,
    `else:`,
    `    imp = mi_simple(mi_X, ${"[" + types.map(rs).join(", ") + "]"}, m=${m})`,
    `    fits = []`,
    `    for d in imp:`,
    `        X = np.column_stack([${dsg.join(", ")}]); fits.append(${fit})`,
    `    pool = rubin([np.asarray(f.params)${ix} for f in fits], [np.diag(np.asarray(f.cov_params()))${ix} for f in fits], ${cox ? "np.inf" : `ok.sum() - ${p} - 1`})`,
    ratio
      ? `    e = np.exp(pool[["est", "lo", "hi"]]); k = [adec(a, b, 2) for a, b in zip(e["lo"], e["hi"])]`
      : `    e = pool[["est", "lo", "hi"]]; k = [adec(a, b, ${x.dec ?? 2}) for a, b in zip(e["lo"], e["hi"])]`,
    `    res = pd.DataFrame({"Facteur": ${"[" + labs.map(rs).join(", ") + "]"}, ${rs(lab)}: [fmt_n(v, j) for v, j in zip(e["est"], k)], "IC95": [f"[{fmt_n(a, j)} ; {fmt_n(b, j)}]" for a, b, j in zip(e["lo"], e["hi"], k)], "p": [fmt_p(v) for v in pool["p"]]})`,
    `    nm = int(np.isnan(np.column_stack(list(mi_X.values()))).any(1).sum()); print(f"\\nModèle ajusté après imputation multiple ({nm} observation(s) incomplète(s) sur {ok.sum()})"); print(res.to_string(index=False))`,
    `    print("Fraction d'information manquante maximale :", fmt_n(100 * pool["fmi"].max(), 0), "%")`
  ];
}
/** Blocs d'aides nécessaires à un élément (tableau ou figure). */
function needsOf(it) {
  const k = it.kind === "figure" ? it.ftype : it.type;
  const o = it.opts || {};
  const n =
    {
      crisk: ["crisk", "reg"],
      surv: ["surv"],
      km: ["surv"],
      roc: ["roc"],
      reg: ["reg"],
      ps: ["ps", "reg"],
      love: ["ps", "reg"],
      power: ["power"]
    }[k] || [];
  if (k === "logit" && wModelOn(o)) n.push("reg");
  if (k === "reg" && o.family === "ordinal") n.push("ps");
  if (o.mi && ["logit", "reg", "surv"].includes(k)) n.push("mi", "reg");
  if (k === "logit") n.push("reg");
  if (ADV_TYPES.includes(k)) {
    n.push("reg", "adv");
    if (k === "cluster") n.push("adv_cl");
    if (k === "impute") n.push("mi", "adv_mi");
    if (k === "winratio") n.push("adv_wr");
    if (k === "subgroup" && o.kind === "surv") n.push("surv");
  }
  if (k === "antab" && it.an) n.push(...needsOf(it.an));
  if (k === "mixed") {
    n.push("mx", "reg");
    if ((o.model || "lmm_rs") === "gee") n.push("gee");
    if (o.model === "glmm") n.push("glmm");
  }
  if ((k === "compare" || k === "desc") && ((k === "compare" && (o.posthoc || "sig") !== "none") || (o.padj && o.padj !== "none")))
    n.push("mc");
  return n;
}
function scriptFor(items, lang) {
  const head =
    lang === "R"
      ? `# =====================================================================\n# ${projTitleLine()} — script R généré le ${nowISO()}\n# Reproduit les analyses de l'application (mêmes règles, mêmes filtres).\n# Packages : readxl, dplyr, tidyr, nlme, ggplot2 (+ survival, MASS, nnet selon les analyses ; lme4 facultatif ; ggalluvial, fmsb, UpSetR, Hmisc selon les figures).\n# =====================================================================`
      : `# =====================================================================\n# ${projTitleLine()} — script Python généré le ${nowISO()}\n# Reproduit les analyses de l'application (mêmes règles, mêmes filtres).\n# Paquets : pandas, numpy, scipy, statsmodels, matplotlib, openpyxl (+ plotly pour l'alluvial).\n# =====================================================================`;
  const blocks = items.map((it, i) => {
    const lvl = it.level || P.cible;
    return [
      `\n# ---------------------------------------------------------------------\n# ${i + 1}. ${it.title}\n# ---------------------------------------------------------------------`,
      it.type === "power" ? "" : loadCode(lvl, lang),
      it.type === "power" || it.ftype === "flow" ? "" : filterCode(it.filters, lang),
      it.kind === "figure" ? figureCode(it, lang) : locoWrap(it, lang, analysisCode(it, lang))
    ]
      .filter(Boolean)
      .join("\n");
  });
  const needs = new Set(items.flatMap(it => needsOf(it)));
  return [head, helpers(lang, needs), ...blocks].join("\n");
}
async function showCode(spec, lang) {
  const code = scriptFor([spec], lang);
  const ext = lang === "R" ? "R" : "py";
  const r = await modal(
    lang === "R" ? T("Code R", "R code") : T("Code Python", "Python code"),
    `<p class="muted">${T("Le script lit l'export « XLSX complet » de l'application (onglet Exports). ", "The script reads the full XLSX export. ")}${T("Les scripts générés ont été exécutés lors des tests de l'application (R 4.3, Python 3.13) ; vérifiez-les dans votre environnement avant une publication.", "Generated scripts were run during testing (R 4.3, Python 3.13); check them in your environment before publication.")}</p><pre class="code">${esc(code)}</pre>`,
    [
      { label: T("Exécuter et comparer", "Run and compare"), value: "run" },
      { label: T("Copier", "Copy"), value: "copy" },
      { label: T("Télécharger", "Download"), primary: true, value: "dl" },
      { label: T("Fermer", "Close"), value: null }
    ],
    { wide: true }
  );
  if (r === "run") return runAndCompare(spec, lang === "R" ? "R" : "py", code);
  if (r === "copy") copyText(code);
  if (r === "dl") downloadScript(slug(spec.title) + "." + ext, code);
}
async function downloadScript(name, code) {
  if (P.fiche) ficheEvent(T("Script exporté : ", "Script exported: ") + name);
  if (DL) {
    const zip = new JSZip();
    zip.file(name, code);
    zip.file(
      "LISEZMOI.txt",
      T("Placez ce script à côté de l'export « XLSX complet » du projet, puis exécutez-le.", "Place next to the full XLSX export.")
    );
    return download(name.replace(/\.\w+$/, "") + "_" + name.split(".").pop() + ".zip", await zip.generateAsync({ type: "blob" }));
  }
  return download(name, code, "text/plain");
}
