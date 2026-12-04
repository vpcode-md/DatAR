// Variables calculées : analyseur de formules, modèles et scores usuels, contre des exemples publiés et des calculs faits à la main.
global.toDate = v => { const m = String(v ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const CALC = require("../../js/34_calc.js"); let ok = true;
const chk = (nm, cond, det = "") => { ok = ok && !!cond; console.log(`${nm.padEnd(78)} ${cond ? "OK" : "*** ÉCART *** " + det}`); };
const near = (a, b, tol = 1e-6) => a !== null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const ev = (f, row, cols) => { const C = CALC.compile(f, cols || Object.keys(row)); if (C.error) return "ERR:" + C.error; return C.f(row); };

// ---- Formules ----
chk("Priorités : 1 + 2 × 3 ^ 2 = 19 ; −2^2 = −4 ; 2^3^2 = 512", ev("1 + 2 * 3 ^ 2", {}) === 19 && ev("-2^2", {}) === -4 && ev("2^3^2", {}) === 512);
chk("IMC : 70 kg, 175 cm → 22,857", near(ev("Poids / (Taille/100)^2", { Poids: "70", Taille: "175" }), 70 / 1.75 ** 2));
chk("Virgule décimale dans les données (« 1,75 » m)", near(ev("Poids / Taille^2", { Poids: 70, Taille: "1,75" }), 22.857142857, 1e-9));
chk("Valeur manquante propagée ; manquant() et defaut()", ev("Poids / Taille", { Poids: 70, Taille: "NA" }) === null && ev("manquant(Taille)", { Taille: "" }) === true && ev("defaut(Taille, 170)", { Taille: null }) === 170);
chk("si(), comparaison de texte sans tenir compte de la casse", ev('si(Sexe = "f", 0.85, 1)', { Sexe: "F" }) === 0.85 && ev('si(Sexe = "F", 0.85, 1)', { Sexe: "M" }) === 1);
chk("Somme de conditions (vrai = 1) ; et / ou / non", ev("(Age > 65) + (FC >= 100)", { Age: 70, FC: 100 }) === 2 && ev("Age > 65 et non (FC < 60)", { Age: 70, FC: 80 }) === true && ev("Age > 80 ou FC > 90", { Age: 70, FC: 95 }) === true);
chk("Logique à trois valeurs : faux et manquant = faux ; vrai ou manquant = vrai", ev("Age > 80 et FC > 90", { Age: 70, FC: null }) === false && ev("Age > 60 ou FC > 90", { Age: 70, FC: null }) === true && ev("Age > 60 et FC > 90", { Age: 70, FC: null }) === null);
chk("Division par zéro, ln(0) → manquant", ev("1 / x", { x: 0 }) === null && ev("ln(x)", { x: 0 }) === null);
chk("Noms avec espaces : `Pression art` et [Pression art]", ev("`Pression art` + [Pression art]", { "Pression art": 50 }) === 100);
chk("Fonctions : arrondi(2.345, 2) = 2,35 ; min/max ; somme_dispo ignore les manquants", ev("arrondi(2.345, 2)", {}) === 2.35 && ev("max(1, 5, 3)", {}) === 5 && ev("somme_dispo(a, b, c)", { a: 1, b: null, c: 2 }) === 3 && ev("somme(a, b)", { a: 1, b: null }) === null);
chk("Dates : jours() et annees() (âge révolu)", ev("jours(d1, d2)", { d1: "2024-01-01", d2: "2024-03-01" }) === 60 && ev("annees(n, d)", { n: "1960-06-15", d: "2024-06-14" }) === 63 && ev("annees(n, d)", { n: "1960-06-15", d: "2024-06-15" }) === 64);
chk("Erreurs : variable inconnue, fonction inconnue, parenthèse manquante", String(ev("Poidz + 1", { Poids: 1 })).includes("inconnue") && String(ev("foo(1)", {})).includes("inconnue") && String(ev("(1 + 2", {})).startsWith("ERR"));
chk("Aucun eval : du code JavaScript est refusé", String(ev("constructor.constructor('x')()", {})).startsWith("ERR"));

// ---- Modèles ----
const TP = id => CALC.TPL.find(x => x.id === id);
const cg = TP("cg").build({ age: "Age", poids: "Poids", creat: "Creat", sexe: "Sexe" }, { creat: "umol", poids: "kg" }, "F");
chk("Cockcroft-Gault : 60 ans, 70 kg, 88,4 µmol/L, homme → 77,78 mL/min ; femme × 0,85", near(ev(cg, { Age: 60, Poids: 70, Creat: 88.4, Sexe: "M" }), 80 * 70 / 72) && near(ev(cg, { Age: 60, Poids: 70, Creat: 88.4, Sexe: "F" }), 0.85 * 80 * 70 / 72));
const ck = TP("ckdepi").build({ age: "Age", creat: "Creat", sexe: "Sexe" }, { creat: "mgdl" }, "F");
const ckRef = (a, c, f) => { const k = f ? 0.7 : 0.9, al = f ? -0.241 : -0.302; return 142 * Math.min(c / k, 1) ** al * Math.max(c / k, 1) ** -1.2 * 0.9938 ** a * (f ? 1.012 : 1); };
chk("CKD-EPI 2021 : femme 50 ans 0,8 mg/dL ≈ 89,7 ; homme 70 ans 1,3 mg/dL", near(ev(ck, { Age: 50, Creat: 0.8, Sexe: "F" }), ckRef(50, 0.8, true)) && near(ev(ck, { Age: 70, Creat: 1.3, Sexe: "M" }), ckRef(70, 1.3, false)) && Math.abs(ckRef(50, 0.8, true) - 89.7) < 0.1);
chk("PaO2/FiO2 : 9 kPa et FiO2 40 % → 168,8 mmHg", near(ev(TP("pf").build({ pao2: "P", fio2: "F" }, { pao2: "kpa", fio2: "pct" }), { P: 9, F: 40 }), 9 * 7.50062 / 0.4));
chk("Score à points : âge > 65 (2 pts), FC ≥ 100 (1 pt), manquant = 0", ev(CALC.pointsFormula([{ v: "Age", op: ">", val: "65", pts: "2" }, { v: "FC", op: "≥", val: "100", pts: "1" }], true), { Age: 70, FC: null }) === 2
  && ev(CALC.pointsFormula([{ v: "Age", op: ">", val: "65", pts: "2" }, { v: "FC", op: "≥", val: "100", pts: "1" }], false), { Age: 70, FC: null }) === null);

// ---- Scores ----
const sc = (id, row, map, opts) => CALC.computeScore(id, [row], map, opts || {});
const M = keys => Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, typeof v === "string" ? { v } : v]));
// EuroSCORE II : exemple publié (homme 65 ans, NYHA II, PAC isolé programmé, fonction rénale normale) → LP −5,0464, 0,64 %
let r = sc("euroscore2", { Age: 65, Sexe: "M", CC: 100, NYHA: "II", FEVG: 60, PAPs: 25, Urg: "Programmée", Geste: "PAC isolé" }, M({ age: "Age", sexe: "Sexe", clairance: "CC", nyha: "NYHA", fevg: "FEVG", paps: "PAPs", urg: { v: "Urg", lv: { "Programmée": "elect" } }, geste: { v: "Geste", lv: { "PAC isolé": "cabg" } } }));
const lp = -5.324537 + 0.0285181 * 6 + 0.1070545; chk("EuroSCORE II : exemple publié (LP −5,0464 → 0,64 %)", near(r.values[0], 100 / (1 + Math.exp(-lp))) && Math.abs(lp + 5.0464) < 1e-4 && Math.abs(r.values[0] - 0.64) < 0.005, String(r.values[0]));
// cas lourd calculé à la main
r = sc("euroscore2", { Age: 80, Sexe: "F", Creat: 150, Poids: 60, Dia: "non", NYHA: "4", FEVG: 25, PAPs: 60, Urg: "urgence", Geste: "deux gestes", Redux: "oui", Aorte: "oui" },
  M({ age: "Age", sexe: "Sexe", creat: "Creat", poids: "Poids", dialyse: "Dia", nyha: "NYHA", fevg: "FEVG", paps: "PAPs", urg: { v: "Urg", lv: { urgence: "emerg" } }, geste: { v: "Geste", lv: { "deux gestes": "two" } }, redux: "Redux", aorte: "Aorte" }));
const cc = (140 - 80) * 60 * 0.85 / (72 * 150 / 88.4); const lp2 = -5.324537 + 0.0285181 * 21 + 0.2196434 + (cc <= 50 ? 0.8592256 : 0.303553) + 0.5597929 + 0.8084096 + 0.3491475 + 0.7039121 + 0.5521478 + 1.118599 + 0.6527205;
chk(`EuroSCORE II : femme 80 ans, clairance calculée ${cc.toFixed(1)} mL/min, NYHA IV, FEVG 25 %, PAPs 60, urgence, 2 gestes, redux, aorte`, near(r.values[0], 100 / (1 + Math.exp(-lp2))), `${r.values[0]} vs ${100 / (1 + Math.exp(-lp2))}`);
// IGS II : exemple publié (70 points → mortalité 83,8 %)
const igsRow = { Age: 72, FC: 130, PAS: 85, T: 39.2, VM: "oui", PF: 150, Diu: 400, BUN: 40, GB: 12, K: 4, Na: 140, HCO3: 13, Bili: 1, GCS: 12, Adm: "médicale" };
const igsMap = M({ age: "Age", fc: "FC", pas: "PAS", temp: "T", vent: "VM", pf: "PF", diurese: "Diu", uree: { v: "BUN", u: "bun" }, leuco: "GB", k: "K", na: "Na", hco3: "HCO3", bili: { v: "Bili", u: "mgdl" }, gcs: "GCS", adm: { v: "Adm", lv: { "médicale": "med" } } });
r = CALC.computeScore("igs2", [igsRow], igsMap, { mort: true });
chk("IGS II : exemple publié (70 points ; mortalité prédite 83,8 %)", r.values[0] === 70 && Math.abs(r.mort[0] - 83.8) < 0.05, `${r.values[0]} / ${r.mort && r.mort[0]}`);
r = CALC.computeScore("igs2", [{ ...igsRow, VM: "non" }], igsMap, {}); chk("IGS II : PaO2/FiO2 non compté sans ventilation (61 points)", r.values[0] === 61, String(r.values[0]));
r = CALC.computeScore("igs2", [{ ...igsRow, HCO3: null }], igsMap, {}); const r2 = CALC.computeScore("igs2", [{ ...igsRow, HCO3: null }], igsMap, { missing: "normal" });
chk("IGS II : composante manquante → score manquant, ou 0 point (64) selon l'option", r.values[0] === null && r2.values[0] === 64, `${r.values[0]} / ${r2.values[0]}`);
r = CALC.computeScore("igs2", [{ ...igsRow, Urea: 10.5, Bil: 70, Meta: "oui", Hem: "oui" }], { ...igsMap, uree: { v: "Urea", u: "mmol" }, bili: { v: "Bil", u: "umol" }, meta: { v: "Meta" }, hemato: { v: "Hem" } }, {});
chk("IGS II : urée 10,5 mmol/L (6), bilirubine 70 µmol/L (4), cancer métastatique et hémopathie → 10 (la plus forte)", r.values[0] === 70 + 4 + 10, String(r.values[0]));
// SOFA
const sofaMap = M({ pao2: "PaO2", fio2: "FiO2", vent: "VM", plaq: "Plaq", bili: "Bili", pam: "PAM", nad: "NAD", dobu: "Dobu", gcs: "GCS", creat: "Creat", diurese: "Diu" });
r = CALC.computeScore("sofa", [{ PaO2: 80, FiO2: 0.6, VM: 1, Plaq: 45, Bili: 40, PAM: 65, NAD: 0.15, Dobu: null, GCS: 9, Creat: 320, Diu: 180 }], sofaMap, { subs: true });
chk("SOFA : P/F 133 ventilé (3), plaquettes 45 (3), bili 40 µmol/L (2), NAD 0,15 (4), GCS 9 (3), créat 320 + diurèse 180 (4) = 19", r.values[0] === 19 && r.subs.respiratoire[0] === 3 && r.subs.cardiovasculaire[0] === 4 && r.subs.renal[0] === 4, JSON.stringify(r.subs));
r = CALC.computeScore("sofa", [{ PaO2: 80, FiO2: 0.6, Plaq: 160, Bili: 15, PAM: 75, GCS: 15, Creat: 100 }], M({ pao2: "PaO2", fio2: "FiO2", plaq: "Plaq", bili: "Bili", pam: "PAM", gcs: "GCS", creat: "Creat" }), { subs: true });
chk("SOFA : sans variable de ventilation, respiratoire plafonné à 2 (avec mention)", r.values[0] === 2 && r.notes.some(n => n.includes("assistance respiratoire")), JSON.stringify([r.values, r.notes]));
r = CALC.computeScore("sofa", [{ Bili: 1.2, Creat: 1.2, Plaq: 100, PAM: 70, GCS: 13, PF: 300 }], M({ bili: { v: "Bili", u: "mgdl" }, creat: { v: "Creat", u: "mgdl" }, plaq: "Plaq", pam: "PAM", gcs: "GCS", pf: "PF" }), { subs: true });
chk("SOFA : seuils en mg/dL et bornes (bili 1,2 → 1 ; créat 1,2 → 1 ; plaquettes 100 → 1 ; PAM 70 → 0 ; GCS 13 → 1 ; P/F 300 → 1)", r.values[0] === 5, JSON.stringify(r.subs));
r = CALC.computeScore("sofa", [{ Dopa: 6, PAM: 80 }, { Dopa: 4, PAM: 80 }, { Dobu: 5, PAM: 80 }, { PAM: 60 }], M({ dopa: "Dopa", dobu: "Dobu", pam: "PAM" }), { subs: true, missing: "normal" });
chk("SOFA cardiovasculaire : dopamine 6 (3), dopamine 4 (2), dobutamine (2), PAM 60 (1)", JSON.stringify(r.subs.cardiovasculaire) === "[3,2,2,1]", JSON.stringify(r.subs.cardiovasculaire));
// qSOFA, Lee, Charlson, CHA2DS2-VASc
r = CALC.computeScore("qsofa", [{ FR: 22, PAS: 100, GCS: 15 }, { FR: 21, PAS: 101, GCS: 14 }], M({ fr: "FR", pas: "PAS", gcs: "GCS" })); chk("qSOFA : bornes FR ≥ 22, PAS ≤ 100, GCS < 15", JSON.stringify(r.values) === "[2,1]");
r = CALC.computeScore("lee", [{ C: "oui", Co: "non", Cr: 180 }, { C: "oui", Co: "oui", Cr: 170 }], M({ chir: "C", coro: "Co", creat: "Cr" })); chk("Lee : créatinine > 177 µmol/L compte 1 ; facteurs non associés absents", JSON.stringify(r.values) === "[2,2]", JSON.stringify(r.values));
r = CALC.computeScore("charlson", [{ Age: 72, Foie1: 1, Foie3: 1, Diab1: 1, Diab2: 1, Meta: 1, Tum: 1 }], M({ age: "Age", foie1: "Foie1", foie3: "Foie3", diab1: "Diab1", diab2: "Diab2", meta: "Meta", tumeur: "Tum" }));
chk("Charlson : hiérarchie (hépatopathie sévère 3, diabète compliqué 2, métastases 6) + âge 70-79 (3) = 14", r.values[0] === 14, String(r.values[0]));
r = CALC.computeScore("chadsvasc", [{ Age: 76, Sexe: "F", HTA: "oui", AVC: "oui" }, { Age: 66, Sexe: "M", HTA: "non", AVC: "non" }], M({ age: "Age", sexe: "Sexe", hta: "HTA", avc: "AVC" })); chk("CHA2DS2-VASc : femme 76 ans, HTA, AVC = 6 ; homme 66 ans = 1", JSON.stringify(r.values) === "[6,1]", JSON.stringify(r.values));
// unités
r = sc("euroscore2", { Age: 65, Sexe: "M", CC: 100, NYHA: "II" }, M({ age: "Age", sexe: "Sexe", clairance: "CC", nyha: "NYHA" }));
chk("EuroSCORE II : FEVG, PAPs, urgence et geste non associés → non calculé (ou normaux sur option)", r.values[0] === null && near(sc("euroscore2", { Age: 65, Sexe: "M", CC: 100, NYHA: "II" }, M({ age: "Age", sexe: "Sexe", clairance: "CC", nyha: "NYHA" }), { missing: "normal" }).values[0], 100 / (1 + Math.exp(-lp))));
chk("Unités : °F → °C, BUN → urée (28 mg/dL ≈ 10 mmol/L), g/L d'urée → mmol/L", near(CALC.toRef("temp", "f", 102.2), 39) && Math.abs(CALC.toRef("uree", "bun", 28) - 10) < 0.01 && near(CALC.toRef("uree", "gl", 0.6), 9.99));
chk("Unité proposée d'après les valeurs (créatinine 80–120 → µmol/L ; 0,8–1,4 → mg/dL)", CALC.guessUnit("creat", [80, 95, 120]) === "umol" && CALC.guessUnit("creat", [0.8, 1.1, 1.4]) === "mgdl");
console.log(ok ? "\nTOUT OK" : "\n*** ÉCARTS ***"); process.exit(ok ? 0 : 1);
