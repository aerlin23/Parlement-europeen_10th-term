/* Impression de toutes les fiches d'un groupe en PDF, compatible Mobile Print. */
(function(){
 const ADDRESS='mobileprint@europarl.europa.eu';
 const PDF_LIB_URL='https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
 let loader;
 function loadPdfLib(){
  if(window.PDFLib)return Promise.resolve(window.PDFLib);
  if(loader)return loader;
  loader=new Promise((resolve,reject)=>{
   const s=document.createElement('script');
   s.src=PDF_LIB_URL;s.async=true;
   s.onload=()=>window.PDFLib?resolve(window.PDFLib):reject(Error('Bibliothèque PDF indisponible'));
   s.onerror=()=>reject(Error('Chargement PDF impossible'));
   document.head.appendChild(s);
  }).catch(e=>{loader=null;throw e});
  return loader;
 }
 function wrap(ctx,text,x,y,maxWidth,maxLines=5,lineHeight=22){
  const words=String(text||'').replace(/\s+/g,' ').trim().split(' ');
  let line='',count=0;
  for(const word of words){
   const test=line?line+' '+word:word;
   if(ctx.measureText(test).width>maxWidth&&line){
    ctx.fillText(line,x,y+count*lineHeight);count++;line=word;
    if(count>=maxLines)return;
   }else line=test;
  }
  if(line&&count<maxLines)ctx.fillText(line,x,y+count*lineHeight);
 }
 async function photoFor(m){
  const id=String(m.id||'');
  if(!/^\d+$/.test(id))return null;
  const candidates=['../thumbs/'+id+'.webp','../photos/'+id+'.jpg'];
  for(const url of candidates){
   try{
    const response=await fetch(url);
    if(!response.ok)continue;
    const blob=await response.blob();
    if(!blob.type.startsWith('image/'))continue;
    return await createImageBitmap(blob);
   }catch(e){}
  }
  return null;
 }
 async function generateGroupPdf(list,heading,status){
  const pdfLib=await loadPdfLib();
  const pdf=await pdfLib.PDFDocument.create();
  const canvas=document.createElement('canvas');
  canvas.width=1240;canvas.height=1754;
  const ctx=canvas.getContext('2d');
  const cols=2,perPage=8,margin=52,spacing=20;
  const cardW=(canvas.width-2*margin-spacing)/cols,cardH=365;
  for(let start=0;start<list.length;start+=perPage){
   status.textContent='Création du PDF : '+Math.min(start+perPage,list.length)+'/'+list.length+' fiches…';
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.fillStyle='#003399';ctx.fillRect(0,0,canvas.width,12);
   ctx.fillStyle='#19334f';ctx.font='bold 33px Arial';
   wrap(ctx,heading,margin,65,canvas.width-2*margin,2,35);
   ctx.font='19px Arial';ctx.fillText(list.length+' députés · Vademecum PE',margin,108);
   const batch=list.slice(start,start+perPage);
   for(let j=0;j<batch.length;j++){
    const m=batch[j],x=margin+(j%2)*(cardW+spacing),y=142+Math.floor(j/2)*(cardH+14);
    ctx.fillStyle='#fff';ctx.fillRect(x,y,cardW,cardH);
    ctx.strokeStyle='#b9c9da';ctx.lineWidth=2;ctx.strokeRect(x,y,cardW,cardH);
    ctx.fillStyle='#003399';ctx.fillRect(x,y,7,cardH);
    const photo=await photoFor(m);
    if(photo){
     const w=115,h=137,scale=Math.max(w/photo.width,h/photo.height);
     ctx.save();ctx.beginPath();ctx.rect(x+18,y+18,w,h);ctx.clip();
     ctx.drawImage(photo,x+18+(w-photo.width*scale)/2,y+18+(h-photo.height*scale)/2,photo.width*scale,photo.height*scale);
     ctx.restore();photo.close?.();
    }
    ctx.fillStyle='#172c42';ctx.font='bold 23px Arial';
    wrap(ctx,m.name,x+(photo?146:22),y+48,cardW-(photo?170:44),3,27);
    ctx.font='19px Arial';ctx.fillStyle='#38516a';
    wrap(ctx,(m.country||'')+' · '+(m.group||''),x+(photo?146:22),y+118,cardW-(photo?170:44),2,24);
    const info=directoryCard(m).querySelector('.info');
    const details=info?.innerText?.replace(m.name,'').trim()||'';
    ctx.font='18px Arial';ctx.fillStyle='#223746';
    wrap(ctx,details,x+22,y+192,cardW-44,7,23);
   }
   const image=await pdf.embedPng(canvas.toDataURL('image/png'));
   const page=pdf.addPage([595.28,841.89]);
   page.drawImage(image,{x:0,y:0,width:595.28,height:841.89});
  }
  return new Blob([await pdf.save()],{type:'application/pdf'});
 }
 async function generateCavaliersPdf(list,status){
  const [{PDFDocument},index]=await Promise.all([
   loadPdfLib(),
   fetch('./cavaliers/index.json').then(response=>{
    if(!response.ok)throw Error('Index des cavaliers indisponible');
    return response.json();
   })
  ]);
  const pdf=await PDFDocument.create();
  const batchSize=6;
  for(let start=0;start<list.length;start+=batchSize){
   status.textContent='Assemblage des cavaliers · '+start+'/'+list.length+'…';
   const originals=await Promise.all(list.slice(start,start+batchSize).map(async member=>{
    const id=String(member.id),entry=index.entries?.[id];
    if(!/^\d+$/.test(id)||entry?.name!==member.name||entry.country!==member.country){
     throw Error('Cavalier non vérifié pour '+member.name);
    }
    const response=await fetch('../cavaliers/'+id+'.pdf');
    if(!response.ok)throw Error('Cavalier indisponible pour '+member.name);
    return PDFDocument.load(await response.arrayBuffer());
   }));
   for(const original of originals){
    for(const page of await pdf.copyPages(original,original.getPageIndices()))pdf.addPage(page);
   }
  }
  return new Blob([await pdf.save()],{type:'application/pdf'});
 }
 // Aperçu des cavaliers sous la barre d'impression : 1re page de chaque PDF, rendue au fil du défilement.
 const PDFJS_URL='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',PDFJS_WORKER='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
 let pdfjsLoader;
 function loadPdfjs(){
  if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);
  if(pdfjsLoader)return pdfjsLoader;
  pdfjsLoader=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=PDFJS_URL;s.async=true;s.onload=()=>window.pdfjsLib?resolve(window.pdfjsLib):reject(Error('Lecteur PDF indisponible'));s.onerror=()=>reject(Error('Lecteur PDF indisponible'));document.head.appendChild(s)}).then(lib=>{lib.GlobalWorkerOptions.workerSrc=PDFJS_WORKER;return lib}).catch(e=>{pdfjsLoader=null;throw e});
  return pdfjsLoader;
 }
 function showCavalierPreviews(list,page){
  const doc=page.document,grid=doc.querySelector('main.print-grid');
  if(!grid)return;
  grid.className='vf-cav-grid';grid.setAttribute('aria-label','Aperçu des cavaliers');
  let queue=Promise.resolve();
  const render=(member,box)=>{queue=queue.then(async()=>{
   if(page.closed)return;
   try{
    const lib=await loadPdfjs(),response=await fetch('../cavaliers/'+encodeURIComponent(member.id)+'.pdf');
    if(!response.ok)throw Error('PDF');
    const pdf=await lib.getDocument({data:new Uint8Array(await response.arrayBuffer()),isEvalSupported:false}).promise;
    try{
     const p=await pdf.getPage(1),base=p.getViewport({scale:1}),viewport=p.getViewport({scale:520/base.width}),canvas=document.createElement('canvas');
     canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
     await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
     const img=doc.createElement('img');img.alt='Cavalier de '+member.name;img.src=canvas.toDataURL('image/png');box.replaceWith(img);
    }finally{await pdf.destroy()}
   }catch(e){box.textContent='Aperçu indisponible'}
  })};
  const Observer=page.IntersectionObserver||window.IntersectionObserver;
  const observer=Observer?new Observer(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;observer.unobserve(entry.target);render(entry.target.vfMember,entry.target)}},{rootMargin:'400px'}):null;
  for(const member of list){
   const tile=doc.createElement('figure');tile.className='vf-cav-tile';
   const box=doc.createElement('div');box.className='vf-cav-wait';box.textContent='Chargement…';box.vfMember=member;
   const caption=doc.createElement('figcaption');caption.textContent=member.name;
   tile.append(box,caption);grid.append(tile);
   if(observer)observer.observe(box);else render(member,box);
  }
 }
 window.vfGroupMobilePrint=function({list,heading,page,cavaliers=false}){
  if(cavaliers)showCavalierPreviews(list,page);
  const button=page.document.getElementById('vfGroupMobilePrint');
  const status=page.document.getElementById('vfGroupPrintStatus');
  if(!button||!status)return;
  const copy=page.document.getElementById('vfGroupCopyAddress');
  const feedback=page.document.getElementById('vfGroupCopyFeedback');
  if(copy&&feedback)copy.addEventListener('click',async()=>{
   try{
    if(page.navigator.clipboard?.writeText)await page.navigator.clipboard.writeText(ADDRESS);
    else if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(ADDRESS);
    else throw Error('clipboard unavailable');
    feedback.textContent='Adresse copiée';
   }catch(e){
    // Sélection manuelle fiable dans les navigateurs intégrés sans accès au presse-papiers.
    page.prompt('Copie cette adresse Mobile Print :',ADDRESS);
    feedback.textContent='Sélectionne puis copie l’adresse affichée.';
   }
  });

  button.disabled=true;status.textContent='Préparation du PDF pour Mobile Print…';
  let file=null,blobUrl=null;
  const pdf=cavaliers?generateCavaliersPdf(list,status):generateGroupPdf(list,heading,status);
  pdf.then(blob=>{
   if(page.closed)return;
   const filename=(cavaliers?'Cavaliers - ':'Vademecum - ')+heading.replace(/[\\/:*?"<>|]/g,'-')+'.pdf';
   file=new File([blob],filename,{type:'application/pdf'});
   blobUrl=URL.createObjectURL(blob);
   const open=page.document.getElementById('vfGroupOpenPdf');
   if(open){open.href=blobUrl;open.hidden=false}
   button.disabled=false;
   status.textContent=cavaliers?'PDF prêt · '+list.length+' cavaliers.':'PDF prêt. Appuie sur Mobile Print et choisis ta messagerie.';
  }).catch(e=>{status.textContent='PDF Mobile Print indisponible : '+e.message});
  button.addEventListener('click',()=>{
   if(!file)return;
   // navigator.share doit être lancé directement lors du clic, pas après une génération asynchrone.
   if(page.navigator.canShare?.({files:[file]})){
    const sharing=page.navigator.share({files:[file],title:file.name});
    navigator.clipboard?.writeText(ADDRESS).catch(()=>{});
    status.textContent='Envoie le PDF à '+ADDRESS+'.';
    sharing.catch(e=>{if(e.name!=='AbortError')status.textContent='Partage indisponible : utilise le téléchargement du PDF.'});
    return;
   }
   const link=document.createElement('a');link.href=blobUrl;link.download=file.name;page.document.body.appendChild(link);link.click();link.remove();
   status.textContent='PDF téléchargé. Joins-le à un message adressé à '+ADDRESS+'.';
  });
  page.addEventListener('pagehide',()=>{if(blobUrl)URL.revokeObjectURL(blobUrl)},{once:true});
 };
})();