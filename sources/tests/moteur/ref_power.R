suppressMessages(library(jsonlite)); cs <- fromJSON(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), "power_app.json"), simplifyVector = FALSE)
w <- 0; chk <- function(nm, a, b) { v <- max(abs(a - b) / pmax(1e-10, abs(b))); if (grepl(": n$", nm)) v <- v / 100   # n de power.*.test : uniroot (tolérance 1e-4)
  w <<- max(w, v); if (v > 1e-6) cat(sprintf("  ÉCART %-18s %.2e (app %.6f, R %.6f)\n", nm, v, a, b)) }
for (c in cs) {
  if (c$k == "means") { chk("t : n", c$r$n1, power.t.test(delta = c$delta, sd = c$sd, sig.level = c$a, power = c$pw)$n); chk("t : puissance", c$pn, power.t.test(n = 25, delta = c$delta, sd = c$sd, sig.level = c$a)$power) }
  if (c$k == "props") { chk("prop : n", c$r$n1, power.prop.test(p1 = c$p1, p2 = c$p2, sig.level = c$a, power = c$pw)$n); chk("prop : puissance", c$pn, power.prop.test(n = 120, p1 = c$p1, p2 = c$p2, sig.level = c$a)$power) }
  if (c$k == "surv") { pa <- 1 / (1 + c$ratio); D <- (qnorm(.975) + qnorm(.8))^2 / (pa * (1 - pa) * log(c$hr)^2); chk("Schoenfeld : évènements", c$r$events, D); chk("Schoenfeld : n", c$r$N, D / c$pev) }
  if (c$k == "ni_props") chk("non-inf. prop : n", c$r$n1, (qnorm(.975) + qnorm(.9))^2 * (c$p1 * (1 - c$p1) + c$p2 * (1 - c$p2)) / (c$p2 - c$p1 + c$m)^2)
  if (c$k == "ni_means") chk("non-inf. moy. : n", c$r$n1, (qnorm(.975) + qnorm(.8))^2 * 2 * c$sd^2 / (c$d + c$m)^2)
  if (c$k == "corr") chk("corrélation : n", c$r$N, ((qnorm(.975) + qnorm(.8)) / atanh(c$rr))^2 + 3)
}
cat(sprintf("Nombre de sujets (R) : écart relatif max = %.2e — %s\n", w, if (w < 1e-6) "OK" else "ÉCARTS"))
