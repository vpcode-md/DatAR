# SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
import json, re, pathlib, sys
A = pathlib.Path(__file__).resolve().parent; L = A / "node_modules"
if not L.exists(): sys.exit("Installez d'abord les bibliothèques : npm install (dans ce dossier)")
mods = sorted((A/"js").glob("*.js")); js = "\n".join(f"/* ==== {m.name} ==== */\n" + m.read_text(encoding="utf-8") for m in mods)
# Pack moteurs : le manifeste du pack publié avec cette version (scripts/construire_pack_moteurs.py) est intégré ; DatAR refuse tout pack qui en diffère.
PACK_MAN = A/"moteurs"/"pack_manifest.json"
if PACK_MAN.exists():
    js = js.replace("const PACK_REF = null; /*PACK_REF*/", "const PACK_REF = " + PACK_MAN.read_text(encoding="utf-8").strip() + ";", 1); print("pack moteurs : manifeste intégré")
css = (A/"app.css").read_text(encoding="utf-8")
def pv(n): return json.loads((L/n/"package.json").read_text(encoding="utf-8"))["version"]   # version réellement installée (audit : l'adresse de Plotly était restée en 2.35.2)
CDN = [("XLSX",f"https://cdn.sheetjs.com/xlsx-{pv('xlsx')}/package/dist/xlsx.full.min.js", L/"xlsx/dist/xlsx.full.min.js"),
       ("Plotly",f"https://cdn.jsdelivr.net/npm/plotly.js-dist-min@{pv('plotly.js-dist-min')}/plotly.min.js", L/"plotly.js-dist-min/plotly.min.js"),
       ("docx",f"https://cdn.jsdelivr.net/npm/docx@{pv('docx')}/build/index.umd.js", L/"docx/build/index.umd.js"),
       ("jStat",f"https://cdn.jsdelivr.net/npm/jstat@{pv('jstat')}/dist/jstat.min.js", L/"jstat/dist/jstat.min.js"),
       ("JSZip",f"https://cdn.jsdelivr.net/npm/jszip@{pv('jszip')}/dist/jszip.min.js", L/"jszip/dist/jszip.min.js"),
       ("UMAP",f"https://cdn.jsdelivr.net/npm/umap-js@{pv('umap-js')}/lib/umap-js.min.js", L/"umap-js/lib/umap-js.min.js")]
# Licences des bibliothèques intégrées (audit L-05) : texte complet de chaque licence, affiché dans Paramètres › À propos.
TP = [("SheetJS (xlsx)", "xlsx"), ("Plotly.js", "plotly.js-dist-min"), ("docx", "docx"), ("jStat", "jstat"), ("JSZip (choix : MIT)", "jszip"), ("umap-js", "umap-js"),
      ("Tesseract.js", "tesseract.js"), ("tesseract.js-core", "tesseract.js-core"), ("PDF.js (pdfjs-dist)", "pdfjs-dist"), ("UTIF.js (utif2)", "utif2"), ("pako", "pako")]
def lic_text(n):
    for f in sorted((L/n).iterdir()):
        if re.match(r"(?i)^(licen[cs]e|copying)", f.name) and f.is_file(): return f.read_text(encoding="utf-8", errors="replace")
    return ""
TPL_LIC = [{"nom": a, "version": pv(n), "licence": str(json.loads((L/n/"package.json").read_text(encoding="utf-8")).get("license") or "MIT"), "texte": lic_text(n)} for a, n in TP]
TPL_LIC.append({"nom": "Modèles de langue Tesseract fra et eng (tessdata_best 4.0.0)", "version": pv("@tesseract.js-data/fra"), "licence": "Apache-2.0", "texte": lic_text("tesseract.js")})
js = js.replace("const TP_LICENCES = null; /*TP_LICENCES*/", "const TP_LICENCES = " + json.dumps(TPL_LIC, ensure_ascii=False) + ";", 1)
VIEWS = ["projets", "projet","modele","controle","candidats","explorer","dico","std","calc","noncoll","saisie","insee","pseudo","api","plan","tables","figures","explo","def","checklist","exports","params","methodes","aide"]
import hashlib, base64
def sri(p): return "sha384-" + base64.b64encode(hashlib.sha384(p.read_bytes()).digest()).decode()
# Version locale : entièrement hors ligne, OCR compris (moteur Tesseract, cœur WebAssembly et modèle français intégrés) ;
# aucune connexion n'est faite sans LLM vérifié ; connect-src accepte HTTPS (et un serveur local) pour le LLM choisi par l'utilisateur ; aucun script ni image externe.
# CSP : 'unsafe-eval' et les deux hôtes webr.r-wasm.org / cdn.jsdelivr.net/pyodide servent uniquement à « Exécuter et comparer » (moteurs R et Python
# téléchargés après accord explicite ; le worker de webR, créé en blob:, hérite de cette politique et en a besoin). L'application n'appelle jamais eval.
CSP = """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://webr.r-wasm.org https://cdn.jsdelivr.net/pyodide/; worker-src blob: https://webr.r-wasm.org; connect-src blob: data: https: http://localhost:* http://127.0.0.1:*; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">"""
# Version hébergée (dist/index.html) : même politique, plus les deux hôtes des bibliothèques (chargées avec contrôle d'intégrité SRI) — audit S-06.
CSP_HOSTED = CSP.replace("script-src 'self'", "script-src 'self' https://cdn.jsdelivr.net/npm/ https://cdn.sheetjs.com/", 1)
# OCR hors ligne : bibliothèque, worker, cœur WebAssembly (SIMD, LSTM) et modèle de langue français (4.0.0_best_int), versions figées
OCR = [("ocr-lib", L/"tesseract.js/dist/tesseract.min.js", "text"), ("ocr-worker", L/"tesseract.js/dist/worker.min.js", "text"),
       ("ocr-core", L/"tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "text"), ("ocr-fra", L/"@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz", "b64"),
       ("ocr-eng", L/"@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "b64"),
       # lecture médicale (moteur OCR-Medical du Dr Pey, modules repris tels quels dans ocr_medical/) : image, mise en page, domaine, orchestration
       ("ocrm-imgproc", A/"ocr_medical/imgproc.js", "text"), ("ocrm-layout", A/"ocr_medical/layout.js", "text"),
       ("ocrm-domain", A/"ocr_medical/domain.js", "text"), ("ocrm-pipeline", A/"ocr_medical/pipeline.js", "text"),
       # conversion des documents en images : PDF (pdf.js 3.11.174, Apache-2.0), TIFF (UTIF 4.1.0 et pako 1.0.11, MIT)
       ("cv-pdf", L/"pdfjs-dist/build/pdf.min.js", "text"), ("cv-pdfw", L/"pdfjs-dist/build/pdf.worker.min.js", "text"),
       ("cv-pako", L/"pako/dist/pako_inflate.min.js", "text"), ("cv-utif", L/"utif2/UTIF.js", "text")]
def ocr_tags():
    out = []
    for i, p, kind in OCR:
        if kind == "b64": body = base64.b64encode(p.read_bytes()).decode()
        else:
            body = p.read_text(encoding="utf-8").replace("https://cdn.jsdelivr.net/", "https://hors-ligne.invalid/")   # adresses par défaut de la bibliothèque, jamais utilisées : neutralisées
            if "</script" in body.lower() or "<!--" in body: sys.exit(f"{p} : séquence interdite dans un bloc <script>")
        out.append(f'<script type="application/x-datalab-ocr" id="{i}">{body}</script>')
    return "\n".join(out)
ESC_SCRIPT = "<\\/script"   # hors des f-strings : compatible Python 3.8 à 3.11
def fffd(h):
    """U+FFFD littéraux (tables de pages de code de SheetJS, etc.) remplacés par l'échappement \\ufffd : certains hébergeurs refusent ce caractère (M-A1).
    Tous sont dans des littéraux JavaScript (vérifié par tests/regression/regr_lot4.py) : la valeur des chaînes est inchangée."""
    return h.replace("\ufffd", "\\ufffd")
def page(offline, hosted=False):
    def lib(n, u, p):
        if offline: return "<script>/* " + n + " */\n" + p.read_text(encoding="utf-8").replace("</script", ESC_SCRIPT) + "\n</script>"
        return '<script src="' + u + '" integrity="' + sri(p) + '" crossorigin="anonymous"></script>'
    libs = "\n".join(lib(n, u, p) for n, u, p in CDN)
    app_js = js.replace("</script", ESC_SCRIPT)
    net = "version hébergée · données traitées sur ce poste" if hosted else "Fonctionne sans Internet · données traitées sur ce poste"
    views = "".join('<section class="view" id="v-' + v + '"></section>' for v in VIEWS)
    return f"""<!DOCTYPE html>
<!-- DatAR — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR. SPDX-License-Identifier: EUPL-1.2. Licence : https://interoperable-europe.ec.europa.eu/collection/eupl/eupl-text-eupl-12 · Sources : https://github.com/vpcode-md/DatAR -->
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">{CSP if offline else CSP_HOSTED}
<title>DatAR — Données, Analyse et Recherche</title>
<style>
/* VOICE: outil de travail clinique et méthodologique, sobre, précis
   IDEA: le cahier de laboratoire + le tableau d'article de revue
   PICTURE: la grille de données et le tableau de revue sont l'image
   COLOUR and TYPE: blanc, encre, un bleu d'accent ; police système, chiffres tabulaires
   LAYOUT: navigation à gauche, options à gauche, résultats à droite (inspiré de jamovi) */
:root{{color-scheme:light}}
{css}</style>
{libs}
</head><body>
<a class="skip" id="skip" href="#main">Aller au contenu</a>
<header><span class="logo">Dat<i>AR</i></span><span class="tagline" id="hd-tag">Données, Analyse et Recherche</span><span id="pname"></span><span class="sp"></span><span id="hd-pf" class="pill" hidden role="status"></span><button type="button" id="hd-ocr" class="pill" hidden></button><span class="muted" id="hd-net" data-hosted="{1 if hosted else 0}">{net}</span></header>
<nav id="nav" aria-label="Navigation"></nav>
<main id="main" tabindex="-1"><h1 class="sr-only" id="vh1"></h1>{views}</main>
<div id="toasts" aria-live="polite"></div>
<script>
{app_js}
</script>
{ocr_tags() if offline else ""}
</body></html>"""
(A/"dist").mkdir(exist_ok=True)
if "--test" in sys.argv:
    # Version de test : module test/testpack.js + projets synthétiques (pack JSON) ; n'écrit que dist/DatAR_test.html
    import json as _json
    pk = pathlib.Path(sys.argv[sys.argv.index("--test") + 1]); _json.loads(pk.read_text(encoding="utf-8"))
    js = "/* ==== test/testpack.js ==== */\n" + (A/"test/testpack.js").read_text(encoding="utf-8") + "\n" + js
    tag = '<script type="application/json" id="datar-testpack">' + pk.read_text(encoding="utf-8").replace("</", "<\\/") + "</script>\n"
    html = page(True).replace("<title>DatAR — Données, Analyse et Recherche</title>", "<title>DatAR — VERSION DE TEST (données synthétiques)</title>").replace('<div id="toasts"', tag + '<div id="toasts"', 1)
    (A/"dist/DatAR_test.html").write_text(fffd(html), encoding="utf-8"); print("DatAR_test.html", round((A/"dist/DatAR_test.html").stat().st_size/1e6,2), "MB")
else:
    (A/"dist/index.html").write_text(fffd(page(False, True)), encoding="utf-8"); (A/"dist/DatAR.html").write_text(fffd(page(True)), encoding="utf-8")
    for f in ["index.html","DatAR.html"]: print(f, round((A/"dist"/f).stat().st_size/1e6,2), "MB")
    # Liste des composants (SBOM CycloneDX 1.5) des bibliothèques intégrées à DatAR.html (audit L-04, Cyber Resilience Act)
    import hashlib, uuid
    ver = re.search(r'DATALAB_VERSION = "([^"]+)"', js).group(1)
    comps = [{"type": "library", "name": n, "version": pv(n), "purl": f"pkg:npm/{n.replace('@', '%40')}@{pv(n)}",
              "licenses": [{"expression": str(json.loads((L/n/"package.json").read_text(encoding="utf-8")).get("license") or "MIT")}]} for _, n in TP] + \
            [{"type": "data", "name": "@tesseract.js-data/" + l, "version": pv("@tesseract.js-data/" + l), "licenses": [{"expression": "Apache-2.0"}]} for l in ("fra", "eng")]
    doc = (A/"dist"/"DatAR.html").read_bytes()
    sbom = {"bomFormat": "CycloneDX", "specVersion": "1.5", "serialNumber": "urn:uuid:" + str(uuid.uuid5(uuid.NAMESPACE_URL, "datar-" + ver + hashlib.sha256(doc).hexdigest())), "version": 1,
            "metadata": {"component": {"type": "application", "name": "DatAR", "version": ver, "licenses": [{"expression": "EUPL-1.2"}],
                         "hashes": [{"alg": "SHA-256", "content": hashlib.sha256(doc).hexdigest()}]}}, "components": comps}
    (A/"dist"/"DatAR.sbom.json").write_text(json.dumps(sbom, indent=1, ensure_ascii=False), encoding="utf-8"); print("SBOM :", len(comps), "composants")
