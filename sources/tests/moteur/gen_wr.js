// Win ratio pondéré et stratifié (lot 3, § 2.1) contre fixture_attendus.json (valeurs de référence fournies, implémentation Python wr.py)
const path = require("path"), fs = require("fs"); global.jStat = require(path.join(__dirname, "../../node_modules/jstat")); global.S = require(path.join(__dirname, "../../js/10_stats.js"));
const EP = require(path.join(__dirname, "../../js/17_endpoints.js")); const FX = path.join(__dirname, "../regression/fixtures_tests");
const L = fs.readFileSync(path.join(FX, "fixture_winratio_synthetique.csv"), "utf8").trim().split("\n").map(l => l.split(";")); const H = L[0];
const rows = L.slice(1).map(r => Object.fromEntries(H.map((h, j) => [h, r[j] === "" ? null : r[j]]))); const A = JSON.parse(fs.readFileSync(path.join(FX, "fixture_attendus.json"), "utf8"));
const num = v => v === null ? NaN : +v; const ev = rows.map(r => num(r.deces_j1j3)); const t = rows.map((r, i) => ev[i] === 0 && !isFinite(num(r.jour_deces)) ? 1e300 : num(r.jour_deces));
const comps = [{ type: "tte", t, ev, terminal: true }, { type: "num", x: rows.map(r => num(r.auc)), higherBetter: false, margin: 0 }];
const g = rows.map(r => num(r.groupe)); const w = rows.map(r => num(r.poids_iptw)); const st = rows.map(r => r.centre);
let ok = true; const chk = (nm, a, b, tol = 1e-4) => { const d = Math.abs(a - b) / Math.max(1, Math.abs(b)); const good = d <= tol; ok = ok && good; console.log(`${nm.padEnd(60)} ${good ? "OK" : "*** ÉCART ***"} ${a} vs ${b}`); };
const cases = { brut: {}, pondere_non_stratifie: { weights: w }, pondere_stratifie: { weights: w, strata: st }, brut_stratifie: { strata: st } };
for (const [k, o] of Object.entries(cases)) { const R = EP.winRatioW(comps, g, { ...o, classOnly: true }); const E = A[k];
  chk(`${k} : victoires (masse)`, R.W, E.victoires); chk(`${k} : défaites (masse)`, R.L, E.defaites); chk(`${k} : égalités`, R.ties, E.egalites); chk(`${k} : win ratio`, R.wr, E.win_ratio); chk(`${k} : win odds`, R.wo, E.win_odds); chk(`${k} : bénéfice net`, R.nb, E.benefice_net);
  if (E.niveau1_victoires !== undefined) { chk(`${k} : victoires au niveau 1`, R.byLevel[0].w, E.niveau1_victoires); chk(`${k} : défaites au niveau 1`, R.byLevel[0].l, E.niveau1_defaites); }
  if (k === "pondere_stratifie") { const non = R.non.map(x => x.s).sort(); const good = JSON.stringify(non) === JSON.stringify(A.centres_sans_paire); ok = ok && good; console.log(`${"strates non informatives".padEnd(60)} ${good ? "OK" : "*** ÉCART ***"} ${non} vs ${A.centres_sans_paire}`);
    const nex = R.excl.t + R.excl.c; const g2 = nex === A.n_non_classables; ok = ok && g2; console.log(`${"patients non classables".padEnd(60)} ${g2 ? "OK" : "*** ÉCART ***"} ${nex} vs ${A.n_non_classables}`); } }
const Bt = EP.wrBoot(comps, g, { weights: w, strata: st, classOnly: true, cluster: true }, 300, 20261202); const good = Bt.wrLo < Bt.wr && Bt.wr < Bt.wrHi && Bt.nOk > 250; ok = ok && good;
console.log(`${"bootstrap en grappes (300 réplicats) : IC contenant l'estimation".padEnd(60)} ${good ? "OK" : "*** ÉCART ***"} ${Bt.wr.toFixed(4)} [${Bt.wrLo.toFixed(3)} ; ${Bt.wrHi.toFixed(3)}] (${Bt.nOk})`);
fs.writeFileSync(path.join(__dirname, "wr_app.json"), JSON.stringify({ boot: { lwr: Bt.boot.lwr.slice(0, 5) } }));
console.log(ok ? "Win ratio pondéré et stratifié : OK" : "ÉCARTS"); if (!ok) process.exitCode = 1;
