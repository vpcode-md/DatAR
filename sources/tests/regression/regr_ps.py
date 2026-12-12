"""Tests de non-régression du 29/11/2026 (nuit) : score de propension complet (appariement 1:k, IPTW, ATT, ATC, poids de recouvrement,
stratification, ajustement sur le score, estimateur doublement robuste), diagnostics, E-value, figure de recouvrement, ajout du score et des
poids aux données, contrôle qualité systématique ; chaque méthode est recalculée par les scripts R et Python générés (classeur exporté)."""
import asyncio, pathlib, os, json, base64, subprocess, re, tempfile
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
METHODS = [("match", {}), ("match", {"ratio": "2"}), ("iptw", {}), ("att", {}), ("atc", {}), ("overlap", {}), ("strat", {"nstrat": "5"}), ("adjust", {}), ("aipw", {}), ("iptw", {"quad": True, "trunc": "1"})]
def num(s): return float(s.replace("−", "-").replace(",", ".").replace(" ", ""))
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(300); await pg.click("#pj-demo"); await pg.wait_for_timeout(400)
        res = await pg.evaluate("""(ms) => { const out = [];
          for (const [m, extra] of ms) { const sp = { ...defaultSpec('ps'), group: 'Groupe', vars: ['Age', 'Sexe', 'Lactate'], outcome: 'Deces_J28', opts: { ...defaultSpec('ps').opts, event: 'Nosocomiale', method: m, ...extra } };
            const R = runAnalysis(sp); out.push({ m, extra, err: R.error || null, smd: R.psdiag ? R.psdiag.maxSMD : null, eff: R.effect || null, notes: R.notes, qc: (R.qc || { items: [] }).items.map(x => [x.lvl, x.m]), checks: R.checks ? R.checks.rows.map(r => r[0]) : [], R: scriptFor([{ ...sp, kind: 'table', id: 't' + out.length, title: 'PS ' + m }], 'R'), py: scriptFor([{ ...sp, kind: 'table', id: 't' + out.length, title: 'PS ' + m }], 'py'), psv: !!R._psvals }); }
          const wb = buildWorkbook(); return { out, xlsx: XLSX.write(wb, { bookType: 'xlsx', type: 'base64', compression: true }), name: slug(P.name) }; }""", METHODS)
        out = res["out"]
        ok("Neuf méthodes et une variante (termes quadratiques, troncature) calculées sans erreur, avec diagnostics et valeurs du score gardées", all(not r["err"] and r["smd"] is not None and r["eff"] and r["psv"] for r in out), str([(r["m"], r["err"]) for r in out]))
        by = {(r["m"], json.dumps(r["extra"])): r for r in out}
        ok("Poids de recouvrement : équilibre exact des moyennes (DMS après < 0,001)", by[("overlap", "{}")]["smd"] < 1e-3, str(by[("overlap", "{}")]["smd"]))
        ok("Estimands annoncés : ATT, ATE, ATC, ATO ; AIPW décrit ; ajustement conditionnel", all(k in " ".join(by[(m, "{}")]["notes"]) for m, k in [("att", "ATT"), ("iptw", "ATE"), ("atc", "ATC"), ("overlap", "ATO"), ("aipw", "AIPW")]) and "conditionnelle" in " ".join(by[("adjust", "{}")]["notes"]))
        ok("Diagnostics : statistique C, positivité, support commun, effectif efficace, rapport de variances", all(any(k in c for c in by[("iptw", "{}")]["checks"]) for k in ["Statistique C", "positivité", "support commun", "Effectif efficace", "Rapport des variances"]), str(by[("iptw", "{}")]["checks"]))
        ok("E-value rapportée avec l'effet", all("E-value" in " ".join(r["notes"]) for r in out))
        ok("Contrôle qualité du score : équilibre, statistique C, support commun, E-value", all(any(k in m for _, m in by[("iptw", "{}")]["qc"]) for k in ["Équilibre", "Statistique C", "support commun", "E-value"]), str(by[("iptw", "{}")]["qc"]))
        # ---------- scripts R et Python ----------
        d = pathlib.Path(tempfile.mkdtemp()); fname = re.search(r'fichier <- "([^"]+)"', out[0]["R"]).group(1); (d / fname).write_bytes(base64.b64decode(res["xlsx"]))
        badR, badP = [], []
        for k, r in enumerate(out):
            app_smd = r["smd"]; e = r["eff"]; scale = 100
            (d / f"s{k}.R").write_text(r["R"]); (d / f"s{k}.py").write_text(r["py"])
            for lang, cmd, bad in (("R", ["Rscript", f"s{k}.R"], badR), ("py", ["python3", f"s{k}.py"], badP)):
                pr = subprocess.run(cmd, cwd=d, capture_output=True, text=True, timeout=300); o = pr.stdout + pr.stderr
                m1 = re.search(r"DMS maximale après : ([−\-\d,\.]+)", o); m2 = re.search(r"ajustée(?: \(AIPW\))? : ([−\-\d,\. ]+?) \[ ?([−\-\d,\.]+) ?; ?([−\-\d,\.]+) ?\]", o)
                good = m1 and m2 and abs(num(m1.group(1)) - app_smd) < 0.006 and abs(num(m2.group(1)) - scale * e["diff"]) < 0.06 and abs(num(m2.group(2)) - scale * e["lo"]) < 0.06 and abs(num(m2.group(3)) - scale * e["hi"]) < 0.06
                if not good: bad.append((r["m"], r["extra"], (m1.group(1) if m1 else None), (m2.groups() if m2 else None), round(app_smd, 3), round(100 * e["diff"], 1), o[-400:] if not (m1 and m2) else ""))
        ok("Scripts R : mêmes DMS maximales et mêmes différences de risque (IC compris) pour toutes les méthodes", not badR, str(badR)[:1500])
        ok("Scripts Python : mêmes DMS maximales et mêmes différences de risque (IC compris) pour toutes les méthodes", not badP, str(badP)[:1500])
        # ---------- interface : formulaire, ajout aux données, figure ----------
        await pg.evaluate("go('tables')"); await pg.wait_for_timeout(300)
        await pg.evaluate("AN.spec = { ...defaultSpec('ps'), group: 'Groupe', vars: ['Age', 'Sexe', 'Lactate'], outcome: 'Deces_J28', opts: { ...defaultSpec('ps').opts, event: 'Nosocomiale', method: 'overlap' } }; renderTables();"); await pg.wait_for_timeout(1200)
        ok("Formulaire : 8 méthodes proposées ; termes quadratiques ; panneau Contrôle qualité sous le résultat", await pg.locator('select[data-o="method"] option').count() == 8 and await pg.locator('input[data-o="quad"]').count() == 1 and await pg.locator("#an-out details.qc").count() == 1)
        await pg.click("#ps-add"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("const t = P.tables[P.cible]; [t.cols.includes('PS_Groupe_score'), t.cols.includes('PS_Groupe_poids'), t.rows.filter(r => r.PS_Groupe_score != null).length, !!dico(P.cible, 'PS_Groupe_poids')]")
        ok("Score de propension et poids ajoutés au jeu de données (réutilisables), au dictionnaire", r[0] and r[1] and r[2] > 100 and r[3], str(r))
        r = await pg.evaluate("const f = buildFigure({ ...defaultFig('psdist'), group: 'Groupe', vars: ['Age', 'Sexe', 'Lactate'], opts: { method: 'iptw', event: 'Nosocomiale' } }); [f.traces.length, f.notes.join(' ')]")
        ok("Figure « Distribution du score de propension » : barres brutes et lignes pondérées, en miroir", r[0] == 4 and "recouvrement" in r[1], str(r))
        # ---------- contrôle qualité des autres analyses ----------
        r = await pg.evaluate("""const L = R => (R.qc || { items: [] }).items.map(x => x.lvl + ':' + x.m);
          const lg = runAnalysis({ ...defaultSpec('logit'), group: 'Deces_J28', vars: ['Age', 'Lactate', 'Sexe'] });
          const ds = runAnalysis({ ...defaultSpec('desc'), vars: ['Age', 'Sexe', 'Lactate', 'Poids', 'Taille', 'IMC', 'Choc_septique'], group: 'Groupe' });
          const tiny = runAnalysis({ ...defaultSpec('compare'), vars: ['Age'], group: 'Groupe', filters: [{ v: 'Age', op: '>', val: '85' }] });
          [L(lg), L(ds), L(tiny), lg.checks ? lg.checks.rows.map(r => r[0]) : []]""")
        ok("Régression logistique : évènements par paramètre, VIF, Hosmer-Lemeshow, AUC dans les conditions et le contrôle qualité", any("Hosmer" in c for c in r[3]) and any("VIF" in c for c in r[3]) and any("Évènements par paramètre" in x for x in r[0]), str(r[0]) + str(r[3]))
        ok("Tableau 1 : multiplicité signalée (plusieurs p sans correction), conditions d'application", any("Nombre de tests" in x for x in r[1]) and any("Conditions" in x for x in r[1]), str(r[1]))
        ok("Petit effectif : alerte « moins de 30 observations » sans bloquer le résultat", any(x.startswith("warn:Effectif") for x in r[2]), str(r[2]))
        ok("Aucune erreur JavaScript", not errs, str(errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
