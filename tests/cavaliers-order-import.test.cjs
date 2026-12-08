const assert=require('node:assert/strict');const core=require('../cavaliers-core-preview.js');
const shown=list=>list.map(x=>x.quantity+' '+core.display(x.row));
// Liste type du secrétariat : quantité vide pour les cavaliers nominatifs, titres « Point n » dans la colonne des noms.
const r=core.inspectSheet([['LOCATION: JAN 6Q2'],['Quantity','NAME or INSTITUTION','FUNCTION'],['','',''],['','Point 6 ',''],['','H. JALLOUL MURO','MEP (AFET)'],['','R. Tildesley','gender researcher'],['42','Committee of Regions',''],['20','RESERVE','invitees'],['','All points',''],['','Sonja Wollny','Director IUST'],['abc','N. DATTA','']],[]);
assert.deepEqual(shown(r.accepted),['1 H. JALLOUL MURO','1 R. TILDESLEY','42 COMITÉ DES RÉGIONS','20 RESERVE','1 S. WOLLNY']);
assert.deepEqual(r.ignored.map(x=>x.reason),['Titre de section','Titre de section']);
assert.deepEqual(r.review.map(x=>x.reason),['Quantité à vérifier']);
// Intitulés anglais → cavaliers de la bibliothèque, directement dans la liste (modifiables ensuite).
const lib=core.inspectSheet([['Quantity','NAME or INSTITUTION','FUNCTION'],['15','assistants of MEPs'],['5','journalists '],['1','SAFE'],['1','ITEC'],['1','Cabinet of the President'],['1','Cabinet SecGen'],['1','Coordleg'],['1','CoR'],['3','UN women'],['','Political groups'],['2','per each political group'],['','Delphine COLARD','HoU'],['','please have cavaliers for all EP MEPs on stand-by']],[]);
assert.equal(lib.review.length,0);
assert.deepEqual(shown(lib.accepted),['15 ASSISTANT PARLEMENTAIRE','5 PRESSE','1 DIRECTION GÉNÉRALE SÉCURITÉ ET PROTECTION',"1 DIRECTION GÉNÉRALE TECHNOLOGIES DE L'INFORMATION ET DE LA CYBERSÉCURITÉ",'1 CABINET DE LA PRÉSIDENTE','1 CABINET DU SECRÉTAIRE GÉNÉRAL','1 DIRECTION CCLA COORDINATION LÉGISLATIVE ACTIVITÉS LÉGISLATIVES','1 COMITÉ DES RÉGIONS','3 UNITED NATIONS','2 EPP','2 S&D','2 PFE','2 ECR','2 RENEW','2 VERTS/ALE','2 THE LEFT','2 ESN','1 D. COLARD']);
assert.equal(lib.accepted[0].mapped,'assistants of MEPs');
assert.deepEqual(lib.ignored.map(x=>x.reason),['Titre de section','Consigne']);
// Titre devant le nom : retiré (« Commissioner Šuiça » → ŠUIÇA, retrouve « D. ŠUICA » dans la bibliothèque).
const titled=core.inspectSheet([['Quantity','NAME or INSTITUTION'],['','Commissioner Šuiça'],['','President of the Committee of the Regions'],['','Mr. José MARTÍNEZ']],[]);
assert.deepEqual(shown(titled.accepted),['1 ŠUIÇA','1 PRESIDENT OF THE COMMITTEE OF THE REGIONS','1 J. MARTÍNEZ']);
// Toujours l'initiale du prénom, sauf pour un intitulé collectif.
const names=core.inspectSheet([['Quantity','NAME or INSTITUTION'],['','Sonja Wollny'],['','Ursula von der Leyen'],['6','Content Creators'],['5','Charlemagne winners']],[]);
assert.deepEqual(names.accepted.map(x=>core.display(x.row)),['S. WOLLNY','U. VON DER LEYEN','CONTENT CREATORS','CHARLEMAGNE WINNERS']);
// En-têtes variés, intitulés connus jamais pris pour des personnes, doublons signalés (non cochés).
const v=core.inspectSheet([['Qty','Name / Institution'],['','United Nations'],['','N. DATTA'],['','N. Datta'],['2','Amnesty International']],[]);
assert.deepEqual(v.accepted.map(x=>core.display(x.row)),['UNITED NATIONS','N. DATTA','AMNESTY INTERNATIONAL']);
assert.equal(v.review.length,1);assert.match(v.review[0].reason,/^Doublon/);assert.ok(!v.review[0].preselect);
const fr=core.inspectSheet([['Nombre','Nom ou institution'],['4','Journalistes'],['','Mme Delvaux']],[]);
assert.deepEqual(shown(fr.accepted),['4 PRESSE','1 DELVAUX']);
// « Quantité | Prénom | Nom » : import nominatif classique (prénom et nom séparés).
const classic=core.inspectSheet([['Quantité','Prénom','Nom'],['1','Anna','Kowalska']],[]);
assert.ok(!classic.order);assert.deepEqual(classic.accepted[0].row.slice(0,2),['Anna','Kowalska']);
// Puces et numéros de liste collés dans l'encadré vert : ignorés, le prénom vient après.
for(const [line,expected] of [['•\tJosé Gutiérrez','J. GUTIÉRREZ'],['•\tKristian Johansson Kalzén','K. JOHANSSON KALZÉN'],['- Anna Kowalska','A. KOWALSKA'],['1. Jean-Pierre DUPONT','J. P. DUPONT']]){const x=core.analyze(line);assert.equal(x.accepted.length,1,line);assert.equal(core.display(x.accepted[0]),expected)}
assert.deepEqual(core.quantityPrefix('• 2 x PRESSE'),{value:'PRESSE',quantity:2,explicit:true});
// Colonne des noms titrée par la salle/l'horaire (demande MG India) et « POLITICAL GROUPS » × 8.
const room=core.inspectSheet([['Qt','Room SPINELLI 3E3 (INTA - INDIA)\r\nDATE: 10/12/2026','FONCTION / FUNCTION\r\nFor our information only.'],[1,'C. MAESTRE','CHAIR, MEP (S&D)'],[1,'V. MARZÀ IBÁÑEZ','MEP (Greens)'],['','',''],[6,'EUROPEAN COMMISSION',''],[8,'POLITICAL GROUPS',''],[2,'EEAS','']],[]);
assert.ok(room.order);assert.equal(room.review.length,0);
assert.deepEqual(shown(room.accepted),['1 C. MAESTRE','1 V. MARZÀ IBÁÑEZ','6 COMMISSION EUROPÉENNE','1 EPP','1 S&D','1 PFE','1 ECR','1 RENEW','1 VERTS/ALE','1 THE LEFT','1 ESN','2 SEAE']);
// Encadré vert : intitulés collés seuls, ou lignes copiées depuis Excel avec la quantité.
for(const [line,expected] of [['EUROPEAN COMMISSION','COMMISSION EUROPÉENNE'],['EEAS','SEAE'],['United Nations','UNITED NATIONS'],['Anna Kowalska','A. KOWALSKA']]){const x=core.analyze(line);assert.equal(x.accepted.length,1,line);assert.equal(core.display(x.accepted[0]),expected)}
const pasted=core.orderPaste('Qt\t"Room SPINELLI 3E3\nDATE: 10/12/2026"\tFONCTION / FUNCTION\n1\tC. MAESTRE\tCHAIR, MEP (S&D)\n\n6\tEUROPEAN COMMISSION\t\n8\tPOLITICAL GROUPS\t\n2\tEEAS\t');
assert.deepEqual(shown(pasted.accepted),['1 C. MAESTRE','6 COMMISSION EUROPÉENNE','1 EPP','1 S&D','1 PFE','1 ECR','1 RENEW','1 VERTS/ALE','1 THE LEFT','1 ESN','2 SEAE']);
assert.equal(core.orderPaste('José Gutiérrez\nAnna Kowalska'),null);assert.equal(core.orderPaste('Qté\tPrénom\tNom\n2\tAnna\tKowalska'),null);
// Nom suivi de la fonction : prénom / nom séparés, fonction sur la 2e ligne du cavalier.
for(const [line,expected] of [['Sophie Martin | Présidente',['Sophie','Martin','Présidente']],['Sophie Martin\tPrésidente',['Sophie','Martin','Présidente']],['Sophie Martin, Présidente',['Sophie','Martin','Présidente']],['Sophie Martin - Vice-présidente de la commission AFET',['Sophie','Martin','Vice-présidente de la commission AFET']],['Delphine COLARD | HoU',['Delphine','COLARD','HoU']],['Sophie | Martin',['Sophie','Martin','']],['Jean Pierre | Dupont',['Jean Pierre','Dupont','']]]){const x=core.analyze(line);assert.equal(x.accepted.length,1,line);assert.deepEqual(x.accepted[0].slice(0,3),expected,line)}
assert.equal(core.display(core.analyze('Sophie Martin | Présidente').accepted[0]),'S. MARTIN');
console.log('Secretariat order import checked');
