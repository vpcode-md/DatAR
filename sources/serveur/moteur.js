/* =====================================================================
   Moteur de DatAR utilisable côté serveur (Node.js 18 ou plus), sans navigateur ni DOM.
   Fondation pour une version « serveur » branchée sur un entrepôt de données de santé (voir docs/INTEGRATION_EDS.md).
   Ce sont exactement les modules de l'application (sources/js), chargés tels quels : un calcul fait ici
   donne le même résultat que dans DatAR.html, et il est couvert par les mêmes tests (tests/moteur/).
   Usage :  const D = require("./moteur.js");  D.S.ttest(...), D.M.coxFit(...), D.CALC.computeScore(...)
   ===================================================================== */
"use strict";
const path = require("path");
const JS = p => path.join(__dirname, "..", "js", p);
if (!global.jStat) global.jStat = require(path.join(__dirname, "..", "node_modules", "jstat"));
if (!global.crypto && require("crypto").webcrypto) global.crypto = require("crypto").webcrypto;   // SHA-256 et HMAC du masquage
// Ordre de chargement : celui de l'application (dépendances S → M → ML…)
const S = global.S = require(JS("10_stats.js"));
const M = global.M = require(JS("12_models.js"));
const ML = global.ML = require(JS("14_ml.js"));
const CL = global.CL = require(JS("15_cluster.js"));
const MS = global.MS = require(JS("16_missing.js"));
const EP = global.EP = require(JS("17_endpoints.js"));
const PT = global.PT = require(JS("18_predtools.js"));
const MK = global.MK = require(JS("19_mask.js"));
const SC = global.SC = require(JS("21_stdcheck.js"));
const FMT = global.FMT = require(JS("22_formats.js"));
const METH = require(JS("23_methods_idx.js"));
const CALC = global.CALC = require(JS("34_calc.js"));
const VERSION = (/const DATALAB_VERSION = "([^"]+)"/.exec(require("fs").readFileSync(JS("82_rapport.js"), "utf8")) || [])[1] || "inconnue";
module.exports = Object.freeze({ VERSION, S, M, ML, CL, MS, EP, PT, MK, SC, FMT, CALC, MIDX: METH.MIDX, MCAT: METH.MCAT, methodFind: METH.methodFind,
  /** Liste des modules et de leurs fonctions publiques (pour documenter une API). */
  inventaire() { const o = {}; for (const [k, v] of Object.entries({ S, M, ML, CL, MS, EP, PT, MK, SC, FMT, CALC })) o[k] = Object.keys(v).filter(f => typeof v[f] === "function").sort(); return o; } });
