"""Lot 4 (priorité 1 et finitions) : plan d'analyse (préremplissage, effet centre, score de propension en analyse principale, écart de DMS,
critères secondaires, écarts plan / réalisé), sous-populations nommées et bandeau, test des variables ordinales (A22), hypothèses haute / basse
et cas évaluables pour les proportions (P11), unité non répétée (A23), figures du score de propension (A28, A29), motifs d'exclusion lisibles (A30),
STROBE 12b (P13), pseudonymisation (P7). Jeu synthétique : fixture_winratio_synthetique.csv (aucune donnée patient)."""
import asyncio, pathlib, os, json, subprocess, tempfile, warnings
import numpy as np, pandas as pd
from scipy import stats
from playwright.async_api import async_playwright
warnings.filterwarnings("ignore")
HERE = pathlib.Path(__file__).resolve().parent; FX = HERE / "fixtures_tests"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
D0 = pd.read_csv(FX / "fixture_winratio_synthetique.csv", sep=";")
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        csv = (FX / "fixture_winratio_synthetique.csv").read_text(encoding="utf-8")
        await pg.evaluate("c => { window._ld = loadFiles([new File([c], 'cohorte_synth.csv', { type: 'text/csv' })], true); }", csv)
        await pg.wait_for_selector("#ck", timeout=60000); await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(400)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(250)
        await pg.evaluate("""(() => { afterLoad(); const d = c => dico(P.cible, c); d('groupe').Nature = 'binaire'; d('centre').Nature = 'nominale'; d('glasgow').Nature = 'ordinale'; ['auc', 'poids_iptw', 'pao2', 'creatinine'].forEach(c => d(c).Nature = 'continue'); d('deces_j1j3').Nature = 'continue';
          const t = P.tables[P.cible]; t.rows.forEach((r, i) => { r.adequation = i % 9 === 0 ? 'Indéterminé' : i % 13 === 0 ? null : (i % 3 ? 'Adéquate' : 'Inadéquate'); r.imc = 20 + (i % 15); r.cat3 = ['a', 'b', 'c'][(i * 7) % 3]; }); t.cols.push('adequation', 'imc', 'cat3'); ensureDico(); d('adequation').Nature = 'nominale'; d('imc').Nature = 'continue'; d('cat3').Nature = 'nominale'; d('imc').Unite = 'kg/m²'; d('imc').Libelle_FR = 'IMC (kg/m²)';
          P.fiche = { ...ficheVide(), titre: 'Étude synthétique', acronyme: 'SYNTH', objectif: 'Comparer la survie sans séquelle entre les deux stratégies', princ: { texte: 'Décès J1-J3', vars: ['deces_j1j3'] },
            second: [{ texte: 'mRS à la sortie', vars: ['mrs_sortie'] }, { texte: 'AUC du lactate', vars: ['auc'] }], methode: 'Score de propension (IPTW), équilibre jugé sur DMS < 0,2', confusion: 'glasgow, pao2', sousGroupes: 'centre A vs autres',
            etude: { nature: 'obs', temporalite: 'retro', design: 'cohorte', donnees: ['transversales'], centres: 'multi', unite: 'patient', population: 'adultes' } }; registreSave(); })()""")
        # ---------- plan d'analyse ----------
        r = await pg.evaluate("""(() => { const S = sapState(); S.A = {}; S.H = []; S.pre = []; const n = sapPrefill(); const pre = { ...S.A }; const q = sapNextQ(S); return { n, pre, next: q ? q.id : null }; })()""")
        ok("Préremplissage d'après la fiche (A4 / V-A3) : étape analyse, objectif comparatif, cohorte, critère 0/1 → binaire, groupes indépendants, score de propension", r["pre"].get("stage") == "ana" and r["pre"].get("obj") == "comp" and r["pre"].get("design") == "cohorte" and r["pre"].get("yType") == "binaire" and r["pre"].get("paired") == "indep", json.dumps(r, ensure_ascii=False))
        r = await pg.evaluate("""(() => { const S = sapState(); const A = { k: '2', expct: 'oui', adjO: 'ps', centre: 'fe', rare: 'ok', sub: 'oui', mult: 'oui', miss: 'low' };
          let q, g = 0; while ((q = sapNextQ(S)) && g++ < 30) { if (!(q.id in A)) break; S.A[q.id] = A[q.id]; S.H.push(q.id); } const asked = S.H.includes('centre');
          S.A.sec_1 = 'explo'; const P0 = sapBuild(S.A); return { asked, steps: P0.S.map(s => s.k + ' | ' + s.m + ' | ' + (s.d || '')), W: P0.W, M: P0.M.join(' '), html: (() => { renderPlan(); return document.querySelector('#v-plan') ? document.querySelector('#v-plan').innerHTML : ''; })() }; })()""")
        st = r["steps"]
        ok("Effet centre (A5 / V-A4) : question posée pour une étude multicentrique ; étape « effet fixe et erreurs groupées » et phrase de Méthodes", r["asked"] and any(s.startswith("Effet centre | Effet fixe du centre") for s in st) and "groupées par centre" in r["M"], str(st))
        ok("Score de propension en analyse principale (A7) : le test brut devient « Analyse brute (descriptive) »", any(s.startswith("Analyse principale : score de propension") for s in st) and any(s.startswith("Analyse brute (descriptive)") for s in st) and "En analyse brute (descriptive)" in r["M"], str(st))
        ok("Écart de seuil de DMS fiche (0,2) / plan (0,1) signalé (A6)", any("seuil de DMS de 0,2" in w for w in r["W"]), str(r["W"]))
        ok("Une étape par critère secondaire, statut planifié / exploratoire (P20)", sum(1 for s in st if s.startswith("Critère secondaire")) == 2 and any(s.startswith("Critère secondaire 2") and "exploratoire" in s for s in st) and r["html"].count("data-sapsec") == 2, str([s for s in st if "secondaire" in s]))
        g = await pg.evaluate("""(() => { const it = { ...defaultSpec('logit'), id: 'tg1', group: 'deces_j1j3', vars: ['groupe'], opts: { event: '1' }, kind: 'table', title: 'Logistique brute' }; P.items.push(it); const g1 = sapItemGaps(it); const it2 = { ...defaultSpec('reg'), id: 'tg2', outcome: 'auc', vars: ['groupe'], kind: 'table', title: 'AUC' }; return { g1, g2: sapItemGaps(it2), badge: sapBadge(it) }; })()""")
        ok("Rapprochement plan / réalisé au-delà du type (§ 4.6) : analyse du critère principal non pondérée et sans prise en compte du centre ; critère secondaire exploratoire signalé", any("non pondéré" in x for x in g["g1"]) and any("centre" in x for x in g["g1"]) and any("exploratoire" in x for x in g["g2"]), json.dumps(g, ensure_ascii=False))
        # ---------- sous-populations ----------
        s = await pg.evaluate("""(() => { const data = getData(P.cible); const F = [{ v: 'groupe', op: '=', val: '1' }]; P.subpops = [{ name: 'Groupe 1', filters: F, main: true, d: nowISO() }];
          const spec = { ...defaultSpec('desc'), vars: ['auc'], filters: F }; const h = subpopBarHTML(data, spec, 'sf'); const js = JSON.parse(stateJSON()); P.subpops = []; restoreState(JSON.stringify(js)); const it = { ...defaultSpec('logit'), group: 'deces_j1j3', vars: ['groupe'], filters: [], kind: 'table' };
          return { h, n: applyFilters(data.rows, F).length, N: data.rows.length, kept: (P.subpops || []).length, gap: sapItemGaps({ ...it, opts: { ...it.opts, wvar: 'poids_iptw', fe: 'centre' } }) }; })()""")
        ok("Bandeau de sous-population : nom enregistré, effectif n / N ; sous-populations conservées dans l'état du projet ; analyse sur une autre population que la principale signalée", "Groupe 1" in s["h"] and f'{s["n"]} / {s["N"]}' in s["h"] and s["kept"] == 1 and any("population différente" in x for x in s["gap"]), json.dumps(s, ensure_ascii=False)[:400])
        # ---------- A22 : variable ordinale ----------
        o = await pg.evaluate("""(() => { const run = ot => runAnalysis({ ...defaultSpec('desc'), vars: ['glasgow', 'imc'], group: 'groupe', opts: { ...defaultSpec('desc').opts, ordTest: ot } }); const a = run('mwu'), b = run('trend'), c = run('chi2'), d0 = runAnalysis({ ...defaultSpec('desc'), vars: ['glasgow'], group: 'groupe', opts: { showP: true } });
          return { def: defaultSpec('desc').opts.ordTest, a: a.rows.find(x => x.v === 'glasgow').p, b: b.rows.find(x => x.v === 'glasgow').p, c: c.rows.find(x => x.v === 'glasgow').p, old: d0.rows.find(x => x.v === 'glasgow').p, ta: [...a.tags], tb: [...b.tags], imc: a.rows.find(x => x.v === 'imc').c[0], meth: methodsText([{ ...defaultSpec('desc'), vars: ['glasgow'], group: 'groupe', opts: { ...defaultSpec('desc').opts, ordTest: 'mwu' }, kind: 'table', id: 'x1' }]) }; })()""")
        DS = pd.read_csv(FX / "fixture_winratio_synthetique.csv", sep=";", dtype=str); lv = await pg.evaluate("levelsOfVar(getData(P.cible), 'glasgow').map(String)")
        sc = DS.glasgow.map({v: i for i, v in enumerate(lv)}); a0, a1 = sc[DS.groupe == "0"].dropna(), sc[DS.groupe == "1"].dropna()
        pm = stats.mannwhitneyu(a0, a1, alternative="two-sided").pvalue; tab = pd.crosstab(pd.Categorical(DS.glasgow, categories=lv), DS.groupe); pc = o["c"]
        x = tab["0"].values; n = tab.sum(1).values; Rout = subprocess.run(["Rscript", "-e", f"cat(prop.trend.test(c({','.join(map(str, x))}), c({','.join(map(str, n))}))$p.value)"], capture_output=True, text=True).stdout
        ok("Variable ordinale entre deux groupes (A22) : Mann-Whitney sur les rangs des modalités (= scipy), tendance de Cochran-Armitage (= R prop.trend.test), χ² au choix ; Mann-Whitney par défaut pour les nouvelles analyses, χ² gardé pour les anciennes", o["def"] == "mwu" and abs(o["a"] - pm) < 1e-9 and abs(o["b"] - float(Rout)) < 1e-9 and abs(o["c"] - pc) < 1e-9 and abs(o["old"] - pc) < 1e-9 and "ca_trend" in o["tb"] and "ord_rank" in o["ta"], str((o["a"], pm, o["b"], Rout, o["c"], pc, o["old"])))
        ok("Méthodes : variables ordinales comparées en tenant compte de l'ordre", "tenant compte de l'ordre des modalités" in o["meth"], o["meth"][-300:])
        ok("Unité non répétée quand le libellé la contient (A23) : « IMC (kg/m²), moyenne… » et non « …, kg/m², … »", o["imc"].startswith("IMC (kg/m²),") and "kg/m², kg/m²" not in o["imc"] and ", kg/m²," not in o["imc"], o["imc"])
        # ---------- P11 : proportions, hypothèses haute / basse, cas évaluables ----------
        q = await pg.evaluate("""(() => { const sp = { ...defaultSpec('props'), vars: ['adequation'], id: 'tp1', kind: 'table', title: 'Adéquation' }; const R0 = runAnalysis(sp); const V = sensVariants(sp, R0);
          const get = k => { const v = V.find(x => x.kind === k); const s = JSON.parse(JSON.stringify(sp)); v.mk(s); return runAnalysis(s).rows.find(r => /Adéquate/.test(r.c[0])).c[1]; };
          return { kinds: V.map(v => v.kind), base: R0.rows.find(r => /Adéquate/.test(r.c[0])).c[1], high: get('high'), low: get('low'), ev: get('eval') }; })()""")
        t = D0.assign(a=[('Indéterminé' if i % 9 == 0 else None if i % 13 == 0 else ('Adéquate' if i % 3 else 'Inadéquate')) for i in range(len(D0))])
        N = len(t); k = (t.a == "Adéquate").sum(); u = t.a.isna().sum() + (t.a == "Indéterminé").sum(); ne = t.a.isin(["Adéquate", "Inadéquate"]).sum()
        ok("Proportions (P11) : variantes cas évaluables, hypothèse haute et hypothèse basse proposées ; effectifs justes", q["kinds"] == ["eval", "high", "low"] and q["high"].startswith(f"{k + u} / {N}") and q["low"].startswith(f"{k} / {N}") and q["ev"].startswith(f"{k} / {ne}") and q["base"].startswith(f"{k} / {N - t.a.isna().sum()}"), json.dumps(q, ensure_ascii=False))
        # ---------- figures du score de propension ----------
        f = await pg.evaluate("""(() => { P.items.push({ ...defaultSpec('ps'), id: 'tps', kind: 'table', title: 'Score IPTW', group: 'groupe', vars: ['pao2', 'creatinine', 'cat3'], filters: [{ v: 'auc', op: 'renseigné', val: '' }], opts: { ...defaultSpec('ps').opts, method: 'iptw', trunc: '1', event: '1' } });
          const s = psFigSeed(defaultFig('love'), defaultFig('hist')); const F1 = buildFigure(s); const s2 = { ...s, opts: { ...s.opts, lgroup: true } }; const F2 = buildFigure(s2);
          const ny = F => ((F.data || F.traces || F.tr || [])[0] || {}).y || []; return { vars: s.vars, fl: s.filters.length, m: s.opts.method, tr: s.opts.trunc, ev: s.opts.event, n1: ny(F1).length, n2: ny(F2).length, h: (F1.layout || F1.lay || {}).height, notes: F1.notes }; })()""")
        ok("Figures du score de propension (A28) : facteurs, sous-population, méthode, modalité exposée et troncature repris de la dernière analyse", f["vars"] == ["pao2", "creatinine", "cat3"] and f["fl"] == 1 and f["m"] == "iptw" and f["tr"] == "1" and f["ev"] == "1", json.dumps(f))
        ok("Love plot (A29) : hauteur proportionnelle au nombre de lignes ; modalités d'une même variable regroupées sur option", f["n2"] == 3 and f["n1"] > 3 and (f["h"] or 0) >= 14 * f["n1"], json.dumps(f))
        # ---------- A30 : motifs d'exclusion ; P13 ; P7 ----------
        w = await pg.evaluate("""(() => { const sp = { ...defaultFig('flow'), filters: [{ v: 'auc', op: 'renseigné', val: '', lab: 'AUC non mesurée' }] }; const F = flowSteps(sp, getData(P.cible)); const pop = resultsPop([{ ...defaultSpec('desc'), vars: ['auc'], kind: 'table', filters: sp.filters }]);
          P.items.push({ ...defaultSpec('desc'), id: 'tsg', kind: 'table', vars: ['auc'], group: 'centre', title: 'Par centre' }); const cl = (typeof clRows === 'function' ? clRows('strobe') : null);
          const codes = shuffledCodes(['a', 'b', 'c'], 'SYNTH-'); return { excl: F.main[0].excl, pop: pop.txt, codes: [...codes.values()], cl: JSON.stringify(cl || '').slice(0, 20000) }; })()""")
        ok("Motif d'exclusion lisible (A30) : repris dans le diagramme de flux et la population des Résultats", "AUC non mesurée" in (w["excl"] or "") and "AUC non mesurée" in w["pop"], json.dumps(w, ensure_ascii=False)[:300])
        ok("Pseudonymisation (P7) : préfixe terminé par « - » sans double tiret", all(c.startswith("SYNTH-") and "--" not in c for c in w["codes"]), str(w["codes"]))
        html = (HERE.parents[1] / "dist" / "DatAR.html").read_text(encoding="utf-8"); cp = await pg.evaluate("(() => { try { return typeof cptable !== 'undefined' ? cptable.utils.decode(1252, [0x80, 0x9c]) : (XLSX.read(new Uint8Array([0x80, 0x9c, 0x0a]), { type: 'array', codepage: 1252, raw: true }).Sheets.Sheet1.A1 || {}).v; } catch (e) { return 'ERR ' + e.message; } })()")
        ok("Fichier livré sans caractère U+FFFD littéral (M-A1) ; tables de pages de code intactes (CP1252 : 0x80 → €)", "\ufffd" not in html and cp and str(cp).startswith("€"), str(cp))
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
