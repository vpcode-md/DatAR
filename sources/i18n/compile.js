// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR
/* Extraction des textes français (T(fr, en), index des méthodes, fiches des tests, avertissement) et
   production de js/01_i18n.js à partir de i18n/es.json, it.json, de.json (objets « texte français » → traduction).
   Usage : node i18n/compile.js [--missing es] */
// Extraction des textes français à traduire : T(fr, en) littéraux et gabarits ; MIDX/MCAT ; TKB ; avertissement.
const fs=require('fs'),path=require('path');process.chdir(path.join(__dirname,'..'));
const files=fs.readdirSync('js').filter(f=>f.endsWith('.js')&&!f.startsWith('01_i18n')).sort();
function readStr(s,i){const q=s[i];let j=i+1;while(j<s.length){const c=s[j];if(c==='\\'){j+=2;continue}
 if(q==='`'&&c==='$'&&s[j+1]==='{'){let d=1;j+=2;while(j<s.length&&d>0){const cc=s[j];if(cc==='`'||cc==='"'||cc==="'"){j=readStr(s,j);continue}if(cc==='{')d++;else if(cc==='}')d--;j++}continue}
 if(c===q)return j+1;j++}return j}
// découpe un gabarit en morceaux littéraux « cuits »
function cook(lit){ if(lit[0]==='"') return {chunks:[JSON.parse(lit.replace(/\\'/g,"'"))]};
 const s=lit; let i=1, cur='', chunks=[];
 while(i<s.length-1){const c=s[i]; if(c==='\\'){cur+=s.slice(i,i+2);i+=2;continue}
  if(c==='$'&&s[i+1]==='{'){let d=1,j=i+2;while(j<s.length&&d>0){const cc=s[j];if(cc==='`'||cc==='"'||cc==="'"){j=readStr(s,j);continue}if(cc==='{')d++;else if(cc==='}')d--;j++}
   chunks.push(cur);cur='';i=j;continue}
  cur+=c;i++}
 chunks.push(cur); return {chunks:chunks.map(x=>eval('`'+x+'`'))}; }
const map=new Map(); const add=(fr,src,kind)=>{ if(!map.has(fr)) map.set(fr,{fr,src:new Set(),kind}); map.get(fr).src.add(src); };
let bad=0; const EN=new Set(), INNER=new Map();
// « littéraux internes » : chaînes françaises écrites dans les ${…} des gabarits (ex. ${c ? "par strate" : ""}),
// capturées telles quelles à l'exécution : elles sont traduites après la capture (exact ou gabarit interne).
function exprsOf(lit){const out=[];let i=1;while(i<lit.length-1){const c=lit[i];if(c==='\\'){i+=2;continue}
 if(c==='$'&&lit[i+1]==='{'){let d=1,j=i+2;while(j<lit.length&&d>0){const cc=lit[j];if(cc==='`'||cc==='"'||cc==="'"){j=readStr(lit,j);continue}if(cc==='{')d++;else if(cc==='}')d--;j++}out.push(lit.slice(i+2,j-1));i=j;continue}i++}return out}
function scanInner(e,f){let i=0;while(i<e.length){const c=e[i];
 if(c==='"'||c==="'"||c==='`'){const j=readStr(e,i);const lit=e.slice(i,j);
  if(/(?<![\w$.])T\(\s*$/.test(e.slice(0,i))){i=j;continue}
  if(c==='`') for(const x of exprsOf(lit)) scanInner(x,f);
  try{ const ch=(c==="'"?{chunks:[eval(lit)]}:cook(lit)).chunks; const key=ch.map((x,q)=>q?'{'+(q-1)+'}'+x:x).join(''); if(!INNER.has(key)) INNER.set(key,{f,tpl:ch.length>1}); }catch(err){}
  i=j;continue}
 i++}}
const frenchy=v=>{ if(/\{\d+\}/.test(v)&&/[A-Za-zÀ-ÿ]{3}/.test(v.replace(/\{\d+\}/g,''))&&!/[<>=]/.test(v)) return true; if(/^[a-zà-ÿ]{4,}$/.test(v)) return !/^(true|false|null|none|auto|left|right|center|small|muted|warn|block|inline|hidden|selected|checked|disabled|number|string|button|submit|text|date|object|function|undefined|exchangeable|independence|binomial|gaussian|poisson|match|weight|lasso|enet|ridge|cox|logit|probit|stepwise)$/.test(v); const t=v.replace(/\{\d+\}/g,' ').replace(/<[^>]*>/g,' '); if(!/[A-Za-zÀ-ÿ]{2}/.test(t)) return false;
 if(/^\s*[a-z0-9_.#:-]+\s*$/i.test(t)&&!/[À-ÿ]/.test(t)&&!/^[A-ZÉ][a-zé]+$/.test(t.trim())) return /^(les?|la|des?|du|et|ou|sur|par|avec|sans|dont|soit|vs)$/i.test(t.trim());
 if(/^[\s\w.,;:()\/<>="'-]*$/.test(t)&&/=|<\/?[a-z]/.test(v)) return false; return true; };
for(const f of files){const s=fs.readFileSync('js/'+f,'utf8');const re=/(?<![\w$.])T\(\s*/g;let m;
 while((m=re.exec(s))){let i=re.lastIndex;const c=s[i];if(c!=='"'&&c!=='`')continue;
  const e1=readStr(s,i);const a=s.slice(i,e1);let k=e1;while(/\s/.test(s[k]))k++;if(s[k]!==',')continue;
  try{ const {chunks}=cook(a); const key=chunks.map((x,j)=>j?'{'+(j-1)+'}'+x:x).join(''); add(key,f,chunks.length>1?'tpl':'lit'); }catch(e){bad++; console.error('cook',f,a.slice(0,80),e.message)}
  k++; while(/\s/.test(s[k]))k++; if(s[k]==='"'||s[k]==='`'){ const e2=readStr(s,k); try{ const c2=cook(s.slice(k,e2)).chunks; EN.add(c2.map((x,j)=>j?'{'+(j-1)+'}'+x:x).join('')); }catch(e){} }
  if(a[0]==='`') for(const x of exprsOf(a)) scanInner(x,f); }}
// MIDX / MCAT / TKB / avertissement
const ctx={}; const vm=require('vm');
const src=fs.readFileSync('js/23_methods_idx.js','utf8')+'\n;this.MIDX=MIDX;this.MCAT=MCAT;';
vm.runInNewContext(src,ctx);
for(const v of Object.values(ctx.MCAT)) add(v[0],'MCAT','lit');
for(const e of ctx.MIDX){ for(const k of ['n','d','u','i','v','s']) if(Array.isArray(e[k])&&typeof e[k][0]==='string'&&e[k][0]) add(e[k][0],'MIDX','lit'); }
{ const cs=fs.readFileSync('js/84_checklist.js','utf8'); const a0=cs.indexOf('const CL_ITEMS'), b0=cs.indexOf('\nconst CL_ST',a0); const c2={};
  vm.runInNewContext(cs.slice(a0,b0).replace('const CL_ITEMS','this.CL_ITEMS'),c2); for(const g in c2.CL_ITEMS) for(const r of c2.CL_ITEMS[g]){ add(r[1],'CL_ITEMS','lit'); add(r[2],'CL_ITEMS','lit'); } }
{ const fsrc=fs.readFileSync('js/34_calc.js','utf8'); const re2=/,\s*"([a-z_0-9]+\([^"]*)"\s*\]/g; /* \s* : tolère le code reformaté (une valeur par ligne) */ let mm; while((mm=re2.exec(fsrc))) add(mm[1],'CALC.FN','lit'); }
const kb=fs.readFileSync('js/24_guide_kb.js','utf8'); const kbs=kb.slice(0,kb.indexOf('\n};',kb.indexOf('const TKB'))+3)+'\n;this.TKB=TKB;';
vm.runInNewContext(kbs,ctx);
for(const e of Object.values(ctx.TKB)) for(const k of ['l','f','d','i','q','n','s','r']) if(typeof e[k]==='string'&&e[k]) add(e[k],'TKB','lit');
const ALSO=new Map(); // littéraux internes qui sont aussi des textes T(…) : gardés dans les deux rôles
for(const [k,o] of INNER){ if(EN.has(k)&&!map.has(k)) continue; if(!frenchy(k)) continue; if(o.tpl&&(k.replace(/\{\d+\}/g,'').match(/[A-Za-zÀ-ÿ]/g)||[]).length<5) continue;
 if(map.has(k)) { ALSO.set(k,o.tpl); continue; } map.set(k,{fr:k,src:new Set([o.f]),kind:o.tpl?'itpl':'inner'}); }
const arr=[...map.values()];
const LG=['es','it','de']; const TR={}; LG.forEach(l=>{const f=path.join(__dirname,l+'.json'); TR[l]=fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):{};});
const SRC=arr.map(o=>o.fr), tpl=arr.map((o,i)=>o.kind==='tpl'?i:-1).filter(i=>i>=0);
const pick=f=>arr.map((o,i)=>f(o)?i:-1).filter(i=>i>=0);
const inner=pick(o=>o.kind==='inner'||(ALSO.has(o.fr)&&!ALSO.get(o.fr))), itpl=pick(o=>o.kind==='itpl'||(ALSO.has(o.fr)&&ALSO.get(o.fr))), main=pick(o=>ALSO.has(o.fr));
const out={src:SRC,tpl,inner,itpl,main}; const miss={};
LG.forEach(l=>{ out[l]=SRC.map(s=>{const t=TR[l][s]; return typeof t==='string'?t:null;}); miss[l]=out[l].filter(x=>x===null).length; });
if(process.argv.includes('--missing')){ const l=process.argv[process.argv.indexOf('--missing')+1]; fs.writeFileSync('/tmp/i18n_missing_'+l+'.json',JSON.stringify(arr.map((o,i)=>({i,fr:o.fr,src:[...o.src]})).filter((o)=>out[l][o.i]===null))); }
const js='// SPDX-License-Identifier: EUPL-1.2 — Copyright (c) 2026 Vincent Pey et les contributeurs de DatAR\n/* Fichier produit par i18n/compile.js : ne pas modifier à la main. Traductions espagnole, italienne et allemande des textes de l\'interface.\n   src : textes français (clés ; {0}, {1}… = parties variables des gabarits) ; tpl : indices des gabarits ; es, it, de : traductions (null = texte anglais). */\nconst I18N = '+JSON.stringify(out)+';\n';
fs.writeFileSync('js/01_i18n.js',js);
console.log('textes',SRC.length,'gabarits',tpl.length,'manquants',JSON.stringify(miss),'taille',js.length);
