// Contrôle de standardisation : jeu volontairement désordonné, détections et corrections attendues (valeur par valeur).
const SC = require("../../js/21_stdcheck.js"); let ok = true; const chk = (nm, cond, det = "") => { ok = ok && !!cond; console.log(`${nm.padEnd(70)} ${cond ? "OK" : "*** ÉCART *** " + det}`); };
const rep = (a, n) => Array.from({ length: n }, () => a); const run = (vals, info) => { const R = SC.analyze(vals, info); const by = c => R.issues.find(i => i.code === c); return { R, by }; };
// dates mélangées
let r = run(["2024-03-05", "05/03/2024", "5/3/24", "2024/03/06", "15 mars 2024", "45356", "31/02/2024", "2024-03-07 08:30", "03/2024", "12/01/1850", ...rep("2024-01-10", 20)], { name: "Date_entree", nature: "date" });
chk("Dates : formats mélangés détectés et convertis en AAAA-MM-JJ", r.by("date_format") && r.by("date_format").map.get("05/03/2024") === "2024-03-05" && r.by("date_format").map.get("5/3/24") === "2024-03-05" && r.by("date_format").map.get("15 mars 2024") === "2024-03-15" && r.by("date_format").map.get("45356") === "2024-03-05" && r.by("date_format").map.get("2024/03/06") === "2024-03-06", JSON.stringify(r.by("date_format") && [...r.by("date_format").map]));
chk("Dates : heure conservée (AAAA-MM-JJ hh:mm)", !r.by("date_format").map.has("2024-03-07 08:30"));
chk("Dates : date impossible (31/02), partielle (03/2024), hors période (1850)", r.by("date_invalide") && r.by("date_invalide").map.has("31/02/2024") && r.by("date_partielle") && r.by("date_partielle").map.has("03/2024") && r.by("date_periode") && r.by("date_periode").map.has("12/01/1850"));
r = run(["03/15/2024", "04/20/2024", "01/02/2024", ...rep("12/25/2023", 5)], { name: "D", nature: "date" });
chk("Dates : format américain MM/JJ reconnu (aucun jour > 12 en tête)", r.by("date_us") && r.by("date_format").map.get("03/15/2024") === "2024-03-15" && r.by("date_format").map.get("01/02/2024") === "2024-01-02");
r = run(["15/03/2024", "03/15/2024", "01/02/2024"], { name: "D", nature: "date" }); chk("Dates : ordre jour/mois incohérent signalé (bloquant)", r.by("date_ordre") && r.by("date_ordre").sev === "bloquant");
// nombres
r = run(["12,5", "13.2", "14", "1 200", "1.200,5", "70kg", "65 kg", "<0,5", "> 100", "non fait", "?", ...rep("999", 3), ...rep("15,1", 20), "12 %"], { name: "Taux", nature: "continue" });
chk("Nombres : séparateurs décimaux mélangés → nombres", r.by("decimale") && r.by("decimale").map.get("12,5") === 12.5 && r.by("decimale").map.get("13.2") === 13.2);
chk("Nombres : milliers (« 1 200 », « 1.200,5 »)", r.by("milliers") && r.by("milliers").map.get("1 200") === 1200 && r.by("milliers").map.get("1.200,5") === 1200.5);
chk("Nombres : unité dans la valeur retirée (kg)", r.by("unite") && r.by("unite").map.get("70kg") === 70 && r.by("unite").unit === "kg");
chk("Nombres : valeurs censurées et texte signalés, codes 999 → manquant", r.by("censure") && r.by("censure").map.get("<0,5") === 0.5 && r.by("texte_numerique") && r.by("texte_numerique").map.has("non fait") && r.by("sentinelle") && r.by("sentinelle").map.get("999") === null);
chk("Nombres : signe % retiré", r.by("pourcentage") && r.by("pourcentage").map.get("12 %") === 12);
r = run(["1200 g", "1,3 kg", ...rep("2,5 kg", 10), "800 g"], { name: "Poids_naissance", nature: "continue" });
chk("Nombres : unités convertibles (g et kg) → kg", r.by("unite") && r.by("unite").map.get("1200 g") === 1.2 && r.by("unite").map.get("800 g") === 0.8 && r.by("unite").unit === "kg", JSON.stringify(r.by("unite") && [...r.by("unite").map]));
r = run([...Array.from({ length: 40 }, (_, i) => String(160 + (i % 30))), "1,75", "1,62", "17500"], { name: "Taille", nature: "continue" });
chk("Nombres : erreur d'unité reconnue (1,75 m pour 175 cm) → ×100 ; 17500 (motif inconnu) signalé sans correction", r.by("echelle") && r.by("echelle").map.get("1,75") === 175 && !r.by("echelle").map.has("17500") && r.by("aberrante") && r.by("aberrante").map.get("17500") === 17500 && r.by("aberrante").flagOnly, JSON.stringify(r.by("echelle") && [...r.by("echelle").map]));
// sécurité des données (rapports de test, décembre 2026)
r = run([...Array.from({ length: 60 }, (_, i) => String(55 + (i % 40))), "7", "750"], { name: "poids", label: "Poids (kg)", nature: "continue", min: 30, max: 250 });
chk("Échelle : poids 7 (médiane 75 kg) signalé « à vérifier », sans correction ×10 proposée", (!r.by("echelle") || !r.by("echelle").map.has("7")) && r.by("aberrante") && r.by("aberrante").map.has("7"), JSON.stringify(r.R.issues.map(i => [i.code, [...i.map]])));
r = run([...Array.from({ length: 60 }, (_, i) => String(60 + 3 * (i % 30))), "1103", "949", "1715"], { name: "creatinine", nature: "continue", unit: "µmol/L", min: 20, max: 1500 });
chk("Échelle : créatinine 1 103 / 949 / 1 715 → aucune division par 10 proposée ; 1 715 hors bornes signalé", !r.by("echelle") && !r.by("aberrante") && r.by("hors_bornes") && r.by("hors_bornes").map.get("1715") === 1715 && !r.by("hors_bornes").map.has("1103"));
r = run([...Array.from({ length: 60 }, (_, i) => String(80 + i)), "12,1", "14", "19,3"], { name: "pao2", nature: "continue" });
chk("Unités : PaO2 en kPa → mmHg × 7,50062 (12,1 → 90,8 ; 14 → 105 ; 19,3 → 144,8), non coché d'office", r.by("unite_alt") && r.by("unite_alt").map.get("12,1") === 90.8 && r.by("unite_alt").map.get("14") === 105 && r.by("unite_alt").map.get("19,3") === 144.8 && !r.by("unite_alt").auto);
r = run([...Array.from({ length: 40 }, (_, i) => String(4 + (i % 5))), "1,1"], { name: "glycemie", nature: "continue" }); chk("Unités : glycémie 1,1 g/L → 6,1 mmol/L", r.by("unite_alt") && r.by("unite_alt").map.get("1,1") === 6.1);
r = run([...Array.from({ length: 40 }, (_, i) => String(21 + i)), "0,4"], { name: "FiO2", nature: "continue" }); chk("Unités : FiO2 0,4 → 40 %", r.by("unite_alt") && r.by("unite_alt").map.get("0,4") === 40);
r = run([...Array.from({ length: 40 }, (_, i) => String(36 + (i % 4))), "100,4"], { name: "Temperature", nature: "continue" }); chk("Unités : température 100,4 °F → 38 °C", r.by("unite_alt") && r.by("unite_alt").map.get("100,4") === 38);
r = run([...rep("1", 20), ...rep("3", 15), ...rep("6", 10), ...rep("06", 8), ...rep("02", 2)], { name: "mrs_sortie", nature: "ordinale", allowed: ["0", "1", "2", "3", "4", "5", "6"] });
chk("Zéros initiaux : « 06 » → 6 et « 02 » → 2 (valeurs autorisées), pas « manquant »", r.by("zero_initial") && r.by("zero_initial").map.get("06") === "6" && r.by("zero_initial").map.get("02") === "2" && !r.by("hors_liste"), JSON.stringify(r.R.issues.map(i => [i.code, [...i.map]])));
r = run([...rep("15", 20), ...rep("3", 5), ...rep("03", 10), ...rep("8", 6)], { name: "glasgow", nature: "ordinale" }); chk("Zéros initiaux sans liste autorisée (Glasgow « 03 » → 3)", r.by("zero_initial") && r.by("zero_initial").map.get("03") === "3");
r = run([...Array.from({ length: 30 }, (_, i) => String(30 + i)), "35."], { name: "x", nature: "continue" }); chk("Nombres : « 35. » lu comme 35 (et non comme du texte)", r.by("point_final") && r.by("point_final").map.get("35.") === 35 && (!r.by("texte_numerique") || !r.by("texte_numerique").map.has("35.")));
r = run([...rep("Orlean", 30), ...rep("Orlea", 12), ...rep("LeMans", 20), ...rep("LeMan", 8), ...rep("Brive", 9), ...rep("Brives", 3), ...rep("Tours", 25)], { name: "centre", nature: "nominale" });
chk("Variantes proches (Orlea/Orlean, LeMan/LeMans, Brive/Brives) regroupées sous la forme la plus fréquente, à valider (V-A20)", r.by("variante") && r.by("variante").map.get("Orlea") === "Orlean" && r.by("variante").map.get("LeMan") === "LeMans" && r.by("variante").map.get("Brives") === "Brive" && r.by("variante").manual && !r.by("variante").map.has("Tours"));
r = run(["P1", "P2", "P2", "P3"], { name: "Num", nature: "id", isKey: true, dupCheck: true }); chk("Identifiants : doublon signalé pour une variable de nature Identifiant de la table cible", r.by("doublon") && r.by("doublon").map.has("P2"));
// modalités
r = run([...rep("Oui", 30), "oui", "OUI ", "O", "1", ...rep("Non", 30), "non", "N", "0", "no"], { name: "Diabete", nature: "binaire", allowed: ["Oui", "Non"] });
const all = new Map(); r.R.issues.forEach(i => i.map.forEach((v, k) => all.set(k, v)));
chk("Modalités : casse et espaces (oui, OUI ) → Oui", all.get("oui") === "Oui" && all.get("OUI ") === "Oui");
chk("Modalités : codes oui/non mélangés (O, 1, N, 0, no) → Oui / Non", all.get("O") === "Oui" && all.get("1") === "Oui" && all.get("N") === "Non" && all.get("0") === "Non" && all.get("no") === "Non", JSON.stringify([...all]));
r = run([...rep("Homme", 20), "H", "M", "masculin", ...rep("Femme", 18), "F", "féminin"], { name: "Sexe", nature: "binaire" });
const sx = r.by("synonymes"); chk("Modalités : synonymes (H, M, masculin / F, féminin) → Homme / Femme", sx && sx.map.get("H") === "Homme" && sx.map.get("masculin") === "Homme" && sx.map.get("F") === "Femme" && sx.map.get("féminin") === "Femme");
r = run([...rep("Nosocomiale", 30), "Nosocomale", ...rep("Communautaire", 25), "Comunautaire", "Autre"], { name: "Type", nature: "nominale", allowed: ["Nosocomiale", "Communautaire"] });
chk("Modalités : fautes de frappe (Nosocomale, Comunautaire) et valeur hors liste (Autre)", r.by("faute") && r.by("faute").map.get("Nosocomale") === "Nosocomiale" && r.by("faute").map.get("Comunautaire") === "Communautaire" && r.by("hors_liste") && r.by("hors_liste").map.has("Autre") && !r.by("hors_liste").map.has("Nosocomale"));
r = run(["FÃ©minin", ...rep("Féminin", 10), " Masculin", "Masculin  "], { name: "Genre", nature: "nominale" });
chk("Texte : encodage (FÃ©minin → Féminin) et espaces", r.by("encodage") && r.by("encodage").map.get("FÃ©minin") === "Féminin" && r.by("espaces") && r.by("espaces").map.get(" Masculin") === "Masculin");
// identifiants
r = run(["DEMO-0001", "DEMO-0002", "demo-0003", " DEMO-0004", "DEMO-5", "DEMO-0006", "DEMO-0006"], { name: "ID", isKey: true, unique: true });
const idm = r.by("identifiant"); chk("Identifiants : casse, espaces, zéros initiaux ; doublons signalés", idm && idm.map.get("demo-0003") === "DEMO-0003" && idm.map.get(" DEMO-0004") === "DEMO-0004" && idm.map.get("DEMO-5") === "DEMO-0005" && r.by("doublon"));
// colonne propre : aucun constat
r = run([...Array.from({ length: 50 }, (_, i) => 60 + (i % 20) + 0.5)], { name: "Age", nature: "continue" }); chk("Colonne propre (nombres) : aucun constat", r.R.issues.length === 0, JSON.stringify(r.R.issues.map(i => i.code)));
r = run([...rep("2024-01-05", 10), "2024-02-03"], { name: "D", nature: "date" }); chk("Colonne propre (dates ISO) : aucun constat", r.R.issues.length === 0, JSON.stringify(r.R.issues.map(i => i.code)));
chk("Noms de colonnes non standard signalés", SC.colNames(["Age", "Date entrée", "poids", "Poids", "2e_dose"]).length === 3, JSON.stringify(SC.colNames(["Age", "Date entrée", "poids", "Poids", "2e_dose"])));
{ const crp = [12, 45, 8, 3, 102, 7, 2, 3, 60, 15, 22, 30, 18, 25, 33, 41, 14, 9, 27, 36, 19, 4, 150, 11]; const q = run(crp.map(String), { name: "CRP" });
  chk("Nombres : distribution asymétrique (CRP 2 à 150) : pas de fausse erreur d'échelle", !q.by("echelle"), JSON.stringify(q.R.issues.map(i => i.code)));
  const w = run([...[70, 68, 72, 80, 77, 64, 59, 91, 66, 75, 71, 69].map(String), "999", "1 200"], { name: "Poids" });
  chk("Nombres : 999 isolé et extrême → code manquant ; 1 200 kg non « corrigé » en 120", w.by("sentinelle") && w.by("sentinelle").map.get("999") === null && !(w.by("echelle") && w.by("echelle").map.has("1 200")), JSON.stringify(w.R.issues.map(i => [i.code, [...i.map]]))); }
console.log(ok ? "TOUT OK" : "ÉCARTS");
