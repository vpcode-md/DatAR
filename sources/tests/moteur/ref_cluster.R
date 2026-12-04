# Références R : cluster::daisy (distance de Gower) et cluster::pam (k-médoïdes), silhouette.
suppressPackageStartupMessages({ library(cluster); library(jsonlite) }); app <- fromJSON("cluster_app.json"); ok <- TRUE
m <- read.csv("cluster_mix.csv", stringsAsFactors = TRUE)
D <- daisy(m, metric = "gower"); e <- max(abs(as.vector(D)[1:50] - app$gower)); cat(sprintf("%-40s écart %.1e %s\n", "Gower (daisy)", e, if (e < 1e-12) "OK" else "*** ÉCART ***")); ok <- ok && e < 1e-12
p <- pam(D, 3, diss = TRUE); same <- setequal(p$id.med, app$pam$medoids + 1); tab <- table(p$clustering, app$pam$labels); pure <- all(apply(tab, 1, function(r) sum(r > 0)) == 1)
cat(sprintf("%-40s %s\n", "PAM : médoïdes et groupes identiques", if (same && pure) "OK" else "*** ÉCART ***")); ok <- ok && same && pure
e <- abs(p$objective["swap"] * nrow(m) - app$pam$cost); cat(sprintf("%-40s écart %.1e %s\n", "PAM : coût total", e, if (e < 1e-9) "OK" else "*** ÉCART ***")); ok <- ok && e < 1e-9
s <- mean(silhouette(p)[, 3]); e <- abs(s - app$pamSil); cat(sprintf("%-40s écart %.1e %s\n", "Silhouette (Gower)", e, if (e < 1e-12) "OK" else "*** ÉCART ***")); ok <- ok && e < 1e-12
cat(if (ok) "TOUT OK\n" else "ÉCARTS\n")
