# Bibliothèques intégrées — Third-party components

`DatAR.html` intègre, sans modification de leur code, les bibliothèques suivantes (versions figées dans `sources/package.json`). Chacune reste sous sa propre licence ; leurs mentions de droits d'auteur sont conservées dans les fichiers intégrés. Toutes sont compatibles avec la distribution de DatAR sous EUPL 1.2 (licences permissives ; JSZip est utilisé sous MIT).

| Bibliothèque | Version | Licence | Usage dans DatAR | Source |
|---|---|---|---|---|
| SheetJS Community Edition (`xlsx`) | 0.18.5 | Apache-2.0 | lecture et écriture XLSX, CSV | https://sheetjs.com |
| Plotly.js (`plotly.js-dist-min`) | 2.35.2 | MIT | figures | https://github.com/plotly/plotly.js |
| docx | 8.5.0 | MIT | export Word | https://github.com/dolanmiu/docx |
| jStat | 1.9.6 | MIT | lois de probabilité | https://github.com/jstat/jstat |
| JSZip | 3.10.2 | MIT ou GPL-3.0-or-later (choix : MIT) | archives ZIP | https://github.com/Stuk/jszip |
| umap-js | 1.4.0 | MIT (dépendances ml-matrix, ml-levenberg-marquardt : MIT) | projection UMAP | https://github.com/PAIR-code/umap-js |
| Tesseract.js | 5.1.1 | Apache-2.0 | OCR (bibliothèque et worker) | https://github.com/naptha/tesseract.js |
| tesseract.js-core | 5.1.1 | Apache-2.0 | moteur Tesseract compilé en WebAssembly | https://github.com/naptha/tesseract.js-core |
| `@tesseract.js-data/fra` | 1.0.0 (modèle 4.0.0_best_int) | paquet MIT ; modèle issu de `tesseract-ocr/tessdata_best`, Apache-2.0 | modèle de langue français | https://github.com/naptha/tessdata |
| `@tesseract.js-data/eng` | 1.0.0 (modèle 4.0.0_best_int) | paquet MIT ; modèle issu de `tesseract-ocr/tessdata_best`, Apache-2.0 | modèle de langue anglais (lecture médicale) | https://github.com/naptha/tessdata |
| OCR-Medical (modules `imgproc`, `layout`, `domain`, `pipeline`) | 01/12/2026 | œuvre du Dr Vincent Pey, intégrée à DatAR sous EUPL-1.2 | lecture médicale : traitement d'image, mise en page, domaine, orchestration | `sources/ocr_medical/` |
| PDF.js (`pdfjs-dist`) | 3.11.174 | Apache-2.0 | conversion des PDF en images (OCR) | https://github.com/mozilla/pdf.js |
| UTIF.js (`utif2`) | 4.1.0 | MIT | conversion des TIFF en images (OCR) | https://github.com/photopea/UTIF.js |
| pako (`pako_inflate`) | 1.0.11 | MIT ou Zlib (choix : MIT) | décompression des TIFF | https://github.com/nodeca/pako |

Les fichiers minifiés de Plotly.js et de docx regroupent eux-mêmes des dépendances sous licences permissives (MIT, ISC, BSD) ; leurs mentions figurent en tête des fichiers concernés.

**Outils de test et de construction** (non distribués dans `DatAR.html`) : Playwright (Apache-2.0), axe-core (MPL-2.0), R et ses paquets, scipy, statsmodels, pandas, scikit-learn, lifelines, xgboost, umap-learn (licences propres à chacun).

**Obligations pratiques.** Les licences Apache-2.0 demandent de conserver les mentions de droits et la licence, et de signaler les modifications : DatAR n'en modifie pas le code ; le texte de la licence Apache-2.0 est disponible sur https://www.apache.org/licenses/LICENSE-2.0. Les licences MIT demandent de conserver la mention de droits et la licence, présentes dans les fichiers intégrés.

---

*English: the table above lists the bundled libraries, their versions and licences. All are permissive and compatible with distributing DatAR under EUPL-1.2 (JSZip used under MIT). Copyright notices are kept in the bundled files.*
