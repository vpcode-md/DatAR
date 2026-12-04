suppressMessages({ library(jsonlite); library(MASS) })
cs <- fromJSON(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), "glm_app.json"), simplifyVector = TRUE)
rel <- function(x, y) { ok <- is.finite(x) & is.finite(y); max(c(0, abs(x[ok] - y[ok]) / pmax(1e-10, abs(y[ok])))) }
w <- 0; chk <- function(nm, v) { w <<- max(w, v); if (v > 1e-5) cat(sprintf("  ÉCART %-22s %.2e\n", nm, v)) }
for (i in seq_len(nrow(cs))) { c <- cs[i, ]; d <- data.frame(y = c$y[[1]], x1 = c$x1[[1]], x2 = c$x2[[1]], x3 = c$x3[[1]], cnt = c$cnt[[1]], nb = c$nb[[1]], off = c$off[[1]], bin = c$bin[[1]], w = c$w[[1]])
  m <- lm(y ~ x1 + x2 + x3, d); s <- summary(m); chk("MCO β", rel(c$ols$b[[1]], coef(m))); chk("MCO ES", rel(c$ols$se[[1]], s$coefficients[, 2])); chk("MCO IC", rel(c$ols$lo[[1]], confint(m)[, 1]))
  chk("R²", rel(c$ols$r2, s$r.squared)); chk("R² ajusté", rel(c$ols$ar2, s$adj.r.squared)); chk("F", rel(c$ols$F, s$fstatistic[1])); chk("sigma", rel(c$ols$sigma, s$sigma))
  X <- model.matrix(m)[, -1]; vif <- sapply(1:ncol(X), function(j) 1 / (1 - summary(lm(X[, j] ~ X[, -j]))$r.squared)); chk("VIF", rel(c$ols$vif[[1]], vif))
  p <- glm(cnt ~ x1 + x2 + offset(off), family = poisson, data = d); chk("Poisson β", rel(c$pois$b[[1]], coef(p))); chk("Poisson ES", rel(c$pois$se[[1]], sqrt(diag(vcov(p))))); chk("Poisson déviance", rel(c$pois$dev, deviance(p))); chk("Poisson logLik", rel(c$pois$ll, as.numeric(logLik(p)))); chk("Poisson Pearson", rel(c$pois$pear, sum(residuals(p, "pearson")^2)))
  # θ infini (données sous-dispersées, n = 30) : selon la version de MASS, glm.nb s'arrête en erreur (« missing value » dans theta.ml)
  # ou renvoie un θ énorme. La référence est alors la limite de Poisson : mêmes β, ES et logLik, θ de l'application infini (NA).
  g <- tryCatch(suppressWarnings(glm.nb(nb ~ x1 + x2, data = d, control = glm.control(epsilon = 1e-13, maxit = 500))), error = function(e) NULL)
  if (is.null(g) || g$theta > 1e6) { pl <- glm(nb ~ x1 + x2, family = poisson, data = d, control = glm.control(epsilon = 1e-13, maxit = 500))
    chk("NB β (θ infini)", rel(c$nbin$b[[1]], coef(pl))); chk("NB ES (θ infini)", rel(c$nbin$se[[1]], sqrt(diag(vcov(pl))))); chk("NB logLik (θ infini)", rel(c$nbin$ll, as.numeric(logLik(pl))))
    if (is.finite(c$nbin$theta) && c$nbin$theta < 1e6) chk("NB θ infini attendu", 1)
  } else { chk("NB β", rel(c$nbin$b[[1]], coef(g))); chk("NB ES", rel(c$nbin$se[[1]], sqrt(diag(vcov(g))))); chk("NB θ", rel(c$nbin$theta, g$theta)); chk("NB ES θ", rel(c$nbin$thetaSE, g$SE.theta)); chk("NB logLik", rel(c$nbin$ll, as.numeric(logLik(g)))) }
  l <- suppressWarnings(glm(bin ~ x1 + x2, family = binomial, weights = w, data = d, control = glm.control(epsilon = 1e-14, maxit = 200))); chk("logistique pondérée β", rel(c$wlog$b[[1]], coef(l))); chk("logistique pondérée ES", rel(c$wlog$se[[1]], sqrt(diag(vcov(l)))))
  cat(sprintf("n = %d : écart relatif max = %.2e\n", c$n, w)) }
cat(if (w < 1e-5) "RÉGRESSIONS : OK (écart relatif < 1e-5)\n" else "RÉGRESSIONS : ÉCARTS\n")
