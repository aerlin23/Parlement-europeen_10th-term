/* Partage discret des fiches et historique éditorial. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
let toastTimer;
function notify(message){
 let node=$('vfStatus');
 if(!node){node=document.createElement('div');node.id='vfStatus';node.className='vf-status';node.setAttribute('role','status');document.body.append(node)}
 node.textContent=message;node.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{node.hidden=true},3500);
}
function internalUrl(m){const url=new URL(location.pathname,location.origin);url.searchParams.set('person',String(m.id));return url.href}
async function share(title,url){
 try{
  if(navigator.share){await navigator.share({title,url});return}
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);notify('Lien copié.');return}
 }catch(error){if(error.name==='AbortError')return}
 window.prompt('Copier le lien :',url);
}
// Cavaliers nominatifs : chargement à la demande, indexé par identifiant MEP.
let cavalierIndexPromise=null;
function loadCavalierIndex(){
 if(!cavalierIndexPromise)cavalierIndexPromise=fetch('./cavaliers/index.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Index indisponible');return r.json()}).catch(e=>{cavalierIndexPromise=null;throw e});
 return cavalierIndexPromise;
}
async function printCavalier(m){
 const id=String(m.id);
 if(!/^\d+$/.test(id))return;
 let data;
 try{data=await loadCavalierIndex()}catch{notify('Les cavaliers ne sont pas encore publiés.');return}
 const item=data.entries?.[id];
 if(!item||item.country!==m.country||item.name!==m.name){notify('Aucun cavalier vérifié pour '+m.name);return}
 const url=new URL('./cavaliers/'+id+'.pdf',location.href);
 const dialog=document.createElement('dialog');dialog.className='vf-cavalier-dialog';
 const bar=document.createElement('div');bar.className='vf-cavalier-bar';
 const title=document.createElement('strong');title.textContent=m.name+' · Cavalier';
 const print=document.createElement('button');print.type='button';print.textContent='Imprimer';
 const open=document.createElement('a');open.href=url.href;open.target='_blank';open.rel='noopener';open.textContent='Ouvrir le PDF';
 const close=document.createElement('button');close.type='button';close.textContent='Fermer';
 const frame=document.createElement('iframe');frame.title='Aperçu du cavalier PDF';frame.src=url.href;
 print.onclick=()=>{try{frame.contentWindow.focus();frame.contentWindow.print()}catch{open.click()}};
 close.onclick=()=>dialog.close();
 const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 bar.append(title,print,open,close);
 if(mobile){
  const email='mobileprint@europarl.europa.eu', filename='Cavalier - '+m.name.replace(/[\\/:*?"<>|]/g,'-')+'.pdf';
  dialog.style.cssText='height:auto;max-height:85dvh;width:min(440px,92vw);padding:16px;overflow:auto;color:#223746';
  bar.style.cssText='display:flex;align-items:flex-start;gap:10px;margin-bottom:14px';
  title.textContent='Cavalier — '+m.name;title.style.cssText='font-size:16px;line-height:1.35;overflow-wrap:anywhere';
  close.textContent='×';close.setAttribute('aria-label','Fermer');close.style.cssText='font-size:22px;min-width:38px;padding:4px 10px';
  bar.replaceChildren(title,close);
  const panel=document.createElement('div');panel.style.cssText='display:grid;gap:9px;font-size:13px';
  const send=document.createElement('button');send.type='button';send.className='vf-mobile-print-send';send.disabled=true;send.style.cssText='display:flex;align-items:center;justify-content:center;gap:8px;background:#254b78;color:white;border:0;padding:12px;border-radius:7px;font-weight:600';
  send.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 9V3h12v6M6 18H3V9h18v9h-3M6 14h12v8H6zM17 12h1"/></svg>Imprimer via Mobile Print';
  const download=document.createElement('a');download.textContent='Télécharger le cavalier (PDF)';download.download=filename;download.href=url.href;download.style.cssText='text-align:center;padding:9px;border:1px solid #cbdce5;border-radius:7px;text-decoration:none;color:#254b78';
  const openPdf=document.createElement('a');openPdf.href=url.href;openPdf.target='_blank';openPdf.rel='noopener';openPdf.textContent='Voir le cavalier (PDF)';openPdf.style.cssText='text-align:center;padding:7px;color:#254b78';
  const info=document.createElement('small');info.textContent='Préparation du PDF…';info.style.cssText='line-height:1.4;overflow-wrap:anywhere';
  const copy=document.createElement('button');copy.type='button';copy.textContent='Copier l’adresse Mobile Print';copy.style.cssText='padding:7px;font-size:12px';
  const guide=document.createElement('a');guide.href='https://mfd.europarl.europa.eu/pdf/mobile-printing-qsg_en.pdf';guide.target='_blank';guide.rel='noopener';guide.textContent='Guide officiel';
  const notes=document.createElement('small');notes.style.cssText='line-height:1.4;color:#607585';notes.textContent='Envoyé depuis ton adresse du Parlement (@europarl.europa.eu) : pas besoin de code, badge puis Secure print. Depuis une adresse personnelle : code reçu par e-mail puis Job Code. ';
  let file,objectUrl;
  fetch(url.href).then(async r=>{if(!r.ok)throw Error('PDF');const b=await r.blob();if(!(await b.slice(0,5).text()).startsWith('%PDF-'))throw Error('PDF');if(!dialog.isConnected)return;file=new File([b],filename,{type:'application/pdf'});objectUrl=URL.createObjectURL(file);download.href=objectUrl;send.disabled=false;info.textContent='Choisissez votre messagerie et collez l’adresse Mobile Print dans le destinataire.'}).catch(()=>{info.textContent='PDF indisponible pour le partage. Essayez de télécharger le cavalier.'});
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(email);copy.textContent='Adresse copiée'}catch{window.prompt('Copier l’adresse :',email)}};
  send.onclick=async()=>{if(!file)return;try{navigator.clipboard?.writeText(email).catch(()=>{})}catch{}try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:filename});return}info.textContent='Partage indisponible : téléchargez le PDF et joignez-le à votre mail.';download.click()}catch(e){if(e.name!=='AbortError')info.textContent='Partage impossible : téléchargez le PDF et joignez-le manuellement.'}};
  dialog.addEventListener('close',()=>{if(objectUrl)URL.revokeObjectURL(objectUrl)},{once:true});
  notes.append(guide);panel.append(send,openPdf,download,copy,info,notes);dialog.append(bar,panel);
 }else dialog.append(bar,frame);
 document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
}
const MAIL_SUBJECT='Objet oublié / Forgotten item';
const mepParts=m=>{const w=String(m.name||'').trim().split(/\s+/u);const cut=w.findIndex((x,i)=>i>0&&x===x.toLocaleUpperCase('fr')&&/\p{Lu}/u.test(x));return cut>0?{given:w.slice(0,cut),family:w.slice(cut)}:{given:[],family:[String(m.lastName||m.name||'').toLocaleUpperCase('fr')]}};
const mailBody=m=>{
 const family=mepParts(m).family.join(' '),male=m.gender==='MALE',female=m.gender==='FEMALE';
 const fr=male?`Monsieur ${family}`:female?`Madame ${family}`:'Madame, Monsieur';
 const en=male?`Mr ${family}`:female?`Ms ${family}`:'Sir or Madam';
 return `Bonjour ${fr},\n\nUn objet qui vous appartient a été retrouvé. Merci de contacter l'Unité des huissiers.\n\nCordialement,\n\n---\n\nDear ${en},\n\nAn item belonging to you has been found. Please contact the Ushers Unit.\n\nKind regards,`;
};
const guessedMepEmail=m=>{
 const {given,family}=mepParts(m);if(given.length!==1||family.length!==1)return '';
 const fold=x=>x.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const g=fold(given[0]),f=fold(family[0]);
 return /^[a-z]+$/.test(g)&&/^[a-z]+$/.test(f)?`${g}.${f}@europarl.europa.eu`:'';
};
const savedMepEmail=id=>{try{const v=JSON.parse(localStorage.getItem('vf-mep-emails')||'{}')[String(id)];return typeof v==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?v:''}catch{return ''}};
async function copyMailText(text){
 try{await navigator.clipboard.writeText(text);return true}catch{}
 try{const t=document.createElement('textarea');t.value=text;t.setAttribute('readonly','');t.style.cssText='position:fixed;opacity:0';document.body.append(t);t.select();const ok=document.execCommand('copy');t.remove();return ok}catch{return false}
}
function openMailDialog(m){
 const address=savedMepEmail(m.id)||guessedMepEmail(m);
 const profile=`https://www.europarl.europa.eu/meps/fr/${m.id}/_/home`;
 const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
 const dlg=make('dialog','vf-mail-dialog');dlg.setAttribute('aria-label','Mail objet oublié pour '+m.name);
 const title=make('h2','',m.name);
 const to=make('p','vf-mail-to',address?'À : '+address:'Adresse non déduite : la fiche officielle s’ouvrira pour la copier.');
 const pick=make('label','vf-mail-btn','Ajouter une photo');
 const input=make('input');input.type='file';input.accept='image/*';input.hidden=true;pick.append(input);
 const thumb=make('img','vf-mail-thumb');thumb.alt='Photo de l’objet';thumb.hidden=true;
 const hint=make('p','vf-mail-hint','La photo reste sur votre appareil : elle n’est envoyée qu’avec votre mail.');
 const send=make('button','vf-mail-btn vf-mail-primary','Ouvrir ma messagerie');send.type='button';
 const close=make('button','vf-mail-btn','Fermer');close.type='button';
 let photo=null,url='';
 input.addEventListener('change',()=>{photo=input.files[0]||null;if(url)URL.revokeObjectURL(url);url=photo?URL.createObjectURL(photo):'';thumb.hidden=!photo;if(photo)thumb.src=url;pick.firstChild.textContent=photo?'Changer la photo':'Ajouter une photo'});
 send.addEventListener('click',async()=>{
  const text=mailBody(m);
  if(photo&&navigator.canShare?.({files:[photo]})){
   if(address)await copyMailText(address);
   try{await navigator.share({files:[photo],title:MAIL_SUBJECT,text});if(address)notify('Adresse copiée : collez-la dans « À ».')}catch(e){if(e.name!=='AbortError')notify('Partage impossible : joignez la photo depuis votre messagerie.')}
   return;
  }
  if(address){
   location.href='mailto:'+address+'?subject='+encodeURIComponent(MAIL_SUBJECT)+'&body='+encodeURIComponent(text);
   if(photo)notify('Cet appareil ne peut pas joindre la photo automatiquement : ajoutez-la dans votre messagerie.');
   return;
  }
  window.open(profile,'_blank','noopener');
  notify(await copyMailText(MAIL_SUBJECT+'\n\n'+text)?'Fiche officielle ouverte : message copié.':'Fiche officielle ouverte.');
 });
 close.addEventListener('click',()=>dlg.close());
 dlg.addEventListener('close',()=>{if(url)URL.revokeObjectURL(url);dlg.remove()});
 dlg.append(title,to,pick,thumb,hint,send,close);document.body.append(dlg);dlg.showModal();
}
window.vademecumCardShare=m=>{
 const button=document.createElement('button');
 button.type='button';button.className='vf-share-icon vf-mail-icon';
 button.style.padding="3px";button.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18v12H3z"/><path d="m3 7 9 6 9-6"/></svg>';button.title='Écrire à '+m.name+' (objet oublié)';button.setAttribute('aria-label',button.title);
 button.addEventListener('click',()=>openMailDialog(m));
 const actions=document.createElement('span');actions.className='vf-card-actions';
 const printer=document.createElement('button');printer.type='button';printer.className='vf-print-icon';printer.title='Imprimer le cavalier de '+m.name;printer.setAttribute('aria-label',printer.title);
 printer.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6zM18 12h1"/></svg>';
 printer.onclick=()=>printCavalier(m).catch(()=>notify('Impossible d’ouvrir le cavalier.'));
 actions.append(printer,button);return actions;
};
const committee=$('committee');
if(committee){
 const container=document.createElement('div');container.className='vf-toolbar';
 const shareCommittee=document.createElement('button');shareCommittee.type='button';shareCommittee.className='vf-share-committee';
 shareCommittee.textContent='Partager cette commission';shareCommittee.hidden=true;
 container.append(shareCommittee);$('filters')?.after(container);
 const refresh=()=>{shareCommittee.hidden=!committee.value;container.hidden=!committee.value};
 window.vademecumRefreshCommitteeShare=refresh;
 committee.addEventListener('change',refresh);refresh();
 shareCommittee.addEventListener('click',()=>{
  if(!committee.value)return;
  const url=new URL(location.pathname,location.origin);url.searchParams.set('committee',committee.value);
  share('Commission '+committee.value+' · Vademecum PE',url.href);
 });
}
// Historique : réutiliser changes.json et ne jamais inventer de changements.
const history=$('vfHistory');
if(history){
 const list=$('vfChangeList'),more=$('vfChangeMore'),date=$('vfChangesDate');
 let items=[],limit=0;
 function draw(){
  list.replaceChildren();
  const current=items;
  for(const event of current.slice(0,limit)){
   const li=document.createElement('li'),time=document.createElement('time');time.dateTime=event.date;time.textContent=new Date(event.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
   const kind=document.createElement('span');kind.className='vf-change-kind';kind.textContent=event.kind||event.category;
   li.append(time,document.createTextNode(' · '),kind,document.createTextNode(' · '));
   if(event.person){const link=document.createElement('a');link.href='?person='+encodeURIComponent(event.person);link.textContent=event.name||'Député';li.append(link);if(event.description)li.append(document.createTextNode(' — '))}
   else if(event.name)li.append(document.createTextNode(event.name+(event.description?' — ':'')));
   if(event.description)li.append(document.createTextNode(event.description));
   if(event.source){const proof=document.createElement('a');proof.href=event.source;proof.target='_blank';proof.rel='noopener noreferrer';proof.textContent=' Source';proof.className='vf-source';li.append(proof)}
   list.append(li);
  }
  more.hidden=current.length<=limit;
  if(!current.length||!limit){const li=document.createElement('li');li.textContent=current.length?'Aucun changement enregistré ces deux derniers mois.':'Aucun changement enregistré.';list.append(li)}
 }
 more.addEventListener('click',()=>{limit+=10;draw()});
 fetch('./changes.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Historique');return r.json()}).then(data=>{
  if(!Array.isArray(data.items))throw Error('Format');
  items=data.items.filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date)).sort((a,b)=>b.date.localeCompare(a.date));
  const cutoff=new Date();const day=cutoff.getDate();cutoff.setDate(1);cutoff.setMonth(cutoff.getMonth()-2);cutoff.setDate(Math.min(day,new Date(cutoff.getFullYear(),cutoff.getMonth()+1,0).getDate()));const key=[cutoff.getFullYear(),String(cutoff.getMonth()+1).padStart(2,'0'),String(cutoff.getDate()).padStart(2,'0')].join('-');limit=items.filter(x=>x.date>=key).length;if(date)date.hidden=true;draw();
 }).catch(()=>{if(date)date.textContent='Historique temporairement indisponible';more.hidden=true});
}
})();