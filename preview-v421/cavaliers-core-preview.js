(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CavalierCore=api})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
const aliases=[['prenom','prenoms','prenom(s)','first name','first names','firstname','given name','given names','forename'],['nom','nom de famille','surname','last name','lastname','family name'],['titre','title','salutation'],['organisation','organization','institution','company','affiliation'],['fonction','function','position','role','job title']];
function header(cells){const map=aliases.map(a=>cells.findIndex(c=>a.includes(norm(c))));return map[0]>=0&&map[1]>=0?map:null}
function strip(s){let depth=0,out='';for(const c of String(s??'')){if(c==='('||c==='（'){depth++;if(depth===1)out+=' ';continue}if(c===')'||c==='）'){if(depth)depth--;else out+=c;continue}if(!depth)out+=c}return out.normalize('NFC').trim().replace(/\s+/gu,' ')}
function cleanName(s){return strip(s).replace(/[\/\\]+/gu,' ').replace(/(^|\s)[\p{Pd}]+/gu,'$1').replace(/[\p{Pd}]+(?=\s|$)/gu,'').replace(/\s+/gu,' ').trim()}
const name=/^\p{L}[\p{L}\p{M}’'.\p{Pd}]*(?:\s+\p{L}[\p{L}\p{M}’'.\p{Pd}]*)*$/u;
function initials(s){return cleanName(s).split(/\s+/u).filter(Boolean).map(w=>w.split(/\p{Pd}+/u).map(x=>{const c=x.match(/\p{L}/u)?.[0];return c?c.toLocaleUpperCase('fr')+'.':''}).filter(Boolean).join(' ')).filter(Boolean).join(' ')}
function display(r){if(!r[0]&&r[1])return strip(r[1]).toLocaleUpperCase('fr');return [initials(r[0]),cleanName(r[1]).toLocaleUpperCase('fr')].filter(Boolean).join(' ')}
// Puces et numéros de liste collés depuis Word/Outlook (« • », « - », « 1. », « a) ») : ignorés en début de ligne.
const unbullet=s=>String(s??'').replace(/^\s*(?:[•·◦▪▫‣⁃●○■□►▶➢➤✓✔*]+|\d{1,3}[.)](?!\d)|[a-z][)]|[\p{Pd}]+(?=\s))\s*/u,'');
// Fonction placée après le nom (« Sophie Martin | Présidente », « Sophie Martin, Présidente »).
const functionWord=/^(?:(?:vice|deputy|co)[- ]?)?(?:president|presidente|chair|chairman|chairwoman|chairperson|directeur|directrice|director|chef|cheffe|head|secretaire|secretary|ambassad|ministre|minister|commissaire|commissioner|depute|mep|membre|member|rapporteur|coordinat|conseill|advis|expert|porte[- ]parole|spokes|questeur|quaestor|administrat|assistant|attache|consul|maire|mayor|senat|professeur|professor|docteur|doctor|ceo|founder|fondat|manager|responsable|charge|officer|delegue|delegate|observat|invite|guest|interprete|juriste|team leader|general|generale|adjoint|adjointe|senior|junior|policy|legal|head of|desk|hou|hod|hos|dg|ddg)\b/;
function nameWithFunction(name,fn){
 const n=strip(name),f=strip(fn);
 if(!n||!f||n.split(/\s+/).length<2||n.split(/\s+/).length>5||/\d/.test(n)||!functionWord.test(norm(f)))return null;
 const [first,last]=splitFull(n);return first&&last?[cleanName(first),cleanName(last),f]:null;
}
function parse(line){line=unbullet(line);const cells=line.split(line.includes('\t')?'\t':'|');
 if(cells.length>1){const named=nameWithFunction(cells[0],cells[1]);if(named)return [...named,...cells.slice(2,4).map(strip)].concat(['','','']).slice(0,5)}
 else{const m=line.match(/^(.+?)\s*(?:,|\s[\p{Pd}]\s|\s*[–—]\s*)\s*(.+)$/u),named=m&&nameWithFunction(m[1],m[2]);if(named)return [...named,'',''].slice(0,5)}
 if(cells.length>1)return [cleanName(cells[0]),cleanName(cells[1]),...cells.slice(2,5).map(strip)].concat(['','','']).slice(0,5);const words=cleanName(line).split(' ');return [words.shift()||'',words.join(' '),'','','']}
function analyze(text){const accepted=[],rejected=[],seen=new Set();for(const raw of String(text).split(/\r?\n/u).map(unbullet)){if(!raw.trim())continue;const cells=raw.split(raw.includes('\t')?'\t':'|');const n=norm(strip(raw)),r=parse(raw);let reason='',recover=false;const par=/^\s*[(（].*[)）]\s*$/u.test(raw);const candidate=r;
if(header(cells)||/^(prenom|first name)\s+(nom|surname|last name)/u.test(n)){reason='En-tête'}
else if(/^(?:pause|dejeuner|lunch|agenda|participants?|delegation|total|a confirmer|tbc|absent|excuse|coffee break|meeting|reunion|fin de reunion)(?:\s|$)/u.test(n)||/\d{1,2}[:h]\d{2}/u.test(strip(raw))||!/[\p{L}]/u.test(raw)){reason='Commentaire / horaire'}
else if(par||!strip(raw)){reason='Commentaire entre parenthèses';recover=false}
else if(institutionLine(raw)&&!(r[0]&&r[2])){accepted.push(institutionalRow(strip(raw)));continue}
else if(/\b(?:a confirmer|tbc|tentative|absent|excuse)\b/u.test(n)){reason='À vérifier';recover=true}
else if(cells.length>5||!name.test(r[0])||!name.test(r[1])){reason='À vérifier';recover=true}
else {const key=[...r.slice(0,2)].map(v=>v.normalize('NFC').toLocaleLowerCase('fr')).join('\0');if(seen.has(key)){reason='Doublon';recover=true}else seen.add(key)}
if(reason)rejected.push({raw,reason,recover,row:candidate});else accepted.push(r)}return {accepted,rejected}}
function excelRows(matrix){let map=null;return matrix.map(row=>{const cells=row.map(c=>String(c??'').replace(/[\r\n\t]/gu,' '));const found=header(cells);if(found){map=found;return 'Prénom\tNom de famille\tTitre\tOrganisation\tFonction'}if(!map)return cells.join('\t').replace(/\t+$/u,'');const mapped=map.map(i=>i<0?'':cells[i]||'');if(!mapped.some(Boolean))return cells.filter(Boolean).join(' ');return mapped.join('\t')}).join('\n')}

const fullAliases=['nom complet','nom et prenom','nom et prenoms','prenom et nom','prenoms et nom','full name','fullname','name and surname','first and last name','last and first name','participant name','participant'];
const statusAliases=['statut','presence','participation','attendance','status','participation status'];
const headerKey=s=>norm(s).replace(/[ :_-]+/g,' ').trim();
function detectHeader(row){
 const cells=row.map(headerKey),map=aliases.map(a=>cells.findIndex(x=>a.includes(x))),full=cells.findIndex(x=>fullAliases.includes(x)),status=cells.findIndex(x=>statusAliases.includes(x));
 if(map[0]>=0&&map[1]>=0)return {map,full:-1,status};
 if(full>=0)return {map,full,status};
 return null;
}
const identityKey=s=>norm(s).replace(/[’']/g,"'").replace(/[‐‑–—]/g,'-');
function memberIndex(members){
 const index=new Map();
 for(const m of members||[]){
  if(!m||!m.name)continue;
  const parts=String(m.name).trim().split(/\s+/),cut=parts.findIndex((w,i)=>i>0&&w===w.toLocaleUpperCase('fr')&&/\p{Lu}/u.test(w));
  const first=m.firstName||m.givenName||(cut>0?parts.slice(0,cut).join(' '):''),last=m.lastName||m.familyName||(cut>0?parts.slice(cut).join(' '):'');
  if(!first||!last)continue;
  const item={first,last,name:m.name,id:m.id};
  for(const key of new Set([identityKey(first+' '+last),identityKey(last+' '+first),identityKey(initials(first)+' '+last),identityKey(initials(first).replace(/\./g,'')+' '+last)])){
   if(!index.has(key))index.set(key,[]);index.get(key).push(item);
  }
 }
 return index;
}
function splitFull(value){
 const s=cleanName(value);const comma=s.indexOf(',');
 if(comma>=0)return [s.slice(comma+1).trim(),s.slice(0,comma).trim()];
 const parts=s.split(/\s+/),upper=w=>/\p{Lu}/u.test(w)&&w===w.toLocaleUpperCase('fr')&&w.length>1;
 let i=parts.findIndex((w,i)=>i>0&&upper(w));
 if(i>0&&parts.slice(i).every(upper)&&!upper(parts[0]))return [parts.slice(0,i).join(' '),parts.slice(i).join(' ')];
 i=parts.findIndex(w=>!upper(w));
 if(i>0)return [parts.slice(i).join(' '),parts.slice(0,i).join(' ')];
 return [parts.shift()||'',parts.join(' ')];
}

function orderSchema(cells){
 const h=cells.map(norm),qty=h.findIndex(x=>/^(?:qt|qte|qty|quantite|quantity|quantities|nb|nbre|nombre|copies|exemplaires|nombre d['’ ]?exemplaires|nombre de cavaliers|nb cavaliers|number of nameplates|no\. of nameplates|nameplates? quantity|quantity of nameplates)\s*:?$/.test(x));
 if(qty<0)return null;
 let label=h.findIndex(x=>/^(?:names?\s*(?:or|\/|and|&|ou)\s*(?:institutions?|organi[sz]ations?|services?|functions?)|nom\s*(?:ou|\/|et)\s*(?:institution|organisation|service)|personne ou institution|person or institution|participant \/ service|participants?|names?|noms?|nameplates?|text on (?:the )?nameplates?|wording|libelle|intitule|cavaliers?)\b/.test(x));
 const first=h.findIndex(x=>/^prenom\s*\/\s*first name\s*\/\s*institution/.test(x)),last=h.findIndex(x=>/^nom\s*\/\s*last name/.test(x)),title=h.findIndex(x=>/^titre\s*\/\s*title/.test(x));
 // Liste « Prénom | Nom » avec une quantité : laisser l'import nominatif classique séparer prénom et nom.
 if(first<0&&h.some(x=>/^(?:prenoms?|first ?names?|given names?|forenames?)$/.test(x)))return null;
 // Colonne des noms sans titre utile (« Room SPINELLI… DATE… ») : celle qui suit la quantité,
 // si la ligne d'en-tête annonce aussi une colonne « Fonction / Function » (ou n'a que 2–3 colonnes).
 if(label<0&&first<0){const fn=h.findIndex(x=>/^(?:fonctions?|functions?|role)\b/.test(x)),filled=h.filter(Boolean).length,next=qty+1;
  if(next<h.length&&next!==fn&&(fn>=0||filled<=3)&&!/^(?:fonctions?|functions?|role|remarks?|comments?|remarques?)\b/.test(h[next]))label=next}
 return label>=0||first>=0?{qty,label,first,last,title}:null;
}
const genericAliases={'reserved':'RÉSERVÉ','legal service':'SERVICE JURIDIQUE','european commission':'COMMISSION EUROPÉENNE','commission europeenne':'COMMISSION EUROPÉENNE','council of the european union':'CONSEIL DE L’UNION EUROPÉENNE','dg com':'DIRECTION GÉNÉRALE COMMUNICATION','dg comm':'DIRECTION GÉNÉRALE COMMUNICATION','eeas':'SEAE','european court of auditors':'COUR DES COMPTES EUROPÉENNE','european economic and social committee':'COMITÉ ÉCONOMIQUE ET SOCIAL EUROPÉEN'};

// Intitulés des listes du secrétariat → libellés de la bibliothèque de cavaliers.
const libraryAliases=Object.fromEntries([
 ['PRESSE',['journalists','journalist','journalistes','journaliste','press','presse','media','medias']],
 ['ASSISTANT PARLEMENTAIRE',['apa','apas','assistants of meps','assistants of mep','assistant of meps','assistant of mep','meps assistants','mep assistants','meps\' assistants','accredited parliamentary assistants','accredited assistants','assistants des deputes','assistants parlementaires','assistants parlementaires accredites']],
 ['COMITÉ DES RÉGIONS',['cor','committee of regions','committee of the regions','european committee of the regions','comite des regions','comite europeen des regions']],
 ['COMITÉ ÉCONOMIQUE ET SOCIAL EUROPÉEN',['ecosoc','eesc','cese','economic and social committee']],
 ['COMMISSION EUROPÉENNE',['commission','ec']],
 ['CONSEIL DE L’UNION EUROPÉENNE',['council','conseil']],
 ['PRÉSIDENCE EN EXERCICE DU CONSEIL',['presidency']],
 ['UNITED NATIONS',['un','un women','unwomen','un-women','united nations','onu','onu femmes','nations unies']],
 ['CEPD / EDPS CONTRÔLEUR EUROPÉEN DE LA PROTECTION DES DONNÉES',['edps','cepd','european data protection supervisor']],
 ['CABINET DE LA PRÉSIDENTE',['cabinet of the president','cabinet president','president\'s cabinet','cabinet de la presidente']],
 ['CABINET DU SECRÉTAIRE GÉNÉRAL',['cabinet secgen','cabinet sg','cabinet of the secretary general','cabinet of the secretary-general','cabinet du secretaire general']],
 ['DÉPARTEMENT THÉMATIQUE',['poldep','policy department','policy departments','departement thematique']],
 ['DIRECTION CCLA COORDINATION LÉGISLATIVE ACTIVITÉS LÉGISLATIVES',['coordleg','ccla']],
 ['DIRECTION GÉNÉRALE DE LA PRÉSIDENCE',['pres']],
 ['DIRECTION GÉNÉRALE ÉCONOMIE, TRANSFORMATION ET INDUSTRIE',['ecti','dg ecti']],
 ['DIRECTION GÉNÉRALE COHÉSION, AGRICULTURE ET POLITIQUES SOCIALES',['casp','dg casp']],
 ['DIRECTION GÉNÉRALE DROITS DES CITOYENS, JUSTICE ET AFFAIRES INSTITUTIONNELLES',['iust','dg iust']],
 ['DIRECTION GÉNÉRALE AFFAIRES BUDGÉTAIRES',['budg','dg budg']],
 ['DIRECTION GÉNÉRALE POLITIQUES EXTERNES',['expo','dg expo']],
 ['DIRECTION GÉNÉRALE RECHERCHE PARLEMENTAIRE',['eprs','dg eprs']],
 ['DIRECTION GÉNÉRALE PARTENARIATS POUR LA DÉMOCRATIE PARLEMENTAIRE',['part','dg part']],
 ['DIRECTION GÉNÉRALE PERSONNEL',['pers','dg pers']],
 ['DIRECTION GÉNÉRALE INFRASTRUCTURES ET LOGISTIQUE',['inlo','dg inlo']],
 ['DIRECTION GÉNÉRALE TRADUCTION ET DU LANGAGE CLAIR',['trad','dg trad']],
 ['DIRECTION GÉNÉRALE LOGISTIQUE ET INTERPRÉTATION POUR LES CONFÉRENCES',['linc','dg linc']],
 ['DIRECTION GÉNÉRALE FINANCES',['fins','dg fins']],
 ['DIRECTION GÉNÉRALE TECHNOLOGIES DE L\'INFORMATION ET DE LA CYBERSÉCURITÉ',['itec','dg itec']],
 ['DIRECTION GÉNÉRALE SÉCURITÉ ET PROTECTION',['safe','dg safe']]
].flatMap(([label,keys])=>keys.map(k=>[k,label])));
function institutionalRow(value){
 const text=strip(value),k=norm(text);
 if(/^(?:presidence\s+d['’]\s*ue|presidence\s+de\s+l['’]\s*ue|presidence\s+du\s+conseil|presidence\s+en\s+exercice\s+du\s+conseil|eu presidency|council presidency|[a-z]{2} presidency)$/i.test(k))return ['', 'PRÉSIDENCE EN EXERCICE DU CONSEIL','','',''];
 const sec=k.match(/^(?:([a-z]{3,5})\s+secretariat|secretariat\s+([a-z]{3,5}))$/);
 if(sec)return ['', (sec[1]||sec[2]).toUpperCase(),'SECRETARIAT','',''];
 const extra={'general secretariat council':'CONSEIL DE L’UNION EUROPÉENNE','general secretariat of the council':'CONSEIL DE L’UNION EUROPÉENNE','general secretariat of the council of the european union':'CONSEIL DE L’UNION EUROPÉENNE','council general secretariat':'CONSEIL DE L’UNION EUROPÉENNE','gsc':'CONSEIL DE L’UNION EUROPÉENNE','secrétariat général du conseil':'CONSEIL DE L’UNION EUROPÉENNE','secretariat general du conseil':'CONSEIL DE L’UNION EUROPÉENNE','greens':'VERTS','greens/efa':'VERTS/ALE','verts':'VERTS','the left':'THE LEFT','assistant parlementaire':'ASSISTANT PARLEMENTAIRE','parliamentary assistant':'ASSISTANT PARLEMENTAIRE','pres - dla/directorate for legislative acts':'DIRECTION DES ACTES LÉGISLATIFS','dg pres':'DIRECTION GÉNÉRALE DE LA PRÉSIDENCE','dg presidency':'DIRECTION GÉNÉRALE DE LA PRÉSIDENCE',...libraryAliases};
 return ['',extra[k]||genericAliases[k]||text.toLocaleUpperCase('fr'),'','',''];
}

const sectionTitle=/^(?:(?:agenda\s+)?(?:points?|items?)\s*\d+[a-z]?(?:\s*(?:[-,&+\/]|and|et|to|a)\s*\d+[a-z]?)*|all (?:agenda )?(?:points|items)|political groups|groupes politiques|tous les points|pour tous les points|tout l['’]ordre du jour)\s*:?$/;
const honorificPrefix=/^(?:executive\s+vice[-\s]president|vice[-\s]president(?:e)?|high\s+representative|commissioner|commissaire|president(?:e)?|présidente?|ambassador|ambassadeur|ambassadrice|minister|ministre|mrs?\.?|ms\.?|mme|madame|monsieur|dr\.?|prof\.?|professor|professeur|h\.\s?e\.|his\s+excellency|her\s+excellency|son\s+excellence|sir|dame|hon\.?)\s+(?!(?:of|de|du|des|for|pour|and|et)\b)/iu;
const collectiveWord=/^(?:creators?|winners?|guests?|trainees?|visitors?|students?|staff|members?|delegations?|delegates?|experts?|participants?|speakers?|observers?|interpreters?|secretariat|committee|commission|council|parliament|union|office|agency|group|groups|unit|service|services|network|foundation|association|institute|university|college|school|lobby|presidency|cabinet|team|press|media|journalists?|assistants?|reserve|reserved|youth|women|men|ngos?|csos?|partners?|embassy|ambassadors?|ministry|government|region|regions|city|europe|european|international|national|world|global|forum|centre|center|platform|board|bank|court|authority|programme|program|project|nations|ombudsman|bureau|department|directorate|direction|institution|institutions|body|organisation|organization|federation|confederation|alliance|movement|party|parties|fund|trust|chamber|assembly|senate|congress|mission|representation|police|army|ministry|minister|agencies|offices|committees|councils|people|public|citizens|family|families|children|society|community|coalition|initiative|observatory|watch|support|guard|security|protection|rights|affairs|relations)$/;
const mapKey=v=>norm(v).replace(/[^\p{L}\p{N}&]/gu,'');
function inspectOrder(matrix){
 const accepted=[],review=[],ignored=[],seenPeople=new Map();let schema=null,headers=0;
 const person=(rec,row,q)=>{const k=mapKey(display(row));if(seenPeople.has(k)){review.push({...rec,row,quantity:q,reason:'Doublon : déjà en ligne '+seenPeople.get(k)+' — à vérifier'});return}seenPeople.set(k,rec.line);accepted.push({...rec,row,quantity:q})};
 for(let i=0;i<matrix.length;i++){
  const cells=matrix[i].map(v=>String(v??'').replace(/[\r\n\t]+/g,' ').trim());
  if(!cells.some(Boolean))continue;
  const found=orderSchema(cells);if(found){schema=found;headers++;continue}
  if(!schema)continue;
  // Quantité vide = 1 exemplaire (listes du secrétariat : seules les lignes génériques ont une quantité).
  const qtyCell=cells[schema.qty],q=qtyCell===''?1:Number(qtyCell),labelRaw=strip(cells[schema.label>=0?schema.label:schema.first]),honorific=labelRaw.match(honorificPrefix),label=honorific&&labelRaw.slice(honorific[0].length).trim()?labelRaw.slice(honorific[0].length).trim():labelRaw,last=schema.last>=0?strip(cells[schema.last]):'',title=schema.title>=0?strip(cells[schema.title]):'';
  const rec={line:i+1,raw:cells.filter(Boolean).join(' · '),quantity:q};
  if(!label){ignored.push({...rec,reason:'Ligne sans intitulé'});continue}
  if(qtyCell===''&&sectionTitle.test(norm(label))){ignored.push({...rec,reason:'Titre de section'});continue}
  if(qtyCell===''&&/^(?:please|merci|pls|nb|n\.b\.|note|remarque|attention)\b/.test(norm(label))){ignored.push({...rec,reason:'Consigne'});continue}
  const add=(text,count=q,detail='',reason='',from='')=>{const row=institutionalRow(text);if(detail)row[2]=detail;const item={...rec,row,quantity:count};if(!Number.isInteger(count)||count<1||count>100)review.push({...item,quantity:1,reason:'Quantité à vérifier'});else if(reason)review.push({...item,reason});else accepted.push(from&&mapKey(row.slice(1,3).filter(Boolean).join(' '))!==mapKey(from)?{...item,mapped:from}:item)};
  const group=norm(label).match(/set of (\d+) nameplates per each political group/);
  if(!group&&/^(?:\d+\s+)?(?:nameplates?\s+)?(?:per|for)\s+(?:each\s+)?political\s+groups?$|^par\s+groupe\s+politique$/.test(norm(label))&&Number.isInteger(q)&&q>=1&&q<=12){for(const g of ['EPP','S&D','PfE','ECR','RENEW','GREENS/EFA','THE LEFT','ESN'])add(g,q,'','',label);continue}
  // « POLITICAL GROUPS » × 8 (ou 16…) : un jeu de cavaliers par groupe politique.
  if(!group&&/^(?:(?:the|all)\s+)?political\s+groups$|^(?:les\s+|tous les\s+)?groupes\s+politiques$/.test(norm(label))&&Number.isInteger(q)&&q>=8&&q%8===0){for(const g of ['EPP','S&D','PfE','ECR','RENEW','GREENS/EFA','THE LEFT','ESN'])add(g,q/8,'','',label);continue}
  if(group){const n=Number(group[1]);if(q===n*8){for(const g of ['EPP','S&D','PfE','ECR','RENEW','GREENS/EFA','THE LEFT','ESN'])add(g,n,'','',label)}else add(label,q,'','Consigne de groupe à vérifier');continue}
  const generic=genericAliases[norm(label)];
  if(generic){add(generic,q,'','',label);continue}
  if(last&&!/^(director|director general)$/i.test(last)){add(initials(label)+' '+last,q);continue}
  // Intitulé connu de la bibliothèque (« United Nations », « Cabinet SecGen »…) : jamais traité comme un nom de personne.
  if(!last&&mapKey(institutionalRow(label).slice(1,3).filter(Boolean).join(' '))!==mapKey(label)){add(label,q,'','',label);continue}
  // Cavalier nominatif déjà abrégé (« H. JALLOUL MURO ») : séparer initiale(s) et nom de famille.
  const abbrev=!last&&label.match(/^((?:\p{Lu}\.\s*(?:\p{Pd}\s*)?){1,3})\s*(\p{L}[\p{L}\p{M}’'.\p{Pd} ]*)$/u);
  // Nom complet « Prénom NOM » (« Delphine COLARD ») : prénom en minuscules, nom en capitales.
  const words=label.split(/\s+/u),cut=words.findIndex((w,i)=>i>0&&/\p{Lu}{2}/u.test(w)&&w===w.toLocaleUpperCase('fr'));
  if(!abbrev&&!last&&cut>0&&words.slice(0,cut).every(w=>/^\p{Lu}[\p{Ll}\p{M}’'\p{Pd}]+$/u.test(w))&&words.slice(cut).every(w=>w===w.toLocaleUpperCase('fr')&&/^[\p{L}\p{M}’'\p{Pd}]+$/u.test(w))&&Number.isInteger(q)&&q>=1&&q<=100){person(rec,[words.slice(0,cut).join(' '),words.slice(cut).join(' '),'','',''],q);continue}
  if(abbrev&&Number.isInteger(q)&&q>=1&&q<=100){person(rec,[abbrev[1].replace(/\s+/g,' ').trim(),abbrev[2].trim(),'','',''],q);continue}
  if(honorific&&label!==labelRaw&&!/\p{Lu}\./u.test(label)&&label.split(/\s+/u).length<=3&&Number.isInteger(q)&&q>=1&&q<=100){accepted.push({...rec,row:['',label.toLocaleUpperCase('fr'),'','',''],quantity:q,mapped:labelRaw});continue}
  // « Prénom Nom » en minuscules (« Sonja Wollny ») : toujours l'initiale du prénom (« S. WOLLNY »), sauf intitulé collectif.
  {const w=label.split(/\s+/u),cap=x=>/^\p{Lu}[\p{Ll}\p{M}’'\p{Pd}]+$/u.test(x),particle=x=>/^(?:de|da|di|del|della|des|du|van|von|der|den|ter|la|le|dos|das|af|zu)$/u.test(x);
   if(!last&&w.length>=2&&w.length<=4&&cap(w[0])&&cap(w.at(-1))&&w.slice(1,-1).every(particle)&&!w.some(x=>collectiveWord.test(norm(x)))&&Number.isInteger(q)&&q>=1&&q<=100){person(rec,[w[0],w.slice(1).join(' '),'','',''],q);continue}}
  add(label,q,'','',label);
 }
 return {accepted,review,ignored,headers,score:accepted.length*3+review.length,order:true};
}

function inspectSheet(matrix,members=[]){
 if(matrix.some(row=>orderSchema(row)))return inspectOrder(matrix);
 const clean=matrix.map(row=>row.map(v=>String(v??'').replace(/[\r\n\t]+/g,' ').trim()));
 const idx=memberIndex(members),accepted=[],review=[],ignored=[];let schema=null,headers=0;
 const skip=/^(?:pause|dejeuner|lunch|agenda|participants?|delegation|total|coffee break|meeting|reunion|fin de reunion|programme|program|schedule)(?:\s|$)/i;
 const absent=/^(?:absent(?:e)?|excuse(?:e)?|declined|cancelled|canceled|not attending|non present|no show)$/;
 const pending=/^(?:a confirmer|tbc|tentative|pending|non confirme|unconfirmed)$/;
 const seen=new Set();
 for(let i=0;i<clean.length;i++){
  const cells=clean[i];if(!cells.some(Boolean))continue;
  const found=detectHeader(cells);if(found){schema=found;headers++;continue}
  const raw=cells.filter(Boolean).join(' · '),record={line:i+1,raw};
  if(!schema){ignored.push({...record,reason:'Avant en-tête reconnu'});continue}
  const values=schema.map.map(j=>j<0?'':strip(cells[j]));values[2]='';values[4]='';
  const full=schema.full>=0?strip(cells[schema.full]):values.slice(0,2).join(' ').trim();
  const status=schema.status>=0?norm(cells[schema.status]):'';
  if(!full||skip.test(norm(full))||/^\d{1,2}[:h]\d{2}/.test(full)){ignored.push({...record,reason:'Commentaire / horaire'});continue}
  if(absent.test(status)){review.push({...record,row:values,reason:'Absence indiquée',suggestion:null,excluded:true});continue}
  const match=idx.get(identityKey(full));
  let row=values.slice(),reason='',suggestion=null;
  if(schema.full>=0){const split=splitFull(full);row[0]=split[0];row[1]=split[1];reason='Nom complet : vérifier la séparation prénom / nom'}
  if(match?.length===1){const m=match[0];const corrected=[m.first,m.last,...row.slice(2)];if(identityKey(row[0])!==identityKey(m.first)||identityKey(row[1])!==identityKey(m.last)){suggestion=corrected;reason='Identité PE proposée'}else if(schema.full>=0){reason='Identité PE correspondante : confirmer';suggestion=corrected}}
  else if(match?.length>1)reason='Plusieurs identités PE possibles';
  row[0]=cleanName(row[0]);row[1]=cleanName(row[1]);
  if(!name.test(row[0])||!name.test(row[1]))reason='Prénom ou nom à vérifier';
  if(pending.test(status))reason='Présence à confirmer';
  const key=identityKey(row[0])+'\0'+identityKey(row[1]);
  if(seen.has(key))reason='Doublon ou homonyme à vérifier';
  seen.add(key);
  if(reason)review.push({...record,row,reason,suggestion});else accepted.push({...record,row});
 }
 return {accepted,review,ignored,headers,score:headers?accepted.length*3+review.length:0};
}


function quantityPrefix(value){
 const s=strip(unbullet(value));
 const m=s.match(/^(\d{1,3})\s*(?:[x×]\s*|\s+)(?=\p{L})(.+)$/iu);
 if(!m||Number(m[1])<1||Number(m[1])>100)return {value:s,quantity:1,explicit:false};
 return {value:m[2].trim(),quantity:Number(m[1]),explicit:/^\d+\s*[x×]/i.test(s)};
}

// Ligne seule (encadré vert) qui est un intitulé connu ou collectif : « EUROPEAN COMMISSION », « EEAS », « INTA SECRETARIAT ».
function institutionLine(raw){
 if(/[\t|]/.test(raw))return false;
 const label=strip(raw);if(!label||/\d/.test(label))return false;
 if(mapKey(institutionalRow(label).slice(1,3).filter(Boolean).join(' '))!==mapKey(label))return true;
 const words=label.split(/\s+/u);
 return words.length<=8&&words.some(w=>collectiveWord.test(norm(w)));
}
// Liste copiée depuis Excel (« quantité ⇥ intitulé ⇥ fonction ») et collée dans l'encadré vert :
// même traitement que l'import du fichier. Renvoie null si le texte n'a pas cette forme.
function orderPaste(text){
 const rows=String(text??'').split(/\r?\n/u).filter(l=>l.trim()).map(l=>l.split('\t').map(c=>c.trim()));
 // Colonnes « Prénom | Nom » : laisser l'analyse classique séparer prénom et nom.
 if(rows.some(c=>c.some(x=>/^(?:prenoms?|first ?names?|given names?|forenames?)$/.test(norm(x)))))return null;
 const start=rows.findIndex(c=>c.length>=2&&/^\d{1,3}$/.test(c[0])&&c[1]);
 if(start<0)return null;
 const matrix=[['Qty','Name']];
 for(const c of rows.slice(start)){if(orderSchema(c))continue;matrix.push(c.length>=2&&/^(?:\d{1,3})?$/.test(c[0])?[c[0],c[1]]:['',c.join(' ')])}
 return inspectOrder(matrix);
}
return {strip,institutionalRow,institutionLine,orderPaste,orderSchema,inspectOrder,quantityPrefix,cleanName,initials,display,parse,analyze,excelRows,header,inspectSheet,detectHeader,splitFull,memberIndex};
});