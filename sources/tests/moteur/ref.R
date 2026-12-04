suppressMessages({library(jsonlite); library(nlme)})
C <- fromJSON("cases.json", simplifyVector = FALSE)
worst <- list()
chk <- function(name, app, ref) { e <- if (isTRUE(all.equal(app, ref))) 0 else abs(app - ref) / max(abs(ref), 1e-300); if (is.na(e)) e <- 9
  worst[[name]] <<- max(c(worst[[name]], e)); if (e > 1e-5) cat("  ÉCART", name, app, ref, e, "\n") }
for (c in C) {
  if (c$kind == "welch") { g <- lapply(c$g, unlist); d <- data.frame(v = unlist(g), f = factor(rep(seq_along(g), sapply(g, length))))
    o <- oneway.test(v ~ f, d, var.equal = FALSE); chk("ANOVA de Welch F", c$r$F, unname(o$statistic)); chk("ANOVA de Welch ddl2", c$r$df2, unname(o$parameter[2])); chk("ANOVA de Welch p", c$r$p, o$p.value)
    z <- unlist(lapply(g, function(x) abs(x - median(x)))); lp <- anova(lm(z ~ d$f))[["Pr(>F)"]][1]; chk("Levene (Brown-Forsythe) p", c$l$p, lp) }
  if (c$kind == "rm" && c$k > 2) { M <- do.call(cbind, lapply(c$cols, unlist)); fit <- lm(M ~ 1); idata <- data.frame(t = factor(1:ncol(M)))
    mt <- mauchly.test(fit, X = ~1); chk("Mauchly W", c$a$mauchlyW, unname(mt$statistic)); chk("Mauchly p", c$a$mauchlyP, mt$p.value)
    a <- anova(fit, X = ~1, test = "Spherical"); chk("ANOVA RM p corrigé GG", c$a$pGG, a[["G-G Pr"]][1]); chk("ANOVA RM p corrigé HF", c$a$pHF, a[["H-F Pr"]][1]) }
  if (c$kind %in% c("lmm", "lmm_slope")) {
    d <- do.call(rbind, lapply(c$rows, as.data.frame)); d$g <- factor(d$g); 
    if (c$kind == "lmm") { d$t <- factor(d$t); options(contrasts = c("contr.sum", "contr.poly")); m <- lme(y ~ t * g, random = ~1 | id, data = d, method = "REML")
      a <- anova(m, type = "marginal"); nm <- c("t", "g", "t:g")
      for (j in 1:3) { chk(paste("Modèle mixte F", nm[j]), c$fit$tests[[j]]$F, a[nm[j], "F-value"]); chk(paste("Modèle mixte ddl", nm[j]), c$fit$tests[[j]]$df, a[nm[j], "denDF"]); chk(paste("Modèle mixte p", nm[j]), c$fit$tests[[j]]$p, a[nm[j], "p-value"]) }
      b <- unname(fixef(m)); bb <- unlist(c$fit$beta); bb[5:8] <- bb[5:8]  # même codage somme-nulle (g : 0 → +1)
      chk("Modèle mixte β (temps 1)", bb[2], b[2]); chk("Modèle mixte σ²", c$fit$sigma2, m$sigma^2); chk("Modèle mixte τ²", c$fit$tau2, as.numeric(getVarCov(m))[1])
      options(contrasts = c("contr.treatment", "contr.poly")) }
    else { d$gg <- as.numeric(as.character(d$g)); m <- lme(y ~ t * gg, random = ~1 | id, data = d, method = "REML"); s <- summary(m)$tTable
      for (j in 1:4) { chk("Pente : β", unlist(c$fit$beta)[j], s[j, "Value"]); chk("Pente : ES", unlist(c$fit$se)[j], s[j, "Std.Error"]) } }
  }
}
cat("\nÉcart relatif maximal :\n"); for (n in names(worst)) cat(sprintf("  %-40s %.2e\n", n, worst[[n]]))
