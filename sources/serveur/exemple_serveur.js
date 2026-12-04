/* =====================================================================
   EXEMPLE (non destiné à la production) : service HTTP local qui expose le moteur de DatAR.
   Il montre comment un entrepôt de données de santé (EDS) ou un portail interne pourrait appeler
   les mêmes calculs que l'application, sans navigateur. Voir docs/INTEGRATION_EDS.md pour ce qu'il
   faut ajouter avant tout usage réel : authentification, habilitations, journal d'audit, chiffrement TLS,
   hébergement certifié HDS, pseudonymisation à la source, limitation des petits effectifs.

   Lancement :  node serveur/exemple_serveur.js         (écoute 127.0.0.1:8787 seulement)
   Essais :
     curl http://127.0.0.1:8787/sante
     curl -X POST http://127.0.0.1:8787/comparer -H "content-type: application/json" -d '{"a":[5.1,4.8,6.0,5.5],"b":[6.2,6.8,7.1,6.4]}'
     curl -X POST http://127.0.0.1:8787/methodes -H "content-type: application/json" -d '{"texte":"We used IPTW and a Cox model."}'
   Aucune dépendance : seulement Node.js 18 ou plus.
   ===================================================================== */
"use strict";
const http = require("http");
const D = require("./moteur.js");
const HOST = "127.0.0.1", PORT = +(process.env.DATAR_PORT || 8787), MAX_BYTES = 5e6, MIN_CELL = 5;

/** Les seules opérations exposées (liste fermée : jamais d'appel libre d'une fonction du moteur). */
const ROUTES = {
  "GET /sante": () => ({ application: "DatAR", version: D.VERSION, statut: "ok" }),
  "GET /inventaire": () => D.inventaire(),
  /** Comparaison de deux échantillons numériques : description, normalité, t de Welch et Mann-Whitney. */
  "POST /comparer": b => { const a = D.S.nums(b.a || []), c = D.S.nums(b.b || []);
    if (a.length < MIN_CELL || c.length < MIN_CELL) return { erreur: `au moins ${MIN_CELL} valeurs par groupe (protection des petits effectifs)` };
    return { groupe_a: D.S.describe(a), groupe_b: D.S.describe(c), welch: D.S.tTest(a, c, true), mann_whitney: D.S.mannWhitney(a, c), d_cohen: D.S.cohenD(a, c) }; },
  /** Analyseur de méthodes (index bilingue intégré). */
  "POST /methodes": b => D.methodFind(String(b.texte || "").slice(0, 20000)).map(h => ({ terme: h.text, position: h.start, notion: h.e.k, nom: h.e.n, definition: h.e.d })),
  /** Score usuel (sofa, igs2, euroscore2, qsofa, lee, charlson, chadsvasc) sur des lignes déjà pseudonymisées. */
  "POST /score": b => D.CALC.computeScore(String(b.score), Array.isArray(b.lignes) ? b.lignes : [], b.correspondances || {}, b.options || {}),
};

function send(res, code, obj) { const s = JSON.stringify(obj); res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }); res.end(s); }
const server = http.createServer((req, res) => {
  const key = `${req.method} ${req.url.split("?")[0]}`, fn = ROUTES[key];
  if (!fn) return send(res, 404, { erreur: "route inconnue", routes: Object.keys(ROUTES) });
  let size = 0, chunks = [];
  req.on("data", c => { size += c.length; if (size > MAX_BYTES) { send(res, 413, { erreur: "requête trop grande" }); req.destroy(); } else chunks.push(c); });
  req.on("end", () => { if (res.writableEnded) return;
    try { const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}; const t0 = Date.now(); const out = fn(body);
      console.log(new Date().toISOString(), key, `${Date.now() - t0} ms`);   // journal sans aucune donnée
      send(res, 200, out); }
    catch (e) { send(res, 400, { erreur: String(e && e.message || e) }); } });
});
if (require.main === module) server.listen(PORT, HOST, () => console.log(`DatAR moteur ${D.VERSION} — exemple de service sur http://${HOST}:${PORT} (local uniquement)`));
module.exports = { server, ROUTES };
