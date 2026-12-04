# Références R : hatvalues, rstandard, cooks.distance (stats, MASS::glm.nb), lmtest::bptest si disponible, sandwich::vcovHC si disponible.
suppressMessages(library(jsonlite)); suppressMessages(library(MASS)); a <- fromJSON("diag_app.json"); X <- a$X; ok <- TRUE
rep <- function(nm, x, y, tol) { e <- max(abs(x - y)); g <- e <= tol; ok <<- ok && g; cat(sprintf("%-58s écart max %.1e %s\n", nm, e, if (g) "OK" else "*** ÉCART ***")) }
d <- data.frame(x1 = X[, 2], x2 = X[, 3], x3 = X[, 4])
f <- lm(a$yc ~ x1 + x2 + x3, data = d); L <- a$lin
rep("Linéaire : levier", L$hat, hatvalues(f), 1e-9); rep("Linéaire : résidus standardisés", L$rstd, rstandard(f), 1e-8); rep("Linéaire : distance de Cook", L$cook, cooks.distance(f), 1e-9)
if (requireNamespace("lmtest", quietly = TRUE)) { b <- lmtest::bptest(f); rep("Breusch-Pagan studentisé", c(L$bp$LM, L$bp$p), c(unname(b$statistic), b$p.value), 1e-7) }
if (requireNamespace("sandwich", quietly = TRUE)) rep("Erreurs types HC3", L$hc3, sqrt(diag(sandwich::vcovHC(f, type = "HC3"))), 1e-8)
for (k in list(list("logit", a$yb, binomial()), list("pois", a$yp, poisson()))) { g <- glm(k[[2]] ~ x1 + x2 + x3, data = d, family = k[[3]], control = glm.control(epsilon = 1e-12)); A <- a[[k[[1]]]]
  rep(paste(k[[1]], ": levier"), A$hat, hatvalues(g), 1e-6); rep(paste(k[[1]], ": résidus de Pearson standardisés"), A$rstd, rstandard(g, type = "pearson"), 1e-5); rep(paste(k[[1]], ": distance de Cook"), A$cook, cooks.distance(g), 1e-6) }
g <- glm.nb(a$yn ~ x1 + x2 + x3, data = d); A <- a$nb
rep("nb : θ", A$theta, g$theta, 1e-4); rep("nb : levier", A$hat, hatvalues(g), 1e-5); rep("nb : résidus de Pearson standardisés", A$rstd, rstandard(g, type = "pearson"), 1e-4); rep("nb : distance de Cook", A$cook, cooks.distance(g), 1e-5)
cat(if (ok) "TOUT OK\n" else "*** ÉCARTS ***\n")
