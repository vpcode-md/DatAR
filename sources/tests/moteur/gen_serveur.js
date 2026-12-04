// Fondations serveur : le moteur se charge dans Node sans navigateur, et l'exemple de service répond comme l'application.
const path = require("path"); const D = require(path.join(__dirname, "../../serveur/moteur.js")); const { ROUTES } = require(path.join(__dirname, "../../serveur/exemple_serveur.js"));
let ok = true; const chk = (nm, cond, det = "") => { ok = ok && !!cond; console.log(`${nm.padEnd(78)} ${cond ? "OK" : "*** ÉCART *** " + det}`); };
const inv = D.inventaire();
chk("Moteur chargé hors navigateur : 11 modules, fonctions publiques listées", Object.keys(inv).length === 11 && inv.S.includes("tTest") && inv.M.length > 20);
chk("Version lue dans l'application", /^\d{4}\.\d{2}\.\d{2}$/.test(D.VERSION), D.VERSION);
const a = [5.1, 4.8, 6.0, 5.5, 5.2, 4.9], b = [6.2, 6.8, 7.1, 6.4, 6.6, 7.0]; const r = ROUTES["POST /comparer"]({ a, b });
chk("Service /comparer : même t de Welch que le moteur de l'application", Math.abs(r.welch.p - D.S.tTest(a, b, true).p) < 1e-15 && r.welch.p < 0.001, JSON.stringify(r.welch));
chk("Service /comparer : refus des petits effectifs (< 5 par groupe)", !!ROUTES["POST /comparer"]({ a: [1, 2], b: [3, 4] }).erreur);
const m = ROUTES["POST /methodes"]({ texte: "We used inverse probability of treatment weighting, a Cox model and multiple imputation by chained equations." }); const mt = m.map(x => x.terme); m.splice(0, m.length, ...m.map(x => x.notion));
chk("Service /methodes : IPTW, Cox, imputation multiple reconnus", ["iptw", "cox", "mi"].every(k => m.includes(k)), m.join(","));
chk("Service /methodes : terme exact du texte renvoyé", mt.some(t => /inverse probability/i.test(t)), mt.join("; "));
chk("Route inconnue absente de la liste fermée", !ROUTES["POST /eval"] && Object.keys(ROUTES).length === 5);
console.log(ok ? "\nTOUT OK" : "\n*** ÉCARTS ***"); process.exit(ok ? 0 : 1);
