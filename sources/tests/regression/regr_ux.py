"""Tests de non-régression du 05/12/2026 : ergonomie (demandes du 05/12).
Nature du dictionnaire répercutée partout ; filtres de colonne « comme dans un tableur » (Explorateur, Dictionnaire) ;
largeur des colonnes et des panneaux (Explorateur, Tableaux, Figures) ; Statut vital INSEE en français seulement ;
« Contexte pour LLM » ; résultat de l'appariement après la base unique ; alignement des barres d'outils ; cases retirées
de l'onglet Projet ; compteurs du dictionnaire ; indicateur OCR ; dialogue de sous-population lisible.
Jeu de démonstration intégré (synthétique, aucune donnée patient)."""
import asyncio, pathlib, os
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).resolve().parent
APP = (HERE.parents[1] / "dist" / "DatAR.html").as_uri()
CHROME = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
RES = []
def ok(name, cond, detail=""):
    RES.append(bool(cond)); print(("PASSE " if cond else "ÉCHEC ") + name + (f"  — {detail}" if detail and not cond else ""))
async def poll(pg, js, n=40):
    for _ in range(n):
        if await pg.evaluate(js): return True
        await pg.wait_for_timeout(250)
    return False
async def main():
    async with async_playwright() as p:
        b = await (p.firefox.launch() if os.environ.get("BROWSER") == "firefox" else p.webkit.launch() if os.environ.get("BROWSER") == "webkit" else p.chromium.launch(**CHROME, args=["--no-sandbox"]))
        pg = await b.new_page(viewport={"width": 1440, "height": 1000}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        await pg.goto(APP); await pg.wait_for_timeout(400); await pg.click("#disc-ok")
        await pg.evaluate("try { localStorage.removeItem('datar_panes') } catch (e) {}")
        await pg.click("#pj-demo"); await pg.wait_for_timeout(800)
        while await pg.locator(".ov .dlg").count(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        # ---------- Projet : cases retirées, « Contexte pour LLM » ----------
        await pg.evaluate("go('projet')"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[document.querySelectorAll('#v-projet .kpis').length, document.querySelector('#fi-ctx') && document.querySelector('#fi-ctx').textContent, /correspondances à contrôler|modifications journalisées/.test(document.querySelector('#v-projet').innerText)]")
        ok("Projet : cases « tables, colonnes, entrées du dictionnaire, correspondances, modifications » retirées", r[0] == 0 and not r[2], str(r))
        ok("Projet : bouton « Contexte pour LLM » (et non Claude)", r[1] == "Contexte pour LLM", str(r))
        await pg.click("#fi-ctx"); await pg.wait_for_timeout(200); t = await pg.inner_text(".dlg"); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
        ok("Contexte du projet : titre et texte parlent du LLM", "pour le LLM" in t and "Claude" not in t, t[:200])
        # ---------- Résultat de l'appariement : tables d'origine archivées ----------
        await pg.evaluate("P.fusionReport = [{ n: 'Recueil', k: 'ID', rows: 160, found: 160, miss: 0, empty: 0, orphans: [], nOrph: 0, uniq: 160, refHit: 160, refN: 160, dup: 0, ambig: [], nAmb: 0, ambMap: 0 }, { n: 'Base_ancienne', k: 'IPP', via: '', rows: 50, found: 48, miss: 2, empty: 0, orphans: ['X1', 'X2'], nOrph: 2, uniq: 50, refHit: 48, refN: 160, dup: 3, ambig: [], nAmb: 0, ambMap: 0 }]; renderProjet();")
        await pg.click("#pj-fr"); ok("Bouton « Résultat de l'appariement » : s'ouvre même si une table d'origine n'existe plus (base unique créée)", await poll(pg, "!!document.querySelector('.dlg') && /Résultat de l'appariement/.test(document.querySelector('.dlg').innerText)", 12))
        t = await pg.inner_text(".dlg"); ok("Résultat de l'appariement : tables d'origine signalées comme archivées", "ne sont plus actives" in t and "Base_ancienne" in t, t[:300])
        await pg.click(".dlg .dlg-f button:last-child"); await pg.wait_for_timeout(200); await pg.evaluate("P.fusionReport = null")
        # ---------- Dictionnaire : compteurs, nature répercutée ----------
        await pg.evaluate("go('dico')"); await pg.wait_for_timeout(300)
        k = await pg.evaluate("[...document.querySelectorAll('#dc-kpis .k')].map(x => x.innerText.replace(/\\n/g, ' ').trim())")
        ok("Dictionnaire : 4 cases de compteurs, nombre et libellé séparés (« 33 entrées »)", len(k) == 4 and k[0].startswith("33 ") and "entrées" in k[0] and all(" " in x for x in k), str(k))
        await pg.evaluate("const d = dico(P.cible, 'Age'); d.Commentaire = TYPE_CHK; renderDico();")
        await pg.select_option("tr[data-k$='\u0001Age'] select[data-c='Nature']", "ordinale"); await pg.wait_for_timeout(150)
        r = await pg.evaluate("[dico(P.cible, 'Age').Nature, dico(P.cible, 'Age').Commentaire, P.resLog.slice(-1)[0] && P.resLog.slice(-1)[0].Action || JSON.stringify(P.resLog.slice(-1)[0] || '')]")
        ok("Dictionnaire : la nature choisie est enregistrée, le signalement « à vérifier » disparaît, le changement est journalisé", r[0] == "ordinale" and not r[1] and "Continue → Ordinale" in str(r[2]), str(r))
        await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[document.querySelector(\".vlist li[data-c='Age'] .nb\").textContent, document.querySelector(\"#ex-grid th[data-c='Age'] .nb\").textContent, /Types à vérifier/.test(document.querySelector('.ex-side').innerText)]")
        ok("Explorateur : la nature du dictionnaire est reprise (liste et en-tête : O) ; plus de « Types à vérifier »", r[0] == "O" and r[1] == "O" and not r[2], str(r))
        await pg.click(".vlist li[data-c='Age']"); await pg.wait_for_timeout(200)
        await pg.select_option("#ex-prof select[data-k='Nature']", "continue"); await pg.wait_for_timeout(300)
        await pg.evaluate("go('dico')"); await pg.wait_for_timeout(300)
        ok("Sens inverse : une nature changée dans l'Explorateur est reprise par le Dictionnaire", await pg.evaluate("document.querySelector(\"tr[data-k$='\\u0001Age'] select[data-c='Nature']\").value") == "continue")
        # ---------- Dictionnaire : filtres de colonne ----------
        await pg.click("#v-dico .cf-b[data-cf='Nature']"); await pg.wait_for_selector(".cf-pop")
        vals = await pg.evaluate("[...document.querySelectorAll('.cf-pop .cf-l input')].map(i => i.dataset.k)")
        ok("Dictionnaire : menu de filtre de colonne avec les valeurs distinctes (Type de mesure)", "Continue" in vals and "Binaire" in vals, str(vals))
        await pg.click(".cf-pop .cf-a"); await pg.check(".cf-pop input[data-k='Binaire']"); await pg.click(".cf-pop [data-x=ok]"); await pg.wait_for_timeout(250)
        r = await pg.evaluate("[[...document.querySelectorAll('#v-dico tbody select[data-c=Nature]')].map(s => s.value), P.dico.filter(d => d.Nature === 'binaire').length, document.querySelector('#v-dico .cf-b[data-cf=Nature]').classList.contains('on')]")
        ok("Dictionnaire : filtre « Binaire » appliqué (seules ces lignes affichées, bouton marqué)", r[0] and all(v == "binaire" for v in r[0]) and len(r[0]) == r[1] and r[2], str(r))
        await pg.click("#v-dico .cf-b[data-cf='Variable']"); await pg.wait_for_selector(".cf-pop"); await pg.click(".cf-pop [data-s='-1']"); await pg.wait_for_timeout(250)
        r = await pg.evaluate("[[...document.querySelectorAll('#v-dico tbody tr td:nth-child(3)')].map(t => t.textContent), P.dico.slice(0, 2).map(d => d.Variable)]")
        ok("Dictionnaire : tri Z → A à l'affichage, l'ordre du dictionnaire enregistré n'est pas modifié", r[0] == sorted(r[0], reverse=True) and r[1] == ["ID", "Groupe"], str(r))
        await pg.click("#dc-cfclr"); await pg.wait_for_timeout(200)
        ok("Dictionnaire : « Effacer les filtres de colonne »", await pg.evaluate("document.querySelectorAll('#v-dico tbody tr').length") == 33)
        # ---------- Explorateur : filtres de colonne, largeur des colonnes et des panneaux ----------
        await pg.evaluate("go('explorer')"); await pg.wait_for_timeout(300)
        await pg.click("#ex-grid .cf-b[data-cf='Groupe']"); await pg.wait_for_selector(".cf-pop")
        await pg.click(".cf-pop .cf-a"); await pg.check(".cf-pop input[data-k='Nosocomiale']"); await pg.click(".cf-pop [data-x=ok]"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[document.querySelector('#ex-grid .pager').innerText, [...document.querySelectorAll(\"#ex-grid td[data-c='Groupe']\")].every(t => t.textContent === 'Nosocomiale'), P.tables[P.cible].rows.length]")
        n_noso = await pg.evaluate("P.tables[P.cible].rows.filter(r => r.Groupe === 'Nosocomiale').length")
        ok("Explorateur : filtre de colonne (Groupe = Nosocomiale) ; affichage seulement, les données restent entières", r[1] and f"{n_noso} ligne(s) affichée(s) sur 160" in r[0] and r[2] == 160, str(r))
        await pg.click("#ex-grid .cf-b[data-cf='Age']"); await pg.wait_for_selector(".cf-pop"); await pg.fill(".cf-pop .cf-q", "8"); await pg.wait_for_timeout(150)
        vis = await pg.evaluate("[...document.querySelectorAll('.cf-pop .cf-l input')].map(i => i.dataset.k)")
        ok("Menu de filtre : recherche dans les valeurs", vis and all("8" in v for v in vis), str(vis[:10]))
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150); ok("Menu de filtre : fermé par Échap", await pg.locator(".cf-pop").count() == 0)
        await pg.click("#ex-fall"); await pg.wait_for_timeout(200)
        th = "#ex-grid th[data-c='Age']"; w0 = await pg.evaluate(f"document.querySelector(\"{th}\").getBoundingClientRect().width")
        h = pg.locator(f"{th} .cr-h"); bb = await h.bounding_box(); await pg.mouse.move(bb["x"] + 3, bb["y"] + 5); await pg.mouse.down(); await pg.mouse.move(bb["x"] + 103, bb["y"] + 5, steps=4); await pg.mouse.up()
        w1 = await pg.evaluate(f"document.querySelector(\"{th}\").getBoundingClientRect().width")
        ok("Largeur de colonne : glisser le bord de l'en-tête élargit la colonne", w1 > w0 + 80, f"{w0} → {w1}")
        await pg.evaluate("renderExplorer()"); w2 = await pg.evaluate(f"document.querySelector(\"{th}\").getBoundingClientRect().width")
        ok("Largeur de colonne gardée après un nouvel affichage", abs(w2 - w1) < 3, f"{w1} / {w2}")
        await pg.dblclick(f"{th} .cr-h"); w3 = await pg.evaluate(f"document.querySelector(\"{th}\").getBoundingClientRect().width")
        ok("Double-clic sur le bord : ajustement automatique au contenu", w3 < w1 - 40, f"{w1} → {w3}")
        await pg.focus(f"{th} .cr-h"); await pg.keyboard.press("ArrowRight"); w4 = await pg.evaluate(f"document.querySelector(\"{th}\").getBoundingClientRect().width")
        ok("Largeur de colonne au clavier (flèche droite)", w4 > w3 + 10, f"{w3} → {w4}")
        await pg.click("#ex-cwrst"); ok("« Largeurs par défaut »", not await pg.evaluate("document.querySelector('#ex-grid table.grid').classList.contains('cw')"))
        sp = pg.locator(".ex > .pane-split").first; bb = await sp.bounding_box(); await pg.mouse.move(bb["x"] + 5, bb["y"] + 300); await pg.mouse.down(); await pg.mouse.move(bb["x"] + 165, bb["y"] + 300, steps=4); await pg.mouse.up()
        r = await pg.evaluate("[parseFloat(getComputedStyle(document.querySelector('.ex')).getPropertyValue('--ex-l')), document.querySelector('.ex-side').getBoundingClientRect().width, document.querySelectorAll('.ex > .pane-split').length, document.querySelector('.ex > .pane-split').getAttribute('role')]")
        ok("Explorateur : séparateurs déplaçables (liste des variables élargie), rôle « separator »", r[0] >= 400 and r[1] >= 400 and r[2] == 2 and r[3] == "separator", str(r))
        await pg.dblclick(".ex > .pane-split >> nth=0"); r2 = await pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.ex')).getPropertyValue('--ex-l'))")
        ok("Explorateur : double-clic sur le séparateur = largeur automatique (au nom de variable le plus long)", 170 <= r2 < r[0], f"{r[0]} → {r2}")
        # ---------- Tableaux et Figures : panneau d'options réglable, colonnes des résultats ----------
        for v in ["tables", "figures"]:
            await pg.evaluate(f"go('{v}')"); await poll(pg, "!!document.querySelector('.view.on .an > .pane-split')")
            sp = pg.locator(".view.on .an > .pane-split"); bb = await sp.bounding_box(); await pg.mouse.move(bb["x"] + 5, bb["y"] + 100); await pg.mouse.down(); await pg.mouse.move(bb["x"] + 125, bb["y"] + 100, steps=4); await pg.mouse.up()
            w = await pg.evaluate("document.querySelector('.view.on .an-opt').getBoundingClientRect().width")
            ok(f"{v} : séparateur entre options et résultat (panneau élargi)", w > 420, str(w))
            await pg.focus(".view.on .an > .pane-split"); await pg.keyboard.press("Enter"); w = await pg.evaluate("document.querySelector('.view.on .an-opt').getBoundingClientRect().width")
            ok(f"{v} : Entrée sur le séparateur = largeur automatique", 300 <= w <= 345, str(w))
        await pg.evaluate("go('tables')"); await poll(pg, "!!document.querySelector('#v-tables table.jt th .cr-h')")
        ok("Tableaux : colonnes du tableau de résultats redimensionnables", await pg.evaluate("document.querySelectorAll('#v-tables table.jt th .cr-h').length >= 2"))
        # ---------- Sous-population lisible ----------
        await pg.click("#sf-filt"); await pg.wait_for_selector(".dlg .fl")
        t = await pg.inner_text(".dlg"); ops = await pg.evaluate("[...document.querySelector('.dlg .fl .fo').options].map(o => o.textContent)")
        ok("Sous-population : explication (rien n'est supprimé, toutes les conditions), opérateurs en toutes lettres", "Rien n'est supprimé" in t and "est égal à" in ops and "Garder les lignes où" in t, str(ops))
        await pg.select_option(".dlg .fl .fv", "Groupe"); await pg.wait_for_timeout(100)
        r = await pg.evaluate("[document.querySelector('.dlg .fl .fx').tagName, [...document.querySelector('.dlg .fl .fx').options].map(o => o.value)]")
        ok("Sous-population : valeur choisie dans la liste des modalités", r[0] == "SELECT" and "Nosocomiale" in r[1], str(r))
        await pg.select_option(".dlg .fl .fx", "Nosocomiale"); await pg.wait_for_timeout(150)
        t = await pg.inner_text(".dlg .fl-tot"); ok("Sous-population : effectif gardé affiché en direct", f"{n_noso} ligne(s) gardée(s) sur 160" in t, t)
        await pg.click("#fadd"); await pg.select_option(".dlg .fl >> nth=1 >> .fv", "Lactate"); await pg.select_option(".dlg .fl >> nth=1 >> .fo", "renseigné"); await pg.wait_for_timeout(150)
        r = await pg.evaluate("[document.querySelectorAll('.dlg .fl')[1].querySelector('.fl-and').textContent, !document.querySelectorAll('.dlg .fl')[1].querySelector('.fx'), document.querySelectorAll('.dlg .fl')[1].querySelector('.fl-n').textContent]")
        ok("Sous-population : seconde condition préfixée « ET », sans champ de valeur pour « est renseigné », lignes écartées affichées", r[0] == "ET" and r[1] and r[2].startswith("écarte"), str(r))
        await pg.click(".dlg .dlg-f button.pri"); await pg.wait_for_timeout(500)
        r = await pg.evaluate("AN.spec.filters")
        ok("Sous-population : format enregistré inchangé ({ v, op, val })", r == [{"v": "Groupe", "op": "=", "val": "Nosocomiale"}, {"v": "Lactate", "op": "renseigné", "val": ""}], str(r))
        b2 = await pg.inner_text("#v-tables .subpop"); ok("Bandeau de sous-population mis à jour", "Lactate" in b2 and "renseigné" in b2, b2)
        # ---------- Barres d'outils alignées ----------
        await pg.evaluate("go('std')"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("(() => { const s = document.querySelector('#std-t').getBoundingClientRect(), b = document.querySelector('#std-run').getBoundingClientRect(); return [Math.round(s.bottom), Math.round(b.bottom)]; })()")
        ok("Standardisation : bouton aligné sur la liste déroulante (même ligne de base)", abs(r[0] - r[1]) <= 2, str(r))
        # ---------- Indicateur OCR ----------
        r = await pg.evaluate("(() => { ocrRefresh(); const a = document.querySelector('#hd-ocr').hidden; OQ.items.push({ id: 999, status: 'conv', pct: 0, name: 'x' }); ocrRefresh(); const b = [document.querySelector('#hd-ocr').hidden, document.querySelector('#hd-ocr').textContent]; OQ.items.pop(); ocrRefresh(); return [a, b, document.querySelector('#hd-net').textContent]; })()")
        ok("Bandeau supérieur : indicateur OCR caché sans demande d'OCR, jamais vide quand il s'affiche ; aucune mention de l'OCR sinon", r[0] is True and r[1][0] is False and r[1][1] and "OCR" not in r[2], str(r))
        # ---------- Statut vital INSEE : français seulement ----------
        fr = await pg.evaluate("!!document.querySelector('#nav-insee')")
        await pg.evaluate("go('params')"); await pg.wait_for_timeout(300); await pg.select_option("#pm-lang", "en"); await pg.wait_for_timeout(400)
        en = await pg.evaluate("[!!document.querySelector('#nav-insee'), (go('insee'), CUR)]")
        await pg.evaluate("go('aide')"); await pg.wait_for_timeout(300); en_help = await pg.evaluate("[!!document.querySelector('#h-insee'), /INSEE/.test(document.querySelector('#v-aide').innerText)]")
        await pg.evaluate("go('params')"); await pg.wait_for_timeout(200); await pg.select_option("#pm-lang", "es"); await pg.wait_for_timeout(300); es = await pg.evaluate("!!document.querySelector('#nav-insee')")
        await pg.select_option("#pm-lang", "fr"); await pg.wait_for_timeout(300); fr2 = await pg.evaluate("!!document.querySelector('#nav-insee')")
        ok("Statut vital (INSEE) : onglet présent en français, absent en anglais et en espagnol, de retour en français", fr and not en[0] and not es and fr2 and en[1] != "insee", str([fr, en, es, fr2]))
        ok("Statut vital (INSEE) : aide sans la section INSEE hors du français", en_help == [False, False], str(en_help))
        # ---------- Lot du 05/12/2026 (soir) : filtres en cascade, sous-population, colonnes, analyses, types, LLM, pages repliables ----------
        await pg.evaluate("go('explorer'); EX.filters = []; EX.cf = {}; EX.cc = {}; renderExplorer()"); await pg.wait_for_timeout(300)
        await pg.click("#ex-grid .cf-b[data-cf='Groupe']"); await pg.wait_for_selector(".cf-pop"); await pg.click(".cf-pop .cf-a"); await pg.check(".cf-pop input[data-k='Nosocomiale']"); await pg.click(".cf-pop [data-x=ok]"); await pg.wait_for_timeout(300)
        await pg.click("#ex-grid .cf-b[data-cf='Sexe']"); await pg.wait_for_selector(".cf-pop")
        r = await pg.evaluate("[[...document.querySelectorAll('.cf-pop .cf-l label')].map(l => +l.querySelector('.muted').textContent.replace(/[()]/g, '')).reduce((a, b) => a + b, 0), document.querySelector('.cf-pop .cf-cond') === null]")
        ok("Filtre en cascade : les effectifs du menu Sexe ne comptent que les lignes Nosocomiale ; pas de condition numérique pour une binaire", r[0] == n_noso and r[1], str(r))
        await pg.keyboard.press("Escape"); await pg.click("#ex-grid .cf-b[data-cf='Age']"); await pg.wait_for_selector(".cf-pop .cf-cond")
        st = await pg.inner_text(".cf-pop .cf-sort"); await pg.select_option(".cf-pop .cf-op", "≥"); await pg.fill(".cf-pop .cf-ca", "60"); await pg.wait_for_timeout(100); pv = await pg.inner_text(".cf-pop .cf-pv"); await pg.click(".cf-pop [data-x=ok]"); await pg.wait_for_timeout(300)
        n_exp = await pg.evaluate("P.tables[P.cible].rows.filter(r => r.Groupe === 'Nosocomiale' && num(r.Age) >= 60).length")
        fb = await pg.inner_text("#ex-grid .fbar")
        ok("Condition numérique (Age ≥ 60) cumulée, aperçu en direct, tri « du plus petit au plus grand », bandeau des filtres", "plus petit" in st and f"{n_exp} ligne(s) gardée(s)" in pv and f"{n_exp} ligne(s) retenue(s) sur 160" in fb and "Age ≥ 60" in fb, f"{st} | {pv} | {fb}")
        await pg.click("#ex-fsp"); await pg.fill("#sp-name", "noso_60"); await pg.click(".ov .dlg button.pri"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[(P.subpops.find(x => x.name === 'noso_60') || {}).filters, applyFilters(getData(P.cible).rows, (P.subpops.find(x => x.name === 'noso_60') || {}).filters || []).length]")
        ok("« Créer une sous-population à partir de ces filtres » : même effectif dans Tableaux et Figures", r[1] == n_exp and r[0][0] == {"v": "Groupe", "op": "=", "val": "Nosocomiale"}, str(r))
        await pg.click("#ex-cols"); await pg.wait_for_selector(".cf-pop"); await pg.uncheck(".cf-pop input[data-k='Poids']"); await pg.click(".cf-pop [data-x=ok]"); await pg.wait_for_timeout(300)
        ok("Choix des colonnes affichées (Poids masqué, données intactes)", await pg.evaluate("!document.querySelector(\"#ex-grid th[data-c='Poids']\") && P.tables[P.cible].cols.includes('Poids')"))
        await pg.evaluate("EX.hide = {}; EX.cf = {}; EX.cc = {}; go('tables')"); await pg.wait_for_timeout(500)
        await pg.click("#an-pick"); await pg.wait_for_selector(".ana-c"); await pg.fill("#ana-q", "kaplan"); await pg.wait_for_timeout(100)
        vis = await pg.evaluate("[...document.querySelectorAll('.ana-c')].filter(c => !c.hidden).map(c => c.dataset.ak)")
        await pg.click(".ana-c[data-ak='surv']:not([hidden])"); await pg.wait_for_timeout(500)
        ok("Choix de l'analyse : recherche « kaplan » → survie, choisie d'un clic", "surv" in vis and await pg.evaluate("AN.spec.type") == "surv", str(vis))
        r = await pg.evaluate("(() => { const d = dico(P.cible, 'Groupe'); const o = d.Nature; d.Nature = 'nominale'; const x = [MESURES.nominale, dicoExport().find(e => e.Variable === 'Groupe').Nature, d.Nature]; d.Nature = o; const e = { ...d, Nature: 'categorielle' }; return [...x, NAT_SYN[dNorm('catégorielle')], NAT_SYN[dNorm('Catégoriel')]]; })()")
        ok("Type « catégorielle » : libellé, export « categorielle », clé interne inchangée, relecture des classeurs", r == ["Catégorielle", "categorielle", "nominale", "nominale", "nominale"], str(r))
        r = await pg.evaluate("""(async () => { const sent = []; const f0 = window.fetch; window.fetch = async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ content: [{ type: 'text', text: 'ok' }] }) }; };
          const ok0 = LLM.ok; LLM.ok = true; APPCFG.llm.provider = 'anthropic'; APPCFG.llm.model = 't'; const a0 = P.anon; P.anon = null; const id = String(P.tables[P.cible].rows[0][P.cle]); let refus = '';
          try { await LLM.chat('s', 'x ' + id); } catch (e) { refus = e.message; }
          await LLM.chat('s', 'terme ' + id + ' le 12/03/1961 tel 06 12 34 56 78', 50, { noData: true });
          window.fetch = f0; LLM.ok = ok0; P.anon = a0; return [refus.slice(0, 13), sent.length, sent[0] && sent[0].messages[0].content]; })()""")
        ok("LLM : envoi refusé sans pseudonymisation renforcée ; tout envoi nettoyé (identifiant, date, téléphone)", r[0] == "envoi refusé " and r[1] == 1 and r[2] == "terme [ID] le [DATE] tel [TÉLÉPHONE]", str(r))
        await pg.evaluate("go('projet')"); await pg.wait_for_timeout(400)
        r = await pg.evaluate("[document.querySelectorAll('#v-projet .fold-b').length, document.querySelectorAll('#v-projet details').length]")
        await pg.click("#v-projet .tg-all"); await pg.wait_for_timeout(100)
        r2 = await pg.evaluate("[...document.querySelectorAll('#v-projet details')].every(d => d.open)")
        await pg.click("#v-projet .tg-all"); r3 = await pg.evaluate("[...document.querySelectorAll('#v-projet details')].every(d => !d.open)")
        ok("Pages : sections repliables, « Tout déplier » puis « Tout replier » d'un clic", r[0] >= 1 and r2 and r3, str([r, r2, r3]))
        await pg.click("#v-projet .tg-b"); t = await pg.inner_text(".ov .dlg"); await pg.keyboard.press("Escape")
        ok("Guide de l'onglet (Projet) : but et étapes", "critère principal" in t, t[:80])
        # ---------- Types détaillés, modèles prédictifs (grille, recalibration, centrage, λ), exécution des scripts ----------
        r = await pg.evaluate("""(() => { const t = { name: 'X', cols: [], rows: [] }; const f = (n, v) => inferNature(v, {}, n, t);
          return [f('Admission', ['2023-12-18 07:25:00.000', '2023-12-19 23:10:12.500', '2024-01-05 13:45:00.000']), f('Heure', ['07:25', '23:10', '13:45:00']), f('Delai_h', [1.5, 24, 72.2, 3, 10, 48, 12.5, 6, 0, 30, 18, 2.2]),
            f('Nb_episodes', [0, 1, 2, 0, 3, 1, 0, 0, 2, 5, 1, 0]), f('FEVG', [55, 40, 35, 60, 65, 25, 50, 45, 30, 62, 58, 37]), f('Comorbidites', ['HTA; Diabète', 'HTA', 'BPCO; HTA', 'Diabète', 'IRC; HTA']), NAT_BASE.duree, validateValue(P.cible, 'Age', 120) === null]; })()""")
        ok("Types : date et heure, heure, durée, comptage, pourcentage, réponses multiples détectés ; une durée s'analyse comme une continue", r[:7] == ["date", "heure", "duree", "comptage", "pourcentage", "multiple", "continue"], str(r))
        r = await pg.evaluate("""(() => { const sp = (t, o) => ({ ...defaultSpec(t), ...o, opts: { ...defaultSpec(t).opts, ...(o.opts || {}) } }); const V = ['Age', 'Groupe', 'Lactate', 'Poids', 'Sexe'];
          const a = runAnalysis(sp('predict', { outcome: 'Choc_septique', vars: V, opts: { model: 'enet', grid: true, cvrep: 2 } })); const b = runAnalysis(sp('predict', { outcome: 'Choc_septique', vars: V, opts: { model: 'rf', grid: true, recal: 'logistic', ntrees: 100 } }));
          const c = runAnalysis(sp('predict', { outcome: 'Choc_septique', vars: V, opts: { model: 'glm', scale: true } })); const g = runAnalysis(sp('predict', { outcome: 'Choc_septique', vars: V, opts: { model: 'gb' } }));
          return [a.extra[0].rows.length, !!a.plots.find(p => /λ/.test(p.name)), b.extra.map(x => x.title.slice(0, 14)), /1 ET/.test(c.rows[0].c[0]), g.gbPar.nMax, g.gbPar.subsample, defaultSpec('predict').opts.v2]; })()""")
        ok("Modèles prédictifs : grille α (5), courbe de validation croisée de λ, grille de la forêt et recalibration, effets pour 1 ET, boosting avec arrêt précoce et sous-échantillonnage par défaut", r[0] == 5 and r[1] and r[2][:2] == ["Recherche par ", "Recalibration "] and r[3] and r[4] == 500 and r[5] == 0.8 and r[6] is True, str(r))
        await pg.evaluate("go('tables'); AN.spec = { ...defaultSpec('predict'), outcome: 'Choc_septique', vars: ['Age', 'Lactate'] }; AN.spec.opts.model = 'gb'; renderTables()"); await pg.wait_for_timeout(600)
        r = await pg.evaluate("[...document.querySelectorAll('.hyp [data-o]')].map(i => i.dataset.o)")
        ok("Hyperparamètres du boosting tous réglables (arrêt précoce, arbres, taux, profondeur, poids, λ, γ, tirages, graine)", all(k in r for k in ["es", "ntrees", "eta", "depth", "mcw", "lambda", "gamma", "subsample", "colsample", "seed"]), str(r))
        r = await pg.evaluate("(() => { const s = { ...defaultSpec('compare'), vars: ['Age'], group: 'Groupe' }; const R = runAnalysis(s); const txt = R.rows.map(r => r.c.join(' ')).join('\\n'); return [runCompare(R, txt), runRPkgs('library(readxl); x <- survival::Surv(1); requireNamespace(\"glmnet\")')]; })()")
        ok("Exécuter et comparer : tous les nombres d'une sortie identique sont retrouvés ; paquets R du script repérés", r[0]["n"] > 5 and r[0]["k"] == r[0]["n"] and sorted(r[1]) == ["glmnet", "readxl", "survival"], str(r))
        ok("Aucune erreur JavaScript", not errs, str(errs[:3]))
        await b.close()
    print(f"\n{sum(RES)}/{len(RES)} tests réussis"); raise SystemExit(0 if all(RES) else 1)
asyncio.run(main())
