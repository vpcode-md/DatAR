# Compare les résultats de survie de l'application à survival (R)
suppressMessages({ library(survival); library(jsonlite) })
cs <- fromJSON(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), "surv_app.json"), simplifyVector = FALSE)
nn <- function(x) if (is.list(x)) sapply(x, function(v) if (is.null(v)) NA_real_ else as.numeric(v)) else as.numeric(x)
rel <- function(a, b) { a <- nn(a); b <- as.numeric(unlist(b)); if (length(a) != length(b)) { cat("  LONGUEURS", length(a), length(b), "\n"); return(1) }; if (any(is.finite(a) != is.finite(b))) return(1); ok <- is.finite(a) & is.finite(b); if (!any(ok)) return(0); max(abs(a[ok] - b[ok]) / pmax(1e-12, abs(b[ok]))) }
worst <- 0; rep <- function(nm, v) { worst <<- max(worst, v); if (v > 1e-6) cat(sprintf("  ÉCART %-28s %.2e\n", nm, v)) }
for (c in cs) {
  d <- data.frame(t = unlist(c$t), d = unlist(c$d), g = unlist(c$g), x1 = unlist(c$x1), x2 = unlist(c$x2), x3 = factor(unlist(c$x3)))
  f <- survfit(Surv(t, d) ~ 1, data = d)
  rep("KM surv", rel(c$km$surv, f$surv)); rep("KM lower", rel(c$km$lower, f$lower)); rep("KM upper", rel(c$km$upper, f$upper)); rep("KM nrisk", rel(c$km$nrisk, f$n.risk))
  q <- quantile(f, 0.5); rep("médiane", rel(c(c$km$median$est, c$km$median$lo, c$km$median$hi), c(q$quantile, q$lower, q$upper)))
  fg <- survfit(Surv(t, d) ~ g, data = d); qg <- quantile(fg, 0.5); rep("médianes groupes", rel(sapply(c$kmg, function(m) m$est), qg$quantile))
  rep("médianes groupes IC", rel(c(sapply(c$kmg, function(m) if (is.null(m$lo)) NA else m$lo), sapply(c$kmg, function(m) if (is.null(m$hi)) NA else m$hi)), c(qg$lower, qg$upper)))
  s <- summary(f, times = c(5, 10, 20), extend = TRUE); rep("survie à t", rel(sapply(c$at, function(a) a$surv), s$surv)); rep("survie à t IC", rel(c(sapply(c$at, function(a) a$lower), sapply(c$at, function(a) a$upper)), c(s$lower, s$upper)))
  rep("effectifs à risque à t", rel(sapply(c$at, function(a) a$nrisk), s$n.risk))
  lr <- survdiff(Surv(t, d) ~ g, data = d); rep("log-rank χ²", rel(c$lr$chi2, lr$chisq))
  m <- coxph(Surv(t, d) ~ x1 + x2 + x3, data = d, ties = "efron")
  rep("Cox coef", rel(c$cox$b, coef(m))); rep("Cox se", rel(c$cox$se, sqrt(diag(vcov(m))))); rep("Cox LR", rel(c$cox$LR, 2 * diff(m$loglik))); rep("Cox score", rel(c$cox$score, m$score)); rep("Cox Wald", rel(c$cox$wald, m$wald.test))
  rep("concordance", rel(c$cox$C, m$concordance[["concordance"]]))
  z <- cox.zph(m); rep("cox.zph χ²", rel(sapply(c$zph, function(a) a$chi2), z$table[, "chisq"]))
  cat(sprintf("n = %4d, groupes = %d : écart relatif max = %.2e\n", c$n, c$k, worst))
}
cat(if (worst < 1e-6) "SURVIE : OK\n" else "SURVIE : ÉCARTS\n")
# IC de la médiane, bornes non monotones comprises (audit ST-01)
for (m in fromJSON(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), "surv_med_app.json"), simplifyVector = FALSE)) {
  q <- quantile(survfit(Surv(unlist(m$t), unlist(m$d)) ~ 1), 0.5)
  rep("médiane et IC (bornes non monotones)", rel(sapply(list(m$median$est, m$median$lo, m$median$hi), function(v) if (is.null(v)) NA else v), c(q$quantile, q$lower, q$upper))) }
cat("écart maximal (médianes, y compris non monotones) :", format(worst, digits = 3), "\n")

