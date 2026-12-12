"""Tests de non-régression du 29/11/2026 (soir) : onglet « Standardisation » (vérification et harmonisation des formats).
Fichier volontairement désordonné (formats/desordre.csv) et jeu de démonstration, rejoués dans Chrome."""
import asyncio, pathlib, os, csv, io
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
async def fresh(b):
    ctx = await b.new_context(accept_downloads=True, viewport={"width": 1400, "height": 1000}); pg = await ctx.new_page(); pg.errs = []
    pg.on("pageerror", lambda e: pg.errs.append(str(e)[:200])); await pg.goto(APP); await pg.wait_for_timeout(250); return pg
async def load_messy(b):
    pg = await fresh(b); await pg.set_input_files('.mode input[data-m="analyse"]', str(HERE / "formats" / "desordre.csv"))
    await pg.wait_for_selector(".dlg .btn.pri", timeout=30000); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(400)
    await ev(pg, "go('std')"); await pg.click("#std-run"); await pg.wait_for_timeout(300); return pg
async def ev(pg, js): return await pg.evaluate("(() => { " + js + " })()")
async def confirm(pg):
    await pg.wait_for_selector(".dlg .btn.pri"); await pg.click(".dlg .btn.pri"); await pg.wait_for_timeout(500)
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        # ---------- 1. Détection sur un fichier désordonné ----------
        pg = await load_messy(b)
        found = set(tuple(x) for x in await pg.evaluate("STD.res.items.map(x => [x.col, x.code])"))
        expect = {("ID", "identifiant"), ("Date_entree", "date_format"), ("Date_entree", "date_invalide"), ("Poids", "decimale"), ("Poids", "milliers"), ("Poids", "unite"), ("Poids", "sentinelle"),
                  ("Taille", "echelle"), ("Sexe", "casse"), ("Sexe", "synonymes"), ("Diabete", "casse"), ("Diabete", "oui_non"), ("Type_infection", "faute"), ("CRP", "censure"),
                  ("CRP", "texte_numerique"), ("CRP", "sentinelle"), ("Commentaire", "espaces"), ("Commentaire", "encodage")}
        ok("Fichier désordonné : les 18 écarts attendus sont détectés, sans faux positif", found == expect, f"manquants {expect - found} ; en trop {found - expect}")
        r = await ev(pg, "const g = (c, k) => STD.res.items.find(x => x.col === c && x.code === k).map; return [g('Date_entree', 'date_format').get('15 mars 2024'), g('Date_entree', 'date_format').get('45356'), g('Date_entree', 'date_format').get('6/3/24'), g('Taille', 'echelle').get('1,72'), g('Diabete', 'oui_non').get('O'), g('Commentaire', 'encodage').get(\"FÃ©brile Ã\\u00a0 l'admission\"), g('Type_infection', 'faute').get('Nosocomale')];")
        ok("Propositions : dates en toutes lettres, numéro Excel et année sur 2 chiffres → AAAA-MM-JJ ; 1,72 → 172 ; O → Oui ; texte mal décodé réparé ; faute corrigée",
           r == ["2024-03-15", "2024-03-05", "2024-03-06", 172, "Oui", "Fébrile à l'admission", "Nosocomiale"], str(r))
        r = await pg.evaluate("STD.res.items.filter(x => STD.sel[x.id]).map(x => x.code).sort()")
        ok("Pré-cochage : seules les corrections sûres (pas les dates impossibles, échelles, codes 999, censures, synonymes, fautes)", set(r) == {"date_format", "decimale", "milliers", "unite", "casse", "oui_non", "espaces", "encodage"}, str(r))
        n_rows = await pg.locator("table.std tbody tr").count(); ok("Interface : un constat par ligne, cases à cocher étiquetées", n_rows == 18 and await pg.locator("table.std [data-sk][aria-label]").count() == 18, str(n_rows))
        # ---------- 2. Export du rapport ----------
        async with pg.expect_download() as d: await pg.click("#std-csv")
        dl = await d.value; txt = open(await dl.path(), encoding="utf-8-sig").read(); rows = list(csv.DictReader(io.StringIO(txt), delimiter=";" if txt.split("\n")[0].count(";") > txt.split("\n")[0].count(",") else ","))
        ok("Rapport .csv : une ligne par constat avec gravité, exemples et choix", len(rows) == 18 and {"Table", "Variable", "Gravite", "Constat", "Exemples", "Cochee"} <= set(rows[0].keys()), str(rows[:1]))
        # ---------- 3. Application des corrections sûres ----------
        log0 = await pg.evaluate("P.log.length"); await pg.click("#std-apply"); await confirm(pg)
        r = await ev(pg, "const t = P.tables[P.cible]; const col = c => t.rows.map(x => x[c]); const L = P.log.filter(l => l.Source === 'Standardisation des formats');"
                              "return [col('Date_entree').filter(v => v !== null && !/^\\d{4}-\\d{2}-\\d{2}$/.test(String(v))), [...new Set(col('Diabete'))].sort(), [...new Set(col('Sexe'))].sort(), col('Poids').filter(v => v !== null && typeof v !== 'number' && !isFinite(num(v))).length, col('Commentaire')[1], L.length, P.log.length,"
                              "dico(P.cible, 'Poids').Unite, dico(P.cible, 'Date_entree').Type, L.every(l => l.Note && l.Ancienne_valeur !== '')];")
        ok("Après application : dates en AAAA-MM-JJ (sauf 31/02 laissée à décider), Oui/Non, nombres lisibles, texte réparé",
           r[0] == ["31/02/2024"] and r[1] == ["Non", "Oui"] and r[2] == ["F", "Femme", "H", "Homme"] and r[3] == 0 and r[4] == "Fébrile à l'admission", str(r[:5]))
        ok("Journal : chaque valeur modifiée tracée (ancienne valeur, nouvelle, source, type de constat)", r[5] > 40 and r[6] - log0 == r[5] and r[9], str(r[5:7]))
        ok("Dictionnaire : unité kg reportée, type Date fixé", r[7] == "kg" and r[8] == "Date", str(r[7:9]))
        left = set(tuple(x) for x in await pg.evaluate("STD.res.items.map(x => [x.col, x.code])"))
        ok("Relance automatique : les écarts corrigés disparaissent, ceux à décider restent", not any(c in {"date_format", "decimale", "milliers", "unite", "casse", "oui_non", "encodage", "espaces"} for _, c in left) and ("Sexe", "synonymes") in left and ("CRP", "sentinelle") in left, str(left))
        # ---------- 4. Proposition modifiée à la main ----------
        await pg.click("#std-none"); k = await pg.evaluate("STD.res.items.find(x => x.code === 'faute').id")
        await pg.click(f'[data-so="{k}"]'); await pg.wait_for_selector(f'[data-se="{k}|0"]'); await pg.fill(f'[data-se="{k}|0"]', "Communautaire"); await pg.dispatch_event(f'[data-se="{k}|0"]', "change")
        checked = await pg.is_checked(f'[data-sk="{k}"]'); await pg.click("#std-apply"); await confirm(pg)
        r = await ev(pg, "const t = P.tables[P.cible]; return [t.rows[3].Type_infection, P.log.filter(l => l.Ancienne_valeur === 'Nosocomale').map(l => l.Nouvelle_valeur), t.rows.filter(x => x.Sexe === 'H').length]")
        ok("Éditeur : la valeur saisie remplace la proposition, la correction se coche seule, rien d'autre n'est modifié", checked and r[0] == "Communautaire" and r[1] == ["Communautaire"] and r[2] == 1, str([checked, r]))
        # ---------- 5. Synonymes et codes manquants appliqués sur décision ----------
        await pg.evaluate("STD.res.items.forEach(x => { STD.sel[x.id] = ['synonymes', 'sentinelle', 'texte_numerique'].includes(x.code); }); renderStd();"); await pg.click("#std-apply"); await confirm(pg)
        r = await ev(pg, "const t = P.tables[P.cible]; return [[...new Set(t.rows.map(x => x.Sexe))].sort(), t.rows.filter(x => String(x.CRP) === '999' || x.CRP === 'non fait').length, t.rows.filter(x => x.CRP === null).length, t.rows.filter(x => x.Poids === null).length]")
        ok("Synonymes H/F → Homme/Femme ; 999 et « non fait » → manquants", r[0] == ["Femme", "Homme"] and r[1] == 0 and r[2] == 4 and r[3] == 1, str(r))
        # ---------- 6. Méthodes ----------
        r = await ev(pg, "const it = { ...defaultSpec('desc'), vars: ['Poids'], kind: 'table', id: uid('t'), title: 'T' }; return methodsText([it])")
        ok("Texte Méthodes : vérification et harmonisation des formats mentionnées avec le nombre de valeurs tracées", "harmonisés avant l'analyse" in r and "valeurs modifiées" in r, r[:300])
        ok("Aucune erreur JavaScript (fichier désordonné)", not pg.errs, str(pg.errs))
        # ---------- 7. Annulation ----------
        pg = await load_messy(b); n0 = await pg.evaluate("P.log.length"); await pg.click("#std-apply"); await pg.wait_for_selector(".dlg .btn.pri"); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        ok("Annulation dans la boîte de confirmation : aucune donnée modifiée", await pg.evaluate("P.log.length") == n0 and await pg.evaluate("P.tables[P.cible].rows[1].Date_entree") == "05/03/2024")
        # ---------- 8. Jeu de démonstration (données propres) ----------
        pg = await fresh(b); await pg.click("#pj-demo"); await pg.wait_for_timeout(400); await pg.evaluate("go('std')"); await pg.click("#std-run"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[STD.res.cols, STD.res.items.length, document.querySelector('#v-std').textContent.includes('Aucun écart')]")
        ok("Jeu de démonstration : 33 variables vérifiées, aucun faux positif", r == [33, 0, True], str(r))
        r = await ev(pg, "go('std'); P.tables[P.cible].rows[0].Sexe = 'f'; P.tables[P.cible].rows[1].Date_chirurgie = '03/02/2024'; P.tables[P.cible].rows[2].Lactate = '2,4'; stdRun(); return STD.res.items.map(x => [x.col, x.code])")
        ok("Jeu de démonstration altéré : casse, format de date et virgule décimale repérés", sorted(map(tuple, r)) == [("Date_chirurgie", "date_format"), ("Lactate", "decimale"), ("Sexe", "casse")], str(r))
        ok("Aucune erreur JavaScript (démonstration)", not pg.errs, str(pg.errs))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests passés"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
