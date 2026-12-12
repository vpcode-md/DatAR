"""§ 2.6 Risques concurrents : incidence cumulée d'Aalen-Johansen, test de Gray, Fine-Gray et Cox cause-spécifique.
Valeurs de l'application comparées à R survival (survfit multi-états, finegray + coxph, coxph), puis scripts R et Python générés exécutés et comparés.
Jeu synthétique : tests/moteur/crisk.csv (aucune donnée patient)."""
import asyncio, pathlib, os, json, base64, subprocess, re, tempfile, warnings
from playwright.async_api import async_playwright
warnings.filterwarnings("ignore")
HERE = pathlib.Path(__file__).resolve().parent; MO = HERE.parent / "moteur"
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
def close(a, b, tol): return all(abs(x - y) <= tol * max(1, abs(y)) for x, y in zip(a, b))
async def main():
    tmpR = pathlib.Path(tempfile.mkdtemp()); (tmpR / "crisk.csv").write_bytes((MO / "crisk.csv").read_bytes())
    subprocess.run(["Rscript", str(MO / "ref_crisk.R"), str(tmpR)], check=True, capture_output=True, timeout=300); REF = json.loads((tmpR / "crisk_ref.json").read_text())
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"])); pg = await b.new_page(viewport={"width": 1400, "height": 1000}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); await pg.goto(APP); await pg.wait_for_timeout(400)
        csv = (MO / "crisk.csv").read_text(encoding="utf-8")
        await pg.evaluate("c => { window._ld = loadFiles([new File([c], 'crisk_synth.csv', { type: 'text/csv' })], true); }", csv)
        await pg.wait_for_selector("#ck", timeout=60000); await pg.click(".dlg .btn.pri"); await pg.evaluate("window._ld"); await pg.wait_for_timeout(400)
        while await pg.locator(".ov .dlg").count(): await pg.click(".ov:last-child .dlg .btn.pri"); await pg.wait_for_timeout(250)
        await pg.evaluate("(() => { afterLoad(); const d = c => dico(P.cible, c); d('groupe').Nature = 'binaire'; d('centre').Nature = 'nominale'; d('issue').Nature = 'nominale'; ['x', 'poids', 'delai'].forEach(c => d(c).Nature = 'continue'); ensureDico(); })()")
        SP = "const sp = o => ({ ...defaultSpec('crisk'), time: 'delai', ...o, opts: { ...defaultSpec('crisk').opts, status: 'issue', event: 'LATA', times: '10 ; 20 ; 30 ; 45 ; 60', ...(o.opts || {}) } });"
        js = SP + """const out = {}; const run = (k, o) => { const s = sp(o); const R = runAnalysis(s); out[k] = { err: R.error || null, rows: R.rows.map(r => r.c), notes: R.notes, warn: R.warnings, cr: R.crisk ? JSON.parse(JSON.stringify(R.crisk, (kk, v) => kk === 'fg' || kk === 'cs1' || kk === 'cs2' ? { beta: v.beta, se: v.se, ll: v.ll, ll0: v.ll0, err: v.error || null } : v)) : null, p: R.p, nplots: (R.plots || []).length,
            R: scriptFor([{ ...s, kind: 'table', id: 't' + k, title: k }], 'R'), py: scriptFor([{ ...s, kind: 'table', id: 't' + k, title: k }], 'py') }; };
          run('cif', { group: 'groupe' }); run('cifw', { group: 'groupe', opts: { wvar: 'poids' } }); run('cifs', { group: 'groupe', opts: { strata: 'centre' } });
          run('mod', { group: 'groupe', vars: ['x'] }); run('modw', { group: 'groupe', vars: ['x'], opts: { wvar: 'poids' } }); run('mods', { group: 'groupe', vars: ['x'], opts: { strata: 'centre' } });
          run('modcl', { group: 'groupe', vars: ['x'], opts: { wvar: 'poids', se: 'cluster', clvar: 'centre' } }); run('bad', { group: 'groupe', opts: { event: '' } });
          const t = P.tables[P.cible]; const tt = t.rows.map(r => +r.delai), mm = t.rows.map(r => r.issue === 'LATA' ? 1 : r.issue === 'Décès' ? 2 : 0), gg = t.rows.map(r => String(r.groupe));
          out.gray = M.grayTest(tt, mm, gg); out.gray0 = M.grayTest(tt, mm.map(s => s === 2 ? 0 : s), gg);
          out.xlsx = XLSX.write(buildWorkbook(), { bookType: 'xlsx', type: 'base64', compression: true }); return out;"""
        o = await pg.evaluate("(() => {" + js + "})()")
        ok("Analyses « risques concurrents » calculées sans erreur (incidence cumulée, pondérée, stratifiée ; modèles)", all(not o[k]["err"] for k in ["cif", "cifw", "cifs", "mod", "modw", "mods", "modcl"]), str([(k, o[k]["err"]) for k in o if isinstance(o[k], dict) and o[k].get("err")]))
        ok("Sans modalité « évènement d'intérêt » : message explicite", o["bad"]["err"] and "intérêt" in o["bad"]["err"], str(o["bad"]["err"]))
        for k, rk in (("cif", "aj_FALSE"), ("cifw", "aj_TRUE")):
            G = o[k]["cr"]["groups"][1:]; R = REF[rk]; F1 = [a["F"][0] for g in G for a in g["at"]]; F2 = [a["F"][1] for g in G for a in g["at"]]; S1 = [a["se"][0] for g in G for a in g["at"]]; S2 = [a["se"][1] for g in G for a in g["at"]]
            ok(f"Incidence cumulée d'Aalen-Johansen {'pondérée ' if k == 'cifw' else ''}et erreur-type (jackknife infinitésimal) identiques à R survfit, par groupe et pour les deux évènements (1e-9)", close(F1, R["c1"], 1e-9) and close(F2, R["c2"], 1e-9) and close(S1, R["se1"], 1e-9) and close(S2, R["se2"], 1e-9), str((F1[:3], R["c1"][:3], S1[:3], R["se1"][:3])))
        ok("Figure : incidence cumulée par groupe (trait plein) et évènement concurrent (pointillés)", o["cif"]["nplots"] == 1)
        ok("Test de Gray rapporté (p) ; sans évènement concurrent, son score est le O − E du log-rank de R survdiff", o["cif"]["cr"].get("gray") and abs(o["gray0"]["score"][0] - REF["logrank"]["oe"][0]) < 1e-9 and "Test de Gray" in " ".join(o["cif"]["notes"]), str((o["gray0"]["score"], REF["logrank"]["oe"])))
        ok("Test de Gray stratifié et note « non pondéré » avec des poids", "stratifié" in " ".join(o["cifs"]["notes"]) and "non pondéré" in " ".join(o["cifw"]["notes"]))
        for k, fr, cr in (("mod", "fg", "cs_efron"), ("modw", "fg_w", "cs_w_rob"), ("mods", "fg_s", None)):
            c = o[k]["cr"]; f1 = c["fg"]; c1 = c["cs1"]
            good = close(f1["beta"], REF[fr]["beta"], 1e-6) and close(f1["se"], REF[fr]["se"], 1e-6) and (cr is None or (close(c1["beta"], REF[cr]["beta"], 1e-6) and close(c1["se"], REF[cr]["se"], 1e-6)))
            ok(f"{ {'mod': 'Modèles', 'modw': 'Modèles pondérés (erreurs robustes)', 'mods': 'Fine-Gray stratifié (censure et risque de base par centre)'}[k] } : sHR de Fine-Gray et HR cause-spécifique identiques à R (finegray + coxph Breslow ; coxph Efron) à 1e-6", good, str((f1["beta"], REF[fr]["beta"], f1["se"], REF[fr]["se"])))
        ok("Tableau des modèles : sHR, HR cause-spécifique de l'évènement d'intérêt et de l'évènement concurrent, avec p", len(o["mod"]["rows"]) == 2 and all(len(r) == 7 for r in o["mod"]["rows"]) and "[" in o["mod"]["rows"][0][1], str(o["mod"]["rows"]))
        u = await pg.evaluate("(() => { " + SP + " const s = sp({ group: 'groupe', vars: ['x'] }); const host = document.createElement('div'); document.body.appendChild(host); specForm(host, s, () => {}); const html = host.innerHTML; host.remove();"
                              " const it = { ...s, kind: 'table', id: 'tcr', title: 'cr' }; const it2 = { ...sp({ group: 'groupe' }), kind: 'table', id: 'tcr2', title: 'cr2' }; return { html: html.length, ev: /Évènement d'intérêt/.test(html), cens: /Censure/.test(html), meth: methodsText([it, it2]) }; })()")
        ok("Formulaire : statut, évènement d'intérêt, censure (détectée : « Censuré »), poids, strates, erreurs-types", u["ev"] and u["cens"], str(u)[:300])
        ok("Méthodes : Aalen-Johansen, test de Gray, Fine et Gray, Cox cause-spécifiques", all(w in u["meth"] for w in ["Aalen-Johansen", "test de Gray", "Fine et Gray", "cause-spécifiques"]), u["meth"][-700:])
        # ---------- scripts R et Python ----------
        wd = pathlib.Path(tempfile.mkdtemp()); fname = re.search(r'fichier <- "([^"]+)"', o["cif"]["R"]).group(1); (wd / fname).write_bytes(base64.b64decode(o["xlsx"])); bad = []
        for k in ["cif", "cifw", "cifs", "mod", "modw", "mods", "modcl"]:
            want = [c for r in o[k]["rows"] for c in r[1:] if "[" in c] if k.startswith("mod") else [c for r in o[k]["rows"] for c in r[4:] if "[" in c]
            if k in ("cif", "cifs"): gm = re.search(r"χ²\((\d)\) = ([\d,]+)", " ".join(o[k]["notes"])); want.append(f"chi2({gm.group(1)}) = {gm.group(2)}")
            for lang, cmd in (("R", "Rscript"), ("py", "python3")):
                f = wd / f"s_{k}.{'R' if lang == 'R' else 'py'}"; f.write_text(o[k][lang]); pr = subprocess.run([cmd, f.name], cwd=wd, capture_output=True, text=True, timeout=600); txt = (pr.stdout + pr.stderr).replace(" ", " ")
                miss = [w for w in want if w not in txt]
                if miss or pr.returncode: bad.append((k, lang, miss[:4], txt[-900:]))
        ok("Scripts R et Python générés : mêmes incidences cumulées [IC], même test de Gray, mêmes sHR et HR [IC] que l'application", not bad, str(bad)[:3000])
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
