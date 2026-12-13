'use strict';
{
  const nav=document.createElement('button');nav.className='nav';nav.dataset.view='batch';nav.textContent='Lista automática';document.querySelector('.sidebar nav').append(nav);nav.onclick=()=>showView('batch');
  const panel=document.createElement('section');panel.id='view-batch';panel.className='view';panel.hidden=true;
  panel.innerHTML='<div class="section-heading"><div><h1>Lista automática</h1><p class="subtitle">Una canción por línea. Incluye el artista. Prioridad Explicit; las versiones Clean se dejan para revisión.</p></div></div><div class="settings-card"><label for="batch-input">Canción — Artista</label><textarea id="batch-input" rows="9" placeholder="Título — Artista" style="width:100%;margin:14px 0;padding:12px;background:#10141a;color:#d0ddf0;border:1px solid #2e3b4c;border-radius:6px"></textarea><div style="display:flex;gap:20px;flex-wrap:wrap" aria-label="Fuentes de descarga"><label class="check-line"><input id="batch-soulseek" type="checkbox" checked>Soulseek</label><label class="check-line"><input id="batch-youtube" type="checkbox">YouTube</label><label class="check-line"><input id="batch-soundcloud" type="checkbox">SoundCloud</label></div><label class="check-line"><input id="batch-explicit" type="checkbox" checked>Hip-hop / urbana: exigir Explicit confirmada</label><p class="form-note">Activa una o varias fuentes. Se prueban en orden: Soulseek → YouTube → SoundCloud, hasta encontrar una coincidencia.</p><p class="form-note">Solo se eligen coincidencias que contengan las palabras del título y artista. Usa contenido con permiso de descarga. Pausar permite reanudar. Cancelar detiene la lista y Borrar la vacía para añadir otra. Las descargas ya enviadas continúan; puedes cancelarlas en Descargas.</p><div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:18px"><button id="batch-load" class="button secondary">Preparar lista</button><button id="batch-start" class="button primary">Iniciar / Reanudar</button><button id="batch-pause" class="button secondary" disabled>Pausar</button><button id="batch-cancel" class="button secondary" disabled>Cancelar lista</button><button id="batch-clear" class="button secondary">Borrar lista</button></div></div><p id="batch-summary" role="status"></p><div id="batch-items"></div>';
  document.querySelector('main').append(panel);
  let items=[],running=false,paused=false,activeRun=null;
  try{const saved=JSON.parse(localStorage.getItem('batch-queue')||'[]');if(Array.isArray(saved))items=saved.filter(x=>typeof x.query==='string').map(x=>({...x,status:x.status==='Buscando'?'Pendiente':x.status==='Preparando descarga'?'Revisar':x.status}));}catch{}
  function render(){localStorage.setItem('batch-queue',JSON.stringify(items));$('batch-load').disabled=running;$('batch-cancel').disabled=!running&&!items.some(x=>x.status==='Pendiente');$('batch-clear').disabled=!running&&!items.length&&!$('batch-input').value;$('batch-start').disabled=running||!items.some(x=>x.status==='Pendiente');$('batch-pause').disabled=!running||paused;$('batch-input').disabled=running;$('batch-explicit').disabled=running;for(const source of ['soulseek','youtube','soundcloud'])$('batch-'+source).disabled=running;$('batch-summary').textContent=(running?(paused?'Pausando…':'Procesando…'):'Lista detenida')+' · '+items.filter(x=>x.status==='En cola').length+' en cola · '+items.filter(x=>x.status==='Descargando').length+' descargando · '+items.filter(x=>x.status==='Completada').length+' completadas / '+items.length+' canciones';$('batch-items').replaceChildren(...items.map(x=>{const row=document.createElement('div');row.className='transfer-row';const title=document.createElement('span');title.className='transfer-main';title.textContent=x.query;const status=document.createElement('span');status.textContent=x.status+(x.status==='Descargando'&&x.progress!==null&&x.progress!==undefined?' '+x.progress+'%':'')+(x.detail?' · '+x.detail:'');row.append(title,status);return row;}));}
  const wait=()=>new Promise(resolve=>setTimeout(resolve,750));
  const live=run=>activeRun===run&&!run.cancelled;
  function stopSearch(run){if(run?.id)api('stopSearch',{id:run.id}).catch(()=>{});}
  function stopRun(mode){
    const run=activeRun;if(run)run.cancelled=true;
    activeRun=null;running=false;paused=false;stopSearch(run);
    for(const item of items){
      if(item.status==='Preparando descarga'){item.status='Revisar';item.detail='Solicitud enviada; comprueba Descargas antes de repetirla';}
      else if(item.status==='Buscando'||item.status==='Pendiente')item.status=mode==='pause'?'Pendiente':'Cancelada';
    }
    if(mode==='clear'){items=[];$('batch-input').value='';}
    render();
  }
  async function lookup(query,run){
    try{
      const search=await api('search',{query});run.id=search.id;
      if(!live(run))return null;
      const start=Date.now();let stopped=false;
      while(live(run)&&Date.now()-start<35000){
        const r=await api('results',{id:run.id});if(!live(run))return null;
        if(r.isComplete&&!(r.responseCount>0&&!r.responses?.length)){run.cleanDetected=batchCore.fileCandidates(query,r.responses||[]).some(item=>batchCore.edition(item)==='clean');return batchCore.select(query,r.responses||[])||null;}
        if(!stopped&&Date.now()-start>=12000){stopSearch(run);stopped=true;}
        await wait();
      }
      if(live(run))throw Error('La búsqueda no ha terminado a tiempo');return null;
    }finally{stopSearch(run);run.id=null;}
  }
  $('batch-load').onclick=()=>{if(running)return;const parsed=batchCore.parse($('batch-input').value);if(parsed.length>500)return toast('Añade como máximo 500 canciones por lista.',true);if(parsed.some(x=>x.query.length>200))return toast('Cada línea debe tener como máximo 200 caracteres.',true);items=parsed;render();};
  $('batch-pause').onclick=()=>stopRun('pause');
  $('batch-cancel').onclick=()=>stopRun('cancel');
  $('batch-clear').onclick=()=>stopRun('clear');
  $('batch-input').oninput=()=>{$('batch-clear').disabled=!running&&!items.length&&!$('batch-input').value;};
  $('batch-start').onclick=async()=>{
    if(running||!items.some(x=>x.status==='Pendiente'))return;
    if(state.settings?.preview)return toast('La demostración no realiza descargas.');
    const sources=['soulseek','youtube','soundcloud'].filter(source=>$('batch-'+source).checked);
    if(!sources.length)return toast('Selecciona al menos una fuente.',true);
    if(sources.includes('soulseek')&&!state.status.isLoggedIn)return toast('Conecta Soulseek o desmarca esa fuente.',true);
    const run={cancelled:false,id:null,requireExplicit:$('batch-explicit').checked};activeRun=run;running=true;paused=false;render();
    try{
      for(const item of items){
        if(!live(run))break;if(item.status!=='Pendiente')continue;
        item.status='Buscando';render();
        try{
          run.cleanDetected=false;
          let file=sources.includes('soulseek')?await lookup(item.query,run):null;if(!live(run))return;
          let video,videoSource;
          if(!file||batchCore.edition(file)!=='explicit')for(const source of sources.filter(s=>s!=='soulseek')){
            const videos=await api(source+'Search',{query:item.query,limit:30,kind:'videos'});if(!live(run))return;
            const candidates=batchCore.videoCandidates(item.query,videos);
            if(candidates.some(item=>batchCore.edition(item)==='clean'))run.cleanDetected=true;
            const candidate=batchCore.selectVideo(item.query,videos);
            if(candidate&&(!file&&!video||batchCore.editionScore(candidate)>batchCore.editionScore(file||video))){file=null;video=candidate;videoSource=source;}
            if(batchCore.edition(file||video||'')==='explicit')break;
          }
          if((!file&&!video)||((run.requireExplicit||run.cleanDetected)&&batchCore.edition(file||video)!=='explicit')){item.status='Revisar';item.detail=run.requireExplicit||run.cleanDetected?'No se ha encontrado una versión Explicit confirmada':'Sin coincidencia clara';continue;}
          item.status='Preparando descarga';render();
          const result=file?await api('download',{username:file.username,files:[{filename:file.filename,size:file.size}]}):await api(videoSource+'Download',{id:video.id});
          if(!live(run))return;
          if(result?.failed?.length)throw Error('El motor rechazó la descarga');
          item.transfer=file?{username:file.username,filename:file.filename,size:file.size}:{id:result.id,username:result.username||(videoSource==='soundcloud'?'SoundCloud':'YouTube')};
          item.status='En cola';item.detail=file?'Soulseek · MP3':videoSource==='soundcloud'?'SoundCloud · MP3':'YouTube · MP3';if(!file)batchCore.sync([item],[result]);
        }catch(e){if(!live(run))return;item.status='Error';item.detail=e.message;}
        finally{if(live(run))render();}
      }
    }finally{if(live(run)){activeRun=null;running=false;render();refreshTransfers();}}
  };
  window.batchQueue={sync(transfers){if(batchCore.sync(items,transfers))render();}};
  render();
  refreshTransfers();
}
