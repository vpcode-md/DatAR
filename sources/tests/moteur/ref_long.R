# Références R : nlme::lme (REML, pente aléatoire non structurée et intercept seul) ; GLMM par intégration numérique (integrate) et optim, indépendant de la quadrature de l'application.
suppressPackageStartupMessages(library(nlme)); library(jsonlite)
d <- read.csv("long.csv"); d$id <- factor(d$id, levels = unique(d$id)); app <- fromJSON("long_app.json")
cmp <- function(nm, a, b, tol) { e <- max(abs(unlist(a) - unlist(b))); cat(sprintf("%-28s écart max %.2e %s\n", nm, e, if (e <= tol) "OK" else "*** ÉCART ***")); e <= tol }
ok <- TRUE
m1 <- lme(y ~ g + age + t + g:t, random = ~ t | id, data = d, method = "REML")
vc <- as.numeric(VarCorr(m1)[, "StdDev"]); co <- as.numeric(VarCorr(m1)[2, 3])
ok <- cmp("lme pente β", app$lmm_rs$beta, fixef(m1), 1e-4) & ok
ok <- cmp("lme pente ES", app$lmm_rs$se, sqrt(diag(vcov(m1))), 1e-4) & ok
ok <- cmp("lme pente σ, sd0, sd1", c(app$lmm_rs$sigma, app$lmm_rs$sd0, app$lmm_rs$sd1), c(m1$sigma, vc[1], vc[2]), 1e-4) & ok
ok <- cmp("lme pente corr", app$lmm_rs$cor, co, 2e-3) & ok
ok <- cmp("lme pente logLik REML", app$lmm_rs$ll, as.numeric(logLik(m1)), 1e-4) & ok
cat("ddl nlme :", paste(m1$fixDF$X, collapse = " "), "\n")
m0 <- lme(y ~ g + age + t + g:t, random = ~ 1 | id, data = d, method = "REML")
ok <- cmp("lme intercept β/ES", c(app$lmm_ri$beta, app$lmm_ri$se), c(fixef(m0), sqrt(diag(vcov(m0)))), 1e-5) & ok
ok <- cmp("lme intercept σ, τ, logLik", c(app$lmm_ri$sigma, app$lmm_ri$sd0, app$lmm_ri$ll), c(m0$sigma, as.numeric(VarCorr(m0)[1, 2]), as.numeric(logLik(m0))), 1e-4) & ok
# GLMM : log-vraisemblance marginale par integrate(), maximisée par optim
X <- model.matrix(~ g + age + t, d); ids <- split(seq_len(nrow(d)), d$id)
mll <- function(par, y, fam) { b <- par[1:ncol(X)]; s <- exp(par[ncol(X) + 1]); eta <- drop(X %*% b)
  -sum(sapply(ids, function(r) { f <- function(u) sapply(u, function(v) { e <- eta[r] + s * v; exp(sum(if (fam == "b") dbinom(y[r], 1, plogis(e), log = TRUE) else dpois(y[r], exp(e), log = TRUE))) * dnorm(v) })
    log(integrate(f, -Inf, Inf, rel.tol = 1e-12)$value) })) }
for (fam in c("binomial", "poisson")) { y <- if (fam == "binomial") d$yb else d$yc; a <- app[[paste0("glmm_", fam)]]
  o <- optim(c(a$beta, log(a$sigma)) + 0.05, mll, y = y, fam = substr(fam, 1, 1), method = "BFGS", control = list(reltol = 1e-16, maxit = 1000, parscale = c(1, 1, 0.01, 0.1, 1))); H <- optimHess(o$par, mll, y = y, fam = substr(fam, 1, 1)); V <- solve(H)
  k <- ncol(X); ok <- cmp(paste("GLMM", fam, "β"), a$beta, o$par[1:k], 2e-4) & ok; ok <- cmp(paste("GLMM", fam, "ES"), a$se, sqrt(diag(V))[1:k], 5e-4) & ok
  ok <- cmp(paste("GLMM", fam, "σ, logLik"), c(a$sigma, a$ll), c(exp(o$par[k + 1]), -o$value), 2e-4) & ok }
cat(if (ok) "TOUT OK\n" else "ÉCARTS\n")
