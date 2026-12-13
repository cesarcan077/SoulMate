'use strict';
{
  let source='soulseek',videos=[],busy=false,lastQuery='',failure='',requestedLimit=30,kind='videos',requestSequence=0;
  const kindBar=document.createElement('div');kindBar.className='youtube-kinds';kindBar.hidden=true;kindBar.innerHTML='<span class="muted tiny">YouTube:</span><button type="button" class="chip selected" data-youtube-kind="videos" aria-pressed="true">Canciones / vídeos sueltos</button><button type="button" class="chip" data-youtube-kind="albums" aria-pressed="false">Listas</button>';document.querySelector('#view-search .filterbar').append(kindBar);
  const scButton=document.createElement('button');scButton.id='source-soundcloud';scButton.type='button';scButton.textContent='SoundCloud';$('source-description').before(scButton);
  const sourceLabel=()=>source==='soundcloud'?'SoundCloud':'YouTube';
  const originalRender=renderResults,originalStatus=renderStatus,originalEmpty=searchEmptyState;
  function switchSource(next){
    if(source!==next){requestSequence++;busy=false;videos=[];lastQuery='';failure='';}
    source=next;$('source-soundcloud').classList.toggle('selected',next==='soundcloud');kindBar.hidden=next!=='youtube';
    $('source-soulseek').classList.toggle('selected',next==='soulseek');$('source-youtube').classList.toggle('selected',next==='youtube');
    $('source-description').textContent=next==='soundcloud'?'Busca canciones o pega un enlace de SoundCloud para guardar MP3.':next==='youtube'?'Prioriza YouTube Music; completa con vídeos si faltan resultados.':'Busca archivos compartidos por la comunidad.';
    $('query').placeholder=next==='soundcloud'?'Artista, canción o enlace de SoundCloud…':next==='youtube'?'Busca una canción o un artista en YouTube…':'Artista, canción o álbum…';
    $('formats').hidden=next!=='soulseek';$('free-only').closest('label').hidden=next!=='soulseek';$('quality').hidden=next!=='soulseek';$('sort').hidden=next!=='soulseek';
    document.querySelector('#view-search .filterbar').classList.toggle('youtube-mode',next!=='soulseek');
    document.querySelector('.table-footer>span:last-child').textContent=next!=='soulseek'?'El audio convertido se guarda en tu carpeta de descargas.':'Las velocidades y la disponibilidad dependen de cada usuario.';
    renderStatus();renderResults();$('query').focus();
  }
  renderStatus=function(){originalStatus();if(source!=='soulseek'){$('search-button').disabled=busy;$('search-button').title='Buscar en '+sourceLabel();$('account-banner').hidden=true;}};
  renderResults=function(){if(source==='soulseek')return originalRender();renderVideos();};
  searchEmptyState=function(){const html=originalEmpty();return state.searchComplete&&!rowsFromResponses().length?html+'<div class="youtube-fallback"><span>También puedes buscar el audio en YouTube.</span><button id="youtube-fallback" class="button secondary">Buscar en YouTube '+icon('arrow')+'</button></div>':html;};

  function renderVideos(){
    const albums=source==='youtube'&&kind==='albums';
    $('stop-search').hidden=true;$('result-title').textContent=lastQuery?sourceLabel()+' · «'+lastQuery+'»':albums?'Busca discos y listas en YouTube':'Busca directamente en '+sourceLabel();
    $('result-meta').textContent=busy?'Buscando…':videos.length?videos.length+(albums?' discos / listas':source==='soundcloud'?' canciones':' vídeos'):'';$('visible-count').textContent='';
    if(busy&&!videos.length){$('results').innerHTML=empty('Buscando en '+sourceLabel()+'…',albums?'Consultando álbumes y listas de reproducción.':'Consultando las coincidencias de '+sourceLabel()+'.','search');return;}
    if(failure){$('results').innerHTML=empty('No se pudo consultar '+sourceLabel()+'.',failure,'search');return;}
    if(!videos.length){$('results').innerHTML=empty(lastQuery?'No hay coincidencias.':albums?'Encuentra el disco completo.':'Otra forma de encontrar tu música.',lastQuery?'Prueba con el nombre del artista y la canción.':albums?'Escribe el artista y el álbum para ver sus listas de canciones.':'Escribe una canción o un artista y elige el audio que quieras guardar en MP3.','note');return;}
    $('results').innerHTML='<div class="table-wrap youtube-results"><table class="search-results-table"><thead><tr><th>'+(albums?'DISCO / LISTA':source==='soundcloud'?'CANCIÓN':'VÍDEO')+'</th><th>FUENTE</th><th>'+(albums?'TIPO':'DURACIÓN')+'</th><th>CANAL</th><th>CALIDAD DE ORIGEN / SALIDA</th><th></th></tr></thead><tbody>'+videos.map(v=>'<tr><td><div class="file-cell"><span class="file-icon">'+icon(albums?'folder':'play')+'</span><span class="file-text"><span class="file-name" title="'+esc(v.title)+'">'+esc(v.title)+'</span><span class="file-dir">'+(v.catalog==='music'?'YouTube Music':sourceLabel())+'</span></span></div></td><td>'+sourceBadge(source)+'</td><td>'+(albums?'Lista':duration(Math.round(v.duration)))+'</td><td><span class="video-channel">'+esc(v.channel)+'</span></td><td>'+sourceQualityCell(v,source)+'</td><td><button class="download-button" '+(albums?'data-youtube-album':'data-youtube-download')+'="'+esc(v.id)+'">'+icon(albums?'folder':'download')+(albums?'Ver lista':'Guardar MP3')+'</button></td></tr>').join('')+'</tbody></table></div><p class="youtube-note">Para uso DJ: el bitrate declarado no certifica un máster original. YouTube se convierte a MP3 y puede partir de audio con pérdida.</p>'+(requestedLimit<300?'<div class="youtube-load-more"><button id="youtube-more" class="button secondary" '+(busy?'disabled':'')+'>'+(busy?'Cargando…':'Cargar 30 resultados más')+' '+icon('plus')+'</button><span>'+videos.length+' resultados cargados</span></div>':'');
  }


  async function searchVideos(query,more=false){
    query=String(query||'').trim();if(!query||busy)return;
    const scroll=document.querySelector('main').scrollTop;
    if(more){requestedLimit=Math.min(300,requestedLimit+30);}else{requestedLimit=30;videos=[];showView('search');switchSource(source==='soundcloud'?'soundcloud':'youtube');}
    lastQuery=query;failure='';busy=true;renderStatus();renderVideos();
    const requestSource=source,request=++requestSequence,requestKind=source==='youtube'?kind:'videos';
    try{const found=await api(requestSource==='soundcloud'?'soundcloudSearch':'youtubeSearch',{query,limit:requestedLimit,kind:requestKind});if(source===requestSource&&request===requestSequence)videos=found.sort((a,b)=>batchCore.editionScore(b)-batchCore.editionScore(a));}catch(e){if(source===requestSource&&request===requestSequence){if(more){toast(e.message,true);}else{videos=[];failure=e.message;}}}finally{if(request!==requestSequence)return;busy=false;renderStatus();renderResults();if(more)document.querySelector('main').scrollTop=scroll;}
  }

  $('source-soulseek').addEventListener('click',()=>switchSource('soulseek'));
  $('source-soundcloud').addEventListener('click',()=>switchSource('soundcloud'));
  $('source-youtube').addEventListener('click',()=>switchSource('youtube'));
  $('search-form').addEventListener('submit',e=>{if(source!=='soulseek'){e.preventDefault();e.stopImmediatePropagation();searchVideos($('query').value);}},true);
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b||window.multiSearch?.active())return;
    if(b.dataset.youtubeKind){e.stopImmediatePropagation();setYouTubeKind(b.dataset.youtubeKind);const query=$('query').value.trim();if(query)return searchVideos(query);return renderVideos();}
    if(b.dataset.youtubeAlbum){e.stopImmediatePropagation();return window.albumBrowser.openYouTube(b.dataset.youtubeAlbum);}
    if(b.id==='youtube-more'){e.stopImmediatePropagation();return searchVideos(lastQuery,true);}
    if(b.id==='youtube-fallback'){e.stopImmediatePropagation();switchSource('youtube');return searchVideos($('query').value||state.query);}
    if(source!=='soulseek'&&b.dataset.query){e.preventDefault();e.stopImmediatePropagation();$('query').value=b.dataset.query;return searchVideos(b.dataset.query);}
    if(b.dataset.youtubeDownload){
      e.stopImmediatePropagation();b.disabled=true;
      try{const job=await api(source==='soundcloud'?'soundcloudDownload':'youtubeDownload',{id:b.dataset.youtubeDownload});toast(String(job.state).includes('Succeeded')?'Este MP3 ya está descargado.':'Audio añadido a Descargas. Se convertirá a MP3 automáticamente.');await refreshTransfers();}catch(error){toast(error.message,true);}finally{b.disabled=false;}
    }
  },true);
  function setYouTubeKind(next){
    if(!['videos','albums'].includes(next))return;
    requestSequence++;busy=false;kind=next;videos=[];lastQuery='';failure='';requestedLimit=30;
    document.querySelectorAll('[data-youtube-kind]').forEach(button=>{const selected=button.dataset.youtubeKind===kind;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));});
  }
  window.sourceSearch={switchSource,getYouTubeKind:()=>kind,setYouTubeKind,showYouTubeFilter:enabled=>{kindBar.hidden=!enabled;}};
  const originalLabel=stateLabel;
  stateLabel=function(t){if(['youtube','soundcloud'].includes(t.source)&&active(t))return t.phase||'Procesando audio';return originalLabel(t);};
}
