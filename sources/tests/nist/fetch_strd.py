"""Télécharge les 31 jeux NIST StRD utilisés (univariés, ANOVA, régression linéaire) dans data/ et vérifie leur SHA-256
(empreintes relevées le 05/12/2026 sur https://www.itl.nist.gov/div898/strd/). Usage : python3 fetch_strd.py"""
import hashlib, pathlib, urllib.request
B = "https://www.itl.nist.gov/div898/strd/"
F = {"anova/SiRstv.dat": "5a4f02d7f256e18c30dcad1b81e0260bb810b5ac113f6107e06dee168d07663e", "anova/SmLs01.dat": "ad28cac0d4fb79ffea2522b55349083bdea10f12a6f8c46cfbabcccdb4d6b896",
     "anova/SmLs02.dat": "708e32eaf36769abe7533e7dcd1b6dc67091b60df938dd37c4f0e65660ef7b0b", "anova/SmLs03.dat": "e18404d0628b78670580b230a3a3b6cd997d959d00f92a2883a4da942b19377a",
     "anova/AtmWtAg.dat": "5a1083c9062d3966f244bffa376fc9b033244abf86a0d0dd016af39cd71fb8a7", "anova/SmLs04.dat": "1308eb1581f28ce6c9de4ca9520fcc729f916c34f1f9dee10fb6e6581e5b4ce7",
     "anova/SmLs05.dat": "7b1333e6e56ced74145096df774cfb1f6305213cb28f9a8222c418ca85d0c296", "anova/SmLs06.dat": "0c0f09a2df05f2e9db5324a6aaeed85647651e874e9f5c3892b8f29fc4a200f7",
     "anova/SmLs07.dat": "fd95c510aa8b3ce7f67ddd32846ccead7d9abae441790336c6fb0fcb0ae3558f", "anova/SmLs08.dat": "87dd38dfffeb65d39dbe3e8ba73bd16644fc396c1aad03fc0295225f3ba6aef9",
     "anova/SmLs09.dat": "f4688c5a0d5690fc86fa27e0c5a265eef0b24641e74af27aa72d9615084dd13f",
     "univ/data/PiDigits.dat": "e9421a2f4c0a31c505099332b4d22e507e808953c3c57bddae9226f25587d7d2", "univ/data/Lottery.dat": "956cb33392ee28683aa7978326fc356d1461e4a3b0e5a69d317fd481d02d6255",
     "univ/data/Lew.dat": "081b231f686d01fa00247b8072909206947c8321bd62e060d9aaae5f4866c44e", "univ/data/Mavro.dat": "6b967538d6a607fdf30df054c6fbf4ca6bfb4fa6dc2ecbe613d4f93237a0b1dd",
     "univ/data/Michelso.dat": "68cad435641539ca020adafb4c9a6b7fcc4fefe1d6ab8f2af8fb858d4f1b12ab", "univ/data/NumAcc1.dat": "ce7c7a0fc6d7cedd0d5e1f9911afb9337544be6836730beb9968ca0a4571d375",
     "univ/data/NumAcc2.dat": "5be29522dfbe299541f0ec98ec1c22a51a5587bf06561ba21a92c209fb7ef0f9", "univ/data/NumAcc3.dat": "66df1b96596735936f37fd889e7c1c6ce998eb2b523bfc46c98ec1737e992aec",
     "univ/data/NumAcc4.dat": "ca310dc767f5130f980f8280bbe69e26ba414a4d85a89fc11b6c767b828e5fe4",
     "lls/data/LINKS/DATA/Norris.dat": "5ab6906c68a9c4b2eb1661c0cd7d2a09f5a469a6d4e05b6b691f190f5f7b944f", "lls/data/LINKS/DATA/Pontius.dat": "de60baa5dc66fd804f9316f895bc5aa2b8f791c09d1ecc1ec39f8b199b8c15c7",
     "lls/data/LINKS/DATA/NoInt1.dat": "d8234c428dedaa9de23b67df7d04aeee83befae73ceb6b38321b224955a9b667", "lls/data/LINKS/DATA/NoInt2.dat": "a71c2810b1edcef8fec6b864c20c5f9d9908e530282a174772ce610999ca7c69",
     "lls/data/LINKS/DATA/Filip.dat": "403b34689e401d915cb28bd69311d3ca5c3007d88d3b670b00e3203042315072", "lls/data/LINKS/DATA/Longley.dat": "fc4b0c824f8f0b834eb8e7d1c4c7e0b3cebdd7987bcb085e8f5e1007582480ea",
     "lls/data/LINKS/DATA/Wampler1.dat": "8bcd6f00dbe8c307ebc5c971e12b950eb3cdb75afbc2b38573082b5fcb0d7fbc", "lls/data/LINKS/DATA/Wampler2.dat": "01ba5f08b5b9f84431f3754216e006939a80264a1caa69fe08b3cbc543f9ee3e",
     "lls/data/LINKS/DATA/Wampler3.dat": "c5b025f6ebf0365de92d80e478ad826b01a6dfdafb71964ea8bae7eec993ce53", "lls/data/LINKS/DATA/Wampler4.dat": "dcff32075a52ecf31af70dad340776237544b1a29b5034a40f8b3e6b607cf9c1",
     "lls/data/LINKS/DATA/Wampler5.dat": "c4e260a6638db61287bfea75a2dd3b324c86c5d40931ddc6d8fab0c0305ffa39"}
out = pathlib.Path(__file__).resolve().parent / "data"; out.mkdir(exist_ok=True); bad = []
for p, h in F.items():
    b = urllib.request.urlopen(B + p, timeout=60).read(); (out / p.split("/")[-1]).write_bytes(b)
    if hashlib.sha256(b).hexdigest() != h: bad.append(p)
print(f"{len(F) - len(bad)}/{len(F)} fichiers conformes" + (f" ; empreinte différente : {bad}" if bad else ""))
raise SystemExit(1 if bad else 0)
