// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Code R et Python des analyses avancées : sélection de variables, modèles prédictifs,
   classification non supervisée, données manquantes, sous-groupes, critère hiérarchique.
   Les scripts reconstruisent le même plan d'expérience que l'application (variables numériques telles quelles,
   qualitatives en indicatrices contre la modalité de référence « Non » ou la première), reprennent les réglages
   retenus par l'application (λ, nombre de groupes, ε…) et recalculent les résultats avec des fonctions de référence
   (stats, cluster, survival ; scikit-learn, statsmodels, xgboost) ou une implémentation autonome documentée.
   ===================================================================== */
const ADV_TYPES = ["select", "predict", "cluster", "impute", "subgroup", "winratio"];

R_EXTRA.adv = String.raw`
fit_glm <- function(y, X, fam) { if (!ncol(X)) return(if (fam == "gaussian") lm(y ~ 1) else glm(y ~ 1, family = binomial)); if (fam == "gaussian") lm(y ~ X) else glm(y ~ X, family = binomial) }
coef_print <- function(f, noms, ratio, d = 2) {   # effets [IC 95 %] et p (Wald ; t pour la régression linéaire), comme l'application
  s <- summary(f)$coefficients[-1, , drop = FALSE]; ci <- if (inherits(f, "glm")) confint.default(f)[-1, , drop = FALSE] else confint(f)[-1, , drop = FALSE]
  e <- if (ratio) exp(cbind(s[, 1], ci)) else cbind(s[, 1], ci); k <- adec(e[, 2], e[, 3], if (ratio) 2 else d)
  print(data.frame(Variable = noms, Effet = mapply(fmt_n, e[, 1], k), IC95 = paste0("[", mapply(fmt_n, e[, 2], k), " ; ", mapply(fmt_n, e[, 3], k), "]"), p = fmt_p(s[, 4]), check.names = FALSE), right = FALSE, row.names = FALSE) }
step_app <- function(y, X, terme, termes, fam, dir = "backward", crit = "aic", pin = .05, pout = .05) {   # pas à pas par termes (une variable qualitative = un terme), mêmes critères que stats::step
  n <- length(y); k <- if (crit == "bic") log(n) else 2; nt <- length(termes)
  fit <- function(s) { Z <- X[, terme %in% s, drop = FALSE]; f <- fit_glm(y, Z, fam); if (any(is.na(coef(f)))) return(NULL); edf <- ncol(Z) + 1
    dev <- if (fam == "gaussian") sum(resid(f)^2) else deviance(f); list(ic = if (fam == "gaussian") n * log(dev / n) + k * edf else dev + k * edf, dev = dev, edf = edf) }
  test <- function(big, small) { q <- big$edf - small$edf; if (fam == "gaussian") pf(((small$dev - big$dev) / q) / (big$dev / (n - big$edf)), q, n - big$edf, lower.tail = FALSE) else pchisq(max(0, small$dev - big$dev), q, lower.tail = FALSE) }
  cur <- if (dir == "forward") integer(0) else seq_len(nt); F <- fit(cur); etapes <- character(0)
  repeat { cand <- list()
    if (dir != "forward") for (t in cur) { g <- fit(setdiff(cur, t)); if (!is.null(g)) cand[[length(cand) + 1]] <- list(act = "-", t = t, g = g, p = test(F, g)) }
    if (dir != "backward") for (t in setdiff(seq_len(nt), cur)) { g <- fit(c(cur, t)); if (!is.null(g)) cand[[length(cand) + 1]] <- list(act = "+", t = t, g = g, p = test(g, F)) }
    if (!length(cand)) break; best <- NULL
    if (crit == "p") { rem <- Filter(function(c) c$act == "-" && c$p > pout, cand); add <- Filter(function(c) c$act == "+" && c$p < pin, cand)
      rem <- if (length(rem)) rem[[which.max(sapply(rem, function(c) c$p))]]; add <- if (length(add)) add[[which.min(sapply(add, function(c) c$p))]]
      best <- if (dir == "forward") add else if (dir == "backward") rem else if (!is.null(rem)) rem else add
    } else { b <- cand[[which.min(sapply(cand, function(c) c$g$ic))]]; if (b$g$ic < F$ic - 1e-7) best <- b }
    if (is.null(best)) break; cur <- if (best$act == "-") setdiff(cur, best$t) else c(cur, best$t); F <- best$g
    etapes <- c(etapes, paste(if (best$act == "-") "retrait de" else "ajout de", termes[best$t])) }
  list(sel = sort(cur), etapes = etapes) }
enet_app <- function(X, y, fam, alpha, lambda, tol = 1e-10) {   # elastic net : (1/n) perte + λ[(1 − α)/2 ‖β‖² + α ‖β‖₁], variables standardisées (écart-type en 1/n) ; même objectif que glmnet
  n <- nrow(X); mu <- colMeans(X); s <- sqrt(colMeans(sweep(X, 2, mu)^2)); s[s == 0] <- 1; Z <- sweep(sweep(X, 2, mu), 2, s, "/"); p <- ncol(Z); b <- rep(0, p)
  b0 <- if (fam == "gaussian") mean(y) else qlogis(mean(y)); st <- function(z, g) sign(z) * max(abs(z) - g, 0)
  for (it in 1:1000) { bold <- c(b0, b)
    if (fam == "gaussian") { w <- rep(1, n); zr <- y } else { eta <- b0 + drop(Z %*% b); pr <- plogis(eta); w <- pmax(pr * (1 - pr), 1e-5); zr <- eta + (y - pr) / w }
    for (inner in 1:5000) { bi <- c(b0, b); r <- zr - b0 - drop(Z %*% b); b0 <- b0 + sum(w * r) / sum(w); r <- zr - b0 - drop(Z %*% b)
      for (j in seq_len(p)) { xj <- Z[, j]; v <- sum(w * xj^2) / n; g <- sum(w * xj * r) / n + v * b[j]; nb <- st(g, lambda * alpha) / (v + lambda * (1 - alpha)); r <- r - xj * (nb - b[j]); b[j] <- nb }
      if (max(abs(c(b0, b) - bi)) < tol) break }
    if (fam == "gaussian" || max(abs(c(b0, b) - bold)) < tol) break }
  b[abs(b) < 1e-8] <- 0; beta <- b / s; list(b0 = b0 - sum(beta * mu), beta = beta) }   # |β| < 1e-8 : nul (λ au bord du chemin)
auc_ci <- function(p, y) { x1 <- p[y == 1]; x0 <- p[y == 0]; m <- length(x1); n <- length(x0); Z <- c(x1, x0)   # AUC et IC de DeLong
  V10 <- (rank(Z)[1:m] - rank(x1)) / n; V01 <- 1 - (rank(Z)[m + 1:n] - rank(x0)) / m; a <- mean(V10); se <- sqrt(var(V10) / m + var(V01) / n); c(a, max(0, a - qnorm(.975) * se), min(1, a + qnorm(.975) * se)) }
perf_bin <- function(y, p) { q <- pmin(1 - 1e-12, pmax(1e-12, p)); lp <- qlogis(pmin(.999, pmax(.001, p))); a <- auc_ci(p, y)
  sl <- coef(suppressWarnings(glm(y ~ lp, family = binomial)))[2]; ci <- coef(suppressWarnings(glm(y ~ 1, offset = lp, family = binomial)))[1]
  c("AUC [IC 95 %]" = sprintf("%s [%s ; %s]", fmt_n(a[1], 3), fmt_n(a[2], 3), fmt_n(a[3], 3)), "Score de Brier" = fmt_n(mean((y - q)^2), 3), "Pente de calibration" = fmt_n(unname(sl), 2),
    "Calibration globale (intercept)" = fmt_n(unname(ci), 2), "Exactitude (seuil 0,5)" = paste(fmt_n(100 * mean((q >= .5) == (y == 1)), 0), "%")) }
perf_reg <- function(y, p, d = 2) c("R²" = fmt_n(1 - sum((y - p)^2) / sum((y - mean(y))^2), 3), "RMSE" = fmt_n(sqrt(mean((y - p)^2)), d), "MAE" = fmt_n(mean(abs(y - p)), d))
plis <- function(y, k, bin) { set.seed(20240101); f <- integer(length(y)); if (bin) for (v in 0:1) { i <- which(y == v); f[i] <- sample(rep_len(1:k, length(i))) } else f <- sample(rep_len(1:k, length(y))); f }   # plis stratifiés (tirage différent de l'application)
perf_print <- function(app, cv, lab) { d <- data.frame(Indicateur = names(app), Apparente = unname(app), CV = unname(cv), check.names = FALSE); names(d)[3] <- lab; print(d, right = FALSE, row.names = FALSE) }
firth_app <- function(X1, y, fixe = integer(0), val = 0, start = NULL) {   # Firth : log-vraisemblance pénalisée par ½ log|I(β)| (score modifié, Newton avec demi-pas), comme logistf
  b <- if (is.null(start)) rep(0, ncol(X1)) else start; b[fixe] <- val; lib <- setdiff(seq_len(ncol(X1)), fixe)
  lstar <- function(b) { e <- drop(X1 %*% b); p <- plogis(e); l <- sum(y * plogis(e, log.p = TRUE) + (1 - y) * plogis(-e, log.p = TRUE)) + 0.5 * as.numeric(determinant(crossprod(X1 * sqrt(p * (1 - p))))$modulus); if (is.finite(l)) l else -Inf }
  for (it in 1:200) { p <- plogis(drop(X1 %*% b)); W <- p * (1 - p); I <- crossprod(X1 * W, X1) + diag(1e-12, ncol(X1)); h <- rowSums((X1 %*% solve(I)) * X1) * W
    U <- crossprod(X1, y - p + h * (0.5 - p)); d <- rep(0, length(b)); d[lib] <- solve(I[lib, lib, drop = FALSE], U[lib]); l0 <- lstar(b); s <- 1
    while (s > 1e-8 && lstar(b + s * d) < l0 - 1e-12) s <- s / 2; b <- b + s * d; if (max(abs(s * d)) < 1e-10) break }
  p <- plogis(drop(X1 %*% b)); list(b = b, ll = lstar(b), V = solve(crossprod(X1 * (p * (1 - p)), X1))) }
firth_tab <- function(X1, y) { f <- firth_app(X1, y); out <- NULL   # p du rapport de vraisemblance pénalisée et IC par profil
  for (j in 2:ncol(X1)) { pr <- function(c) 2 * (f$ll - firth_app(X1, y, j, c, f$b)$ll); se <- sqrt(f$V[j, j]); g <- function(c) pr(c) - qchisq(.95, 1)
    borne <- function(sg) { a <- f$b[j]; for (q in 1:60) { c <- f$b[j] + sg * q * se / 2; if (g(c) > 0) return(uniroot(g, sort(c(a, c)), tol = 1e-9)$root); a <- c }; NA }
    out <- rbind(out, c(b = f$b[j], lo = borne(-1), hi = borne(1), p = pchisq(max(0, pr(0)), 1, lower.tail = FALSE))) }
  list(fit = f, tab = out) }
dca_app <- function(y, p, s) { n <- length(y); pr <- mean(y); w <- s / (1 - s); nb <- sapply(s, function(t) (sum(p >= t & y == 1) - sum(p >= t & y == 0) * t / (1 - t)) / n); al <- pr - (1 - pr) * w   # bénéfice net (Vickers) ; positif si risque ≥ seuil
  data.frame(Seuil = paste(fmt_n(100 * s, 0), "%"), Modele = fmt_n(nb, 3), Traiter_tous = fmt_n(al, 3), Evitees_pour_100 = fmt_n(pmax(0, (nb - pmax(al, 0)) * 100 * (1 - s) / s), 1)) }
points_app <- function(b0, beta, X, terms, maxp = 20) {   # score à points (Sullivan) : mêmes classes que l'application, référence = classe la moins à risque
  C <- lapply(terms, function(t) if (t$type == "cont") { x <- X[, t$col]; k <- findInterval(x, t$cuts); sapply(0:length(t$cuts), function(q) beta[t$col] * median(x[k == q])) } else c(0, beta[t$cols]))
  B <- sum(sapply(C, function(c) max(c) - min(c))) / maxp; P <- lapply(C, function(c) floor((c - min(c)) / B + 0.5)); lp0 <- b0 + sum(sapply(C, min)); tot <- sum(sapply(P, max))
  sc <- rowSums(sapply(seq_along(terms), function(i) { t <- terms[[i]]; if (t$type == "cont") P[[i]][findInterval(X[, t$col], t$cuts) + 1] else P[[i]][1 + apply(X[, t$cols, drop = FALSE], 1, function(r) if (any(r == 1)) which(r == 1)[1] else 0)] }))
  list(B = B, points = P, lp0 = lp0, risk = data.frame(Points = 0:tot, Risque = paste(fmt_n(100 * plogis(lp0 + B * (0:tot)), 1), "%")), score = sc) }
rfe_app <- function(Z, y, fam, k = 5) {   # élimination récursive (plus petit |coefficient standardisé| retiré), taille choisie par validation croisée (AUC ou R²), comme scikit-learn RFECV
  p <- ncol(Z); f <- plis(y, k, fam == "binomial")
  ordre <- function(Zt, yt) { act <- seq_len(p); rang <- integer(0); while (length(act) > 1) { b <- coef(fit_glm(yt, Zt[, act, drop = FALSE], fam))[-1]; w <- act[which.min(abs(b))]; rang <- c(w, rang); act <- setdiff(act, w) }; c(act, rang) }
  sc <- matrix(NA, k, p)
  for (q in 1:k) { tr <- f != q; o <- ordre(Z[tr, , drop = FALSE], y[tr])
    for (m in 1:p) { s <- o[1:m]; pr <- drop(cbind(1, Z[!tr, s, drop = FALSE]) %*% coef(fit_glm(y[tr], Z[tr, s, drop = FALSE], fam)))
      sc[q, m] <- if (fam == "binomial") auc_ci(pr, y[!tr])[1] else 1 - sum((y[!tr] - pr)^2) / sum((y[!tr] - mean(y[!tr]))^2) } }
  m <- which.max(colMeans(sc)); list(sel = sort(ordre(Z, y)[1:m]), score = colMeans(sc), sd = apply(sc, 2, sd)) }
`;
R_EXTRA.adv_cl = String.raw`
suppressPackageStartupMessages({ library(cluster); library(ggplot2) })
ch_db <- function(Z, l) { ok <- l > 0; Z <- Z[ok, , drop = FALSE]; l <- l[ok]; K <- sort(unique(l)); n <- nrow(Z); g <- colMeans(Z); if (length(K) < 2) return(c(CH = NA, DB = NA))   # indices de Calinski-Harabasz et de Davies-Bouldin
  C <- t(sapply(K, function(k) colMeans(Z[l == k, , drop = FALSE]))); if (length(K) == 1) C <- matrix(C, nrow = 1)
  B <- sum(sapply(seq_along(K), function(i) sum(l == K[i]) * sum((C[i, ] - g)^2))); W <- sum(sapply(seq_along(K), function(i) sum(sweep(Z[l == K[i], , drop = FALSE], 2, C[i, ])^2)))
  S <- sapply(seq_along(K), function(i) mean(sqrt(rowSums(sweep(Z[l == K[i], , drop = FALSE], 2, C[i, ])^2)))); M <- as.matrix(dist(C))
  db <- mean(sapply(seq_along(K), function(i) max((S[i] + S[-i]) / M[i, -i]))); c(CH = B / (length(K) - 1) / (W / (n - length(K))), DB = db) }
ari <- function(a, b) { t <- table(a, b); s2 <- function(x) sum(choose(x, 2)); n <- sum(t); e <- s2(rowSums(t)) * s2(colSums(t)) / choose(n, 2); (s2(t) - e) / ((s2(rowSums(t)) + s2(colSums(t))) / 2 - e) }   # indice de Rand ajusté
dbscan_app <- function(Z, eps, minPts) { D <- as.matrix(dist(Z)); n <- nrow(Z); l <- rep(0, n); nb <- lapply(1:n, function(i) which(D[i, ] <= eps)); core <- sapply(nb, length) >= minPts; k <- 0   # DBSCAN (0 = bruit)
  for (i in 1:n) { if (l[i] || !core[i]) next; k <- k + 1; l[i] <- k; f <- nb[[i]]; while (length(f)) { j <- f[1]; f <- f[-1]; if (!l[j]) { l[j] <- k; if (core[j]) f <- c(f, nb[[j]][!l[nb[[j]]]]) } } }; l }
renum <- function(l) { t <- sort(table(l[l > 0]), decreasing = TRUE); m <- setNames(seq_along(t), names(t)); ifelse(l > 0, m[as.character(l)], 0) }   # groupe 1 = le plus grand
`;
R_EXTRA.adv_mi = String.raw`
little_mcar <- function(X, tol = 1e-12) {   # test MCAR de Little : moyennes et covariance par EM (loi normale multivariée), d² sommé sur les motifs de données manquantes
  X <- as.matrix(X); X <- X[rowSums(is.finite(X)) > 0, , drop = FALSE]; n <- nrow(X); p <- ncol(X); M <- !is.finite(X); pat <- apply(M, 1, function(r) paste(as.integer(r), collapse = "")); up <- unique(pat)
  mu <- colMeans(X, na.rm = TRUE); S <- diag(apply(X, 2, function(x) mean((x - mean(x, na.rm = TRUE))^2, na.rm = TRUE)), p)
  for (it in 1:5000) { T1 <- rep(0, p); T2 <- matrix(0, p, p)
    for (u in up) { r <- which(pat == u); m <- M[r[1], ]; o <- !m; Xr <- X[r, , drop = FALSE]; C <- matrix(0, p, p)
      if (any(m)) { if (any(o)) { B <- S[m, o, drop = FALSE] %*% solve(S[o, o, drop = FALSE]); Xr[, m] <- t(mu[m] + B %*% (t(Xr[, o, drop = FALSE]) - mu[o])); C[m, m] <- S[m, m] - B %*% S[o, m, drop = FALSE] } else { Xr[, m] <- matrix(mu[m], length(r), sum(m), byrow = TRUE); C[m, m] <- S[m, m] } }
      T1 <- T1 + colSums(Xr); T2 <- T2 + crossprod(Xr) + length(r) * C }
    nmu <- T1 / n; nS <- T2 / n - tcrossprod(nmu); ch <- max(abs(nmu - mu), abs(nS - S)); mu <- nmu; S <- nS; if (ch < tol) break }
  d2 <- 0; dfs <- 0
  for (u in up) { r <- which(pat == u); o <- !M[r[1], ]; if (!any(o)) next; dl <- colMeans(X[r, o, drop = FALSE]) - mu[o]; d2 <- d2 + length(r) * drop(t(dl) %*% solve(S[o, o, drop = FALSE]) %*% dl); dfs <- dfs + sum(o) }
  list(d2 = d2, df = dfs - p, p = pchisq(d2, dfs - p, lower.tail = FALSE), motifs = length(up)) }
quickpred_app <- function(X, mincor = .1, minpuc = .25) {   # règles de mice::quickpred : |r| avec la variable ou avec son indicateur de manque ≥ mincor, et part de cas utilisables ≥ minpuc
  p <- ncol(X); cr <- function(u, v) { s <- is.finite(u) & is.finite(v); if (sum(s) > 2 && sd(u[s]) > 0 && sd(v[s]) > 0) cor(u[s], v[s]) else NA }
  pr <- lapply(seq_len(p), function(j) { R <- as.numeric(!is.finite(X[[j]])); nm <- sum(R)
    Filter(function(k) { r1 <- abs(cr(X[[j]], X[[k]])); r2 <- if (nm) abs(cr(R, X[[k]])) else NA; puc <- if (nm) mean(is.finite(X[[k]][R == 1])) else 1; max(c(r1, r2, 0), na.rm = TRUE) >= mincor && puc >= minpuc }, setdiff(seq_len(p), j)) })
  lapply(seq_len(p), function(j) if (length(pr[[j]])) pr[[j]] else setdiff(seq_len(p), j)) }   # aucun prédicteur retenu : toutes les autres variables
`;
R_EXTRA.adv_wr = String.raw`
wr_cmp <- function(comps, i, J) {   # comparaison hiérarchique du sujet i aux sujets J : +1 (i meilleur), −1, 0 ; niveau décisif
  s <- rep(0, length(J)); lev <- rep(0, length(J)); und <- rep(TRUE, length(J))
  for (L in seq_along(comps)) { cc <- comps[[L]]
    if (cc$type == "tte") { ti <- cc$t[i]; tj <- cc$t[J]; ei <- cc$ev[i]; ej <- cc$ev[J]; ok <- is.finite(ti) & is.finite(tj) & !is.na(ei) & !is.na(ej)
      sl <- ifelse(!ok, 0, ifelse(ei == 1 & ej == 1, sign(ti - tj), ifelse(ei == 1 & ej == 0, -as.numeric(ti <= tj), ifelse(ei == 0 & ej == 1, as.numeric(tj <= ti), 0)))) }   # délais comparés sur le suivi commun
    else if (cc$type == "bin") { a <- cc$x[i]; b <- cc$x[J]; sl <- ifelse(is.na(a) | is.na(b) | a == b, 0, ifelse((a == 1) == cc$bad, -1, 1)) }
    else { dd <- (cc$x[i] - cc$x[J]) * (if (cc$hb) 1 else -1); sl <- ifelse(is.na(dd), 0, ifelse(dd > cc$margin, 1, ifelse(dd < -cc$margin, -1, 0))) }
    hit <- und & sl != 0; s[hit] <- sl[hit]; lev[hit] <- L; stop <- if (cc$type == "tte" && isTRUE(cc$term)) (ok & ei == 1 & ej == 1 & sl == 0) else rep(FALSE, length(J)); und <- und & sl == 0 & !stop }
  list(s = s, lev = lev) }
wr_classable <- function(comps, i) { for (cc in comps) { if (cc$type == "tte") { e <- cc$ev[i]; if (is.na(e)) return(FALSE); if (e == 1 && is.finite(cc$t[i])) { if (isTRUE(cc$term)) return(TRUE) else next }; if (e == 1 || !is.finite(cc$t[i])) return(FALSE); next }
    if (is.na(cc$x[i])) return(FALSE) }; TRUE }
wr_w <- function(comps, g, w = NULL, s = NULL, excl = TRUE) {   # win ratio pondéré (masses w_i × w_j) et stratifié (paires intrastrate) ; non classables exclus
  n <- length(g); if (is.null(w)) w <- rep(1, n); if (is.null(s)) s <- rep("_", n); ok <- g %in% c(0, 1) & is.finite(w) & !is.na(s)
  if (excl) ok <- ok & vapply(seq_len(n), function(i) wr_classable(comps, i), TRUE)
  out <- list(); W <- L <- Tot <- 0; lev <- matrix(0, length(comps), 2); non <- c()
  for (k in unique(s[ok])) { i1 <- which(ok & s == k & g == 1); i0 <- which(ok & s == k & g == 0); if (!length(i1) || !length(i0)) { non <- c(non, k); out[[k]] <- list(M = matrix(0, 0, 0), Wm = matrix(0, 0, 0)); next }   # gardée pour le bootstrap en grappes (comme l'application)
    M <- t(vapply(i1, function(i) wr_cmp(comps, i, i0)$s, numeric(length(i0)))); if (length(i0) == 1) M <- matrix(M, ncol = 1); LV <- t(vapply(i1, function(i) wr_cmp(comps, i, i0)$lev, numeric(length(i0)))); if (length(i0) == 1) LV <- matrix(LV, ncol = 1)
    Wm <- outer(w[i1], w[i0]); out[[k]] <- list(M = M, Wm = Wm); W <- W + sum(Wm[M > 0]); L <- L + sum(Wm[M < 0]); Tot <- Tot + sum(Wm)
    for (l in seq_along(comps)) { lev[l, 1] <- lev[l, 1] + sum(Wm[M > 0 & LV == l]); lev[l, 2] <- lev[l, 2] + sum(Wm[M < 0 & LV == l]) } }
  ties <- Tot - W - L; list(W = W, L = L, ties = ties, wr = W / L, wo = (W + ties / 2) / (L + ties / 2), nb = (W - L) / Tot, niveaux = lev, non = non, strates = out, excl = sum(g %in% c(0, 1)) - sum(ok)) }
wr_boot <- function(R, B = 500, seed = 1, cluster = TRUE) {   # bootstrap : strates entières (en grappes) ou patients dans chaque bras ; percentiles
  set.seed(seed); S <- R$strates; res <- t(replicate(B, { SS <- if (cluster) S[sample(length(S), replace = TRUE)] else lapply(Filter(function(x) length(x$M) > 0, S), function(x) { a <- sample(nrow(x$M), replace = TRUE); b <- sample(ncol(x$M), replace = TRUE); list(M = x$M[a, b, drop = FALSE], Wm = x$Wm[a, b, drop = FALSE]) })
    W <- sum(vapply(SS, function(x) sum(x$Wm[x$M > 0]), 0)); L <- sum(vapply(SS, function(x) sum(x$Wm[x$M < 0]), 0)); Tt <- sum(vapply(SS, function(x) sum(x$Wm), 0)); ti <- Tt - W - L; c(log(W / L), log((W + ti / 2) / (L + ti / 2)), (W - L) / Tt) }))
  res <- res[is.finite(res[, 1]), , drop = FALSE]; q <- function(j) quantile(res[, j], c(.025, .975), names = FALSE)
  list(wr = exp(q(1)), wo = exp(q(2)), nb = q(3), p_wr = 2 * pnorm(-abs(log(R$wr) / sd(res[, 1]))), p_nb = 2 * pnorm(-abs(R$nb / sd(res[, 3]))), n = nrow(res)) }
wr_app <- function(comps, g) {   # win ratio (Pocock), win odds, bénéfice net (Buyse), DOOR ; variance U de Bebu et Lachin ; test de Finkelstein-Schoenfeld
  Tr <- which(g == 1); Ct <- which(g == 0); nt <- length(Tr); nc <- length(Ct); M <- matrix(0, nt, nc); LV <- matrix(0, nt, nc)
  for (p in seq_len(nt)) { r <- wr_cmp(comps, Tr[p], Ct); M[p, ] <- r$s; LV[p, ] <- r$lev }
  N <- nt * nc; tw <- sum(M == 1) / N; tl <- sum(M == -1) / N; tt <- 1 - tw - tl; a <- rowMeans(M == 1); b <- rowMeans(M == -1); cw <- colMeans(M == 1); dl <- colMeans(M == -1)
  sww <- var(a) / nt + var(cw) / nc; sll <- var(b) / nt + var(dl) / nc; swl <- cov(a, b) / nt + cov(cw, dl) / nc
  wr <- tw / tl; se <- sqrt(sww / tw^2 + sll / tl^2 - 2 * swl / (tw * tl)); nb <- tw - tl; senb <- sqrt(sww + sll - 2 * swl); wo <- (tw + tt / 2) / (tl + tt / 2); sewo <- senb * 2 / (1 - nb^2); z <- qnorm(.975)
  I <- c(Tr, Ct); U <- sapply(I, function(i) sum(wr_cmp(comps, i, I)$s)); v <- nt * nc * sum(U^2) / (length(I) * (length(I) - 1)); fz <- sum(U[seq_len(nt)]) / sqrt(v)
  list(nt = nt, nc = nc, N = N, W = sum(M == 1), L = sum(M == -1), niveaux = t(sapply(seq_along(comps), function(L) c(victoires = sum(M == 1 & LV == L), defaites = sum(M == -1 & LV == L)))),
    wr = c(wr, wr * exp(-z * se), wr * exp(z * se)), p_wr = 2 * pnorm(-abs(log(wr) / se)), wo = c(wo, wo * exp(-z * sewo), wo * exp(z * sewo)), nb = c(nb, nb - z * senb, nb + z * senb), p_nb = 2 * pnorm(-abs(nb / senb)),
    door = (1 + c(nb, nb - z * senb, nb + z * senb)) / 2, fs_z = fz, fs_p = 2 * pnorm(-abs(fz))) }
`;
PY_EXTRA.adv = String.raw`
import statsmodels.api as sm
from statsmodels.tools.sm_exceptions import PerfectSeparationWarning
warnings.simplefilter("ignore", PerfectSeparationWarning); warnings.filterwarnings("ignore", category=FutureWarning); warnings.filterwarnings("ignore", module="umap")
def fit_glm(y, X, fam):
    Z = np.column_stack([np.ones(len(y)), X]) if X.shape[1] else np.ones((len(y), 1))
    return sm.OLS(y, Z).fit() if fam == "gaussian" else sm.GLM(y, Z, family=sm.families.Binomial()).fit()
def coef_print(f, noms, ratio, d=2):   # effets [IC 95 %] et p (Wald ; t pour la régression linéaire), comme l'application
    b, ci, p = np.asarray(f.params)[1:], np.asarray(f.conf_int())[1:], np.asarray(f.pvalues)[1:]; e = np.exp(np.column_stack([b, ci])) if ratio else np.column_stack([b, ci])
    k = [adec(a, c, 2 if ratio else d) for a, c in zip(e[:, 1], e[:, 2])]
    print(pd.DataFrame({"Variable": noms, "Effet": [fmt_n(v, j) for v, j in zip(e[:, 0], k)], "IC95": [f"[{fmt_n(a, j)} ; {fmt_n(c, j)}]" for a, c, j in zip(e[:, 1], e[:, 2], k)], "p": [fmt_p(v) for v in p]}).to_string(index=False))
def step_app(y, X, terme, termes, fam, dir="backward", crit="aic", pin=.05, pout=.05):   # pas à pas par termes (une variable qualitative = un terme), mêmes critères que stats::step (R)
    n = len(y); k = np.log(n) if crit == "bic" else 2; nt = len(termes); cache = {}
    def fit(s):
        key = tuple(sorted(s))
        if key not in cache:
            Z = X[:, np.isin(terme, list(s))]; Z1 = np.column_stack([np.ones(n), Z]); edf = Z1.shape[1]
            if np.linalg.matrix_rank(Z1) < edf: cache[key] = None
            else:
                f = fit_glm(y, Z, fam); dev = f.ssr if fam == "gaussian" else -2 * f.llf
                cache[key] = {"ic": n * np.log(dev / n) + k * edf if fam == "gaussian" else dev + k * edf, "dev": dev, "edf": edf}
        return cache[key]
    def test(big, small):
        q = big["edf"] - small["edf"]
        return stats.f.sf(((small["dev"] - big["dev"]) / q) / (big["dev"] / (n - big["edf"])), q, n - big["edf"]) if fam == "gaussian" else stats.chi2.sf(max(0, small["dev"] - big["dev"]), q)
    cur = [] if dir == "forward" else list(range(nt)); F = fit(cur); etapes = []
    while True:
        cand = []
        if dir != "forward":
            for t in cur:
                g = fit([u for u in cur if u != t])
                if g: cand.append(("-", t, g, test(F, g)))
        if dir != "backward":
            for t in range(nt):
                if t in cur: continue
                g = fit(cur + [t])
                if g: cand.append(("+", t, g, test(g, F)))
        if not cand: break
        best = None
        if crit == "p":
            rem = [c for c in cand if c[0] == "-" and c[3] > pout]; add = [c for c in cand if c[0] == "+" and c[3] < pin]
            rem = max(rem, key=lambda c: c[3]) if rem else None; add = min(add, key=lambda c: c[3]) if add else None
            best = add if dir == "forward" else rem if dir == "backward" else (rem or add)
        else:
            b = min(cand, key=lambda c: c[2]["ic"])
            if b[2]["ic"] < F["ic"] - 1e-7: best = b
        if best is None: break
        cur = [u for u in cur if u != best[1]] if best[0] == "-" else cur + [best[1]]; F = best[2]; etapes.append(("retrait de " if best[0] == "-" else "ajout de ") + termes[best[1]])
    return sorted(cur), etapes
def enet_app(X, y, fam, alpha, lam, tol=1e-10):   # elastic net : (1/n) perte + λ[(1 − α)/2 ‖β‖² + α ‖β‖₁], variables standardisées (écart-type en 1/n) ; même objectif que glmnet et scikit-learn
    n, p = X.shape; mu = X.mean(0); s = X.std(0); s[s == 0] = 1; Z = (X - mu) / s; b = np.zeros(p); b0 = y.mean() if fam == "gaussian" else np.log(y.mean() / (1 - y.mean()))
    for it in range(1000):
        bold = np.r_[b0, b]
        if fam == "gaussian": w, zr = np.ones(n), y
        else: eta = b0 + Z @ b; pr = 1 / (1 + np.exp(-eta)); w = np.maximum(pr * (1 - pr), 1e-5); zr = eta + (y - pr) / w
        for inner in range(5000):
            bi = np.r_[b0, b]; r = zr - b0 - Z @ b; b0 += (w * r).sum() / w.sum(); r = zr - b0 - Z @ b
            for j in range(p):
                v = (w * Z[:, j] ** 2).sum() / n; g = (w * Z[:, j] * r).sum() / n + v * b[j]; nb = np.sign(g) * max(abs(g) - lam * alpha, 0) / (v + lam * (1 - alpha)); r -= Z[:, j] * (nb - b[j]); b[j] = nb
            if np.abs(np.r_[b0, b] - bi).max() < tol: break
        if fam == "gaussian" or np.abs(np.r_[b0, b] - bold).max() < tol: break
    b[np.abs(b) < 1e-8] = 0; beta = b / s; return b0 - (beta * mu).sum(), beta   # |β| < 1e-8 : nul (λ au bord du chemin)
def auc_ci(p, y):   # AUC et IC de DeLong
    x1, x0 = p[y == 1], p[y == 0]; m, n = len(x1), len(x0); rz = stats.rankdata(np.r_[x1, x0]); V10 = (rz[:m] - stats.rankdata(x1)) / n; V01 = 1 - (rz[m:] - stats.rankdata(x0)) / m
    a = V10.mean(); se = np.sqrt(V10.var(ddof=1) / m + V01.var(ddof=1) / n); z = stats.norm.ppf(.975); return a, max(0, a - z * se), min(1, a + z * se)
def perf_bin(y, p):
    q = np.clip(p, 1e-12, 1 - 1e-12); c = np.clip(p, .001, .999); lp = np.log(c / (1 - c)); a = auc_ci(p, y)
    sl = sm.GLM(y, sm.add_constant(lp), family=sm.families.Binomial()).fit().params[1]; ci = sm.GLM(y, np.ones((len(y), 1)), family=sm.families.Binomial(), offset=lp).fit().params[0]
    return {"AUC [IC 95 %]": f"{fmt_n(a[0], 3)} [{fmt_n(a[1], 3)} ; {fmt_n(a[2], 3)}]", "Score de Brier": fmt_n(((y - q) ** 2).mean(), 3), "Pente de calibration": fmt_n(sl, 2), "Calibration globale (intercept)": fmt_n(ci, 2), "Exactitude (seuil 0,5)": fmt_n(100 * ((q >= .5) == (y == 1)).mean(), 0) + " %"}
def perf_reg(y, p, d=2): return {"R²": fmt_n(1 - ((y - p) ** 2).sum() / ((y - y.mean()) ** 2).sum(), 3), "RMSE": fmt_n(np.sqrt(((y - p) ** 2).mean()), d), "MAE": fmt_n(np.abs(y - p).mean(), d)}
def plis(y, k, binaire, seed=20240101):   # plis stratifiés (tirage différent de l'application)
    rng = np.random.default_rng(seed); f = np.zeros(len(y), int)
    if binaire:
        for v in (0, 1): i = np.where(y == v)[0]; f[i] = rng.permutation(np.resize(np.arange(k), len(i)))
    else: f[:] = rng.permutation(np.resize(np.arange(k), len(y)))
    return f
def perf_print(app, cv, lab): print(pd.DataFrame({"Indicateur": list(app), "Apparente": list(app.values()), lab: list(cv.values())}).to_string(index=False))
def dca_app(y, p, seuils):   # bénéfice net (Vickers) : VP/n − FP/n × s/(1 − s) ; positif si risque ≥ seuil
    n, pr = len(y), y.mean(); out = []
    for t in seuils:
        pos = p >= t; w = t / (1 - t); nb = ((pos & (y == 1)).sum() - (pos & (y == 0)).sum() * w) / n; al = pr - (1 - pr) * w
        out.append({"Seuil": fmt_n(100 * t, 0) + " %", "Modèle": fmt_n(nb, 3), "Traiter tous": fmt_n(al, 3), "Interventions évitées / 100": fmt_n(max(0, (nb - max(al, 0)) * 100 * (1 - t) / t), 1)})
    return pd.DataFrame(out)
def points_app(b0, beta, X, terms, maxp=20):   # score à points (Sullivan) : mêmes classes que l'application, référence = classe la moins à risque
    C = []
    for t in terms:
        if t["type"] == "cont": x = X[:, t["col"]]; k = np.searchsorted(t["cuts"], x, side="right"); C.append([beta[t["col"]] * np.median(x[k == q]) for q in range(len(t["cuts"]) + 1)])
        else: C.append([0.0] + [beta[j] for j in t["cols"]])
    B = sum(max(c) - min(c) for c in C) / maxp; P = [[int(np.floor((v - min(c)) / B + 0.5)) for v in c] for c in C]; lp0 = b0 + sum(min(c) for c in C); tot = sum(max(q) for q in P); sc = np.zeros(len(X), int)
    for t, q in zip(terms, P):
        if t["type"] == "cont": sc += np.array(q)[np.searchsorted(t["cuts"], X[:, t["col"]], side="right")]
        else: D = X[:, t["cols"]]; sc += np.array(q)[np.where((D == 1).any(1), 1 + (D == 1).argmax(1), 0)]
    return {"B": B, "points": P, "lp0": lp0, "risk": pd.DataFrame({"Points": range(tot + 1), "Risque": [fmt_n(100 / (1 + np.exp(-(lp0 + B * k))), 1) + " %" for k in range(tot + 1)]}), "score": sc}
def firth_app(X1, y, fixe=None, val=0.0, start=None):   # Firth : log-vraisemblance pénalisée par ½ log|I(β)| (score modifié, Newton avec demi-pas), comme logistf
    b = np.zeros(X1.shape[1]) if start is None else np.array(start, float); lib = np.ones(X1.shape[1], bool)
    if fixe is not None: b[fixe] = val; lib[fixe] = False
    def lstar(b):
        e = X1 @ b; p = 1 / (1 + np.exp(-e)); l = -(y * np.logaddexp(0, -e) + (1 - y) * np.logaddexp(0, e)).sum() + 0.5 * np.linalg.slogdet((X1 * (p * (1 - p))[:, None]).T @ X1)[1]
        return l if np.isfinite(l) else -np.inf
    for it in range(200):
        p = 1 / (1 + np.exp(-X1 @ b)); W = p * (1 - p); I = (X1 * W[:, None]).T @ X1 + 1e-12 * np.eye(X1.shape[1]); h = np.einsum("ij,jk,ik->i", X1, np.linalg.inv(I), X1) * W
        U = X1.T @ (y - p + h * (0.5 - p)); d = np.zeros_like(b); d[lib] = np.linalg.solve(I[np.ix_(lib, lib)], U[lib]); l0 = lstar(b); st = 1.0
        while st > 1e-8 and lstar(b + st * d) < l0 - 1e-12: st /= 2
        b = b + st * d
        if np.abs(st * d).max() < 1e-10: break
    p = 1 / (1 + np.exp(-X1 @ b)); return b, lstar(b), np.linalg.inv((X1 * (p * (1 - p))[:, None]).T @ X1)
def firth_tab(X1, y):   # p du rapport de vraisemblance pénalisée et IC par profil
    from scipy.optimize import brentq
    b, ll, V = firth_app(X1, y); out = []
    for j in range(1, X1.shape[1]):
        pr = lambda c: 2 * (ll - firth_app(X1, y, j, c, b)[1]); se = np.sqrt(V[j, j]); g = lambda c: pr(c) - stats.chi2.ppf(.95, 1)
        def borne(sg):
            a = b[j]
            for q in range(1, 61):
                c = b[j] + sg * q * se / 2
                if g(c) > 0: return brentq(g, min(a, c), max(a, c), xtol=1e-10)
                a = c
            return np.nan
        out.append((b[j], borne(-1), borne(1), stats.chi2.sf(max(pr(0), 0), 1)))
    return b, np.array(out)
`;
PY_EXTRA.adv_cl = String.raw`
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from sklearn.cluster import KMeans, AgglomerativeClustering, DBSCAN
from sklearn.mixture import GaussianMixture
from sklearn.metrics import silhouette_score, calinski_harabasz_score, davies_bouldin_score, adjusted_rand_score
def gower(cols):   # distance de Gower (numériques : |écart| / étendue ; qualitatives : 0 ou 1), comme cluster::daisy
    D = 0
    for typ, x in cols:
        if typ == "num": x = np.asarray(x, float); rg = np.ptp(x) or 1; D = D + np.abs(x[:, None] - x[None, :]) / rg
        else: x = np.asarray(x, object); D = D + (x[:, None] != x[None, :])
    return D / len(cols)
def pam(D, k):   # k-médoïdes : phases BUILD puis SWAP, comme cluster::pam
    n = len(D); med = [int(np.argmin(D.sum(1)))]
    while len(med) < k:
        dn = D[:, med].min(1); gain = [np.maximum(dn - D[:, c], 0).sum() if c not in med else -1 for c in range(n)]; med.append(int(np.argmax(gain)))
    while True:
        cost = D[:, med].min(1).sum(); best = (0, None)
        for i in range(k):
            for h in range(n):
                if h in med: continue
                m2 = med.copy(); m2[i] = h; c = D[:, m2].min(1).sum() - cost
                if c < best[0] - 1e-12: best = (c, (i, h))
        if best[1] is None: break
        med[best[1][0]] = best[1][1]
    return np.argmin(D[:, med], 1), med
def renum(l):   # groupe 1 = le plus grand ; 0 = bruit
    l = np.asarray(l); u, c = np.unique(l[l >= 0], return_counts=True); m = {v: i + 1 for i, v in enumerate(u[np.argsort(-c, kind="stable")])}; return np.array([m.get(v, 0) for v in l])
`;
PY_EXTRA.adv_mi = String.raw`
def little_mcar(X, tol=1e-12):   # test MCAR de Little : moyennes et covariance par EM (loi normale multivariée), d² sommé sur les motifs de données manquantes
    X = np.asarray(X, float); X = X[np.isfinite(X).any(1)]; n, p = X.shape; M = ~np.isfinite(X); pats = {}
    for i, r in enumerate(M): pats.setdefault(r.tobytes(), []).append(i)
    mu = np.nanmean(X, 0); S = np.diag(np.nanvar(X, 0))
    for _ in range(5000):
        T1 = np.zeros(p); T2 = np.zeros((p, p))
        for rows in pats.values():
            m = M[rows[0]]; o = ~m; Xr = X[rows].copy(); C = np.zeros((p, p))
            if m.any():
                if o.any(): B = S[np.ix_(m, o)] @ np.linalg.inv(S[np.ix_(o, o)]); Xr[:, m] = mu[m] + (Xr[:, o] - mu[o]) @ B.T; C[np.ix_(m, m)] = S[np.ix_(m, m)] - B @ S[np.ix_(o, m)]
                else: Xr[:, m] = mu[m]; C[np.ix_(m, m)] = S[np.ix_(m, m)]
            T1 += Xr.sum(0); T2 += Xr.T @ Xr + len(rows) * C
        nmu = T1 / n; nS = T2 / n - np.outer(nmu, nmu); ch = max(np.abs(nmu - mu).max(), np.abs(nS - S).max()); mu, S = nmu, nS
        if ch < tol: break
    d2 = dfs = 0
    for rows in pats.values():
        o = ~M[rows[0]]
        if not o.any(): continue
        dl = X[rows][:, o].mean(0) - mu[o]; d2 += len(rows) * dl @ np.linalg.inv(S[np.ix_(o, o)]) @ dl; dfs += o.sum()
    return {"d2": d2, "df": dfs - p, "p": stats.chi2.sf(d2, dfs - p), "motifs": len(pats)}
def quickpred_app(X, mincor=.1, minpuc=.25):   # règles de mice::quickpred : |r| avec la variable ou avec son indicateur de manque ≥ mincor, et part de cas utilisables ≥ minpuc
    cols = list(X); out = {}
    def cr(u, v):
        s = np.isfinite(u) & np.isfinite(v); return np.corrcoef(u[s], v[s])[0, 1] if s.sum() > 2 and u[s].std() > 0 and v[s].std() > 0 else np.nan
    for j in cols:
        R = ~np.isfinite(X[j]); keep = []
        for k in cols:
            if k == j: continue
            r1 = abs(cr(X[j], X[k])); r2 = abs(cr(R.astype(float), X[k])) if R.any() else np.nan; puc = np.isfinite(X[k][R]).mean() if R.any() else 1
            if max(np.nan_to_num(r1), np.nan_to_num(r2)) >= mincor and puc >= minpuc: keep.append(k)
        out[j] = keep or [k for k in cols if k != j]   # aucun prédicteur retenu : toutes les autres variables
    return out
`;
PY_EXTRA.adv_wr = String.raw`
def wr_cmp(comps, i, J):   # comparaison hiérarchique du sujet i aux sujets J : +1 (i meilleur), −1, 0 ; niveau décisif
    s = np.zeros(len(J)); lev = np.full(len(J), -1); und = np.ones(len(J), bool)
    for L, c in enumerate(comps):
        if c["type"] == "tte":   # délais comparés sur le suivi commun
            ti, tj, ei, ej = c["t"][i], c["t"][J], c["ev"][i], c["ev"][J]; ok = np.isfinite(ti) & np.isfinite(tj) & np.isfinite(ei) & np.isfinite(ej)
            sl = np.where(~ok, 0, np.where((ei == 1) & (ej == 1), np.sign(ti - tj), np.where((ei == 1) & (ej == 0), -(ti <= tj).astype(float), np.where((ei == 0) & (ej == 1), (tj <= ti).astype(float), 0))))
        elif c["type"] == "bin":
            a, b = c["x"][i], c["x"][J]; sl = np.where(np.isnan(a) | np.isnan(b) | (a == b), 0, np.where((a == 1) == c["bad"], -1, 1))
        else:
            dd = (c["x"][i] - c["x"][J]) * (1 if c["hb"] else -1); m = c["margin"]; sl = np.where(np.isnan(dd), 0, np.where(dd > m, 1, np.where(dd < -m, -1, 0)))
        hit = und & (sl != 0); s[hit] = sl[hit]; lev[hit] = L
        stop = (ok & (ei == 1) & (ej == 1) & (sl == 0)) if (c["type"] == "tte" and c.get("term")) else np.zeros(len(J), bool); und &= (sl == 0) & ~stop
    return s, lev
def wr_classable(comps, i):
    for c in comps:
        if c["type"] == "tte":
            e, t = c["ev"][i], c["t"][i]
            if not np.isfinite(e): return False
            if e == 1 and np.isfinite(t):
                if c.get("term"): return True
                continue
            if e == 1 or not np.isfinite(t): return False
            continue
        if not np.isfinite(c["x"][i]): return False
    return True
def wr_w(comps, g, w=None, s=None, excl=True):   # win ratio pondéré (masses w_i × w_j) et stratifié (paires intrastrate) ; non classables exclus
    g = np.asarray(g, float); n = len(g); w = np.ones(n) if w is None else np.asarray(w, float); s = np.array(["_"] * n, object) if s is None else np.asarray(s, object)
    ok = np.isin(g, [0, 1]) & np.isfinite(w) & pd.notna(s)
    if excl: ok &= np.array([wr_classable(comps, i) for i in range(n)])
    W = L = Tot = 0.0; lev = np.zeros((len(comps), 2)); non = []; S = {}
    for k in pd.unique(s[ok]):
        i1 = np.flatnonzero(ok & (s == k) & (g == 1)); i0 = np.flatnonzero(ok & (s == k) & (g == 0))
        if not len(i1) or not len(i0): non.append(k); S[k] = (np.zeros((0, 0)), np.zeros((0, 0))); continue   # gardée pour le bootstrap en grappes
        rr = [wr_cmp(comps, i, i0) for i in i1]; M = np.array([r[0] for r in rr]); LV = np.array([r[1] for r in rr]); Wm = np.outer(w[i1], w[i0]); S[k] = (M, Wm)
        W += Wm[M > 0].sum(); L += Wm[M < 0].sum(); Tot += Wm.sum()
        for l in range(len(comps)): lev[l, 0] += Wm[(M > 0) & (LV == l)].sum(); lev[l, 1] += Wm[(M < 0) & (LV == l)].sum()
    t = Tot - W - L; return {"W": W, "L": L, "ties": t, "wr": W / L, "wo": (W + t / 2) / (L + t / 2), "nb": (W - L) / Tot, "niveaux": lev, "non": non, "strates": S, "excl": int(np.isin(g, [0, 1]).sum() - ok.sum())}
def wr_boot(R, B=500, seed=1, cluster=True):   # bootstrap : strates entières (en grappes) ou patients dans chaque bras ; percentiles
    rng = np.random.default_rng(seed); S = list(R["strates"].values()); out = []
    for _ in range(B):
        SS = [S[j] for j in rng.integers(0, len(S), len(S))] if cluster else [(M[np.ix_(a, b)], Wm[np.ix_(a, b)]) for M, Wm in S if M.size for a, b in [(rng.integers(0, M.shape[0], M.shape[0]), rng.integers(0, M.shape[1], M.shape[1]))]]
        W = sum(Wm[M > 0].sum() for M, Wm in SS); L = sum(Wm[M < 0].sum() for M, Wm in SS); Tt = sum(Wm.sum() for M, Wm in SS); t = Tt - W - L
        if W > 0 and L > 0: out.append((np.log(W / L), np.log((W + t / 2) / (L + t / 2)), (W - L) / Tt))
    o = np.array(out); q = lambda j: np.quantile(o[:, j], [.025, .975])
    return {"wr": np.exp(q(0)), "wo": np.exp(q(1)), "nb": q(2), "p_wr": 2 * stats.norm.sf(abs(np.log(R["wr"]) / o[:, 0].std(ddof=1))), "p_nb": 2 * stats.norm.sf(abs(R["nb"] / o[:, 2].std(ddof=1))), "n": len(o)}
def wr_app(comps, g):   # win ratio (Pocock), win odds, bénéfice net (Buyse), DOOR ; variance U de Bebu et Lachin ; test de Finkelstein-Schoenfeld
    Tr, Ct = np.where(g == 1)[0], np.where(g == 0)[0]; nt, nc = len(Tr), len(Ct); M = np.zeros((nt, nc)); LV = np.zeros((nt, nc), int)
    for p, i in enumerate(Tr): M[p], LV[p] = wr_cmp(comps, i, Ct)
    N = nt * nc; tw, tl = (M == 1).sum() / N, (M == -1).sum() / N; tt = 1 - tw - tl; a, b, cw, dl = (M == 1).mean(1), (M == -1).mean(1), (M == 1).mean(0), (M == -1).mean(0)
    sww = a.var(ddof=1) / nt + cw.var(ddof=1) / nc; sll = b.var(ddof=1) / nt + dl.var(ddof=1) / nc; swl = np.cov(a, b)[0, 1] / nt + np.cov(cw, dl)[0, 1] / nc
    wr = tw / tl; se = np.sqrt(sww / tw ** 2 + sll / tl ** 2 - 2 * swl / (tw * tl)); nb = tw - tl; senb = np.sqrt(sww + sll - 2 * swl); wo = (tw + tt / 2) / (tl + tt / 2); sewo = senb * 2 / (1 - nb ** 2); z = stats.norm.ppf(.975)
    I = np.r_[Tr, Ct]; U = np.array([wr_cmp(comps, i, I)[0].sum() for i in I]); v = nt * nc * (U ** 2).sum() / (len(I) * (len(I) - 1)); fz = U[:nt].sum() / np.sqrt(v)
    return {"nt": nt, "nc": nc, "N": N, "W": int((M == 1).sum()), "L": int((M == -1).sum()), "niveaux": [((M == 1) & (LV == L)).sum() for L in range(len(comps))], "niveaux_l": [((M == -1) & (LV == L)).sum() for L in range(len(comps))],
            "wr": (wr, wr * np.exp(-z * se), wr * np.exp(z * se)), "p_wr": 2 * stats.norm.sf(abs(np.log(wr) / se)), "wo": (wo, wo * np.exp(-z * sewo), wo * np.exp(z * sewo)),
            "nb": (nb, nb - z * senb, nb + z * senb), "p_nb": 2 * stats.norm.sf(abs(nb / senb)), "door": tuple((1 + x) / 2 for x in (nb, nb - z * senb, nb + z * senb)), "fs_z": fz, "fs_p": 2 * stats.norm.sf(abs(fz))}
`;

/** Termes du plan d'expérience, dans l'ordre et avec les libellés de l'application. */
function advTerms(data, rows, vars) {
  return vars
    .map(v => {
      if (vNature(data, v) === "continue")
        return { v, name: vLabel(data, v), cols: [{ kind: "num", name: designCols(data, rows, v)[0].name }] };
      const vi = varInfo(data, v);
      const lv = levels(
        vi.table,
        vi.col,
        rows.map(r => ({ [vi.col]: r[v] }))
      );
      if (lv.length < 2) return null;
      const ref = lv.includes("Non") ? "Non" : lv[0];
      return {
        v,
        name: vLabel(data, v),
        cols: lv.filter(l => l !== ref).map(l => ({ kind: "dum", lev: l, name: `${vLabel(data, v)} : ${l} vs ${ref}` }))
      };
    })
    .filter(Boolean);
}
function advCode(spec, lang) {
  const data = getData(spec.level || P.cible);
  const rows = applyFilters(data.rows, spec.filters);
  const o = spec.opts || {};
  const t = spec.type;
  const R = lang === "R";
  const L = [];
  const RR = cachedAnalysis(spec) || runAnalysis(spec);
  if (RR.error) return `# ${RR.error}`;
  const d = o.dec ?? 2;
  const vR = a => `c(${a.map(rs).join(", ")})`,
    vP = a => `[${a.map(ps).join(", ")}]`,
    V = R ? vR : vP;
  const B = b => (R ? (b ? "TRUE" : "FALSE") : b ? "True" : "False");
  const nb = x => String(+(+x).toPrecision(15));
  const col = v => (R ? `df[[${rs(v)}]]` : `df[${ps(v)}]`);
  const numE = v => (R ? `num(${col(v)})` : `num(${col(v)}).values`);
  const eqE = (v, l) =>
    R ? `as.numeric(chr(${col(v)}) == ${rs(l)})` : `np.where(chr_(${col(v)}).isna(), np.nan, (chr_(${col(v)}) == ${ps(l)}).astype(float))`;
  const codeE = (v, lv) =>
    R
      ? `match(chr(${col(v)}), ${vR(lv)}) - 1`
      : `chr_(${col(v)}).map({${lv.map((l, q) => `${ps(l)}: ${q}`).join(", ")}}).astype(float).values`;
  const outE = Y => (Y.bin ? eqE(spec.outcome, Y.ev) : numE(spec.outcome));
  const others = (spec.vars || []).filter(v => v !== spec.outcome);
  /** Issue et matrice des facteurs (lignes complètes ; tree : manquants des facteurs conservés). */
  const design = (Y, tree) => {
    const TT = advTerms(data, rows, others);
    const cs = TT.flatMap((tm, i) => tm.cols.map(c => ({ ...c, v: tm.v, term: i + 1 })));
    const ex = c => (c.kind === "num" ? numE(c.v) : eqE(c.v, c.lev));
    if (R)
      L.push(
        `y <- ${outE(Y)}${Y.bin ? `   # évènement : ${Y.ev}` : ""}`,
        `X <- cbind(${cs.map(ex).join(",\n           ")})`,
        `colnames(X) <- noms <- ${vR(cs.map(c => c.name))}; terme <- c(${cs.map(c => c.term).join(", ")}); termes <- ${vR(TT.map(x => x.name))}`,
        `ok <- is.finite(y)${tree ? "" : " & rowSums(!is.finite(X)) == 0"}; y <- y[ok]; X <- X[ok, , drop = FALSE]; fam <- ${rs(Y.bin ? "binomial" : "gaussian")}`,
        `cat(length(y), "observations${tree ? "" : " complètes"} ;", ncol(X), "paramètres\\n")`
      );
    else
      L.push(
        `y = ${outE(Y)}${Y.bin ? `   # évènement : ${Y.ev}` : ""}`,
        `X = np.column_stack([${cs.map(ex).join(",\n                     ")}])`,
        `noms = ${vP(cs.map(c => c.name))}; terme = np.array([${cs.map(c => c.term - 1).join(", ")}]); termes = ${vP(TT.map(x => x.name))}`,
        `ok = np.isfinite(y)${tree ? "" : " & np.isfinite(X).all(1)"}; y, X = y[ok], X[ok]; fam = ${ps(Y.bin ? "binomial" : "gaussian")}`,
        `print(len(y), "observations${tree ? "" : " complètes"} ;", X.shape[1], "paramètres")`
      );
    return { TT, cs };
  };

  if (t === "select") {
    const Y = outcomeOf(data, rows, spec.outcome, o);
    const meth = o.method || "step";
    const ratio = Y.bin;
    design(Y, false);
    if (meth === "step") {
      const dir = o.direction || "backward",
        crit = o.crit || "aic";
      const pin = num(o.pEnter) || 0.05,
        pout = num(o.pRemove) || 0.05;
      if (R)
        L.push(
          `s <- step_app(y, X, terme, termes, fam, ${rs(dir)}, ${rs(crit)}, ${pin}, ${pout})   # équivalent, variables en facteurs : step(glm(...), direction = ${rs(dir)}, k = ${crit === "bic" ? "log(n)" : "2"})`,
          `cat("Étapes :", if (length(s$etapes)) paste(s$etapes, collapse = ", ") else "aucune", "\\nVariables retenues :", paste(termes[s$sel], collapse = ", "), "\\n")`,
          `if (length(s$sel)) { k <- terme %in% s$sel; coef_print(fit_glm(y, X[, k, drop = FALSE], fam), noms[k], ${B(ratio)}, ${d}) }`,
          `# Stabilité par bootstrap : voir l'application (rééchantillons tirés par son propre générateur).`
        );
      else
        L.push(
          `sel, etapes = step_app(y, X, terme, termes, fam, ${ps(dir)}, ${ps(crit)}, ${pin}, ${pout})`,
          `print("Étapes :", ", ".join(etapes) or "aucune"); print("Variables retenues :", ", ".join(termes[j] for j in sel))`,
          `if sel: k = np.isin(terme, sel); coef_print(fit_glm(y, X[:, k], fam), [n for n, u in zip(noms, k) if u], ${B(ratio)}, ${d})`,
          `# Stabilité par bootstrap : voir l'application (rééchantillons tirés par son propre générateur).`
        );
    } else if (meth === "rfe") {
      const k = Math.round(num(o.k) || 5);
      if (R)
        L.push(
          `Z <- scale(X) * sqrt(nrow(X) / (nrow(X) - 1))   # standardisation (écart-type en 1/n)`,
          `r <- rfe_app(Z, y, fam, ${k})`,
          `print(data.frame(Variables = seq_along(r$score), Score = fmt_n(r$score, 3), Ecart_type = fmt_n(r$sd, 3)), row.names = FALSE)`,
          `cat("Variables retenues :", paste(noms[r$sel], collapse = ", "), "\\n"); coef_print(fit_glm(y, X[, r$sel, drop = FALSE], fam), noms[r$sel], ${B(ratio)}, ${d})`,
          `# Plis tirés par un autre générateur que l'application : sélection identique ou très proche.`
        );
      else
        L.push(
          `from sklearn.feature_selection import RFECV`,
          `from sklearn.linear_model import LogisticRegression, LinearRegression`,
          `Z = (X - X.mean(0)) / X.std(0); f = plis(y, ${k}, fam == "binomial"); cv = [(np.where(f != q)[0], np.where(f == q)[0]) for q in range(${k})]`,
          `r = RFECV(LogisticRegression(C=np.inf, max_iter=10000, tol=1e-10) if fam == "binomial" else LinearRegression(), step=1, cv=cv, scoring="roc_auc" if fam == "binomial" else "r2").fit(Z, y)`,
          `print(pd.DataFrame({"Variables": np.arange(1, X.shape[1] + 1), "Score": [fmt_n(v, 3) for v in r.cv_results_["mean_test_score"]], "Écart-type": [fmt_n(v, 3) for v in r.cv_results_["std_test_score"]]}).to_string(index=False))`,
          `k = r.support_; print("Variables retenues :", ", ".join(n for n, u in zip(noms, k) if u)); coef_print(fit_glm(y, X[:, k], fam), [n for n, u in zip(noms, k) if u], ${B(ratio)}, ${d})`,
          `# Plis tirés par un autre générateur que l'application : sélection identique ou très proche.`
        );
    } else {
      const alpha = RR.alpha ?? (meth === "lasso" ? 1 : 0.5);
      const lam = RR.lambda;
      L.push(
        `${R ? "lam" : "lam"} ${R ? "<-" : "="} ${nb(lam)}; alpha ${R ? "<-" : "="} ${nb(alpha)}   # λ choisi par l'application (validation croisée, règle ${(o.lrule || "1se") === "min" ? "λ_min" : "λ_1se"})`
      );
      if (R)
        L.push(
          `e <- enet_app(X, y, fam, alpha, lam); k <- e$beta != 0`,
          `print(data.frame(Variable = noms, ${ratio ? "OR_penalise = fmt_n(exp(e$beta), 3)" : `beta_penalise = fmt_n(e$beta, ${d + 1})`}, Retenue = ifelse(k, "Oui", "Non"), check.names = FALSE), right = FALSE, row.names = FALSE)`,
          `if (any(k)) { cat("\\nModèle final non pénalisé sur les variables retenues :\\n"); coef_print(fit_glm(y, X[, k, drop = FALSE], fam), noms[k], ${B(ratio)}, ${d}) }`,
          `if (requireNamespace("glmnet", quietly = TRUE)) { set.seed(20240101); cv <- glmnet::cv.glmnet(X, y, family = fam, alpha = alpha, nfolds = ${Math.round(num(o.k) || (rows.length > 20000 ? 5 : 10))}); cat("glmnet (autres plis) : λ_min =", signif(cv$lambda.min, 4), "; λ_1se =", signif(cv$lambda.1se, 4), "\\n") }`
        );
      else
        L.push(
          `b0, beta = enet_app(X, y, fam, alpha, lam); k = beta != 0   # équivalent scikit-learn : ElasticNet(alpha=λ, l1_ratio=α) ou LogisticRegression(l1_ratio=α, C=1/(nλ), solver="saga") sur variables standardisées`,
          `print(pd.DataFrame({"Variable": noms, ${ratio ? `"OR pénalisé": [fmt_n(np.exp(b), 3) for b in beta]` : `"β pénalisé": [fmt_n(b, ${d + 1}) for b in beta]`}, "Retenue": ["Oui" if u else "Non" for u in k]}).to_string(index=False))`,
          `if k.any(): print("\\nModèle final non pénalisé sur les variables retenues :"); coef_print(fit_glm(y, X[:, k], fam), [n for n, u in zip(noms, k) if u], ${B(ratio)}, ${d})`
        );
    }
  } else if (t === "predict") {
    const Y = outcomeOf(data, rows, spec.outcome, o);
    const mod = o.model || "lasso";
    const tree = mod === "rf" || mod === "gb";
    const ratio = Y.bin;
    design(Y, tree);
    const K = Math.round(num(o.k) || (rows.length > 20000 ? 5 : 10));
    const lab = mod === "rf" ? "Hors sac (OOB)" : `Validation croisée (${K} plis)`;
    const st0 = L.length;
    if (mod === "glm" || mod === "firth") {
      if (R)
        L.push(
          mod === "firth"
            ? `X1 <- cbind(1, X); F <- firth_tab(X1, y); e <- exp(F$tab[, 1:3, drop = FALSE]); k <- adec(e[, 2], e[, 3], 2)\nprint(data.frame(Variable = noms, OR = mapply(fmt_n, e[, 1], k), IC95 = paste0("[", mapply(fmt_n, e[, 2], k), " ; ", mapply(fmt_n, e[, 3], k), "]"), p = fmt_p(F$tab[, 4]), check.names = FALSE), right = FALSE, row.names = FALSE)   # logistf::logistf(y ~ X) donne les mêmes estimations\napp <- plogis(drop(X1 %*% F$fit$b)); lb0 <- F$fit$b[1]; lb <- F$fit$b[-1]`
            : `m <- fit_glm(y, X, fam); coef_print(m, noms, ${B(ratio)}, ${d}); app <- unname(fitted(m)); lb0 <- unname(coef(m)[1]); lb <- unname(coef(m)[-1])`,
          `f <- plis(y, ${K}, ${B(Y.bin)}); oof <- rep(NA, length(y))`,
          `for (q in 1:${K}) { tr <- f != q; b <- ${mod === "firth" ? "firth_app(cbind(1, X[tr, , drop = FALSE]), y[tr])$b" : "coef(fit_glm(y[tr], X[tr, , drop = FALSE], fam))"}; eta <- drop(cbind(1, X[!tr, , drop = FALSE]) %*% b); oof[!tr] <- ${Y.bin ? "plogis(eta)" : "eta"} }`
        );
      else
        L.push(
          mod === "firth"
            ? `X1 = np.column_stack([np.ones(len(y)), X]); b, tab = firth_tab(X1, y); e = np.exp(tab[:, :3]); k = [adec(a, c, 2) for a, c in zip(e[:, 1], e[:, 2])]\nprint(pd.DataFrame({"Variable": noms, "OR": [fmt_n(v, j) for v, j in zip(e[:, 0], k)], "IC95": [f"[{fmt_n(a, j)} ; {fmt_n(c, j)}]" for a, c, j in zip(e[:, 1], e[:, 2], k)], "p": [fmt_p(v) for v in tab[:, 3]]}).to_string(index=False))\napp = 1 / (1 + np.exp(-X1 @ b)); lb0, lb = b[0], b[1:]`
            : `m = fit_glm(y, X, fam); coef_print(m, noms, ${B(ratio)}, ${d}); app = np.asarray(m.fittedvalues); lb0, lb = np.asarray(m.params)[0], np.asarray(m.params)[1:]`,
          `f = plis(y, ${K}, ${B(Y.bin)}); oof = np.full(len(y), np.nan)`,
          `for q in range(${K}):`,
          `    tr = f != q; b = ${mod === "firth" ? "firth_app(np.column_stack([np.ones(tr.sum()), X[tr]]), y[tr])[0]" : "np.asarray(fit_glm(y[tr], X[tr], fam).params)"}; eta = b[0] + X[~tr] @ b[1:]; oof[~tr] = ${Y.bin ? "1 / (1 + np.exp(-eta))" : "eta"}`
        );
    } else if (["ridge", "lasso", "enet"].includes(mod)) {
      const alpha = RR.alpha ?? (mod === "ridge" ? 0 : mod === "lasso" ? 1 : 0.5);
      L.push(
        `lam ${R ? "<-" : "="} ${nb(RR.lambda)}; alpha ${R ? "<-" : "="} ${nb(alpha)}   # λ choisi par l'application (validation croisée, règle ${(o.lrule || "min") === "1se" ? "λ_1se" : "λ_min"})`
      );
      if (R)
        L.push(
          `e <- enet_app(X, y, fam, alpha, lam); eta <- e$b0 + drop(X %*% e$beta); app <- ${Y.bin ? "plogis(eta)" : "eta"}; lb0 <- e$b0; lb <- e$beta`,
          `print(data.frame(Variable = noms, ${ratio ? "OR_penalise" : "beta_penalise"} = ifelse(e$beta == 0, "0 (écartée)", fmt_n(${ratio ? "exp(e$beta)" : "e$beta"}, 3)), check.names = FALSE), right = FALSE, row.names = FALSE)`,
          `f <- plis(y, ${K}, ${B(Y.bin)}); oof <- rep(NA, length(y))`,
          `for (q in 1:${K}) { tr <- f != q; ee <- enet_app(X[tr, , drop = FALSE], y[tr], fam, alpha, lam); eta <- ee$b0 + drop(X[!tr, , drop = FALSE] %*% ee$beta); oof[!tr] <- ${Y.bin ? "plogis(eta)" : "eta"} }`
        );
      else
        L.push(
          `b0, beta = enet_app(X, y, fam, alpha, lam); eta = b0 + X @ beta; app = ${Y.bin ? "1 / (1 + np.exp(-eta))" : "eta"}; lb0, lb = b0, beta`,
          `print(pd.DataFrame({"Variable": noms, ${ratio ? `"OR pénalisé"` : `"β pénalisé"`}: ["0 (écartée)" if b == 0 else fmt_n(${ratio ? "np.exp(b)" : "b"}, 3) for b in beta]}).to_string(index=False))`,
          `f = plis(y, ${K}, ${B(Y.bin)}); oof = np.full(len(y), np.nan)`,
          `for q in range(${K}):`,
          `    tr = f != q; c0, cb = enet_app(X[tr], y[tr], fam, alpha, lam); eta = c0 + X[~tr] @ cb; oof[~tr] = ${Y.bin ? "1 / (1 + np.exp(-eta))" : "eta"}`
        );
    } else if (mod === "rf") {
      const pr = RR.rfPar || { nTrees: 300, mtry: 2, minLeaf: Y.bin ? 1 : 5 };
      const sd = pr.seed || 20240101;
      if (R)
        L.push(
          `Xf <- randomForest::na.roughfix(X)   # randomForest n'accepte pas les manquants : médiane (l'application oriente les manquants dans chaque arbre)`,
          `set.seed(${sd}); m <- randomForest::randomForest(x = Xf, y = ${Y.bin ? "factor(y, levels = 0:1)" : "y"}, ntree = ${pr.nTrees}, mtry = ${pr.mtry}, nodesize = ${pr.minLeaf}${pr.maxDepth ? `, maxnodes = ${2 ** Math.min(20, pr.maxDepth)}   # randomForest limite le nombre de feuilles (2^profondeur), pas la profondeur` : ""}, importance = TRUE)`,
          Y.bin ? `oof <- m$votes[, "1"]; app <- predict(m, Xf, type = "prob")[, "1"]` : `oof <- m$predicted; app <- predict(m, Xf)`,
          `imp <- randomForest::importance(m, type = 1)[, 1]; print(data.frame(Predicteur = noms, Importance = fmt_n(imp, 3), Rang = rank(-imp, ties.method = "first"))[order(-imp), ], row.names = FALSE)   # importance par permutation hors sac (échelle de randomForest)`
        );
      else
        L.push(
          `from sklearn.ensemble import RandomForest${Y.bin ? "Classifier" : "Regressor"}`,
          `from sklearn.inspection import permutation_importance`,
          `m = RandomForest${Y.bin ? "Classifier" : "Regressor"}(n_estimators=${pr.nTrees}, max_features=${pr.mtry}, min_samples_leaf=${pr.minLeaf}${pr.maxDepth ? `, max_depth=${pr.maxDepth}` : ""}, oob_score=True, random_state=${sd}).fit(X, y)   # manquants gérés par les arbres (scikit-learn ≥ 1.4)`,
          Y.bin ? `oof = m.oob_decision_function_[:, 1]; app = m.predict_proba(X)[:, 1]` : `oof = m.oob_prediction_; app = m.predict(X)`,
          `imp = permutation_importance(m, X, y, scoring=${ps(Y.bin ? "roc_auc" : "neg_mean_squared_error")}, n_repeats=5, random_state=20240101).importances_mean   # sur les données d'apprentissage (l'application : hors sac)`,
          `o_ = np.argsort(-imp); print(pd.DataFrame({"Prédicteur": np.array(noms)[o_], "Importance": [fmt_n(v, 4) for v in imp[o_]], "Rang": np.arange(1, len(imp) + 1)}).to_string(index=False))`
        );
    } else {
      const g = {
        lambda: 1,
        gamma: 0,
        minChildWeight: 1,
        subsample: 1,
        colsample: 1,
        seed: 20240101,
        ...(RR.gbPar || { nTrees: 200, eta: 0.1, maxDepth: 3 })
      };
      const smp = g.subsample < 1 || g.colsample < 1;
      if (g.nMax)
        L.push(
          (R ? "# " : "# ") +
            T(
              `Nombre d'arbres (${g.nTrees}) choisi par l'application par validation croisée (arrêt précoce, au plus ${g.nMax}) ; repris tel quel ici.`,
              `Number of trees (${g.nTrees}) chosen by the app by cross-validation (early stopping).`
            )
        );
      const par = R
        ? `list(objective = ${rs(Y.bin ? "binary:logistic" : "reg:squarederror")}, eta = ${g.eta}, max_depth = ${g.maxDepth}, lambda = ${g.lambda}, min_child_weight = ${g.minChildWeight}, gamma = ${g.gamma}${smp ? `, subsample = ${g.subsample}, colsample_bytree = ${g.colsample}` : ""}, tree_method = "exact")`
        : `dict(n_estimators=${g.nTrees}, learning_rate=${g.eta}, max_depth=${g.maxDepth}, reg_lambda=${g.lambda}, min_child_weight=${g.minChildWeight}, gamma=${g.gamma}${smp ? `, subsample=${g.subsample}, colsample_bytree=${g.colsample}, random_state=${g.seed}` : ""}, tree_method="exact")`;
      if (smp)
        L.push(
          "# " +
            T(
              "Sous-échantillonnage aléatoire : le générateur d'XGBoost diffère de celui de l'application, les valeurs sont proches mais non identiques.",
              "Random subsampling: XGBoost's generator differs from the app's; values close, not identical."
            )
        );
      if (R)
        L.push(
          `${smp ? `set.seed(${g.seed}); ` : ""}gb <- function(Xa, ya) xgboost::xgb.train(params = c(${par}, base_score = mean(ya)), data = xgboost::xgb.DMatrix(Xa, label = ya, missing = NA), nrounds = ${g.nTrees}, verbose = 0)   # même algorithme exact que l'application (prédictions identiques sans données manquantes, proches sinon)`,
          `m <- gb(X, y); app <- predict(m, xgboost::xgb.DMatrix(X, missing = NA)); f <- plis(y, ${K}, ${B(Y.bin)}); oof <- rep(NA, length(y))`,
          `for (q in 1:${K}) { tr <- f != q; oof[!tr] <- predict(gb(X[tr, , drop = FALSE], y[tr]), xgboost::xgb.DMatrix(X[!tr, , drop = FALSE], missing = NA)) }`,
          `im <- xgboost::xgb.importance(feature_names = noms, model = m); print(data.frame(Predicteur = im$Feature, Importance = fmt_n(im$Gain, 3)), row.names = FALSE)   # part du gain total`
        );
      else
        L.push(
          `import xgboost as xgb`,
          `gb = lambda Xa, ya: xgb.${Y.bin ? 'XGBClassifier(objective="binary:logistic"' : 'XGBRegressor(objective="reg:squarederror"'}, base_score=ya.mean(), **${par}).fit(Xa, ya)   # même algorithme exact que l'application (prédictions identiques sans données manquantes, proches sinon)`,
          `pred = lambda m, Xa: m.${Y.bin ? "predict_proba(Xa)[:, 1]" : "predict(Xa)"}`,
          `m = gb(X, y); app = pred(m, X); f = plis(y, ${K}, ${B(Y.bin)}); oof = np.full(len(y), np.nan)`,
          `for q in range(${K}): tr = f != q; oof[~tr] = pred(gb(X[tr], y[tr]), X[~tr])`,
          `g = m.get_booster().get_score(importance_type="total_gain"); imp = np.array([g.get(f"f{j}", 0.0) for j in range(X.shape[1])]); imp /= imp.sum(); o_ = np.argsort(-imp)`,
          `print(pd.DataFrame({"Prédicteur": np.array(noms)[o_], "Importance (part du gain)": [fmt_n(v, 3) for v in imp[o_]], "Rang": np.arange(1, len(imp) + 1)}).to_string(index=False))`
        );
    }
    if (R)
      L.push(
        `ko <- is.finite(oof); perf_print(${Y.bin ? "perf_bin(y, app)" : `perf_reg(y, app, ${d})`}, ${Y.bin ? "perf_bin(y[ko], oof[ko])" : `perf_reg(y[ko], oof[ko], ${d})`}, ${rs(lab)})`,
        `# Performance apparente optimiste ; plis de validation croisée tirés par un autre générateur que l'application (valeurs proches, non identiques).`
      );
    const lin = !tree;
    const PS = RR._model && RR._model.PS;
    const PTs = RR._model && RR._model.PTerms;
    const shapOn = o.shap !== false,
      dcaOn = Y.bin && o.dca !== false;
    const ptsTerms =
      PS && PTs
        ? PTs.map((t, i) =>
            t.type === "cont"
              ? R
                ? `list(type = "cont", col = ${t.col + 1}, cuts = c(${PS.terms[i].cuts.map(nb).join(", ")}))`
                : `{"type": "cont", "col": ${t.col}, "cuts": [${PS.terms[i].cuts.map(nb).join(", ")}]}`
              : R
                ? `list(type = "cat", cols = ${t.col + 1}:${t.col + t.k})`
                : `{"type": "cat", "cols": list(range(${t.col}, ${t.col + t.k}))}`
          )
        : null;
    const ptsLabs = PS ? PS.terms.map(t => [t.name.replace(/ \(par .*\)$/, ""), t.cats.map(c2 => c2.lab)]) : null;
    if (R) {
      if (shapOn)
        L.push(
          lin
            ? `Mu <- colMeans(X); phi <- sweep(X, 2, Mu) * rep(lb, each = nrow(X)); cat("SHAP (modèle linéaire, exact) : base =", fmt_n(lb0 + sum(lb * Mu), 3), "\n")`
            : mod === "gb"
              ? `phi <- predict(m, xgboost::xgb.DMatrix(X, missing = NA), predcontrib = TRUE)[, seq_len(ncol(X)), drop = FALSE]   # TreeSHAP exact (xgboost)`
              : `phi <- NULL; cat("SHAP d'une forêt : paquets treeshap ou fastshap (non utilisés ici)\n")`,
          `if (!is.null(phi)) { sh <- colMeans(abs(phi)); o_ <- order(-sh); print(data.frame(Predicteur = noms[o_], SHAP_moyen_abs = fmt_n(sh[o_], 3)), row.names = FALSE, right = FALSE) }`
        );
      if (dcaOn)
        L.push(
          `print(dca_app(y[ko], oof[ko], c(0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5)), row.names = FALSE)   # courbe de décision sur les prédictions hors pli`
        );
      if (ptsTerms)
        L.push(
          `S_ <- points_app(lb0, lb, X, list(${ptsTerms.join(", ")}), ${Math.round(num(o.ptsMax) || 20)})   # score à points (Sullivan), classes de l'application`,
          `labs_ <- list(${ptsLabs.map(x => `list(${rs(x[0])}, ${vR(x[1])})`).join(", ")})`,
          `for (i in seq_along(labs_)) print(data.frame(Variable = c(labs_[[i]][[1]], rep("", length(labs_[[i]][[2]]) - 1)), Classe = labs_[[i]][[2]], Points = S_$points[[i]]), row.names = FALSE, right = FALSE)`,
          `cat("1 point =", fmt_n(S_$B, 3), "log-odds ; AUC du score :", fmt_n(auc_ci(S_$score, y)[1], 3), "\n"); print(S_$risk, row.names = FALSE)`
        );
    }
    if (R && tree) {
      const pkg = mod === "rf" ? "randomForest" : "xgboost";
      L.splice(st0, 0, `if (requireNamespace(${rs(pkg)}, quietly = TRUE)) {`);
      L.push(`} else cat("Package ${pkg} absent : install.packages('${pkg}') puis relancer ce bloc\n")`);
    }
    if (!R)
      L.push(
        `ko = np.isfinite(oof); perf_print(${Y.bin ? "perf_bin(y, app)" : `perf_reg(y, app, ${d})`}, ${Y.bin ? "perf_bin(y[ko], oof[ko])" : `perf_reg(y[ko], oof[ko], ${d})`}, ${ps(lab)})`,
        `# Performance apparente optimiste ; plis de validation croisée tirés par un autre générateur que l'application (valeurs proches, non identiques).`
      );
    if (!R) {
      if (shapOn)
        L.push(
          lin
            ? `Mu = X.mean(0); phi = (X - Mu) * lb; print("SHAP (modèle linéaire, exact) : base =", fmt_n(lb0 + Mu @ lb, 3))`
            : mod === "gb"
              ? `phi = m.get_booster().predict(xgb.DMatrix(X), pred_contribs=True)[:, :-1]   # TreeSHAP exact (xgboost)`
              : `try:\n    import shap; phi = shap.TreeExplainer(m).shap_values(X); phi = phi[1] if isinstance(phi, list) else (phi[:, :, 1] if np.ndim(phi) == 3 else phi)   # TreeSHAP (shap)\nexcept Exception as e_: phi = None; print("SHAP d'une forêt : installez shap (", e_, ")")`,
          `if phi is not None: sh = np.abs(phi).mean(0); o_ = np.argsort(-sh); print(pd.DataFrame({"Prédicteur": np.array(noms)[o_], "|SHAP| moyen": [fmt_n(v, 3) for v in sh[o_]]}).to_string(index=False))`
        );
      if (dcaOn)
        L.push(
          `print(dca_app(y[ko], oof[ko], [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5]).to_string(index=False))   # courbe de décision sur les prédictions hors pli`
        );
      if (ptsTerms)
        L.push(
          `S_ = points_app(lb0, lb, X, [${ptsTerms.join(", ")}], ${Math.round(num(o.ptsMax) || 20)})   # score à points (Sullivan), classes de l'application`,
          `labs_ = [${ptsLabs.map(x => `(${ps(x[0])}, ${vP(x[1])})`).join(", ")}]`,
          `for (nm, cl), q in zip(labs_, S_["points"]): print(pd.DataFrame({"Variable": [nm] + [""] * (len(cl) - 1), "Classe": cl, "Points": q}).to_string(index=False))`,
          `print("1 point =", fmt_n(S_["B"], 3), "log-odds ; AUC du score :", fmt_n(auc_ci(S_["score"].astype(float), y)[0], 3)); print(S_["risk"].to_string(index=False))`
        );
    }
  } else if (t === "cluster") {
    const methods = (o.methods && o.methods.length ? o.methods : ["kmeans"]).filter(m => CLMETH[m]);
    const vars = spec.vars;
    const k = RR.cluster.kUsed || RR.cluster.k;
    const link = o.linkage || "ward";
    const eps = RR.cluster.eps;
    const minPts = Math.round(num(o.minPts) || 5);
    const info = vars.map(v => ({
      v,
      cont: vNature(data, v) === "continue",
      lab: vLabel(data, v),
      lv:
        vNature(data, v) === "continue"
          ? null
          : (() => {
              const vi = varInfo(data, v);
              return levels(
                vi.table,
                vi.col,
                rows.map(r => ({ [vi.col]: r[v] }))
              );
            })()
    }));
    const mixed = info.some(f => !f.cont);
    if (R) {
      L.push(
        `V <- data.frame(${info.map(f => `${rs(f.lab)} = ${f.cont ? numE(f.v) : `factor(chr(${col(f.v)}), levels = ${vR(f.lv)})`}`).join(",\n                ")}, check.names = FALSE)`,
        `V <- V[complete.cases(V), , drop = FALSE]; n <- nrow(V); cat(n, "observations complètes\\n")`,
        `Z <- do.call(cbind, lapply(V, function(x) if (is.numeric(x)) matrix(scale(x)) else sapply(levels(x), function(l) as.numeric(x == l))))   # numériques centrées-réduites ; modalités en indicatrices 0/1`,
        `k <- ${k}   # nombre de groupes retenu par l'application${num(o.k) >= 2 ? "" : " (silhouette maximale, ou BIC pour le mélange gaussien)"}`,
        mixed ? `D <- daisy(V, metric = "gower")   # distance de Gower (variables mixtes)` : `D <- dist(Z)`,
        `res <- list()`
      );
      methods.forEach(m =>
        L.push(
          {
            kmeans: `set.seed(20240101); res[["k-means"]] <- kmeans(Z, k, nstart = 10, iter.max = 100)$cluster`,
            hclust: `res[["hiérarchique"]] <- cutree(hclust(dist(Z), method = ${rs(link === "ward" ? "ward.D2" : link)}), k)`,
            gmm: `if (requireNamespace("mclust", quietly = TRUE)) res[["mélange gaussien"]] <- mclust::Mclust(Z, G = k, modelNames = "VVV", verbose = FALSE)$classification else cat("Mélange gaussien : installez le package mclust\\n")`,
            pam: `res[["k-médoïdes (PAM)"]] <- pam(${mixed ? "D" : "Z"}, k${mixed ? ", diss = TRUE" : ""})$clustering`,
            dbscan: `res[["DBSCAN"]] <- ${`if (requireNamespace("dbscan", quietly = TRUE)) dbscan::dbscan(Z, eps = ${nb(eps)}, minPts = ${minPts})$cluster else dbscan_app(Z, ${nb(eps)}, ${minPts})`}   # ε retenu par l'application ; 0 = bruit`
          }[m]
        )
      );
      L.push(
        `res <- lapply(res, renum); l0 <- res[[1]]`,
        `cmp <- do.call(rbind, lapply(names(res), function(m) { l <- res[[m]]; q <- ch_db(Z, l); s <- if (length(unique(l[l > 0])) > 1) mean(silhouette(l[l > 0], as.dist(as.matrix(D)[l > 0, l > 0]))[, 3]) else NA`,
        `  data.frame(Methode = m, Groupes = length(unique(l[l > 0])), Effectifs = paste(table(l[l > 0]), collapse = " / "), Bruit = sum(l == 0), Silhouette = fmt_n(s, 3), CH = fmt_n(q[1], 1), DB = fmt_n(q[2], 3), ARI = if (identical(l, l0)) "—" else fmt_n(ari(l0, l), 3)) }))`,
        `print(cmp, row.names = FALSE, right = FALSE)`,
        `gn <- paste("Groupe", sort(unique(l0[l0 > 0]))); mk <- function(v, M, p) { d <- data.frame(v, M, p, stringsAsFactors = FALSE); names(d) <- c("Variable", gn, "p"); d }`,
        `prof <- do.call(rbind, lapply(names(V), function(v) { x <- V[[v]]; G <- split(x[l0 > 0], factor(l0[l0 > 0]))`,
        `  if (is.numeric(x)) mk(v, t(sapply(G, function(z) paste(fmt_n(mean(z), 1), "±", fmt_n(sd(z), 1)))), fmt_p(kruskal.test(x[l0 > 0], factor(l0[l0 > 0]))$p.value))`,
        `  else { tb <- table(x[l0 > 0], l0[l0 > 0]); mk(paste(v, levels(x), sep = " = "), matrix(sprintf("%d (%s)", tb, fmt_n(100 * prop.table(tb, 2), 1)), nrow(tb)), c(fmt_p(tab_test(tb)$p), rep("", nrow(tb) - 1))) } }))`,
        `print(prof, row.names = FALSE, right = FALSE)   # p descriptifs : groupes construits sur ces variables`,
        `pc <- prcomp(Z); vr <- pc$sdev^2 / sum(pc$sdev^2); cat("ACP : CP1", fmt_n(100 * vr[1], 1), "% ; CP2", fmt_n(100 * vr[2], 1), "% ; CP3", fmt_n(100 * vr[3], 1), "%\\n")`,
        `dd <- data.frame(CP1 = pc$x[, 1], CP2 = pc$x[, 2], Groupe = factor(ifelse(l0 > 0, paste("Groupe", l0), "bruit")))`,
        `p <- ggplot(dd, aes(CP1, CP2, colour = Groupe)) + geom_point(size = 1, alpha = .65) + stat_ellipse(type = "norm", level = .95) + labs(x = paste0("CP1 (", fmt_n(100 * vr[1], 1), " %)"), y = paste0("CP2 (", fmt_n(100 * vr[2], 1), " %)")) + theme_classic(base_size = 9)`,
        `ggsave("clusters_acp.png", p, width = 160, height = 120, units = "mm", dpi = 300)`
      );
      if ((o.proj || "both") !== "pca")
        L.push(
          `if (requireNamespace("uwot", quietly = TRUE)) { set.seed(20240101); U <- uwot::umap(Z, n_neighbors = ${num(o.nn) || 15}, min_dist = ${num(o.minDist) || 0.1})`,
          `  ggsave("clusters_umap.png", ggplot(data.frame(U1 = U[, 1], U2 = U[, 2], Groupe = dd$Groupe), aes(U1, U2, colour = Groupe)) + geom_point(size = 1, alpha = .65) + theme_classic(base_size = 9), width = 160, height = 120, units = "mm", dpi = 300) } else cat("UMAP : installez le package uwot\\n")`
        );
    } else {
      L.push(
        `V = pd.DataFrame({${info.map(f => `${ps(f.lab)}: ${f.cont ? `num(${col(f.v)}).values` : `chr_(${col(f.v)}).values`}`).join(",\n                  ")}}).dropna()`,
        `n = len(V); print(n, "observations complètes")`,
        `cats = {${info
          .filter(f => !f.cont)
          .map(f => `${ps(f.lab)}: ${vP(f.lv)}`)
          .join(", ")}}`,
        `Z = np.column_stack([((V[c] - V[c].mean()) / V[c].std(ddof=1)).values[:, None] if c not in cats else np.column_stack([(V[c] == l).astype(float) for l in cats[c]]) for c in V])   # numériques centrées-réduites ; modalités en indicatrices 0/1`,
        `k = ${k}   # nombre de groupes retenu par l'application${num(o.k) >= 2 ? "" : " (silhouette maximale, ou BIC pour le mélange gaussien)"}`,
        mixed
          ? `D = gower([("cat" if c in cats else "num", V[c].values) for c in V])   # distance de Gower (variables mixtes)`
          : `D = None`,
        `res = {}`
      );
      methods.forEach(m =>
        L.push(
          {
            kmeans: `res["k-means"] = KMeans(k, n_init=10, random_state=20240101).fit_predict(Z)`,
            hclust: `res["hiérarchique"] = AgglomerativeClustering(k, linkage=${ps(link)}).fit_predict(Z)`,
            gmm: `res["mélange gaussien"] = GaussianMixture(k, covariance_type="full", reg_covar=1e-6, n_init=3, random_state=20240101).fit_predict(Z)`,
            pam: `res["k-médoïdes (PAM)"] = pam(${mixed ? "D" : "np.sqrt(((Z[:, None, :] - Z[None, :, :]) ** 2).sum(-1))"}, k)[0]`,
            dbscan: `res["DBSCAN"] = DBSCAN(eps=${nb(eps)}, min_samples=${minPts}).fit_predict(Z)   # ε retenu par l'application ; −1 = bruit`
          }[m]
        )
      );
      L.push(
        `res = {m: renum(l) for m, l in res.items()}; l0 = list(res.values())[0]; rows_ = []`,
        `for m, l in res.items():`,
        `    g = l > 0; s = silhouette_score(D[np.ix_(g, g)], l[g], metric="precomputed") if D is not None and len(set(l[g])) > 1 else silhouette_score(Z[g], l[g]) if len(set(l[g])) > 1 else np.nan`,
        `    rows_.append({"Méthode": m, "Groupes": len(set(l[g])), "Effectifs": " / ".join(str((l == c).sum()) for c in sorted(set(l[g]))), "Bruit": int((l == 0).sum()), "Silhouette": fmt_n(s, 3), "CH": fmt_n(calinski_harabasz_score(Z[g], l[g]), 1) if len(set(l[g])) > 1 else "—", "DB": fmt_n(davies_bouldin_score(Z[g], l[g]), 3) if len(set(l[g])) > 1 else "—", "ARI": "—" if l is l0 else fmt_n(adjusted_rand_score(l0, l), 3)})`,
        `print(pd.DataFrame(rows_).to_string(index=False))`,
        `G = sorted(set(l0[l0 > 0])); prof = []`,
        `for c in V:`,
        `    if c not in cats: x = V[c].astype(float).values; prof.append([c] + [f"{fmt_n(x[l0 == g].mean(), 1)} ± {fmt_n(x[l0 == g].std(ddof=1), 1)}" for g in G] + [fmt_p(stats.kruskal(*[x[l0 == g] for g in G]).pvalue)])`,
        `    else: tb = np.array([[((V[c].values == lv) & (l0 == g)).sum() for g in G] for lv in cats[c]]); pv = tab_test(tb)[0]; prof += [[f"{c} = {lv}"] + [f"{tb[i, j]} ({fmt_n(100 * tb[i, j] / tb[:, j].sum(), 1)})" for j in range(len(G))] + [fmt_p(pv) if i == 0 else ""] for i, lv in enumerate(cats[c])]`,
        `print(pd.DataFrame(prof, columns=["Variable"] + [f"Groupe {g}" for g in G] + ["p"]).to_string(index=False))   # p descriptifs : groupes construits sur ces variables`,
        `from sklearn.decomposition import PCA`,
        `pca = PCA().fit(Z); S_ = pca.transform(Z); vr = pca.explained_variance_ratio_; print("ACP :", ", ".join(f"CP{i + 1} {fmt_n(100 * v, 1)} %" for i, v in enumerate(vr[:3])))`,
        `def nuage(xy, fichier, ax_):`,
        `    fig, ax = plt.subplots(figsize=(6.3, 4.7))`,
        `    for g in sorted(set(l0)): ax.scatter(xy[l0 == g, 0], xy[l0 == g, 1], s=6, alpha=.65, label=f"Groupe {g}" if g else "bruit")`,
        `    ax.set_xlabel(ax_[0]); ax.set_ylabel(ax_[1]); ax.legend(frameon=False, fontsize=7); fig.savefig(fichier, dpi=300, bbox_inches="tight"); plt.close(fig)`,
        `nuage(S_, "clusters_acp.png", [f"CP1 ({fmt_n(100 * vr[0], 1)} %)", f"CP2 ({fmt_n(100 * vr[1], 1)} %)"])`
      );
      if ((o.proj || "both") !== "pca")
        L.push(
          `try:`,
          `    import umap; nuage(umap.UMAP(n_neighbors=${num(o.nn) || 15}, min_dist=${num(o.minDist) || 0.1}, random_state=20240101).fit_transform(Z), "clusters_umap.png", ["UMAP 1", "UMAP 2"])`,
          `except ImportError: print("UMAP : installez umap-learn")`
        );
    }
    L.push(
      R
        ? `# Graines différentes de l'application : partitions identiques ou très proches (étiquettes renumérotées du plus grand au plus petit groupe).`
        : `# Graines différentes de l'application : partitions identiques ou très proches (étiquettes renumérotées du plus grand au plus petit groupe).`
    );
  } else if (t === "impute") {
    const th = { low: num(o.low) || 5, high: num(o.high) || 40 };
    const mincor = isFinite(num(o.mincor)) ? num(o.mincor) : 0.1,
      minpuc = isFinite(num(o.minpuc)) ? num(o.minpuc) : 0.25;
    const m = Math.max(2, Math.min(50, Math.round(num(o.m) || 5)));
    const maxit = Math.round(num(o.maxit) || 10);
    const info = spec.vars
      .map(v => {
        const nat = vNature(data, v);
        const vi = varInfo(data, v);
        const lv =
          nat === "continue"
            ? null
            : levels(
                vi.table,
                vi.col,
                rows.map(r => ({ [vi.col]: r[v] }))
              );
        const type = nat === "continue" ? "cont" : lv.length === 2 ? "bin" : lv.length <= 12 ? "cat" : null;
        return { v, lab: vLabel(data, v), lv, type };
      })
      .filter(f => f.type);
    const targets = o.targets && o.targets.length ? o.targets : spec.vars;
    const tg = info.map((f, j) => (targets.includes(f.v) ? j : -1)).filter(j => j >= 0);
    if (R)
      L.push(
        `X <- data.frame(${info.map(f => `${rs(f.lab)} = ${f.type === "cont" ? numE(f.v) : codeE(f.v, f.lv)}`).join(",\n                ")}, check.names = FALSE)   # qualitatives codées 0, 1, … dans l'ordre des modalités`,
        `types <- ${vR(info.map(f => f.type))}; modal <- list(${info.map(f => (f.lv ? vR(f.lv) : "NULL")).join(", ")}); n <- nrow(X); pct <- 100 * colMeans(is.na(X))`,
        `nb <- types != "cat"; li <- if (sum(nb) >= 2) little_mcar(X[, nb, drop = FALSE]) else NULL`,
        `if (!is.null(li)) cat("Test MCAR de Little (", li$motifs, " motifs) : d² = ", fmt_n(li$d2, 2), ", ", li$df, " ddl, p = ", fmt_p(li$p), "\\n", sep = "")`,
        `pred <- quickpred_app(X, ${mincor}, ${minpuc}); out <- NULL`,
        `for (j in seq_along(X)) { R <- is.na(X[[j]]); mec <- "—"`,
        `  if (any(R)) { pv <- sapply(setdiff(seq_along(X), j), function(k) { x <- X[[k]]; if (types[k] == "cont") { a <- x[R & is.finite(x)]; b <- x[!R & is.finite(x)]; if (length(a) < 3 || length(b) < 3) NA else mw_test(a, b)$p.value } else { tb <- table(factor(R, levels = c(TRUE, FALSE)), x); if (ncol(tb) < 2) NA else tab_test(tb)$p } })`,
        `    pa <- p.adjust(ifelse(is.na(pv), 1, pv), "holm"); pa[is.na(pv)] <- NA; lies <- names(X)[setdiff(seq_along(X), j)][which(pa < .05)]`,
        `    mec <- if (length(lies)) paste("MAR probable (liés à", paste(head(lies[order(pv[which(pa < .05)])], 3), collapse = ", "), ")") else if (!is.null(li) && li$p < .05) "MAR possible" else "MCAR plausible" }`,
        `  dec <- if (pct[j] == 0) "complète" else if (pct[j] > ${th.high}) "ne pas imputer (> ${th.high} %)" else if (pct[j] <= ${th.low} && mec == "MCAR plausible") "cas complets acceptables" else "imputation multiple"`,
        `  out <- rbind(out, data.frame(Variable = names(X)[j], Manquants = sprintf("%d (%s)", sum(R), fmt_n(pct[j], 1)), Mecanisme = mec, Decision = dec, Predicteurs = if (any(R)) paste(names(X)[pred[[j]]], collapse = ", ") else "—", check.names = FALSE)) }`,
        `print(out, row.names = FALSE, right = FALSE)   # Holm sur les comparaisons manquant / renseigné ; MNAR non testable`,
        `imp <- mi_simple(X, types, m = ${m}, maxit = ${maxit}, pred = pred)   # équations chaînées (PMM, logistique, multinomiale) avec la matrice de prédicteurs ; mice::mice(X, m = ${m}, predictorMatrix = ...) équivalent`,
        `for (j in c(${tg.map(j => j + 1).join(", ")})) if (any(is.na(X[[j]])) && pct[j] <= ${th.high}) { v <- unlist(lapply(imp, function(d) d[[j]][is.na(X[[j]])]))`,
        `  cat(names(X)[j], ": observé", if (types[j] == "cont") paste(fmt_n(mean(X[[j]], na.rm = TRUE), 1), "±", fmt_n(sd(X[[j]], na.rm = TRUE), 1)) else paste0(modal[[j]][2], " ", fmt_n(100 * mean(X[[j]] == 1, na.rm = TRUE), 1), " %"), "; imputé", if (types[j] == "cont") paste(fmt_n(mean(v), 1), "±", fmt_n(sd(v), 1)) else paste0(modal[[j]][2], " ", fmt_n(100 * mean(v == 1), 1), " %"), "\\n") }`,
        `write.csv(imp[[1]], "donnees_imputees_jeu1.csv", row.names = FALSE)   # pour l'inférence : analyser les ${m} jeux et combiner par les règles de Rubin (rubin())`
      );
    else
      L.push(
        `X = {${info.map(f => `${ps(f.lab)}: ${f.type === "cont" ? numE(f.v) : codeE(f.v, f.lv)}`).join(",\n     ")}}   # qualitatives codées 0, 1, … dans l'ordre des modalités`,
        `types = ${vP(info.map(f => f.type))}; modal = [${info.map(f => (f.lv ? vP(f.lv) : "None")).join(", ")}]; cols = list(X); ty = dict(zip(cols, types)); n = len(X[cols[0]]); pct = {c: 100 * np.isnan(X[c]).mean() for c in cols}`,
        `nb = [c for c in cols if ty[c] != "cat"]; li = little_mcar(np.column_stack([X[c] for c in nb])) if len(nb) >= 2 else None`,
        `if li: print(f"Test MCAR de Little ({li['motifs']} motifs) : d² = {fmt_n(li['d2'], 2)}, {li['df']} ddl, p = {fmt_p(li['p'])}")`,
        `pred = quickpred_app(X, ${mincor}, ${minpuc}); out = []`,
        `from statsmodels.stats.multitest import multipletests`,
        `for j in cols:`,
        `    R = np.isnan(X[j]); mec = "—"`,
        `    if R.any():`,
        `        oth = [k for k in cols if k != j]; pv = []`,
        `        for k in oth:`,
        `            x = X[k]`,
        `            if ty[k] == "cont": a, b = x[R & np.isfinite(x)], x[~R & np.isfinite(x)]; pv.append(stats.mannwhitneyu(a, b, alternative="two-sided").pvalue if len(a) >= 3 and len(b) >= 3 else np.nan)`,
        `            else: f = np.isfinite(x); tb = pd.crosstab(R[f], x[f]).values; pv.append(tab_test(tb)[0] if tb.shape[1] >= 2 and tb.shape[0] == 2 else np.nan)`,
        `        pv = np.array(pv); pa = multipletests(np.where(np.isnan(pv), 1, pv), method="holm")[1]; pa[np.isnan(pv)] = np.nan; lies = [oth[i] for i in np.argsort(pv) if pa[i] < .05]`,
        `        mec = f"MAR probable (liés à {', '.join(lies[:3])})" if lies else "MAR possible" if li and li["p"] < .05 else "MCAR plausible"`,
        `    dec = "complète" if pct[j] == 0 else "ne pas imputer (> ${th.high} %)" if pct[j] > ${th.high} else "cas complets acceptables" if pct[j] <= ${th.low} and mec == "MCAR plausible" else "imputation multiple"`,
        `    out.append({"Variable": j, "Manquants": f"{int(R.sum())} ({fmt_n(pct[j], 1)})", "Mécanisme": mec, "Décision": dec, "Prédicteurs": ", ".join(pred[j]) if R.any() else "—"})`,
        `print(pd.DataFrame(out).to_string(index=False))   # Holm sur les comparaisons manquant / renseigné ; MNAR non testable`,
        `imp = mi_simple(X, types, m=${m}, maxit=${maxit}, pred=pred)   # équations chaînées (PMM, logistique, multinomiale) avec la matrice de prédicteurs`,
        `for j in [${tg.map(j => ps(info[j].lab)).join(", ")}]:`,
        `    if np.isnan(X[j]).any() and pct[j] <= ${th.high}:`,
        `        v = np.concatenate([d[j][np.isnan(X[j])] for d in imp]); o_ = X[j][np.isfinite(X[j])]; lv = modal[cols.index(j)]`,
        `        print(j, ": observé", f"{fmt_n(o_.mean(), 1)} ± {fmt_n(o_.std(ddof=1), 1)}" if ty[j] == "cont" else f"{lv[1]} {fmt_n(100 * (o_ == 1).mean(), 1)} %", "; imputé", f"{fmt_n(v.mean(), 1)} ± {fmt_n(v.std(ddof=1), 1)}" if ty[j] == "cont" else f"{lv[1]} {fmt_n(100 * (v == 1).mean(), 1)} %")`,
        `pd.DataFrame(imp[0]).to_csv("donnees_imputees_jeu1.csv", index=False)   # pour l'inférence : analyser les ${m} jeux et combiner par les règles de Rubin (rubin())`
      );
    L.push(
      R
        ? `# Tirages aléatoires différents de l'application : valeurs imputées proches, non identiques.`
        : `# Tirages aléatoires différents de l'application : valeurs imputées proches, non identiques.`
    );
  } else if (t === "subgroup") {
    const surv = o.kind === "surv";
    const vi = varInfo(data, spec.group);
    const tl = levels(
      vi.table,
      vi.col,
      rows.map(r => ({ [vi.col]: r[spec.group] }))
    );
    const trtLv = o.trt && tl.includes(o.trt) ? o.trt : tl.includes("Oui") ? "Oui" : tl[1];
    const Y = surv ? null : outcomeOf(data, rows, spec.outcome, o);
    const kind = surv ? "cox" : Y.bin ? "logit" : "lin";
    if (surv) L.push(...survPrep(spec, data, rows, lang));
    const sg = spec.vars.map(v => {
      const cont = vNature(data, v) === "continue";
      if (cont) return { v, lab: vLabel(data, v), cont, cut: isFinite(num(o.cut)) && spec.vars.length === 1 ? num(o.cut) : null };
      const vi2 = varInfo(data, v);
      return {
        v,
        lab: vLabel(data, v),
        cont,
        lv: levels(
          vi2.table,
          vi2.col,
          rows.map(r => ({ [vi2.col]: r[v] }))
        )
      };
    });
    if (R) {
      L.push(
        `trt <- as.numeric(chr(${col(spec.group)}) == ${rs(trtLv)})   # traité : ${trtLv}`,
        surv
          ? `y <- df$.t; ev <- df$.ev; ok <- is.finite(trt)`
          : `y <- ${outE(Y)}; ok <- is.finite(trt) & is.finite(y)${Y.bin ? `   # évènement : ${Y.ev}` : ""}`,
        `ajuste <- function(i, s = NULL, inter = FALSE) { d <- data.frame(y = y[i], trt = trt[i]); if (!is.null(s)) d$s <- s[i]; f <- if (is.null(s)) ~ trt else if (inter) ~ trt * s else ~ trt + s`,
        `  ${kind === "cox" ? 'd$ev <- ev[i]; coxph(update(f, Surv(y, ev) ~ .), data = d, ties = "efron")' : kind === "logit" ? "glm(update(f, y ~ .), data = d, family = binomial)" : "lm(update(f, y ~ .), data = d)"} }`,
        `effet <- function(m) { b <- coef(m)[["trt"]]; ci <- ${kind === "lin" ? 'confint(m)["trt", ]' : kind === "cox" ? 'b + c(-1, 1) * qnorm(.975) * sqrt(vcov(m)["trt", "trt"])' : 'confint.default(m)["trt", ]'}; e <- ${kind === "lin" ? "c(b, ci)" : "exp(c(b, ci))"}; k <- adec(e[2], e[3], ${kind === "lin" ? d : 2}); sprintf("%s [%s ; %s]", fmt_n(e[1], k), fmt_n(e[2], k), fmt_n(e[3], k)) }`,
        `I <- which(ok); out <- data.frame(Sous_groupe = "Ensemble", Effet = effet(ajuste(I)), p_interaction = "")`
      );
      sg.forEach(s => {
        L.push(
          s.cont
            ? `x <- num(${col(s.v)}); cut <- ${s.cut != null ? nb(s.cut) : "median(x[I], na.rm = TRUE)"}; s <- ifelse(is.finite(x), ifelse(x < cut, paste("<", fmt_n(cut, 1)), paste("≥", fmt_n(cut, 1))), NA); s <- factor(s, levels = c(paste("<", fmt_n(cut, 1)), paste("≥", fmt_n(cut, 1))))`
            : `s <- factor(chr(${col(s.v)}), levels = ${vR(s.lv)})`,
          `J <- I[!is.na(s[I])]; s <- droplevels(factor(s)); red <- ajuste(J, s); full <- ajuste(J, s, TRUE); q <- length(coef(full)) - length(coef(red))`,
          kind === "lin"
            ? `pint <- anova(red, full)[2, "Pr(>F)"]`
            : `pint <- pchisq(2 * (as.numeric(logLik(full)) - as.numeric(logLik(red))), q, lower.tail = FALSE)`,
          `out <- rbind(out, data.frame(Sous_groupe = paste0(${rs(s.lab)}${s.cont ? ', " (seuil : ", fmt_n(cut, 1), ")"' : ""}), Effet = "", p_interaction = fmt_p(pint)))`,
          `for (l in levels(s)) { Jl <- J[s[J] == l]; out <- rbind(out, data.frame(Sous_groupe = paste("  ", l), Effet = if (sum(trt[Jl] == 1) >= 2 && sum(trt[Jl] == 0) >= 2) effet(ajuste(Jl)) else "—", p_interaction = "")) }`
        );
      });
      L.push(
        `names(out)[2] <- ${rs(kind === "cox" ? "HR [IC 95 %]" : kind === "logit" ? "OR [IC 95 %]" : "Différence de moyennes [IC 95 %]")}; print(out, row.names = FALSE, right = FALSE)   # p d'interaction : rapport de vraisemblance${kind === "lin" ? " (F)" : ""} traitement × sous-groupe`
      );
    } else {
      L.push(
        `import statsmodels.api as sm`,
        `trt = np.where(chr_(${col(spec.group)}).isna(), np.nan, (chr_(${col(spec.group)}) == ${ps(trtLv)}).astype(float))   # traité : ${trtLv}`,
        surv
          ? `y = df["_t"].values.astype(float); ev = df["_ev"].values.astype(float); ok = np.isfinite(trt)`
          : `y = ${outE(Y)}; ok = np.isfinite(trt) & np.isfinite(y)${Y.bin ? `   # évènement : ${Y.ev}` : ""}`,
        `def ajuste(i, S=None, inter=False):`,
        `    cols_ = [trt[i]] + ([] if S is None else [S[i][:, q] for q in range(S.shape[1])]) + ([] if S is None or not inter else [S[i][:, q] * trt[i] for q in range(S.shape[1])]); Xm = np.column_stack(cols_)`,
        `    return ${kind === "cox" ? `sm.PHReg(y[i], Xm, status=ev[i], ties="efron").fit()` : kind === "logit" ? `sm.GLM(y[i], sm.add_constant(Xm, has_constant="add"), family=sm.families.Binomial()).fit()` : `sm.OLS(y[i], sm.add_constant(Xm, has_constant="add")).fit()`}`,
        `def effet(m):`,
        `    j = ${kind === "cox" ? 0 : 1}; b = np.asarray(m.params)[j]; ci = np.asarray(m.conf_int())[j]; e = ${kind === "lin" ? "np.r_[b, ci]" : "np.exp(np.r_[b, ci])"}; k = adec(e[1], e[2], ${kind === "lin" ? d : 2}); return f"{fmt_n(e[0], k)} [{fmt_n(e[1], k)} ; {fmt_n(e[2], k)}]"`,
        `I = np.where(ok)[0]; out = [["Ensemble", effet(ajuste(I)), ""]]`
      );
      sg.forEach(s => {
        L.push(
          s.cont
            ? `x = num(${col(s.v)}).values; cut = ${s.cut != null ? nb(s.cut) : "np.nanmedian(x[I])"}; lv = [f"< {fmt_n(cut, 1)}", f"≥ {fmt_n(cut, 1)}"]; s = np.where(np.isfinite(x), np.where(x < cut, lv[0], lv[1]), None)`
            : `s = chr_(${col(s.v)}).values; lv = ${vP(s.lv)}`,
          `J = np.array([i for i in I if s[i] is not None and s[i] == s[i] and s[i] in lv]); used = [l for l in lv if (s[J] == l).any()]; S = np.column_stack([(s == l).astype(float) for l in used[1:]])`,
          `red, full = ajuste(J, S), ajuste(J, S, True)`,
          kind === "lin" ? `pint = full.compare_f_test(red)[1]` : `pint = stats.chi2.sf(2 * (full.llf - red.llf), S.shape[1])`,
          `out.append([${ps(s.lab)}${s.cont ? ` + f" (seuil : {fmt_n(cut, 1)})"` : ""}, "", fmt_p(pint)])`,
          `for l in used: Jl = J[s[J] == l]; out.append(["   " + l, effet(ajuste(Jl)) if (trt[Jl] == 1).sum() >= 2 and (trt[Jl] == 0).sum() >= 2 else "—", ""])`
        );
      });
      L.push(
        `print(pd.DataFrame(out, columns=["Sous-groupe", ${ps(kind === "cox" ? "HR [IC 95 %]" : kind === "logit" ? "OR [IC 95 %]" : "Différence de moyennes [IC 95 %]")}, "p d'interaction"]).to_string(index=False))   # p d'interaction : rapport de vraisemblance${kind === "lin" ? " (F)" : ""} traitement × sous-groupe`
      );
    }
  } else if (t === "winratio") {
    const vi = varInfo(data, spec.group);
    const tl = levels(
      vi.table,
      vi.col,
      rows.map(r => ({ [vi.col]: r[spec.group] }))
    );
    const trtLv = o.trt && tl.includes(o.trt) ? o.trt : tl.includes("Oui") ? "Oui" : tl[1];
    const ctlLv = tl.find(l => l !== trtLv);
    const labs = wrComps(data, rows, o.comps || []).map(c => c.label);
    const comps = (o.comps || [])
      .filter(c => c.v || c.t)
      .map(c => {
        const lvOf = v => {
          const vi2 = varInfo(data, v);
          return levels(
            vi2.table,
            vi2.col,
            rows.map(r => ({ [vi2.col]: r[v] }))
          );
        };
        if (c.kind === "tte") {
          const ev = c.level || mainLevel(data, c.v, rows);
          const term = c.term === true;
          if (term)
            return R
              ? `list(type = "tte", term = TRUE, ev = ${eqE(c.v, ev)}, t = (function(t, e) ifelse(!is.na(e) & e == 0 & is.na(t), 1e300, t))(${numE(c.t)}, ${eqE(c.v, ev)}))`
              : `{"type": "tte", "term": True, "ev": ${eqE(c.v, ev)}, "t": (lambda t, e: np.where((e == 0) & np.isnan(t), 1e300, t))(${numE(c.t)}, ${eqE(c.v, ev)})}`;
          return R
            ? `list(type = "tte", t = ${numE(c.t)}, ev = ${eqE(c.v, ev)})`
            : `{"type": "tte", "t": ${numE(c.t)}, "ev": ${eqE(c.v, ev)}}`;
        }
        if (c.kind === "bin") {
          const ev = c.level || mainLevel(data, c.v, rows);
          return R
            ? `list(type = "bin", x = ${eqE(c.v, ev)}, bad = ${B(!c.good)})`
            : `{"type": "bin", "x": ${eqE(c.v, ev)}, "bad": ${B(!c.good)}}`;
        }
        const ordc = c.kind === "ord" && vNature(data, c.v) !== "continue";
        const x = ordc ? codeE(c.v, lvOf(c.v)) : numE(c.v);
        const m = ordc ? 0 : num(c.margin) || 0;
        return R
          ? `list(type = "num", x = ${x}, hb = ${B(c.hb !== false)}, margin = ${m})`
          : `{"type": "num", "x": ${x}, "hb": ${B(c.hb !== false)}, "margin": ${m}}`;
      });
    const adv = o.wvar || o.strata || o.excl || (o.ci && o.ci !== "auto" && o.ci !== "asym");
    if (adv) {
      const ci0 = o.ci || "auto";
      const boot = ci0 === "boot" || ci0 === "bootcl" || (ci0 === "auto" && (o.wvar || o.strata));
      const cl = ci0 === "bootcl" || (ci0 === "auto" && !!o.strata);
      const Bn = Math.max(50, Math.min(5000, Math.round(num(o.B) || 500)));
      const seed = Math.round(num(o.seed) || 20261202);
      if (R)
        L.push(
          `g <- as.numeric(chr(${col(spec.group)}) == ${rs(trtLv)})   # 1 = ${trtLv}, 0 = ${ctlLv}`,
          `# niveau « terminal » : sans évènement ni délai = sans évènement sur toute la fenêtre`,
          `comps <- list(${comps.join(",\n              ")})`,
          `w <- ${o.wvar ? numE(o.wvar) : "NULL"}; s <- ${o.strata ? `chr(${col(o.strata)})` : "NULL"}`,
          `W <- wr_w(comps, g, w, s, excl = ${B(!!o.excl)}); cat("Victoires", fmt_n(W$W, 1), "; défaites", fmt_n(W$L, 1), "; égalités", fmt_n(W$ties, 1), "; non classables exclus", W$excl, "\n")`,
          `if (length(W$non)) cat("Strates non informatives :", paste(W$non, collapse = ", "), "\n")`,
          boot
            ? `bt <- wr_boot(W, ${Bn}, ${seed}, cluster = ${B(cl)})   # IC bootstrap (le générateur aléatoire de R diffère de celui de l'application : bornes proches, pas identiques)`
            : `bt <- NULL`,
          `cat("Win ratio :", fmt_n(W$wr, 4)${boot ? ', "[", fmt_n(bt$wr[1], 3), ";", fmt_n(bt$wr[2], 3), "] ; p =", fmt_p(bt$p_wr)' : ""}, "\nWin odds :", fmt_n(W$wo, 4), "\nBénéfice net :", fmt_n(W$nb, 4), "\n")`
        );
      else
        L.push(
          `g = np.where(chr_(${col(spec.group)}).isna(), np.nan, (chr_(${col(spec.group)}) == ${ps(trtLv)}).astype(float))   # 1 = ${trtLv}, 0 = ${ctlLv}`,
          `# niveau « terminal » : sans évènement ni délai = sans évènement sur toute la fenêtre`,
          `comps = [${comps.join(",\n         ")}]`,
          `w = ${o.wvar ? numE(o.wvar) : "None"}; s = ${o.strata ? `chr_(${col(o.strata)}).values` : "None"}`,
          `W = wr_w(comps, g, w, s, excl=${o.excl ? "True" : "False"}); print("Victoires", fmt_n(W["W"], 1), "; défaites", fmt_n(W["L"], 1), "; égalités", fmt_n(W["ties"], 1), "; non classables exclus", W["excl"])`,
          `if W["non"]: print("Strates non informatives :", ", ".join(map(str, W["non"])))`,
          boot
            ? `bt = wr_boot(W, ${Bn}, ${seed}, cluster=${cl ? "True" : "False"})   # IC bootstrap (générateur aléatoire différent de l'application : bornes proches, pas identiques)`
            : `bt = None`,
          `print("Win ratio :", fmt_n(W["wr"], 4)${boot ? ', "[", fmt_n(bt["wr"][0], 3), ";", fmt_n(bt["wr"][1], 3), "] ; p =", fmt_p(bt["p_wr"])' : ""}); print("Win odds :", fmt_n(W["wo"], 4)); print("Bénéfice net :", fmt_n(W["nb"], 4))`
        );
      return L.join("\n");
    }
    if (R)
      L.push(
        `g <- as.numeric(chr(${col(spec.group)}) == ${rs(trtLv)})   # 1 = ${trtLv}, 0 = ${ctlLv}`,
        `comps <- list(${comps.join(",\n              ")})   # ordre de priorité de la hiérarchie`,
        `W <- wr_app(comps, g); ci <- function(v, k = 2) sprintf("%s [%s ; %s]", fmt_n(v[1], k), fmt_n(v[2], k), fmt_n(v[3], k))`,
        `print(data.frame(Niveau = paste0(seq_along(comps), ". ", ${vR(labs)}), Victoires = W$niveaux[, 1], Defaites = W$niveaux[, 2], check.names = FALSE), row.names = FALSE, right = FALSE)`,
        `cat(W$nt, "×", W$nc, "=", W$N, "paires ; victoires", W$W, "; défaites", W$L, "; égalités", W$N - W$W - W$L, "\\n")`,
        `cat("Win ratio :", ci(W$wr), "; p =", fmt_p(W$p_wr), "\\nWin odds :", ci(W$wo), "\\nBénéfice net :", ci(W$nb, 3), "; p =", fmt_p(W$p_nb), "\\nProbabilité DOOR :", ci(W$door, 3), "\\nFinkelstein-Schoenfeld : Z =", fmt_n(W$fs_z, 2), "; p =", fmt_p(W$fs_p), "\\n")`,
        `# Package WINS (CRAN) : win.stat() pour une comparaison indépendante.`
      );
    else
      L.push(
        `g = np.where(chr_(${col(spec.group)}).isna(), np.nan, (chr_(${col(spec.group)}) == ${ps(trtLv)}).astype(float))   # 1 = ${trtLv}, 0 = ${ctlLv}`,
        `comps = [${comps.join(",\n         ")}]   # ordre de priorité de la hiérarchie`,
        `W = wr_app(comps, g); ci = lambda v, k=2: f"{fmt_n(v[0], k)} [{fmt_n(v[1], k)} ; {fmt_n(v[2], k)}]"`,
        `print(pd.DataFrame({"Niveau": [f"{i + 1}. {l}" for i, l in enumerate(${vP(labs)})], "Victoires": W["niveaux"], "Défaites": W["niveaux_l"]}).to_string(index=False))`,
        `print(W["nt"], "×", W["nc"], "=", W["N"], "paires ; victoires", W["W"], "; défaites", W["L"], "; égalités", W["N"] - W["W"] - W["L"])`,
        `print("Win ratio :", ci(W["wr"]), "; p =", fmt_p(W["p_wr"])); print("Win odds :", ci(W["wo"])); print("Bénéfice net :", ci(W["nb"], 3), "; p =", fmt_p(W["p_nb"])); print("Probabilité DOOR :", ci(W["door"], 3)); print("Finkelstein-Schoenfeld : Z =", fmt_n(W["fs_z"], 2), "; p =", fmt_p(W["fs_p"]))`
      );
  }
  return L.join("\n");
}
