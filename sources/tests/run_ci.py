"""Lance une liste de tests et renvoie un code d'erreur si l'un d'eux échoue (utilisé par l'intégration continue).

Usage :
  python3 run_ci.py interface            tests d'interface sans R (Chromium ou Firefox selon BROWSER)
  python3 run_ci.py interface-r          tests d'interface qui exécutent aussi les scripts R et Python générés
  python3 run_ci.py moteur-python        moteur JavaScript contre scipy / statsmodels / scikit-learn
  python3 run_ci.py moteur-r             moteur JavaScript contre R
  python3 run_ci.py <fichier.py|.js> …   tests choisis

Un test échoue si son code de sortie n'est pas nul, ou si sa sortie contient « ÉCHEC », « Traceback », « *** ÉCART »,
une violation d'accessibilité ou de CSP, ou une ligne « ÉCART » qui n'est pas dans tolerances_ci.txt (cas dégénérés connus).
Fonctionne sous Linux, macOS et Windows (Python 3.8 ou plus)."""
import os, re, subprocess, sys, time, pathlib
HERE = pathlib.Path(__file__).resolve().parent
SUITES = {
    "interface": ["regression/regr.py", "regression/regr_adv.py", "regression/regr_tools.py", "regression/regr_std.py", "regression/regr_progress.py",
                  "regression/regr_fiche.py", "regression/regr_t1_ocr.py", "regression/regr_calc.py", "regression/regr_params.py", "regression/regr_projets.py", "regression/regr_insee.py", "regression/regr_qualite.py", "regression/regr_plan.py", "regression/regr_modele.py", "regression/regr_ocr_med.py", "regression/regr_lot1.py", "regression/regr_lot2.py", "regression/regr_langues.py", "regression/regr_ux.py", "regression/regr_audit.py",
                  "regression/csp.py", "regression/figall.py", "regression/a11y.py"],
    "interface-r": ["regression/regr_new.py", "regression/regr_rapport.py", "regression/regr_ps.py", "regression/regr_lot3.py", "regression/regr_crisk.py", "regression/regr_sankey.py", "regression/regr_evalue.py", "regression/regr_lot4.py", "regression/regr_lot4b.py"],
    "moteur-python": [("moteur/gen.js", "moteur/ref.py"), ("moteur/gen_roc.js", "moteur/ref_roc.py"), ("moteur/gen_ps.js", "moteur/ref_ps.py"),
                      ("moteur/gen_rubin.js", "moteur/ref_rubin.py"), ("moteur/gen_predtools.js", "moteur/ref_predtools.py"), ("moteur/gen_mask.js", "moteur/ref_mask.py"),
                      ("moteur/gen_missing.js", "moteur/ref_missing.py"), ("moteur/gen_endpoints.js", "moteur/ref_endpoints.py"), ("moteur/gen_cluster.js", "moteur/ref_cluster.py"),
                      ("moteur/gen_ml.js", "moteur/ref_ml.py"), ("moteur/gen_mc.js", "moteur/ref_mc.py"), ("moteur/gen_long.js", "moteur/ref_long.py"),
                      ("moteur/gen_diag.js", "moteur/ref_diag.py"), ("moteur/gen_ordinal.js", "moteur/ref_ordinal.py"), ("moteur/gen_wglm.js", "moteur/ref_wglm.py"), "moteur/gen_calc.js", "moteur/gen_wr.js", "moteur/gen_crisk_sim.js", "moteur/gen_stdcheck.js", "moteur/gen_serveur.js"],
    "moteur-r": [("moteur/gen.js", "moteur/ref.R"), ("moteur/gen_surv.js", "moteur/ref_surv.R"), ("moteur/gen_crisk.js", "moteur/ref_crisk.R"), ("moteur/gen_mc.js", "moteur/ref_mc.R"), ("moteur/gen_glm.js", "moteur/ref_glm.R"),
                 ("moteur/gen_power.js", "moteur/ref_power.R"), ("moteur/gen_long.js", "moteur/ref_long.R"), ("moteur/gen_ml.js", "moteur/ref_ml.R"), ("moteur/gen_cluster.js", "moteur/ref_cluster.R"), ("moteur/gen_diag.js", "moteur/ref_diag.R")],
}
FAIL = [re.compile(p) for p in [r"ÉCHEC", r"Traceback \(most recent call last\)", r"\*\*\* ÉCART", r"violation CSP(?! ni)", r"Error: ", r"SyntaxError"]]
TOL = [re.compile(l.strip()) for l in (HERE / "tolerances_ci.txt").read_text(encoding="utf-8").splitlines() if l.strip() and not l.startswith("#")] if (HERE / "tolerances_ci.txt").exists() else []

def cmd(f):
    f = str(f)
    if f.endswith(".js"): return ["node", f]
    if f.endswith(".R"): return ["Rscript", f]
    return [sys.executable, f]

def run(f):
    p = HERE / f; t0 = time.time()
    r = subprocess.run(cmd(p.name), cwd=p.parent, capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    out = r.stdout + r.stderr; bad = [l for l in out.splitlines() if any(x.search(l) for x in FAIL)]
    bad += [l for l in out.splitlines() if re.search(r"^\s*ÉCART\b", l) and not any(t.search(l) for t in TOL)]
    if p.name == "a11y.py" and "aucune violation WCAG" not in out: bad.append("violations d'accessibilité : voir la sortie de a11y.py")
    if p.name == "csp.py" and "aucune violation CSP ni erreur" not in out: bad.append("violation CSP ou erreur : voir la sortie de csp.py")
    if p.name == "figall.py" and "aucune erreur JS" not in out: bad.append("erreur JavaScript dans une figure ou un tableau : voir la sortie de figall.py")
    ok = r.returncode == 0 and not bad
    print(f"{'OK    ' if ok else 'ÉCHEC '} {f}  ({time.time() - t0:.0f} s)")
    if not ok:
        print("\n".join("    " + l for l in (bad or out.splitlines()[-15:])[:40]))
        if r.returncode: print(f"    code de sortie {r.returncode}")
        if os.environ.get("GITHUB_ACTIONS"):   # annotation lisible sans connexion sur la page de la vérification
            msg = "%0A".join((bad or out.splitlines()[-15:])[:20]).replace("\r", "")
            print(f"::error title={f} ({os.environ.get('BROWSER', 'chromium')}, {sys.platform})::{msg}")
    return ok

def main(args):
    items = []
    for a in args or ["interface"]: items += SUITES.get(a, [a])
    res = []
    for it in items:
        if isinstance(it, tuple):
            ok = run(it[0]); res.append(ok)
            if ok: res.append(run(it[1]))
        else: res.append(run(it))
    print(f"\n{sum(res)}/{len(res)} étapes réussies"); return 0 if all(res) else 1

if __name__ == "__main__": sys.exit(main(sys.argv[1:]))
