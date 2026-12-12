// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* =====================================================================
   Façade publique window.DatAR : point d'entrée stable pour une intégration future
   (portail d'un entrepôt de données de santé, page intranet qui embarque la version hébergée,
   tests automatisés). Voir docs/INTEGRATION_EDS.md.
   - lecture seule par défaut : version, moteurs de calcul, état du projet (sans les données brutes) ;
   - importer() charge une table, mais seulement après la confirmation habituelle de l'utilisateur
     si un travail non exporté serait perdu, et l'inscrit au journal.
   Aucune fonction ici n'ouvre de connexion réseau.
   ===================================================================== */
const DATAR_FACADE_V = 1;
function datarFacade() {
  const moteurs = {
    S: typeof S !== "undefined" ? S : null,
    M: typeof M !== "undefined" ? M : null,
    ML: typeof ML !== "undefined" ? ML : null,
    CL: typeof CL !== "undefined" ? CL : null,
    MS: typeof MS !== "undefined" ? MS : null,
    EP: typeof EP !== "undefined" ? EP : null,
    PT: typeof PT !== "undefined" ? PT : null,
    MK: typeof MK !== "undefined" ? MK : null,
    SC: typeof SC !== "undefined" ? SC : null,
    FMT: typeof FMT !== "undefined" ? FMT : null,
    CALC: typeof CALC !== "undefined" ? CALC : null
  }; // sans eval (interdit par la CSP)
  for (const k of Object.keys(moteurs)) if (!moteurs[k]) delete moteurs[k];
  return Object.freeze({
    api: DATAR_FACADE_V,
    application: "DatAR",
    version: typeof DATALAB_VERSION !== "undefined" ? DATALAB_VERSION : "",
    moteurs: Object.freeze(moteurs),
    /** Description du projet (tables, colonnes, effectifs) sans aucune valeur individuelle. */
    structure() {
      return {
        charge: !!P.loaded,
        nom: P.name || "",
        cible: P.cible || null,
        cle: P.cle || null,
        tables: (P.order || []).map(n => ({
          nom: n,
          role: P.tables[n].role,
          lignes: P.tables[n].rows.length,
          colonnes: [...P.tables[n].cols]
        })),
        pseudonymisationRenforcee: !!(typeof anonReady === "function" && anonReady()),
        llm: !!(typeof llmOn === "function" && llmOn())
      };
    },
    /** État de travail (analyses, fiche, décisions…) au format du Classeur complet, sans les données. */
    etat() {
      return JSON.parse(stateJSON());
    },
    /** Charge un tableau de lignes {colonne: valeur} comme table cible. Renvoie le nom de la table, ou null si l'utilisateur refuse. */
    async importer(nom, lignes, o = {}) {
      if (!Array.isArray(lignes) || !lignes.length || typeof lignes[0] !== "object")
        throw new Error(T("lignes : tableau d'objets attendu", "rows: array of objects expected"));
      if (typeof confirmReplace === "function" && !(await confirmReplace())) return null;
      resetProject();
      const n = addTable(
        String(nom || "Import"),
        lignes.map(r => ({ ...r }))
      );
      P.cible = n;
      const t = P.tables[n];
      P.cle = o.cle && t.cols.includes(o.cle) ? o.cle : keyGuess(t).best || null;
      if (!P.cle) addRowId(t);
      finalizeProject();
      P.log.push({
        Date: nowISO(),
        Table: n,
        Cle: "—",
        Variable: "",
        Ancienne_valeur: "",
        Nouvelle_valeur: "",
        Source: T("Import par la façade DatAR", "Import through the DatAR facade"),
        Note: `${t.rows.length} ${T("lignes", "rows")}, ${t.cols.length} ${T("colonnes", "columns")}`
      });
      try {
        buildNav();
        go("explorer");
      } catch (e) {
        /* interface non prête */
      }
      return n;
    }
  });
}
try {
  Object.defineProperty(window, "DatAR", { get: datarFacade, configurable: false });
} catch (e) {
  /* hors navigateur */
}
