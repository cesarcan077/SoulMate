'use strict';
{
  const names={soulseek:'Soulseek',youtube:'YouTube',soundcloud:'SoundCloud'};
  const selected=new Set(['soulseek']);let results={},rows=[],query='',sequence=0;
  const active=()=>selected.size>1;
  const baseRender=renderResults,baseStatus=renderStatus;
  let currentRequest=null;
  function stop(){sequence++;currentRequest?.stop();currentRequest=null;for(const result of Object.values(results))if(result.status==='Buscando')result.status='Detenida';}
  function buttons(){window.sourceSearch.showYouTubeFilter(selected.has('youtube'));for(const source of Object.keys(names)){$('source-'+source).classList.toggle('selected',selected.has(source));$('source-'+source).setAttribute('aria-pressed',String(selected.has(source)));$('source-'+source).title='Activar o desactivar '+names[source];}if(active()){$('source-description').textContent='Fuentes activas: '+[...selected].map(s=>names[s]).join(' + ')+'. Se buscan a la vez.';$('query').placeholder='Artista o canción · búsqueda simultánea';}}
  renderStatus=function(){baseStatus();if(active()){$('search-button').disabled=false;$('search-button').title='Buscar en las fuentes activas';$('account-banner').hidden=true;}};
  renderResults=function(){
    if(!active())return baseRender();
    const pending=Object.values(results).some(r=>r.status==='Buscando');$('stop-search').hidden=!pending;
    $('result-title').textContent=query?'Resultados de «'+query+'»':'Busca en varias fuentes';
    rows=Object.values(results).flatMap(r=>r.rows);
    $('result-meta').textContent=rows.length+' resultados'+(pending?' · Buscando…':'');$('visible-count').textContent='';
    let offset=0;
    $('results').innerHTML='<p class="youtube-note">Para uso DJ: el bitrate declarado no certifica un máster original. YouTube se convierte a MP3 y puede partir de audio con pérdida.</p>'+Object.entries(results).map(([source,result])=>{
      const heading='<h2 style="margin:24px 0 12px">'+names[source]+' · '+esc(result.status)+'</h2>';
      if(result.error)return heading+'<p class="subtitle">'+esc(result.error)+'</p>';
      if(!result.rows.length)return heading+'<p class="subtitle">'+(result.status==='Buscando'?'Buscando…':'Sin resultados.')+'</p>';
      return heading+'<div class="table-wrap youtube-results"><table class="search-results-table"><thead><tr><th>CANCIÓN / ARCHIVO</th><th>FUENTE</th><th>CALIDAD</th><th>USUARIO / ARTISTA</th><th>TAMAÑO / DURACIÓN</th><th></th></tr></thead><tbody>'+result.rows.map(row=>{
        const index=offset++,playlist=source==='youtube'&&row.kind==='albums';return '<tr><td><span class="file-name" title="'+esc(row.title)+'">'+esc(row.title)+'</span><span class="file-dir">'+(row.catalog==='music'?'YouTube Music':names[source])+'</span></td><td>'+sourceBadge(source)+'</td><td>'+(source==='soulseek'?'<span class="quality-badge" title="Bitrate declarado; origen no verificado">'+esc(ext(row).toUpperCase())+(row.bitRate?' '+esc(row.bitRate)+' kbps':'')+'</span><span class="quality-detail">Origen no verificado</span>':sourceQualityCell(row,source))+'</td><td>'+esc(row.channel)+'</td><td>'+(source==='soulseek'?humanBytes(row.size)+' / ':'')+(playlist?'—':duration(Math.round(row.duration||0)))+'</td><td><button class="download-button" data-multi-download="'+index+'">'+icon(playlist?'folder':'download')+(playlist?'Ver lista':'Descargar')+'</button></td></tr>';
      }).join('')+'</tbody></table></div>';
    }).join('')||empty('Elige tus fuentes y busca.','Puedes activar Soulseek, YouTube y SoundCloud a la vez.','search');
  };
  async function searchMany(value){
    value=String(value||'').trim();if(!value)return;if(state.settings?.preview)return toast('La demostración no realiza búsquedas.');
    stop();const current=sequence;query=value;results={};showView('search');saveHistory(query);
    const sources=[...selected].filter(source=>source!=='soulseek'||state.status.isLoggedIn);
    if(selected.has('soulseek')&&!state.status.isLoggedIn)results.soulseek={status:'Error',rows:[],error:'Conecta Soulseek para buscar en esta fuente.'};
    const offline=results.soulseek;
    const request=createMultiSearch({api,onUpdate:data=>{if(sequence!==current)return;results=offline?{soulseek:offline,...data}:data;renderResults();renderStatus();}});
    // Keep cancellation linked to this particular request, even after changing sources.
    currentRequest=request;
    await request.start(query,sources,{youtubeKind:window.sourceSearch.getYouTubeKind()});
    if(sequence===current){renderResults();renderStatus();}
  }
  document.addEventListener('submit',e=>{if(e.target.id==='search-form'&&active()){e.preventDefault();e.stopImmediatePropagation();searchMany($('query').value);}},true);
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    const source=Object.keys(names).find(s=>b.id==='source-'+s);
    if(source){
      e.preventDefault();e.stopImmediatePropagation();
      if(selected.has(source)&&selected.size===1)return toast('Mantén al menos una fuente activa.');
      stop();if(selected.has(source))selected.delete(source);else selected.add(source);
      results={};query='';
      if(selected.size===1)window.sourceSearch.switchSource([...selected][0]);
      else{window.sourceSearch.switchSource('soundcloud');}
      buttons();renderResults();renderStatus();return;
    }
    if(!active())return;
    if(b.dataset.youtubeKind){e.stopImmediatePropagation();stop();window.sourceSearch.setYouTubeKind(b.dataset.youtubeKind);results={};const value=$('query').value.trim();if(value)return searchMany(value);renderResults();return;}
    if(b.id==='stop-search'){e.stopImmediatePropagation();stop();renderResults();return;}
    if(b.dataset.query||b.dataset.suggest){e.stopImmediatePropagation();$('query').value=b.dataset.query||b.dataset.suggest;return searchMany($('query').value);}
    if(b.dataset.multiDownload!==undefined){
      e.stopImmediatePropagation();const row=rows[Number(b.dataset.multiDownload)];if(!row)return;if(row.source==='youtube'&&row.kind==='albums')return window.albumBrowser.openYouTube(row.id);b.disabled=true;
      try{if(row.source==='soulseek')await download([row],row.username,b);else{await api(row.source+'Download',{id:row.id});toast('Descarga MP3 añadida.');await refreshTransfers();}}catch(error){toast(error.message,true);}finally{b.disabled=false;}
    }
  },true);
  window.multiSearch={active};buttons();
}
