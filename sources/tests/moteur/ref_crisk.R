# Référence R (package survival) pour les risques concurrents : incidence cumulée d'Aalen-Johansen (erreur-type par jackknife infinitésimal),
# Cox cause-spécifique (pondéré, stratifié, erreurs robustes) et Fine-Gray (finegray + coxph, ex æquo de Breslow, erreurs robustes par sujet).
suppressMessages({ library(survival); library(jsonlite) })
a <- commandArgs(trailingOnly = TRUE); dir <- if (length(a)) a[1] else "."
d <- read.csv2(file.path(dir, "crisk.csv"), dec = "."); d$ev <- factor(d$statut, 0:2, c("cens", "c1", "c2"))
tt <- c(10, 20, 30, 45, 60); out <- list()
for (wt in c(FALSE, TRUE)) {
  f <- if (wt) survfit(Surv(delai, ev) ~ groupe, data = d, id = id, weights = poids) else survfit(Surv(delai, ev) ~ groupe, data = d, id = id)
  s <- summary(f, times = tt, extend = TRUE)
  out[[paste0("aj_", wt)]] <- list(strata = as.character(s$strata), time = s$time, c1 = s$pstate[, 2], c2 = s$pstate[, 3], se1 = s$std.err[, 2], se2 = s$std.err[, 3])
}
cs <- function(fit) list(beta = unname(coef(fit)), se = unname(sqrt(diag(vcov(fit)))), senaive = unname(sqrt(diag(fit$naive.var %||% fit$var))), ll = fit$loglik)
`%||%` <- function(a, b) if (is.null(a)) b else a
d$e1 <- as.integer(d$statut == 1)
out$cs_efron <- cs(coxph(Surv(delai, e1) ~ groupe + x, data = d))
out$cs_breslow <- cs(coxph(Surv(delai, e1) ~ groupe + x, data = d, ties = "breslow"))
out$cs_w_rob <- cs(coxph(Surv(delai, e1) ~ groupe + x, data = d, weights = poids, robust = TRUE))
out$cs_w_cl <- cs(coxph(Surv(delai, e1) ~ groupe + x, data = d, weights = poids, cluster = centre))
out$cs_strata <- cs(coxph(Surv(delai, e1) ~ groupe + x + strata(centre), data = d, weights = poids, robust = TRUE))
fg <- finegray(Surv(delai, ev) ~ ., data = d, etype = "c1")
out$fg <- cs(coxph(Surv(fgstart, fgstop, fgstatus) ~ groupe + x, data = fg, weights = fgwt, cluster = id, ties = "breslow"))
out$fg_n <- nrow(fg)
fgw <- finegray(Surv(delai, ev) ~ ., data = d, etype = "c1", weights = poids)
out$fg_w <- cs(coxph(Surv(fgstart, fgstop, fgstatus) ~ groupe + x, data = fgw, weights = fgwt, cluster = id, ties = "breslow"))
fgs <- finegray(Surv(delai, ev) ~ . + strata(centre), data = d, etype = "c1")
out$fg_s <- cs(coxph(Surv(fgstart, fgstop, fgstatus) ~ groupe + x + strata(centre), data = fgs, weights = fgwt, cluster = id, ties = "breslow"))
out$fg_c2 <- cs(coxph(Surv(fgstart, fgstop, fgstatus) ~ groupe + x, data = finegray(Surv(delai, ev) ~ ., data = d, etype = "c2"), weights = fgwt, cluster = id, ties = "breslow"))
# Sans évènement concurrent, le test de Gray se réduit au log-rank
d$e1only <- as.integer(d$statut == 1); sd0 <- survdiff(Surv(delai, e1only) ~ groupe, data = d); out$logrank <- list(chisq = sd0$chisq, oe = unname(sd0$obs - sd0$exp))
sd3 <- survdiff(Surv(delai, e1only) ~ centre, data = d); out$logrank3 <- list(chisq = sd3$chisq)
sds <- survdiff(Surv(delai, e1only) ~ groupe + strata(centre), data = d); out$logrank_s <- list(chisq = sds$chisq)
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE), file.path(dir, "crisk_ref.json"))
# Comparaison à l'application (crisk_app.json, écrit par gen_crisk.js)
fa <- file.path(dir, "crisk_app.json")
if (file.exists(fa)) { A <- fromJSON(fa); worst <- 0
  chk <- function(tag, a, r, tol) { e <- max(abs(unlist(a) - unlist(r)) / pmax(1, abs(unlist(r)))); worst <<- max(worst, e / tol); cat(sprintf("  %s%-48s %.1e\n", if (e > tol) "ÉCART " else "ok    ", tag, e)) }
  for (wt in c(FALSE, TRUE)) { a <- A[[paste0("aj_", tolower(wt))]]; r <- out[[paste0("aj_", wt)]]
    chk(paste("Aalen-Johansen", if (wt) "pondéré" else ""), list(a$c1, a$c2), list(r$c1, r$c2), 1e-9); chk(paste("  erreur-type (jackknife infinitésimal)", if (wt) "pondéré" else ""), list(a$se1, a$se2), list(r$se1, r$se2), 1e-9) }
  for (k in c("cs_efron", "cs_breslow", "cs_w_rob", "cs_w_cl", "cs_strata", "fg", "fg_w", "fg_s", "fg_c2")) { chk(paste(k, "β"), A[[k]]$beta, out[[k]]$beta, 1e-6); chk(paste(k, "ES"), A[[k]]$se, out[[k]]$se, 1e-6); chk(paste(k, "log-vraisemblance"), A[[k]]$ll, out[[k]]$ll, 1e-6) }
  chk("Gray sans concurrent : score = O − E du log-rank", A$gray_nocomp$score, out$logrank$oe[1], 1e-9)
  cat(if (worst <= 1) "Risques concurrents (R survival) : OK\n" else "Risques concurrents (R survival) : ÉCARTS\n")
} else cat("ok\n")
