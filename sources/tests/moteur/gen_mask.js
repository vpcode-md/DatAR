// Masquage réversible : SHA-256 et HMAC contre le module crypto de Node ; restitution exacte des données ; statistiques
// calculées sur les données masquées (moteur de l'application) puis restituées, comparées aux mêmes statistiques sur les données d'origine.
// Exporte mask_orig.csv, mask_masque.csv et mask_cle.json pour ref_mask.py (statsmodels).
global.jStat = require("../../node_modules/jstat"); global.S = require("../../js/10_stats.js"); global.M = require("../../js/12_models.js"); const MK = require("../../js/19_mask.js"); const fs = require("fs"); const crypto = require("crypto");
let ok = true; const chk = (nm, e, tol) => { const g = e <= tol; ok = ok && g; console.log(`${nm.padEnd(60)} écart max ${e.toExponential(1)} ${g ? "OK" : "*** ÉCART ***"}`); };
let e = 0; for (const m of ["", "abc", "é".repeat(200), "x".repeat(1000)]) e = Math.max(e, MK.sha256(m) === crypto.createHash("sha256").update(m).digest("hex") ? 0 : 1);
const k0 = crypto.randomBytes(32).toString("hex"); for (const m of ["id|123", "P-0001", "Dupont Jean"]) e = Math.max(e, MK.hmacHex(k0, m) === crypto.createHmac("sha256", Buffer.from(k0, "hex")).update(m).digest("hex") ? 0 : 1);
chk("SHA-256 et HMAC-SHA-256 identiques au module crypto de Node", e, 0);
const r = S.rng(5); const nrm = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }; const rows = [];
for (let i = 0; i < 300; i++) { const age = Math.round(60 + 12 * nrm()), sexe = r() < 0.45 ? "F" : "H", grp = ["A", "B", "C"][Math.floor(r() * 3)], poids = Math.round((70 + 0.2 * (age - 60) + (sexe === "F" ? -9 : 0) + 10 * nrm()) * 10) / 10;
  const lac = Math.round((2.5 + 0.03 * (age - 60) + (grp === "C" ? 0.6 : 0) + 0.8 * nrm()) * 100) / 100; const dc = r() < 1 / (1 + Math.exp(-(-2 + 0.04 * (age - 60) + 0.5 * lac - 1.25))) ? "Oui" : "Non"; const sev = ["léger", "modéré", "sévère"][Math.min(2, Math.floor(r() * 3))];
  const d0 = Date.UTC(2023, 0, 1) + Math.floor(r() * 365) * 864e5, d1 = d0 + Math.floor(1 + r() * 60) * 864e5;
  rows.push({ IPP: "IPP" + String(100000 + i), Age: age, Sexe: sexe, Groupe: grp, Poids: r() < 0.05 ? null : poids, Lactate: lac, Deces: dc, Gravite: sev, Entree: (z => `${z.slice(8, 10)}/${z.slice(5, 7)}/${z.slice(0, 4)}`)(new Date(d0).toISOString()),   /* JJ/MM/AAAA */ Sortie: new Date(d1).toISOString().slice(0, 10) }); }
const vars = [["IPP", "token"], ["Age", "affine"], ["Sexe", "codes"], ["Groupe", "codes"], ["Poids", "affine"], ["Lactate", "affine"], ["Deces", "codes"], ["Gravite", "codes_ord"], ["Entree", "date"], ["Sortie", "date"]].map(([col, kind]) => ({ col, kind, label: col, nature: kind === "affine" ? "continue" : kind === "date" ? "date" : "nominale", levels: col === "Gravite" ? ["léger", "modéré", "sévère"] : undefined }));
const Mk = MK.maskTable(rows, vars, { idCol: "IPP", keyHex: k0, now: "2026-11-29T00:00:00Z" }); const key = Mk.key; const A = c => key.vars.find(v => v.col === c).alias;
chk("Restitution exacte des données (toutes les cellules)", Mk.check.mismatches, 0);
const back = MK.restoreRows(Mk.rows, key); const byId = new Map(rows.map(x => [x.IPP, x])); let bad = 0;
back.forEach(b => { const o = byId.get(b.IPP); for (const c of Object.keys(o)) if (String(o[c] ?? "") !== String(b[c] ?? "")) bad++; }); chk("Restitution après mélange des lignes (comparaison par identifiant)", bad, 0);
const dp = s => MK.parseDate(s).t; let dd = 0; Mk.rows.forEach(m => { const o = byId.get(key.ids[m[A("IPP")]]); const di = (dp(m[A("Sortie")]) - dp(m[A("Entree")])) - (dp(o.Sortie) - dp(o.Entree)); dd = Math.max(dd, Math.abs(di)); }); chk("Durées entre dates conservées (JJ/MM/AAAA et AAAA-MM-JJ, format d'origine)", dd, 0);
// statistiques : données d'origine contre données masquées restituées
const col = (R, c, f = x => x) => R.map(x => x[c]).map(f); const nf = v => v === null ? NaN : +v; const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(a));
const o1 = rows, m1 = Mk.rows; const mean = a => { const z = a.filter(Number.isFinite); return z.reduce((s, v) => s + v, 0) / z.length; }; const sd = a => { const z = a.filter(Number.isFinite), m = mean(z); return Math.sqrt(z.reduce((s, v) => s + (v - m) ** 2, 0) / (z.length - 1)); };
e = 0; for (const c of ["Age", "Poids", "Lactate"]) { e = Math.max(e, rel(mean(col(o1, c, nf)), MK.restoreStat("level", [mean(col(m1, A(c), nf))], key, A(c))[0]), rel(sd(col(o1, c, nf)), MK.restoreStat("scale", [sd(col(m1, A(c), nf))], key, A(c))[0])); } chk("Moyennes et écarts-types restitués", e, 1e-12);
const tt = (R, c, g, a, b) => S.tTest(R.filter(x => x[g] === a).map(x => nf(x[c])).filter(Number.isFinite), R.filter(x => x[g] === b).map(x => nf(x[c])).filter(Number.isFinite));
const t0 = tt(o1, "Poids", "Sexe", "F", "H"), t1 = tt(m1, A("Poids"), A("Sexe"), key.vars.find(v => v.col === "Sexe").codes.F, key.vars.find(v => v.col === "Sexe").codes.H);
chk("Test t (Poids selon le sexe) : p identique, différence restituée", Math.max(Math.abs(t0.p - t1.p), rel(t0.diff ?? (t0.m1 - t0.m2), MK.restoreStat("scale", [t1.diff ?? (t1.m1 - t1.m2)], key, A("Poids"))[0])), 1e-10);
const cc = (R, a, b) => { const P = R.filter(x => Number.isFinite(nf(x[a])) && Number.isFinite(nf(x[b]))); const u = P.map(x => nf(x[a])), v = P.map(x => nf(x[b])); const mu = mean(u), mv = mean(v); let sxy = 0, sxx = 0, syy = 0; u.forEach((z, i) => { sxy += (z - mu) * (v[i] - mv); sxx += (z - mu) ** 2; syy += (v[i] - mv) ** 2; }); const rr = sxy / Math.sqrt(sxx * syy), n = u.length; return { r: rr, p: 2 * (1 - S.pt(Math.abs(rr) * Math.sqrt((n - 2) / (1 - rr * rr)), n - 2)) }; }; const c0 = cc(o1, "Age", "Lactate"), c1 = cc(m1, A("Age"), A("Lactate"));
chk("Corrélation de Pearson et p identiques", Math.max(Math.abs((c0.r ?? c0) - (c1.r ?? c1)), Math.abs((c0.p ?? 0) - (c1.p ?? 0))), 1e-12);
const lm = (R, y, xs, cats) => { const P = R.filter(x => Number.isFinite(nf(x[y])) && xs.every(c => Number.isFinite(nf(x[c])))); return M.glmFit(P.map(x => nf(x[y])), P.map(x => [1, ...xs.map(c => nf(x[c])), ...cats.map(([c, l]) => +(x[c] === l))]), "gaussian"); };
const f0 = lm(o1, "Poids", ["Age", "Lactate"], [["Sexe", "F"]]), f1 = lm(m1, A("Poids"), [A("Age"), A("Lactate")], [[A("Sexe"), key.vars.find(v => v.col === "Sexe").codes.F]]);
e = Math.max(rel(f0.beta[1], MK.restoreStat("slope", [f1.beta[1]], key, A("Poids"), A("Age"))[0]), rel(f0.beta[2], MK.restoreStat("slope", [f1.beta[2]], key, A("Poids"), A("Lactate"))[0]), rel(f0.beta[3], MK.restoreStat("slope", [f1.beta[3]], key, A("Poids"))[0]));
chk("Régression linéaire : pentes restituées (numériques et qualitative)", e, 1e-9);
chk("Régression linéaire : constante restituée", rel(f0.beta[0], MK.restoreIntercept(f1.beta[0], [[A("Age"), f1.beta[1]], [A("Lactate"), f1.beta[2]]], key, A("Poids"))), 1e-9);
const lg = (R, y, ev, xs) => { const P = R.filter(x => xs.every(c => Number.isFinite(nf(x[c])))); return M.glmFit(P.map(x => +(x[y] === ev)), P.map(x => [1, ...xs.map(c => nf(x[c]))]), "binomial"); };
const g0 = lg(o1, "Deces", "Oui", ["Age", "Lactate"]), g1 = lg(m1, A("Deces"), key.vars.find(v => v.col === "Deces").codes.Oui, [A("Age"), A("Lactate")]);
chk("Régression logistique : OR par unité restitués", Math.max(rel(Math.exp(g0.beta[1]), MK.restoreStat("ratio", [Math.exp(g1.beta[1])], key, null, A("Age"))[0]), rel(Math.exp(g0.beta[2]), MK.restoreStat("ratio", [Math.exp(g1.beta[2])], key, null, A("Lactate"))[0])), 1e-8);
chk("Régression logistique : constante restituée", rel(g0.beta[0], MK.restoreIntercept(g1.beta[0], [[A("Age"), g1.beta[1]], [A("Lactate"), g1.beta[2]]], key, null)), 1e-9);
let fm = 0; Mk.rows.forEach(m => { if (!/^\d{2}\/\d{2}\/\d{4}$/.test(m[A("Entree")]) || !/^\d{4}-\d{2}-\d{2}$/.test(m[A("Sortie")])) fm++; }); chk("Format d'origine des dates conservé après décalage", fm, 0);
const txt = `Le modèle montre un effet de ${A("Age")} et de ${key.vars.find(v => v.col === "Sexe").codes.F} chez ${Object.keys(key.ids)[0]}.`; const rt = MK.restoreText(txt, key);
chk("Restitution d'un texte (alias, modalités, jetons)", rt === `Le modèle montre un effet de Age et de Sexe = F chez ${key.ids[Object.keys(key.ids)[0]]}.` ? 0 : 1, 0);
const csv = (R, H) => [H.join(";"), ...R.map(x => H.map(h => x[h] === null ? "" : String(x[h])).join(";"))].join("\n");
fs.writeFileSync("mask_orig.csv", csv(rows, Object.keys(rows[0]))); fs.writeFileSync("mask_masque.csv", csv(Mk.rows, Mk.aliases)); fs.writeFileSync("mask_cle.json", JSON.stringify(key));
console.log(ok ? "TOUT OK" : "ÉCARTS");
