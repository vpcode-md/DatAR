"""§ 2.7 E-value étendue et § 2.8 retrait de chaque grappe ; § 2.7 E-value étendue (estimation et borne de l'IC la plus proche de 1 ; RR, différence standardisée, OR ordinal, win odds) et calibration
sur les covariables mesurées. Valeurs de l'application comparées à statsmodels (Poisson robuste pondéré) et aux formules de VanderWeele et Ding.
Jeu synthétique : fixture_winratio_synthetique.csv (aucune donnée patient)."""
import asyncio, pathlib, os, json, warnings
import numpy as np, pandas as pd, statsmodels.api as sm
from playwright.async_api import async_playwright
warnings.filterwarnings("ignore")
HERE = pathlib.Path(__file__).resolve().parent; FX = HERE / "fixtures_tests"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
def ev(r): x = r if r >= 1 else 1 / r; return x + np.sqrt(x * (x - 1))
def evci(rr, lo, hi): return 1.0 if lo <= 1 <= hi else ev(lo if rr >= 1 else hi)
D0 = pd.read_csv(FX / "fixture_winratio_synthetique.csv", sep=";")
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        csv = (FX / "fixture_winratio_synthetique.csv").read_text(encoding="utf-8")
        await pg.evaluate("c => { window._ld = loadFiles([new File([c], 'cohorte_synth.csv', { type: 'text/csv' })], true); }", csv)
        await pg.wait_for_selector("#ck", timeout=60000); await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(400)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(250)
        await pg.evaluate("(() => { afterLoad(); const d = c => dico(P.cible, c); d('groupe').Nature = 'binaire'; d('deces_j1j3').Nature = 'binaire'; d('centre').Nature = 'nominale'; d('mrs_sortie').Nature = 'ordinale'; ['auc', 'poids_iptw', 'pao2', 'creatinine', 'glasgow'].forEach(c => d(c).Nature = 'continue'); ensureDico(); })()")
        o = await pg.evaluate("""(() => { const out = {}; const key = (P.tables[P.cible] || {}).key || P.cle;
          const run = (k, sp) => { const R = runAnalysis(sp); out[k] = { err: R.error || null, E: R.evalueObj || null, notes: R.notes, extra: (R.extra || []).map(e => ({ title: e.title, rows: e.rows })), nplots: (R.plots || []).length, plotNames: (R.plots || []).map(p => p.name), tags: [...R.tags], eff: R.effect || null,
            ps: R._psvals ? { w: R._psvals.w, t: R._psvals.t, keys: R._psvals.keys } : null, wr: R.wr ? { wo: R.wr.wo, woLo: R.wr.woLo, woHi: R.wr.woHi } : null, bal: R.balance || null }; };
          const ps = (m, extra) => ({ ...defaultSpec('ps'), group: 'groupe', vars: ['glasgow', 'pao2', 'creatinine'], opts: { ...defaultSpec('ps').opts, method: m, ...extra } });
          run('bin', { ...ps('iptw', { oevent: '1.0' }), outcome: 'deces_j1j3' }); run('binm', { ...ps('match', { oevent: '1.0' }), outcome: 'deces_j1j3' }); run('bina', { ...ps('aipw', { oevent: '1.0' }), outcome: 'deces_j1j3' });
          run('cont', { ...ps('iptw', {}), outcome: 'auc' }); run('ord', { ...ps('iptw', { otreat: 'ord' }), outcome: 'mrs_sortie' });
          run('wr', { ...defaultSpec('winratio'), group: 'groupe', opts: { ...defaultSpec('winratio').opts, trt: '1', comps: [{ kind: 'tte', v: 'deces_j1j3', t: 'jour_deces', level: '1.0', term: true }, { kind: 'num', v: 'auc', hb: false }] } });
          out.meth = methodsText([{ ...ps('iptw', { oevent: '1.0' }), outcome: 'deces_j1j3', kind: 'table', id: 'tev', title: 'ev' }]); out.key = key; return out; })()""")
        ok("Analyses calculées sans erreur (score de propension : issue binaire, continue, ordinale ; win ratio)", all(not o[k]["err"] for k in ["bin", "binm", "bina", "cont", "ord", "wr"]), str([(k, o[k]["err"]) for k in ["bin", "binm", "bina", "cont", "ord", "wr"]]))
        # IPTW, issue binaire : RR et IC = Poisson pondéré, erreurs robustes HC0 (statsmodels GLM var_weights)
        E = o["bin"]["E"]; P = o["bin"]["ps"]; d = pd.DataFrame({"id": P["keys"], "t": P["t"], "w": P["w"]}).merge(D0[["id", "deces_j1j3"]], on="id").dropna(); d = d[d.w > 0]
        g = sm.GLM(d.deces_j1j3, sm.add_constant(d.t.astype(float)), family=sm.families.Poisson(), var_weights=d.w).fit(cov_type="HC0"); rr, lo, hi = np.exp(g.params["t"]), *np.exp(g.conf_int().loc["t"].values)
        ok("Issue binaire (IPTW) : risque relatif et IC 95 % identiques au modèle de Poisson pondéré à erreurs robustes (statsmodels, 1e-6)", E and abs(E["rr"] / rr - 1) < 1e-6 and abs(E["lo"] / lo - 1) < 1e-5 and abs(E["hi"] / hi - 1) < 1e-5, str((E, rr, lo, hi)))
        ok("E-value de l'estimation et de la borne de l'IC la plus proche de 1 = formules de VanderWeele et Ding", abs(E["point"] - ev(E["rr"])) < 1e-9 and abs(E["ci"] - evci(E["rr"], E["lo"], E["hi"])) < 1e-9 and any("borne de l'IC" in n or "pour l'IC 95 %" in n for n in o["bin"]["notes"]), str(E))
        ok("Appariement et AIPW : E-value de l'estimation et de l'IC (RR [IC] affiché)", all(o[k]["E"] and np.isfinite(o[k]["E"]["ci"]) and any("risque relatif" in n and "IC 95 %" in n for n in o[k]["notes"]) for k in ["binm", "bina"]), str([o[k]["E"] for k in ["binm", "bina"]]))
        E = o["cont"]["E"]; eff = o["cont"]["eff"]; sdy = D0.loc[D0.id.isin(o["cont"]["ps"]["keys"]), "auc"].dropna().std(ddof=1)
        ok("Issue continue : RR ≈ exp(0,91 × d) pour l'estimation et les bornes (d = différence / ET de l'issue)", E and E["how"] == "d" and abs(E["rr"] - np.exp(0.91 * eff["diff"] / sdy)) < 1e-9 and abs(E["lo"] - np.exp(0.91 * eff["lo"] / sdy)) < 1e-9 and abs(E["ci"] - evci(E["rr"], E["lo"], E["hi"])) < 1e-9, str((E, eff, sdy)))
        E = o["ord"]["E"]; eff = o["ord"]["eff"]
        ok("Issue ordinale : OR commun converti en RR par la racine carrée (estimation et IC)", E and E["how"] == "or" and abs(E["rr"] - np.sqrt(eff["or"])) < 1e-9 and abs(E["lo"] - np.sqrt(eff["orLo"])) < 1e-9 and abs(E["hi"] - np.sqrt(eff["orHi"])) < 1e-9, str((E, eff)))
        E = o["wr"]["E"]; W = o["wr"]["wr"]
        ok("Win ratio : win odds traité comme un OR (racine carrée), E-value de l'estimation et de l'IC", E and E["how"] == "wo" and abs(E["rr"] - np.sqrt(W["wo"])) < 1e-12 and abs(E["ci"] - evci(E["rr"], np.sqrt(W["woLo"]), np.sqrt(W["woHi"]))) < 1e-9 and any("win odds traité" in n for n in o["wr"]["notes"]), str((E, W)))
        # calibration : glasgow (continue) — DMS avec l'exposition (avant) et d avec le critère, B
        X = o["bin"]["extra"]; cal = next((e for e in X if "Calibration" in e["title"]), None)
        dd = D0.dropna(subset=["glasgow", "deces_j1j3"]); dd = dd[dd.id.isin(o["bin"]["ps"]["keys"])]; a1, a0 = dd.glasgow[dd.deces_j1j3 == 1], dd.glasgow[dd.deces_j1j3 == 0]; dy = (a1.mean() - a0.mean()) / np.sqrt((a1.var() + a0.var()) / 2)
        b0 = o["bin"]["bal"][0]["before"]; rx, ry = np.exp(0.91 * abs(b0)), np.exp(0.91 * abs(dy)); B = rx * ry / (rx + ry - 1)
        row = cal["rows"][0] if cal else None
        ok("Calibration : tableau par covariable (DMS avec l'exposition, d avec le critère, RR équivalents, facteur de biais B) — valeurs recalculées", row and abs(float(row[3].replace(",", ".")) - abs(dy)) < 6e-4 and abs(float(row[5].replace(",", ".")) - B) < 6e-3, str((row, abs(dy), B)))
        ok("Calibration : figure (covariables, courbes « annule l'estimation » et « annule la borne de l'IC », point E-value)", any("Calibration de l'E-value" in n for n in o["bin"]["plotNames"]) and any("Calibration de l'E-value" in n for n in o["cont"]["plotNames"]))
        ok("Méthodes : paragraphe E-value (estimation, borne de l'IC, calibration)", "E-value" in o["meth"] and "borne de l'intervalle de confiance" in o["meth"], o["meth"][-500:])
        # ---------- § 2.8 : retrait de chaque grappe ----------
        l = await pg.evaluate("""(() => { const ps = { ...defaultSpec('ps'), group: 'groupe', vars: ['glasgow', 'pao2', 'creatinine'], outcome: 'auc', opts: { ...defaultSpec('ps').opts, method: 'iptw', loco: 'centre' } };
          const lg = { ...defaultSpec('logit'), group: 'deces_j1j3', vars: ['groupe', 'pao2'], opts: { event: '1.0', wvar: 'poids_iptw', se: 'cluster', clvar: 'centre', loco: 'centre' } };
          const wr = { ...defaultSpec('winratio'), group: 'groupe', opts: { ...defaultSpec('winratio').opts, trt: '1', loco: 'centre', comps: [{ kind: 'tte', v: 'deces_j1j3', t: 'jour_deces', level: '1.0', term: true }, { kind: 'num', v: 'auc', hb: false }] } };
          const cr = { ...defaultSpec('crisk') }; const out = {};
          for (const [k, sp] of [['ps', ps], ['lg', lg], ['wr', wr]]) { const R = runAnalysis(sp); out[k] = { err: R.error || null, loco: R.loco || null, extra: (R.extra || []).filter(e => /retrait/.test(e.title)).map(e => e.rows), plots: (R.plots || []).map(p => p.name), notes: R.notes.filter(n => /retrait/.test(n)), tags: [...R.tags] }; }
          const g = out.ps.loco ? out.ps.loco.res[0].g : 'A'; const R1 = runAnalysis({ ...ps, opts: { ...ps.opts, loco: '' }, filters: [{ v: 'centre', op: '≠', val: g }] }); out.psRef = R1.effect;
          out.R = scriptFor([{ ...lg, kind: 'table', id: 'tlg', title: 'lg' }], 'R'); out.py = scriptFor([{ ...lg, kind: 'table', id: 'tlg', title: 'lg' }], 'py');
          out.xlsx = XLSX.write(buildWorkbook(), { bookType: 'xlsx', type: 'base64', compression: true }); return out; })()""")
        L = l["lg"]["loco"]; ok("Retrait de chaque centre : calculé pour le score de propension, la régression logistique pondérée et le win ratio (tableau, figure, note)", all(l[k]["loco"] and l[k]["extra"] and any("Retrait" in n for n in l[k]["plots"]) and l[k]["notes"] for k in ["ps", "lg", "wr"]), str([(k, l[k]["err"], bool(l[k]["loco"])) for k in ["ps", "lg", "wr"]]))
        ok("Score de propension sans un centre : score, poids et critère recalculés (= analyse filtrée sur ce centre, 1e-12)", abs(l["ps"]["loco"]["res"][0]["est"] - l["psRef"]["diff"]) < 1e-12 and abs(l["ps"]["loco"]["res"][0]["lo"] - l["psRef"]["lo"]) < 1e-12, str((l["ps"]["loco"]["res"][0], l["psRef"])))
        bad = []
        for r in L["res"]:
            d = D0[D0.centre != r["g"]].dropna(subset=["deces_j1j3", "pao2", "poids_iptw"])
            m = sm.GLM(d.deces_j1j3, sm.add_constant(d[["groupe", "pao2"]].astype(float)), family=sm.families.Binomial(), var_weights=d.poids_iptw).fit(cov_type="cluster", cov_kwds={"groups": pd.factorize(d.centre)[0]})
            if abs(r["est"] / np.exp(m.params["groupe"]) - 1) > 1e-6 or abs(r["lo"] / np.exp(m.conf_int().loc["groupe", 0]) - 1) > 2e-3: bad.append((r, np.exp(m.params["groupe"])))
        ok("Logistique pondérée sans chaque centre : OR identiques à statsmodels refait sans ce centre (1e-6)", not bad and len(L["res"]) == D0.centre.nunique(), str(bad[:2]))
        import base64, tempfile, subprocess, re
        wd = pathlib.Path(tempfile.mkdtemp()); fname = re.search(r'fichier <- "([^"]+)"', l["R"]).group(1); (wd / fname).write_bytes(base64.b64decode(l["xlsx"])); badS = []
        for lang, cmd in (("R", "Rscript"), ("py", "python3")):
            f = wd / f"s.{'R' if lang == 'R' else 'py'}"; f.write_text(l[lang]); pr = subprocess.run([cmd, f.name], cwd=wd, capture_output=True, text=True, timeout=300); txt = pr.stdout + pr.stderr
            if pr.returncode or txt.count("=== Sans centre") != D0.centre.nunique(): badS.append((lang, txt[-700:]))
        ok("Scripts R et Python : l'analyse est relancée sans chaque centre", not badS, str(badS)[:1500])
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
