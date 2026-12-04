suppressMessages(library(jsonlite)); a <- fromJSON(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), "mc_app.json"), simplifyVector = TRUE)
rel <- function(x, y) { ok <- is.finite(x) & is.finite(y) & abs(x - y) > 1e-8; max(c(0, abs(x[ok] - y[ok]) / pmax(1e-10, abs(y[ok])))) }   # p minuscules (< 1e-8) : écart absolu négligeable
w <- 0; chk <- function(nm, v) { w <<- max(w, v); if (v > 1e-6) cat(sprintf("  ÉCART %-20s %.2e\n", nm, v)) }
pt <- a$pt; chk("ptukey", rel(pt$p, mapply(function(q, k, df) ptukey(q, k, df), pt$q, pt$k, pt$df)))
qq <- a$qt; chk("qtukey", rel(qq$q, mapply(function(k, df) qtukey(.95, k, df), qq$k, qq$df)))
for (i in seq_len(nrow(a$cases))) { g <- a$cases$g[[i]]; y <- unlist(g); f <- factor(rep(paste0("G", seq_along(g) - 1), lengths(g)))
  tk <- TukeyHSD(aov(y ~ f))$f; app <- a$cases$tk[[i]]; chk("Tukey diff", rel(app$diff, tk[, "diff"])); chk("Tukey IC", rel(c(app$lo, app$hi), c(tk[, "lwr"], tk[, "upr"]))); chk("Tukey p", rel(app$p, tk[, "p adj"])) }
pv <- a$pv; for (m in c("holm", "BH", "bonferroni")) chk(paste("p.adjust", m), rel(a$adj[[m]], p.adjust(pv, m)))
cat(sprintf("Comparaisons multiples (R) : écart relatif max = %.2e — %s\n", w, if (w < 1e-6) "OK" else "ÉCARTS"))
