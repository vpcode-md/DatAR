# Références R : stats::step (AIC, BIC ; backward, forward, both), boucle drop1/add1 aux seuils de p, et régression de Firth
# par maximisation directe de la vraisemblance pénalisée (optim) avec IC par profil (uniroot), indépendante de l'algorithme de l'application.
library(jsonlite); app <- fromJSON("ml_app.json", simplifyVector = FALSE); d <- read.csv("ml.csv"); d$g <- factor(d$g, levels = c("A", "B", "C")); ok <- TRUE
chk <- function(nm, a, b) { same <- identical(sort(unlist(a)), sort(unlist(b))); cat(sprintf("%-34s %s\n", nm, if (same) "OK" else paste("*** ÉCART : app", paste(unlist(a), collapse = " "), "/ R", paste(unlist(b), collapse = " ")))); ok <<- ok && same }
full <- c(paste0("x", 1:7), "g")
for (fam in c("gaussian", "binomial")) { yv <- if (fam == "gaussian") "y" else "yb"; F <- reformulate(full, yv); N <- reformulate("1", yv)
  fit <- function(f) if (fam == "gaussian") eval(bquote(lm(.(f), data = d))) else eval(bquote(glm(.(f), family = binomial, data = d)))
  for (crit in c("aic", "bic")) { k <- if (crit == "aic") 2 else log(nrow(d))
    for (dir in c("backward", "forward", "both")) { s <- if (dir == "forward") step(fit(N), scope = list(lower = ~1, upper = F), direction = "forward", k = k, trace = 0) else step(fit(F), direction = dir, k = k, trace = 0)
      chk(paste(fam, crit, dir), app$step[[paste(fam, crit, dir, sep = "_")]]$sel, attr(terms(s), "term.labels")) } }
  # critère p (seuils 0,05) : test F (linéaire) ou du rapport de vraisemblance (logistique)
  tst <- if (fam == "gaussian") "F" else "LRT"; pc <- if (fam == "gaussian") "Pr(>F)" else "Pr(>Chi)"
  cur <- full; repeat { if (!length(cur)) break; dr <- drop1(fit(reformulate(cur, yv)), test = tst); pv <- dr[cur, pc]; if (max(pv) <= 0.05) break; cur <- cur[-which.max(pv)] }
  chk(paste(fam, "p backward"), app$step[[paste0(fam, "_p_backward")]]$sel, cur)
  cur <- character(0); repeat { rest <- setdiff(full, cur); if (!length(rest)) break; ad <- add1(fit(reformulate(if (length(cur)) cur else "1", yv)), scope = reformulate(full), test = tst); pv <- ad[rest, pc]; if (min(pv) >= 0.05) break; cur <- c(cur, rest[which.min(pv)]) }
  chk(paste(fam, "p forward"), app$step[[paste0(fam, "_p_forward")]]$sel, cur) }
# Firth
X <- do.call(rbind, lapply(app$firth$X, unlist)); y <- unlist(app$firth$y)
lstar <- function(b) { p <- plogis(drop(X %*% b)); W <- p * (1 - p); sum(y * log(p) + (1 - y) * log(1 - p)) + 0.5 * as.numeric(determinant(crossprod(X * sqrt(W)))$modulus) }
o <- optim(rep(0, ncol(X)), function(b) -lstar(b), method = "BFGS", control = list(reltol = 1e-15, maxit = 2000)); b <- o$par
prof <- function(j, c) { f <- function(bb) { full <- numeric(ncol(X)); full[-j] <- bb; full[j] <- c; -lstar(full) }; -optim(b[-j], f, method = "BFGS", control = list(reltol = 1e-15, maxit = 2000))$value }
appc <- app$firth$coefs; e <- 0
for (j in seq_len(ncol(X))) { lr <- 2 * (-o$value - prof(j, 0)); p <- pchisq(lr, 1, lower.tail = FALSE); g <- function(c) 2 * (-o$value - prof(j, c)) - qchisq(.95, 1)
  a <- appc[[j]]; lo <- uniroot(g, c(a$lo - 0.5, b[j]), tol = 1e-10)$root; hi <- uniroot(g, c(b[j], a$hi + 0.5), tol = 1e-10)$root
  e <- max(e, abs(a$b - b[j]), abs(a$p - p), abs(a$lo - lo), abs(a$hi - hi)) }
cat(sprintf("%-34s écart max %.1e %s\n", "Firth (β, p profil, IC profil)", e, if (e < 1e-4) "OK" else "*** ÉCART ***")); ok <- ok && e < 1e-4
cat(if (ok) "TOUT OK\n" else "ÉCARTS\n")
