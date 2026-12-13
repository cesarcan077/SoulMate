'use strict';
{
  const modal=document.createElement('dialog');modal.id='album-dialog';modal.setAttribute('aria-labelledby','album-title');
  modal.innerHTML='<div class="album-heading"><div><p class="eyebrow accent">DESCARGA EL DISCO COMPLETO</p><h2 id="album-title">Canciones del disco</h2></div><button type="button" id="album-close" class="dialog-close" aria-label="Cerrar">×</button></div><p id="album-meta"></p><label class="check-line album-select-all"><input type="checkbox" id="album-all" checked>Seleccionar todas</label><div id="album-tracks"></div><p id="album-error" class="register-error" hidden></p><div class="dialog-actions"><button type="button" id="album-cancel" class="button secondary">Cancelar</button><button type="button" id="album-download" class="button primary">Descargar disco</button></div>';
  document.body.append(modal);
  let album=null,busy=false,loadSequence=0;
  const originalRender=renderResults;
  renderResults=function(){originalRender();document.querySelectorAll('#results [data-download]:not([data-browse-file])').forEach(button=>{const index=Number(button.dataset.download),file=visibleRows[index];if(!file||!/[\\/]/.test(file.filename))return;const more=document.createElement('button');more.type='button';more.className='album-row-button';more.dataset.albumIndex=index;more.innerHTML=icon('folder')+'Disco completo';button.after(more);});};
  function close(){if(!busy){loadSequence++;modal.close();}}
  $('album-close').addEventListener('click',close);$('album-cancel').addEventListener('click',close);modal.addEventListener('cancel',e=>{if(busy)e.preventDefault();else loadSequence++;});
  function selected(){return [...document.querySelectorAll('#album-tracks input:checked')].map(x=>Number(x.dataset.trackIndex));}
  function updateCount(){const count=selected().length;$('album-download').textContent='Descargar '+(album?.limited?'selección':'disco')+' · '+count+' canciones';$('album-download').disabled=busy||!count;$('album-all').checked=!!album&&count===album.tracks.length;}
  function showLoading(){if(modal.open)return false;loadSequence++;album=null;$('album-error').hidden=true;$('album-tracks').innerHTML='<div class="album-loading">Consultando las canciones…</div>';$('album-title').textContent='Abriendo el disco…';$('album-meta').textContent='';$('album-download').disabled=true;$('album-all').disabled=true;modal.showModal();return loadSequence;}
  function showAlbum(data){album=data;$('album-title').textContent=data.title;$('album-meta').textContent=(data.source==='youtube'?'YouTube · MP3':data.username)+' · '+data.tracks.length+' canciones'+(data.limited?' · Mostrando las primeras '+data.tracks.length:'');$('album-all').disabled=false;$('album-all').checked=true;$('album-tracks').innerHTML=data.tracks.map((t,i)=>'<label class="album-track"><input type="checkbox" checked data-track-index="'+i+'"><span class="track-number">'+String(i+1).padStart(2,'0')+'</span><span class="album-track-title">'+esc(t.title||basename(t.filename))+'</span><small>'+(data.source==='youtube'?duration(Math.round(t.duration||0)):humanBytes(t.size))+'</small></label>').join('');updateCount();}

  async function openSoulseek(index){
    const file=visibleRows[index];if(!file)return;
    if(!state.status.isLoggedIn){toast('Conecta tu cuenta de Soulseek para consultar el disco.');return;}
    const sequence=showLoading();if(!sequence)return;
    try{const remote=String(file.filename);const directory=remote.slice(0,Math.max(remote.lastIndexOf(String.fromCharCode(92)),remote.lastIndexOf('/')));const result=await api('album',{username:file.username,directory});if(!modal.open||sequence!==loadSequence)return;showAlbum({...result,tracks:result.files,limited:result.totalFiles>result.files.length});}
    catch(e){if(sequence!==loadSequence)return;$('album-title').textContent='No se pudo abrir el disco';$('album-tracks').innerHTML='';$('album-error').textContent=e.message;$('album-error').hidden=false;}
  }
  async function openYouTube(id){
    const sequence=showLoading();if(!sequence)return;
    try{const result=await api('youtubePlaylist',{id});if(!modal.open||sequence!==loadSequence)return;showAlbum(result);}
    catch(e){if(sequence!==loadSequence)return;$('album-title').textContent='No se pudo abrir la lista';$('album-tracks').innerHTML='';$('album-error').textContent=e.message;$('album-error').hidden=false;}
  }

  $('album-all').addEventListener('change',e=>{document.querySelectorAll('#album-tracks input').forEach(x=>x.checked=e.target.checked);updateCount();});$('album-tracks').addEventListener('change',updateCount);
  $('album-download').addEventListener('click',async()=>{if(!album||busy)return;const tracks=selected().map(index=>album.tracks[index]);if(!tracks.length)return;busy=true;updateCount();$('album-error').hidden=true;
    try{let failed=0;if(album.source==='youtube'){const result=await api('youtubeDownloadPlaylist',{id:album.id,ids:tracks.map(t=>t.id)});failed=result.failed?.length||0;}else{const result=await api('download',{username:album.username,files:tracks.map(t=>({filename:t.filename,size:t.size}))});failed=result.failed?.length||0;}if(failed)toast('Se han añadido las canciones disponibles. '+failed+' no se pudieron poner en cola.',true);else toast(tracks.length+' canciones añadidas a Descargas.');modal.close();showView('downloads');await refreshTransfers();}catch(e){$('album-error').textContent=e.message;$('album-error').hidden=false;}finally{busy=false;updateCount();}
  });
  document.addEventListener('click',e=>{const b=e.target.closest('[data-album-index]');if(b)openSoulseek(Number(b.dataset.albumIndex));});
  window.albumBrowser={openYouTube};
}
