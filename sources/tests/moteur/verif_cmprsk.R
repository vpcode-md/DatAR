# Vérification facultative contre le package cmprsk (non installable dans l'environnement de développement de DatAR).
# Usage : node gen_crisk.js ; Rscript verif_cmprsk.R   (dans tests/moteur, avec install.packages("cmprsk") au préalable)
# Compare : incidences cumulées (cuminc), test de Gray non stratifié et stratifié (cuminc$Tests), coefficients de Fine-Gray (crr).
if (!requireNamespace("cmprsk", quietly = TRUE)) { cat("cmprsk n'est pas installé : install.packages(\"cmprsk\") puis relancer.\n"); quit(status = 0) }
suppressMessages(library(jsonlite)); d <- read.csv2("crisk.csv", dec = "."); A <- fromJSON("crisk_app.json")
ci <- cmprsk::cuminc(d$delai, d$statut, d$groupe, cencode = 0); tp <- cmprsk::timepoints(ci, c(10, 20, 30, 45, 60))$est
a <- A$aj_false; e1 <- max(abs(c(tp["0 1", ], tp["1 1", ]) - a$c1)); e2 <- max(abs(c(tp["0 2", ], tp["1 2", ]) - a$c2))
cat(sprintf("Incidences cumulées (cuminc) : écart max %.1e (cause 1), %.1e (cause 2)\n", e1, e2))
g <- ci$Tests[1, "stat"]; cat(sprintf("Test de Gray : cmprsk %.6f ; DatAR %.6f ; écart %.1e\n", g, A$gray$chi2, abs(g - A$gray$chi2)))
gs <- cmprsk::cuminc(d$delai, d$statut, d$groupe, strata = d$centre, cencode = 0)$Tests[1, "stat"]; cat(sprintf("Test de Gray stratifié : cmprsk %.6f ; DatAR %.6f ; écart %.1e\n", gs, A$gray_s$chi2, abs(gs - A$gray_s$chi2)))
f <- cmprsk::crr(d$delai, d$statut, cbind(groupe = d$groupe, x = d$x), failcode = 1, cencode = 0)
cat(sprintf("Fine-Gray (crr) : β = %s ; DatAR %s ; écart max %.1e\n", paste(round(f$coef, 6), collapse = " / "), paste(round(A$fg$beta, 6), collapse = " / "), max(abs(f$coef - A$fg$beta))))
cat(sprintf("  ES crr (sandwich avec correction pour l'estimation de G) %s ; DatAR (robuste par sujet, comme finegray + coxph) %s\n", paste(round(sqrt(diag(f$var)), 5), collapse = " / "), paste(round(A$fg$se, 5), collapse = " / ")))
ok <- e1 < 1e-6 && e2 < 1e-6 && abs(g - A$gray$chi2) < 1e-3 * max(1, g) && abs(gs - A$gray_s$chi2) < 1e-3 * max(1, gs) && max(abs(f$coef - A$fg$beta)) < 1e-3
cat(if (ok) "Vérification cmprsk : OK (1e-3)\n" else "Vérification cmprsk : ÉCARTS — à signaler\n")
