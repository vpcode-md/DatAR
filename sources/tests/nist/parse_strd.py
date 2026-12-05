"""Lit les jeux NIST StRD (fichiers .dat bruts téléchargés par fetch_strd.py dans data/) et écrit strd.json :
données numériques et valeurs certifiées (gardées en chaînes, avec leurs 15 chiffres significatifs).
Usage : python3 parse_strd.py [dossier_data]"""
import json, re, pathlib, sys
H = pathlib.Path(__file__).resolve().parent
NAMES = {"anova": ["SiRstv", "SmLs01", "SmLs02", "SmLs03", "AtmWtAg", "SmLs04", "SmLs05", "SmLs06", "SmLs07", "SmLs08", "SmLs09"],
         "univ": ["PiDigits", "Lottery", "Lew", "Mavro", "Michelso", "NumAcc1", "NumAcc2", "NumAcc3", "NumAcc4"],
         "lls": ["Norris", "Pontius", "NoInt1", "NoInt2", "Filip", "Longley", "Wampler1", "Wampler2", "Wampler3", "Wampler4", "Wampler5"]}
norm = lambda t: [l.strip() for l in __import__("re").sub(r"[ \t]+", " ", t.replace("\r", "")).split("\n")]
E = r"[-+]?(?:\d+\.?\d*|\.\d+)(?:E[-+]?\d+)?"
NUM = re.compile(rf"^{E}(?: {E})*$")
def parse(kind, short, L):
    di = max(i for i, l in enumerate(L) if re.match(r"^Data\s*:", l) and "lines" not in l and "Factor" not in l)
    head = L[:di]; rows = [[float(x) for x in l.split()] for l in L[di + 1:] if NUM.match(l)]
    cert = {}
    if kind == "anova":
        for l in head:
            m = re.match(rf"^Between \S+ (\d+) ({E}) ({E}) ({E})$", l)
            if m: cert.update(df_b=m[1], ss_b=m[2], ms_b=m[3], F=m[4])
            m = re.match(rf"^Within \S+ (\d+) ({E}) ({E})$", l)
            if m: cert.update(df_w=m[1], ss_w=m[2], ms_w=m[3])
            m = re.match(rf"^Certified R-Squared ({E})$", l)
            if m: cert["r2"] = m[1]
            m = re.match(rf"^Standard Deviation ({E})$", l)
            if m: cert["resid_sd"] = m[1]
        return {"kind": kind, "g": [int(r[0]) for r in rows], "y": [r[1] for r in rows], "cert": cert}
    if kind == "univ":
        for l in head:
            m = re.match(rf"^Sample Mean ybar: ({E})", l)
            if m: cert["mean"] = m[1]
            m = re.match(rf"^Sample Standard Deviation \(denom. = n-1\) s: ({E})", l)
            if m: cert["sd"] = m[1]
            m = re.match(rf"^Sample Autocorrelation Coefficient \(lag 1\) r\(1\): ({E})", l)
            if m: cert["r1"] = m[1]
        return {"kind": kind, "y": [r[0] for r in rows], "cert": cert}
    B = {}
    for l in head:
        m = re.match(rf"^B(\d+) ({E}) ({E})$", l)
        if m: B[int(m[1])] = (m[2], m[3])
        m = re.match(rf"^Standard Deviation ({E})$", l)
        if m: cert["resid_sd"] = m[1]
        m = re.match(rf"^R-Squared ({E})$", l)
        if m: cert["r2"] = m[1]
        m = re.match(rf"^Regression (\d+) ({E}) ({E}) ({E}|Infinity)$", l)
        if m: cert.update(df_reg=m[1], ss_reg=m[2], F=m[4])
        m = re.match(rf"^Residual (\d+) ({E}) ({E}\.?)$", l)
        if m: cert.update(df_res=m[1], ss_res=m[2])
    cert["beta"] = [B[i][0] for i in sorted(B)]; cert["se"] = [B[i][1] for i in sorted(B)]; cert["terms"] = sorted(B)
    return {"kind": kind, "y": [r[0] for r in rows], "X": [r[1:] for r in rows], "cert": cert}
N = {"SiRstv": 25, "SmLs01": 189, "SmLs02": 1809, "SmLs03": 18009, "AtmWtAg": 48, "SmLs04": 189, "SmLs05": 1809, "SmLs06": 18009, "SmLs07": 189, "SmLs08": 1809, "SmLs09": 18009,
     "PiDigits": 5000, "Lottery": 218, "Lew": 200, "Mavro": 50, "Michelso": 100, "NumAcc1": 3, "NumAcc2": 1001, "NumAcc3": 1001, "NumAcc4": 1001,
     "Norris": 36, "Pontius": 40, "NoInt1": 11, "NoInt2": 3, "Filip": 82, "Longley": 16, "Wampler1": 21, "Wampler2": 21, "Wampler3": 21, "Wampler4": 21, "Wampler5": 21}
def build(get_lines):
    D = {}
    for kind, names in NAMES.items():
        for s in names: D[s] = parse(kind, s, get_lines(kind, s))
    bad = [k for k, n in N.items() if len(D[k]["y"]) != n]; assert not bad, f"effectifs inattendus : {bad}"
    miss = [k for k in D if not D[k]["cert"] or any(v in (None, "") for v in D[k]["cert"].values())]; assert not miss, miss
    return {k: D[k] for k in N}
if __name__ == "__main__":
    data = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else H / "data"
    D = build(lambda kind, s: norm((data / f"{s}.dat").read_text(encoding="ascii")))
    json.dump(D, open(H / "strd.json", "w"))
    print(len(D), "jeux ;", sum(len(D[k]["y"]) for k in D), "observations")
