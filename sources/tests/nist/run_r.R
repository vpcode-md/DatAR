# Références R sur les jeux NIST StRD : mean, sd, acf (lag 1), aov (ANOVA à un facteur), lm (régression linéaire).
suppressMessages(library(jsonlite))
D <- fromJSON("strd.json", simplifyVector = TRUE)
deg <- c(Norris = 1, Pontius = 2, NoInt1 = 1, NoInt2 = 1, Filip = 10, Wampler1 = 5, Wampler2 = 5, Wampler3 = 5, Wampler4 = 5, Wampler5 = 5)
out <- list()
for (k in names(D)) { d <- D[[k]]
  out[[k]] <- tryCatch({
    if (d$kind == "univ") { y <- d$y; list(mean = mean(y), sd = sd(y), r1 = acf(y, lag.max = 1, plot = FALSE)$acf[2]) }
    else if (d$kind == "anova") { a <- summary(aov(y ~ factor(g), data = data.frame(y = d$y, g = d$g)))[[1]]
      list(df_b = a$Df[1], df_w = a$Df[2], ss_b = a$`Sum Sq`[1], ss_w = a$`Sum Sq`[2], ms_b = a$`Mean Sq`[1], ms_w = a$`Mean Sq`[2], F = a$`F value`[1], r2 = a$`Sum Sq`[1] / sum(a$`Sum Sq`), resid_sd = sqrt(a$`Mean Sq`[2])) }
    else { y <- d$y; X <- as.matrix(d$X)
      f <- if (k == "Longley") lm(y ~ X) else if (grepl("^NoInt", k)) lm(y ~ 0 + X[, 1]) else lm(y ~ poly(X[, 1], deg[[k]], raw = TRUE))
      s <- summary(f); cf <- coef(f); se <- rep(NA, length(cf)); se[!is.na(cf)] <- s$coefficients[, 2]
      list(beta = unname(cf), se = se, resid_sd = s$sigma, r2 = s$r.squared, F = unname(s$fstatistic[1]), aliased = sum(is.na(cf))) }
  }, error = function(e) list(error = conditionMessage(e))) }
writeLines(toJSON(list(engine = paste0(R.version.string, " ; stats ", packageVersion("stats")), res = out), auto_unbox = TRUE, digits = NA, na = "null"), "res_r.json")
cat("R ok\n")
