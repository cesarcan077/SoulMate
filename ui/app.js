'use strict';
const $=id=>document.getElementById(id);
const icons={play:'<path d="m9 5 11 7-11 7z"/>',pause:'<path d="M8 5v14M16 5v14"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',settings:'<path d="m9 3-.5 3-2 1.2L4 6.5 2.5 9l2 2v2l-2 2L4 17.5l2.5-.7L8.5 18l.5 3h6l.5-3 2-1.2 2.5.7 1.5-2.5-2-2v-2l2-2L20 6.5l-2.5.7L15.5 6 15 3z"/><circle cx="12" cy="12" r="3"/>',folder:'<path d="M3 7V5h6l2 2h10v13H3z"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',plus:'<path d="M12 4v16M4 12h16"/>',check:'<path d="m5 12 4 4L19 6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',note:'<path d="M9 18V5l11-2v13M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',spark:'<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/>',stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>'};
const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.note}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function sourceBadge(source){
  const sources={soulseek:{name:'Soulseek',path:'<path d="M3 18h9a8 8 0 0 0 8-8V7a4 4 0 0 0-8 0v1L2 17zM20 7l2 1-2 1M10 18v3M14 18v3"/><circle cx="16.5" cy="6.5" r=".5"/>'},youtube:{name:'YouTube',path:'<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 6 3-6 3z"/>'},soundcloud:{name:'SoundCloud',path:'<path d="M3 14v4m3-7v7m3-9v9m3-7a4 4 0 0 1 8-1 4 4 0 0 1 0 8h-8z"/>'}};
  const info=sources[source]||sources.soulseek;
  return '<span class="source-icon" title="'+info.name+'" role="img" aria-label="'+info.name+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+info.path+'</svg></span>';
}
const api=(action,payload)=>window.soul.call(action,payload);
const state={view:'search',settings:null,status:{},query:'',searchId:null,searchComplete:true,searches:[],responses:[],format:'all',freeOnly:false,quality:0,sort:'best',limit:150,downloads:[],uploads:[],downloadFilter:'all',browse:[],browseUser:'',busy:false,polling:false,resultsBusy:false,transfersBusy:false};
let toastTimer;
function toast(message,error=false){$('toast').textContent=message;$('toast').classList.toggle('error',error);$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,error?8500:4500);}
function empty(title,text,symbol='note',extra=''){return `<div class="empty-state"><div class="empty-symbol">${icon(symbol)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${extra}</div>`;}
function humanBytes(n){n=Number(n)||0;if(n>=1073741824)return (n/1073741824).toFixed(1)+' GB';if(n>=1048576)return (n/1048576).toFixed(1)+' MB';if(n>=1024)return (n/1024).toFixed(0)+' KB';return n+' B';}
function duration(n){return n?`${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`:'—';}
function basename(s){return String(s||'').split(/[\\/]/).pop();}
function dirname(s){return String(s||'').split(/[\\/]/).slice(0,-1).join(' / ');}
function ext(f){return (f.extension||basename(f.filename).split('.').pop()||'').replace(/^\./,'').toLowerCase();}
function isAudio(f){return /^(mp3|flac|m4a|aac|ogg|opus|wav|aiff|alac)$/.test(ext(f));}
function transferFlat(groups){return (groups||[]).flatMap(u=>(u.directories||[]).flatMap(d=>(d.files||[]).map(f=>({...f,username:f.username||u.username}))));}
function active(t){return !String(t.state).includes('Completed');}
function succeeded(t){return String(t.state).includes('Succeeded');}
function failed(t){return !active(t)&&!succeeded(t);}
function stateLabel(t){const s=String(t.state||'');if(s.includes('Succeeded'))return 'Completada';if(s.includes('Cancelled'))return 'Cancelada';if(s.includes('TimedOut'))return 'Tiempo agotado';if(s.includes('Rejected'))return 'Rechazada';if(s.includes('Errored'))return 'Error';if(s.includes('InProgress'))return 'Descargando';if(s.includes('Queued'))return t.placeInQueue?`En cola · posición ${t.placeInQueue}`:'En cola';if(s.includes('Initializing'))return 'Conectando';return 'Solicitada';}
function historyRead(){try{return JSON.parse(localStorage.getItem('search-history')||'[]').filter(x=>typeof x==='string').slice(0,15);}catch{return [];}}
function saveHistory(query){const h=[query,...historyRead().filter(s=>s!==query)].slice(0,15);localStorage.setItem('search-history',JSON.stringify(h));renderHistory();}
function renderHistory(){const recent=[...new Set([...state.searches.map(s=>s.searchText).reverse(),...historyRead()])].slice(0,12);$('history').innerHTML=recent.length?recent.map(q=>`<button class="history-query" data-query="${esc(q)}" title="${esc(q)}">${icon('clock')}<span>${esc(q)}</span></button>`).join(''):'<p class="muted tiny">Tus búsquedas aparecerán aquí.</p>';}
function showView(view){state.view=view;document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!=='view-'+view);document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('active',el.dataset.view===view));document.querySelector('main').scrollTop=0;if(view==='downloads'||view==='uploads')refreshTransfers();if(view==='settings')renderSettings();}
function renderStatus(){const s=state.status;const ready=s.engineReady;const online=!!s.isLoggedIn;const configured=state.settings?.username&&state.settings?.hasPassword;$('connection-dot').classList.toggle('online',online);$('connection-label').textContent=state.settings?.preview?'Modo demostración':online?'Conectado':ready?'Sin conexión':'Iniciando motor';$('connection-user').textContent=state.settings?.username||'Motor local de Soulseek';$('connection-button').innerHTML=(online?'Desconectar':configured?'Conectar a Soulseek':'Configurar cuenta')+icon('arrow');$('connection-button').disabled=!ready&&!state.settings?.preview;$('account-banner').hidden=!!configured;$('search-button').disabled=state.busy||!online;$('search-button').title=online?'Buscar en Soulseek':'Conecta tu cuenta para buscar';$('status-text').textContent=s.error||(online?`Conectado como ${s.username||state.settings.username} · ${state.downloads.filter(active).length} descargas en curso`:ready?'Motor local listo · Conecta tu cuenta para empezar':'Iniciando el motor local…');}
function rowsFromResponses(){return state.responses.flatMap(r=>(r.files||[]).filter(isAudio).map(f=>({...f,username:r.username,free:!!r.hasFreeUploadSlot,speed:r.uploadSpeed||0,queue:r.queueLength||0})));}
function rankedRows(){let rows=rowsFromResponses().filter(f=>!f.isLocked);if(state.format==='other')rows=rows.filter(f=>!['mp3','flac'].includes(ext(f)));else if(state.format!=='all')rows=rows.filter(f=>ext(f)===state.format);if(state.freeOnly)rows=rows.filter(f=>f.free);if(state.quality)rows=rows.filter(f=>ext(f)==='mp3'&&f.bitRate>=state.quality);rows.sort((a,b)=>{const editionOrder=batchCore.editionScore(b)-batchCore.editionScore(a);if(editionOrder)return editionOrder;if(state.sort==='name')return basename(a.filename).localeCompare(basename(b.filename));if(state.sort==='quality')return (b.bitRate||0)-(a.bitRate||0)||b.speed-a.speed;if(state.sort==='speed')return b.speed-a.speed;return Number(b.free)-Number(a.free)||b.speed-a.speed||a.queue-b.queue||(b.bitRate||0)-(a.bitRate||0);});return rows;}
function resultTable(rows,browse=false){return `<div class="table-wrap"><table class="search-results-table"><thead><tr><th>CANCIÓN / ARCHIVO</th><th>FUENTE</th><th>CALIDAD</th><th>USUARIO</th><th>TAMAÑO / DURACIÓN</th><th></th></tr></thead><tbody>${rows.map((f,i)=>`<tr><td><div class="file-cell"><span class="file-icon">${icon('note')}</span><span class="file-text"><span class="file-name" title="${esc(basename(f.filename))}">${esc(basename(f.filename))}</span><span class="file-dir" title="${esc(dirname(f.filename))}">${esc(dirname(f.filename))}</span></span></div></td><td>${sourceBadge('soulseek')}</td><td><span class="quality-badge" title="Bitrate declarado; origen no verificado">${esc(ext(f).toUpperCase())}${f.bitRate&&ext(f)==='mp3'?' '+esc(f.bitRate):''}</span><span class="quality-detail">Origen no verificado</span><span class="quality-detail">${f.bitDepth?esc(f.bitDepth)+' bit · ':''}${f.sampleRate?esc((f.sampleRate/1000).toFixed(1))+' kHz':ext(f)==='mp3'?'kbps': 'Audio'}</span></td><td><button class="user-link" data-user="${esc(f.username)}" title="Explorar ${esc(f.username)}">${esc(f.username)}</button><span class="availability ${f.free?'':'queued'}">${f.free?'● Disponible':browse?'Colección compartida':'◷ Cola: '+esc(f.queue)}</span></td><td>${humanBytes(f.size)}<span class="quality-detail">${duration(f.length)}${f.speed?' · '+humanBytes(f.speed)+'/s':''}</span></td><td><button class="download-button" data-download="${i}" ${browse?'data-browse-file="true"':''}>${icon('download')}Descargar</button></td></tr>`).join('')}</tbody></table></div>`;}

function searchEmptyState(){
  if(state.searchIssue)return empty('Actualización de resultados',state.searchIssue,'search','<div class="suggestions"><button id="recover-search">Recuperar resultados</button></div>');
  if(!state.searchComplete){
    const received=state.engineFiles||0;
    return empty(received?'Preparando los resultados…':'Buscando en la comunidad…',received?(received.toLocaleString('es')+' archivos recibidos. La lista se mostrará al cerrar la recogida de respuestas.'): 'Esperando respuestas de otros usuarios. La recogida se cerrará en unos 12 segundos.','search');
  }
  return empty('No hay coincidencias con estos filtros.','Prueba con menos palabras, otra escritura o un filtro de calidad más amplio.','search');
}

let visibleRows=[],browseRows=[];
function renderResults(){const rows=rankedRows();visibleRows=rows.slice(0,state.limit);$('result-title').textContent=state.query?`Resultados de «${state.query}»`:'Explora a tu ritmo';$('result-title').title=state.query;$('result-meta').textContent=state.query?`${rows.length.toLocaleString('es')} archivos · ${state.responses.length} usuarios${state.searchComplete?'':' · Buscando…'}`:'Busca algo que te apetezca escuchar.';$('stop-search').hidden=state.searchComplete||!state.searchId;$('visible-count').textContent=rows.length?`${visibleRows.length} de ${rows.length.toLocaleString('es')} resultados`:'';if(!state.query){$('results').innerHTML=empty('La siguiente joya está ahí fuera.','Busca por artista, canción o álbum. Puedes filtrar el formato y elegir la fuente que mejor te convenga.','note','<div class="suggestions"><button data-suggest="Jazz">Jazz</button><button data-suggest="Soul">Soul</button><button data-suggest="90s Hip Hop">90s Hip Hop</button><button data-suggest="Disco">Disco</button></div>');return;}if(!rows.length){$('results').innerHTML=searchEmptyState();return;}$('results').innerHTML=resultTable(visibleRows)+(rows.length>state.limit?'<div style="text-align:center;padding:20px"><button id="more-results" class="button secondary">Mostrar más resultados</button></div>':'');}
async function search(query){
  query=String(query||'').trim();if(!query)return;
  if(!state.status.isLoggedIn){showView('settings');toast('Conecta tu cuenta de Soulseek para buscar.');return;}
  if(state.busy)return;
  state.busy=true;renderStatus();showView('search');
  const previousId=state.searchId;
  if(previousId&&!state.searchComplete)api('stopSearch',{id:previousId}).catch(()=>{});
  try{
    const result=await api('search',{query});
    state.searchId=result.id;state.query=query;state.searchComplete=false;
    state.searchStartedAt=Date.now();state.searchPollFailures=0;state.searchIssue='';state.searchStopSent=false;
    state.engineFiles=0;state.engineResponses=0;state.responses=[];state.limit=150;
    $('query').value=query;saveHistory(query);state.searches.push(result);renderResults();
    await refreshResults();
  }catch(e){toast(e.message,true);}finally{state.busy=false;renderStatus();}
}
async function refreshResults(){
  const id=state.searchId;
  if(!id||state.resultsBusy===id||state.settings?.preview)return;
  state.resultsBusy=id;
  try{
    const r=await api('results',{id});
    if(id!==state.searchId)return;
    state.engineFiles=Number(r.fileCount)||0;state.engineResponses=Number(r.responseCount)||0;
    const rows=Array.isArray(r.responses)?r.responses:[];
    if(rows.length)state.responses=rows;
    // slskd can mark a search complete before it persists ResponsesJson.
    const finalizing=!!r.isComplete&&state.engineResponses>0&&!rows.length;
    state.searchComplete=!!r.isComplete&&!finalizing;
    state.searchPollFailures=0;state.searchIssue='';
    const elapsed=Date.now()-(state.searchStartedAt||Date.parse(r.startedAt)||Date.now());
    if(!r.isComplete&&elapsed>=12000&&!state.searchStopSent){
      state.searchStopSent=true;
      await api('stopSearch',{id});
      if(id!==state.searchId)return;
    }
    if(!state.searchComplete&&elapsed>=35000){
      state.searchComplete=true;
      state.searchIssue='El motor no ha publicado los resultados a tiempo. Puedes recuperar esta búsqueda sin volver a enviarla.';
    }
    renderResults();
  }catch(e){
    if(id!==state.searchId)return;
    state.searchPollFailures=(state.searchPollFailures||0)+1;
    state.searchIssue=state.searchPollFailures>=3?'No se pudieron actualizar los resultados. Pulsa Recuperar resultados para volver a intentarlo.':'Reintentando la actualización de resultados…';
    if(state.searchPollFailures>=3)state.searchComplete=true;
    renderResults();
  }finally{if(state.resultsBusy===id)state.resultsBusy=false;}
}
async function refreshStatus(){if(state.polling||state.settings?.preview)return;state.polling=true;try{state.status=await api('status');renderStatus();if(state.status.engineReady&&!state.historyLoaded){state.searches=await api('searchList');state.historyLoaded=true;renderHistory();if(!state.searchId&&state.searches.length){const latest=[...state.searches].sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt))[0];state.searchId=latest.id;state.query=latest.searchText;state.searchStartedAt=Date.parse(latest.startedAt)||Date.now();state.searchComplete=false;$('query').value=latest.searchText;await refreshResults();}}}catch(e){$('status-text').textContent=e.message;}finally{state.polling=false;}}
let clearingCompleted=false;
function renderTransfers(){const all=state.downloads;const current=all.filter(active);const complete=all.filter(succeeded);const errorButton=$('clear-errors'),errorCount=all.filter(failed).length;errorButton.disabled=clearingCompleted||!errorCount;errorButton.textContent='Quitar con errores'+(errorCount?' ('+errorCount+')':'');const clear=$('clear-completed');clear.disabled=clearingCompleted||!complete.length;clear.textContent=clearingCompleted?'Quitando…':`Quitar completadas${complete.length?' ('+complete.length+')':''}`;const bytes=current.reduce((s,t)=>s+(t.averageSpeed||0),0);$('download-count').textContent=current.length;$('transfer-summary').innerHTML=`<div class="stat-card"><p>EN CURSO</p><strong>${current.length}</strong><small>archivos</small></div><div class="stat-card"><p>COMPLETADAS</p><strong>${complete.length}</strong><small>archivos</small></div><div class="stat-card"><p>VELOCIDAD MEDIA EN CURSO</p><strong>${humanBytes(bytes)}</strong><small>/s</small></div>`;$('downloads-folder').textContent=state.settings?.downloads||'';const filtered=all.filter(t=>state.downloadFilter==='active'?active(t):state.downloadFilter==='completed'?succeeded(t):state.downloadFilter==='errors'?failed(t):true);$('downloads').innerHTML=filtered.length?filtered.map(t=>transferCard(t)).join(''):empty('Aquí empieza tu colección.','Las descargas que elijas en la búsqueda aparecerán aquí, con su progreso y estado.','download');$('uploads').innerHTML=state.uploads.length?state.uploads.map(t=>transferCard(t,true)).join(''):empty('Comparte algo que merezca escucharse.','Añade carpetas en Ajustes. Cuando alguien descargue de tu colección, verás la transferencia aquí.','upload');}
function transferCard(t,upload=false){const percent=Math.max(0,Math.min(100,succeeded(t)?100:100*(Number(t.bytesTransferred)||0)/(Number(t.size)||1)));return `<div class="transfer-row"><span class="file-icon">${icon(succeeded(t)?'check':upload?'upload':'note')}</span><div class="transfer-main"><div class="transfer-line"><span class="file-name" title="${esc(t.filename)}">${esc(basename(t.filename))}</span>${succeeded(t)&&!upload?`<div class="transfer-actions"><button class="transfer-play" data-play-transfer="${esc(t.id)}" data-owner="${esc(t.username)}">${icon("play")}Reproducir</button><button data-reveal-transfer="${esc(t.id)}" data-owner="${esc(t.username)}">${icon("folder")}Abrir carpeta</button></div>`:""}</div><div class="transfer-sub"><span>${esc(t.username)} · ${esc(upload&&String(t.state).includes('InProgress')?'Subiendo':stateLabel(t))}</span><span>${humanBytes(t.bytesTransferred)} / ${humanBytes(t.size)}${active(t)&&t.averageSpeed?' · '+humanBytes(t.averageSpeed)+'/s':''}</span></div><div class="progress"><span style="width:${percent.toFixed(1)}%"></span></div>${t.metadata?`<div class="quality-detail">${esc(t.metadata.message||'Metadatos guardados')}</div>`:''}${t.exception?`<div class="transfer-error">${esc(String(t.exception).slice(0,400))}</div>`:''}</div><span class="transfer-percent">${percent.toFixed(0)}%</span>${active(t)&&!upload?`<button class="cancel" title="Cancelar descarga" data-cancel="${esc(t.id)}" data-owner="${esc(t.username)}">×</button>`:''}</div>`;}
async function refreshTransfers(){if(state.transfersBusy||state.settings?.preview)return;state.transfersBusy=true;try{state.downloads=transferFlat(await api('downloads'));window.batchQueue?.sync(state.downloads);if(state.view==='uploads')state.uploads=transferFlat(await api('uploads'));renderTransfers();}catch(e){if(state.view==='downloads'||state.view==='uploads')$('status-text').textContent=e.message;}finally{state.transfersBusy=false;}}
async function download(files,username,button){if(button)button.disabled=true;try{const result=await api('download',{username,files:files.map(f=>({filename:f.filename,size:f.size}))});const failedCount=result.failed?.length||0;toast(failedCount?`Hay ${failedCount} archivos que no se han podido poner en cola.`:files.length===1?'Descarga añadida a la cola.':`${files.length} archivos añadidos a la cola.`,failedCount>0);await refreshTransfers();}catch(e){toast(e.message,true);}finally{if(button)button.disabled=false;}}
function renderSettings(){const s=state.settings;if(!s)return;$('username').value=s.username;$('password').value='';$('password').placeholder=s.hasPassword?'Contraseña guardada · deja vacío para conservarla':'Introduce tu contraseña';$('remember').checked=s.remember;$('upload-limit').value=s.uploadLimit;$('download-path').textContent=s.downloads;renderShares();}
function renderShares(){$('share-list').innerHTML=state.settings.shares.length?state.settings.shares.map((p,i)=>`<div class="share-item">${icon('folder')}<code>${esc(p)}</code><button type="button" data-remove-share="${i}" title="Dejar de compartir esta carpeta">×</button></div>`).join(''):'<p class="no-shares">Aún no compartes ninguna carpeta. Tus archivos permanecen privados hasta que añadas una.</p>';}
async function browseUser(username){if(!state.status.isLoggedIn){toast('Conecta tu cuenta para explorar usuarios.');return;}state.browseUser=username;showView('browse');$('browse-title').textContent=`La colección de ${username}`;$('browse-results').innerHTML=empty('Abriendo su colección…','El usuario debe estar conectado y permitir explorar sus archivos.','folder');try{state.browse=await api('browse',{username});if(!Array.isArray(state.browse))throw Error('No se pudo leer esta colección.');state.browse=state.browse.filter(d=>(d.files||[]).some(isAudio));browseRows=[];$('browse-results').innerHTML=state.browse.map((d,i)=>{const files=(d.files||[]).filter(isAudio).map(f=>({...f,username,filename:String(f.filename).includes('\\')?f.filename:`${d.name}\\${f.filename}`}));if(!files.length)return '';const start=browseRows.length;browseRows.push(...files);return `<details class="browse-folder"><summary>${esc(d.name)} <span class="muted">· ${files.length} archivos</span></summary><button class="button secondary" data-folder-download="${i}">${icon('download')}Descargar carpeta</button>${resultTable(files.slice(0,500),true).replace(/data-download="(\d+)"/g,(_m,n)=>`data-download="${start+Number(n)}"`)}</details>`;}).join('')||empty('No hay audio para mostrar.','Esta colección no contiene archivos de audio accesibles.','folder');}catch(e){$('browse-results').innerHTML=empty('No se pudo abrir la colección.',e.message,'folder');}}

document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
  if(b.dataset.window)return window.soul.window(b.dataset.window);
  if(b.dataset.view)return showView(b.dataset.view);
  if(b.dataset.format){state.format=b.dataset.format;document.querySelectorAll('[data-format]').forEach(x=>x.classList.toggle('selected',x===b));return renderResults();}
  if(b.dataset.filter){state.downloadFilter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('selected',x===b));return renderTransfers();}
  if(b.dataset.query)return search(b.dataset.query);
  if(b.dataset.suggest){$('query').value=b.dataset.suggest;$('query').focus();return;}
  if(b.dataset.user)return browseUser(b.dataset.user);
  if(b.dataset.download!==undefined){const row=(b.dataset.browseFile?browseRows:visibleRows)[Number(b.dataset.download)];if(row)return download([row],row.username,b);}
  if(b.dataset.cancel){await api('cancelDownload',{id:b.dataset.cancel,username:b.dataset.owner});return refreshTransfers();}
  if(b.dataset.removeShare!==undefined){state.settings.shares.splice(Number(b.dataset.removeShare),1);return renderShares();}
  if(b.dataset.folderDownload!==undefined){const d=state.browse[Number(b.dataset.folderDownload)];const files=(d.files||[]).filter(isAudio).map(f=>({...f,filename:String(f.filename).includes('\\')?f.filename:`${d.name}\\${f.filename}`}));return download(files,state.browseUser,b);}
  switch(b.id){
    case 'setup-account':case 'manage-shares':return showView('settings');
    case 'open-downloads':return await api('openDownloads');
    case 'open-data':return await api('openData');
    case 'source-link':return await api('source');
    case 'back-search':return showView('search');
    case 'connection-button':if(state.status.isLoggedIn){await api('disconnect');await refreshStatus();}else if(state.settings.username&&state.settings.hasPassword){b.disabled=true;await api('connect');toast('Conectando a Soulseek…');await refreshStatus();}else showView('settings');return;
    case 'stop-search':state.searchStopSent=true;await api('stopSearch',{id:state.searchId});return refreshResults();
    case 'recover-search':state.searchComplete=false;state.searchPollFailures=0;state.searchIssue='';state.searchStartedAt=Date.now();return refreshResults();
    case 'more-results':state.limit+=150;return renderResults();
    case 'pick-downloads':{const folder=await api('pickFolder');if(folder){state.settings.downloads=folder;$('download-path').textContent=folder;}return;}
    case 'add-share':{const folder=await api('pickFolder');if(folder&&!state.settings.shares.includes(folder)){state.settings.shares.push(folder);renderShares();}return;}
    case 'clear-errors':case 'clear-completed':{
      if(clearingCompleted)return;clearingCompleted=true;renderTransfers();
      try{const result=await api('clearDownloads',{kind:b.id==='clear-errors'?'errors':'completed'});toast(result.failed?'Se quitaron '+result.removed+' entradas; '+result.failed+' no se pudieron quitar.':'Lista limpiada. Tus archivos siguen en su carpeta.',!!result.failed);await refreshTransfers();}
      finally{clearingCompleted=false;renderTransfers();}return;
    }
    case 'clear-history':localStorage.removeItem('search-history');state.searches=[];renderHistory();return;
  }
}catch(err){toast(err.message,true);}finally{if(b.id==='connection-button')b.disabled=false;}});
$('search-form').addEventListener('submit',e=>{e.preventDefault();search($('query').value);});
$('free-only').addEventListener('change',e=>{state.freeOnly=e.target.checked;renderResults();});
$('quality').addEventListener('change',e=>{state.quality=Number(e.target.value);renderResults();});
$('sort').addEventListener('change',e=>{state.sort=e.target.value;renderResults();});
$('settings-form').addEventListener('submit',async e=>{e.preventDefault();if(state.downloads.some(active)&&!confirm('Hay descargas en curso. Guardar interrumpirá las transferencias. ¿Continuar?'))return;const button=$('save-settings');button.disabled=true;button.textContent='Guardando…';try{state.settings=await api('saveSettings',{...state.settings,username:$('username').value,password:$('password').value,remember:$('remember').checked,uploadLimit:Number($('upload-limit').value)});state.historyLoaded=false;$('password').value='';toast('Ajustes guardados. Pulsa Conectar a Soulseek para entrar.');await refreshStatus();renderSettings();}catch(err){toast(err.message,true);}finally{button.disabled=false;button.innerHTML='Guardar ajustes'+icon('check');}});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();showView('search');$('query').focus();$('query').select();}});

function previewData(){state.status={engineReady:true,isLoggedIn:true,username:'demo_listener'};state.settings.username='demo_listener';state.settings.hasPassword=true;state.query='Jazz';state.searchId='preview';state.searchComplete=true;$('query').value='Jazz';state.responses=[{username:'vinyl_archivist',hasFreeUploadSlot:true,uploadSpeed:4200000,queueLength:0,files:[{filename:'Colección Jazz\\Blue Hour\\01 - Evening Walk.mp3',extension:'mp3',bitRate:320,length:284,size:11400000},{filename:'Colección Jazz\\Blue Hour\\02 - After the Rain.mp3',extension:'mp3',bitRate:320,length:327,size:13100000}]},{username:'soul_collector',hasFreeUploadSlot:true,uploadSpeed:2800000,queueLength:0,files:[{filename:'Jazz Sessions\\Quiet Places\\01 - Sunday Morning.flac',extension:'flac',bitDepth:16,sampleRate:44100,length:246,size:28200000},{filename:'Jazz Sessions\\Quiet Places\\02 - Somewhere New.flac',extension:'flac',bitDepth:24,sampleRate:96000,length:314,size:48300000}]},{username:'record_room',hasFreeUploadSlot:false,uploadSpeed:1700000,queueLength:3,files:[{filename:'Night Jazz\\Late Sessions\\01 - City Lights.mp3',extension:'mp3',bitRate:320,length:258,size:10400000},{filename:'Night Jazz\\Late Sessions\\02 - Home Again.mp3',extension:'mp3',bitRate:256,length:302,size:9700000}]}];state.downloads=[{id:'demo',username:'vinyl_archivist',filename:'Blue Hour\\01 - Evening Walk.mp3',size:11400000,bytesTransferred:7400000,averageSpeed:1850000,state:'InProgress'},{id:'demo2',username:'soul_collector',filename:'Quiet Places\\01 - Sunday Morning.flac',size:28200000,bytesTransferred:28200000,state:'Completed, Succeeded'}];$('preview-label').hidden=false;renderStatus();renderResults();renderTransfers();}
async function init(){try{state.settings=await api('settings');renderHistory();renderResults();renderSettings();renderTransfers();if(state.settings.preview){previewData();return;}await refreshStatus();setInterval(refreshStatus,4000);setInterval(()=>{if(state.searchId&&!state.searchComplete)refreshResults();},2000);setInterval(()=>{if(state.status.engineReady)refreshTransfers();},4000);}catch(e){toast(e.message,true);$('status-text').textContent='No se pudo iniciar la interfaz.';}}
init();

if(window.soul.platform==='darwin'){document.getElementById('platform-label').textContent='macOS';document.querySelector('.nav .key').textContent='⌘ K';}
