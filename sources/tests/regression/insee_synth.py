"""Données synthétiques pour le statut vital INSEE (aucune personne réelle).

identites(df) : fichier d'identité fictif (nom, prénoms, date et commune de naissance) cohérent avec l'âge et la date de
référence d'une table de patients.
resultat(send_text, truth) : faux résultat d'appariement au format de deces.matchid.io (colonnes de l'envoi recopiées,
sourceLineNumber, score, scores, source, id, name.*, birth.*, death.*, valid, checked ; une ligne par candidat), avec de
vrais décès (identité exacte ou légèrement altérée) et des homonymes (faux candidats), dont des pièges : même nom et
prénom avec un jour et un mois de naissance identiques mais une autre année, décès antérieur à la date de référence.
"""
import random, datetime as dt, json, csv, io

NOMS = ["MARTIN", "BERNARD", "DUBOIS", "THOMAS", "ROBERT", "RICHARD", "PETIT", "DURAND", "LEROY", "MOREAU", "SIMON", "LAURENT", "LEFEBVRE", "MICHEL", "GARCIA", "DAVID", "BERTRAND", "ROUX", "VINCENT", "FOURNIER",
        "MOREL", "GIRARD", "ANDRE", "LEFEVRE", "MERCIER", "DUPONT", "LAMBERT", "BONNET", "FRANCOIS", "MARTINEZ", "LEGRAND", "GARNIER", "FAURE", "ROUSSEAU", "BLANC", "GUERIN", "MULLER", "HENRY", "ROUSSEL", "NICOLAS",
        "PERRIN", "MORIN", "MATHIEU", "CLEMENT", "GAUTHIER", "DUMONT", "LOPEZ", "FONTAINE", "CHEVALIER", "ROBIN", "MASSON", "SANCHEZ", "GERARD", "NGUYEN", "BOYER", "DENIS", "LEMAIRE", "DUVAL", "JOLY", "GAUTIER",
        "ROGER", "ROCHE", "ROY", "NOEL", "MEYER", "LUCAS", "MEUNIER", "JEAN", "PEREZ", "MARCHAND", "DUFOUR", "BLANCHARD", "MARIE", "BARBIER", "BRUN", "DUMAS", "BRUNET", "SCHMITT", "LEROUX", "COLIN", "FERNANDEZ",
        "PIERRE", "RENARD", "ARNAUD", "ROLLAND", "CARON", "AUBERT", "GIRAUD", "LECLERC", "VIDAL", "BOURGEOIS", "RENAUD", "LEMOINE", "PICARD", "GAILLARD", "PHILIPPE", "LECLERCQ", "LACROIX", "FABRE", "DUPUIS", "OLIVIER"]
PH = ["Jean", "Michel", "Pierre", "Alain", "Philippe", "Bernard", "Christian", "Daniel", "Patrick", "Gérard", "André", "Jacques", "René", "Claude", "François", "Serge", "Marcel", "Henri", "Louis", "Yves", "Joël", "Jean-Pierre", "Jean-Claude"]
PF = ["Marie", "Monique", "Françoise", "Nicole", "Catherine", "Nathalie", "Isabelle", "Martine", "Christine", "Sylvie", "Jacqueline", "Danielle", "Brigitte", "Chantal", "Josiane", "Hélène", "Annie", "Odile", "Mireille", "Geneviève", "Anne-Marie"]
VILLES = [("Bordeaux", "33063", "33"), ("Toulouse", "31555", "31"), ("Nantes", "44109", "44"), ("Rennes", "35238", "35"), ("Pau", "64445", "64"), ("Agen", "47001", "47"), ("Brest", "29019", "29"), ("Angers", "49007", "49"),
          ("Limoges", "87085", "87"), ("Périgueux", "24322", "24"), ("Vannes", "56260", "56"), ("Tarbes", "65440", "65"), ("Lorient", "56121", "56"), ("Saint-Nazaire", "44184", "44"), ("Mont-de-Marsan", "40192", "40")]
MATCH_COLS = ["sourceLineNumber", "score", "scores", "source", "id", "name.last", "name.first", "sex", "birth.date", "birth.city", "birth.code", "birth.codePostal", "birth.departmentCode", "birth.country", "birth.countryCode",
              "birth.latitude", "birth.longitude", "death.certificateId", "death.age", "death.date", "death.city", "death.code", "death.codePostal", "death.departmentCode", "death.country", "death.countryCode",
              "death.latitude", "death.longitude", "valid", "checked"]
DERNIER = dt.date(2026, 9, 30)   # fin du dernier fichier mensuel INSEE simulé (2026-m09)


def _d(s):
    if not s: return None
    if isinstance(s, dt.date): return s
    s = str(s)[:10]
    try: return dt.date.fromisoformat(s)
    except ValueError: return None


def identites(rows, seed=1129, id_col="ID", ref_col="Date_chirurgie", age_col="Age", sex_col="Sexe", manquants=3):
    """rows : liste de dict (ID, Date_chirurgie, Age, Sexe 1/2 ou H/F). Renvoie une liste de dict d'identité."""
    R = random.Random(seed); out = []
    for k, r in enumerate(rows):
        ref = _d(r.get(ref_col)) or dt.date(2024, 1, 1); age = int(float(r.get(age_col) or 65)); sx = str(r.get(sex_col) or "1")
        homme = sx in ("1", "1.0", "H", "M", "Homme")
        dob = ref - dt.timedelta(days=int(age * 365.25) + R.randint(0, 364))
        pre = R.choice(PH if homme else PF)
        if R.random() < 0.25: pre = pre + " " + R.choice(PH if homme else PF)
        v = R.choice(VILLES)
        out.append({"ID": r[id_col], "Nom_naissance": R.choice(NOMS), "Prenoms": pre, "Date_naissance": dob.strftime("%d/%m/%Y"), "Sexe": "H" if homme else "F", "Commune_naissance": v[0]})
    for k in R.sample(range(len(out)), manquants): out[k]["Date_naissance"] = ""
    out[R.randrange(len(out))]["Date_naissance"] = "31/02/1950"
    return out


def _rid(R): return "".join(R.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_") for _ in range(12))
def _src(d, R): m = d + dt.timedelta(days=R.randint(5, 40)); m = min(m, DERNIER); return f"{m.year}-m{m.month:02d}"


def resultat(send_text, truth, seed=2026, p_extra=0.09, p_homonymes=0.16):
    """send_text : contenu du fichier d'envoi DatAR (REF_DATAR;NOM;PRENOMS;SEXE;DATE_NAISSANCE[;COMMUNE_NAISSANCE]).
    truth : {ID_etude: {"ref": date de référence ISO, "deces": date ISO ou ""}} et la correspondance REF→ID (clé "_map").
    Renvoie (texte CSV au format matchID, vérité attendue {REF: {...}})."""
    R = random.Random(seed); rd = list(csv.reader(io.StringIO(send_text), delimiter=";")); H, rows = rd[0], [x for x in rd[1:] if x]
    ix = {h: i for i, h in enumerate(H)}; out = io.StringIO(); w = csv.writer(out, delimiter=";", lineterminator="\r\n", quoting=csv.QUOTE_MINIMAL); w.writerow(H + MATCH_COLS)
    attendu = {}
    for line, r in enumerate(rows, start=1):
        ref, nom, pre, sexe, ddn = r[ix["REF_DATAR"]], r[ix["NOM"]], r[ix["PRENOMS"]], r[ix["SEXE"]], r[ix["DATE_NAISSANCE"]]
        sid = truth["_map"][ref]; t = truth.get(sid, {}); dref = _d(t.get("ref")); dob = dt.datetime.strptime(ddn, "%d/%m/%Y").date() if len(ddn) == 10 else None
        cands = []; vrai = None
        dd = _d(t.get("deces"))
        if not dd and dref and R.random() < p_extra:   # décès hors hôpital, ignoré du recueil
            lim = (DERNIER - dref).days
            if lim > 25: dd = dref + dt.timedelta(days=int(min(lim - 1, max(26, R.expovariate(1 / 260)))))
        if dd and dd <= DERNIER and dob:
            kind = R.choices(["exact", "inclus", "inversion", "faute", "exact"], [60, 12, 9, 7, 12])[0]
            last, first, b = nom, pre, dob
            if kind == "inclus": first = R.choice(PH if sexe == "M" else PF) + ", " + pre.replace(" ", ", ")
            else: first = pre.replace(" ", ", ")
            if kind == "inversion" and dob.day <= 12 and dob.day != dob.month: b = dt.date(dob.year, dob.day, dob.month)
            elif kind == "inversion": kind = "exact"
            if kind == "faute" and len(last) > 4: k = R.randrange(1, len(last) - 1); last = last[:k] + last[k + 1:]
            rid = _rid(R); vrai = {"kind": kind, "deces": dd.isoformat(), "id": rid}; cands.append(("vrai", last, first, sexe, b, dd, 0.92 if kind == "exact" else 0.74, rid))
        if R.random() < p_homonymes or (vrai and R.random() < 0.3):
            for _ in range(R.randint(1, 3)):
                sx = R.choice(["M", "F"]); fake_dob = dt.date(R.randint(1925, 1975), R.randint(1, 12), R.randint(1, 28)); first = R.choice(PH if sx == "M" else PF) + ", " + R.choice(PH if sx == "M" else PF)
                fdd = dt.date(R.randint(2021, 2026), R.randint(1, 9), R.randint(1, 28)); cands.append(("homonyme", nom, first, sx, fake_dob, fdd, 0.5, _rid(R)))
        if dob and R.random() < 0.025:   # piège : même nom, prénom, jour et mois, autre année ; décès parfois avant la référence
            fdd = (dref - dt.timedelta(days=R.randint(30, 900))) if dref and R.random() < 0.6 else dt.date(2025, R.randint(1, 12), R.randint(1, 28))
            cands.append(("piege", nom, pre.replace(" ", ", "), sexe, dt.date(dob.year + R.choice([-2, -1, 1, 2]), dob.month, min(dob.day, 28)), fdd, 0.58, _rid(R)))
        R.shuffle(cands); attendu[ref] = {"ID": sid, "vrai": vrai, "candidats": [c[0] for c in cands], "pieges_avant": [c[7] for c in cands if c[0] == "piege" and dref and c[5] < dref]}
        if not cands: w.writerow(r + [line] + [""] * (len(MATCH_COLS) - 1)); continue
        for typ, last, first, sx, b, d, sc, rid in cands:
            v, vd = R.choice(VILLES), R.choice(VILLES); age = d.year - b.year - ((d.month, d.day) < (b.month, b.day))
            scores = {"name": {"score": 0.5 if typ == "homonyme" else 1, "first": 0.5 if typ == "homonyme" else 1, "last": 1}, "birthDate": 1 if typ == "vrai" else 0.6, "score": sc}
            if len(cands) > 1: scores.update({"multiMatchPenalty": 0.69, "multiMatch": len(cands)})
            w.writerow(r + [line, sc, json.dumps(scores, separators=(",", ":")), _src(d, R), rid, last.title(), first, sx, b.strftime("%Y%m%d"), v[0], v[1], "", v[2], "France", "FRA", "", "", R.randint(1, 2500), age,
                            d.strftime("%Y%m%d"), vd[0], vd[1], "", vd[2], "France", "FRA", "", "", "", ""])
    return out.getvalue(), attendu
