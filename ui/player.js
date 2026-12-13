'use strict';
{
  const el=document.createElement('section');
  el.className='mini-player';el.setAttribute('aria-label','Minirreproductor');
  el.innerHTML=`<audio id="mini-audio" preload="metadata"></audio><div class="mini-heading"><span>REPRODUCTOR</span><button id="mini-folder" disabled title="Mostrar canción en su carpeta" aria-label="Mostrar canción en su carpeta">${icon('folder')}</button></div><div class="mini-track"><div class="mini-cover">${icon('note')}</div><div><strong id="mini-title">Elige una canción</strong><small id="mini-artist">Reproduce una descarga completada</small></div></div><div class="mini-timeline"><input id="mini-seek" type="range" min="0" max="1000" step="1" value="0" disabled aria-label="Posición de reproducción"><div><span id="mini-position">0:00</span><span id="mini-duration">0:00</span></div></div><div class="mini-controls"><button id="mini-previous" disabled aria-label="Canción anterior" title="Anterior"><svg viewBox="0 0 24 24"><path d="M6 5v14m13-14L8 12l11 7z"/></svg></button><button id="mini-toggle" class="mini-toggle" disabled aria-label="Reproducir">${icon('play')}</button><button id="mini-next" disabled aria-label="Siguiente canción" title="Siguiente"><svg viewBox="0 0 24 24"><path d="M18 5v14M5 5l11 7L5 19z"/></svg></button><label class="mini-volume" title="Volumen"><svg viewBox="0 0 24 24"><path d="m3 9 4 0 5-4v14l-5-4H3zm13-1c3 2 3 6 0 8"/></svg><input id="mini-volume" type="range" min="0" max="1" step="0.01" value="0.7" aria-label="Volumen"></label></div><p id="mini-error" hidden></p>`;
  document.querySelector('.sidebar-bottom').prepend(el);
  const audio=$('mini-audio');let current=null,loading=false,scrubbing=false,pendingSeek=null;
  let volume=Number(localStorage.getItem('player-volume')??0.7);
  audio.volume=Number.isFinite(volume)?Math.max(0,Math.min(1,volume)):0.7;
  $('mini-volume').value=audio.volume;
  const clock=s=>{if(!Number.isFinite(s))return '0:00';return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');};
  function controls(){const selected=!!current;const queue=state.downloads.filter(succeeded);const index=queue.findIndex(t=>t.id===current?.id);$('mini-toggle').disabled=!selected||loading;$('mini-folder').disabled=!selected||loading;$('mini-previous').disabled=index<=0||loading;$('mini-next').disabled=index<0||index>=queue.length-1||loading;$('mini-toggle').innerHTML=icon(audio.paused?'play':'pause');$('mini-toggle').setAttribute('aria-label',audio.paused?'Reproducir':'Pausar');el.classList.toggle('playing',!audio.paused);}
  async function play(id,username){
    if(loading)return;
    if(current?.id===id){if(audio.paused)await audio.play();else audio.pause();return;}
    loading=true;scrubbing=false;pendingSeek=null;audio.pause();$('mini-error').hidden=true;controls();
    try{
      const track=await api('media',{id,username});current=track;$('mini-title').dataset.noTranslate='';$('mini-artist').dataset.noTranslate='';
      $('mini-title').textContent=track.title.replace(/\.[^.]+$/,'');$('mini-title').title=track.title;
      $('mini-artist').textContent=track.username;
      audio.src=track.url;audio.load();await audio.play();
    }catch(error){$('mini-error').textContent=error.message;$('mini-error').hidden=false;}
    finally{loading=false;controls();}
  }
  async function skip(step,automatic=false){const queue=state.downloads.filter(succeeded);const index=queue.findIndex(t=>t.id===current?.id);const target=queue[index+step];if(target)await play(target.id,target.username);else if(!automatic)toast('No hay más canciones completadas.');}
  $('mini-toggle').addEventListener('click',async()=>{try{if(audio.paused)await audio.play();else audio.pause();}catch{toast('No se pudo reproducir este formato. Prueba otro archivo.',true);}});
  $('mini-previous').addEventListener('click',()=>skip(-1));$('mini-next').addEventListener('click',()=>skip(1));
  $('mini-folder').addEventListener('click',async()=>{try{await api('revealDownload',{id:current.id,username:current.username});}catch(e){toast(e.message,true);}});
  $('mini-volume').addEventListener('input',e=>{audio.volume=Number(e.target.value);localStorage.setItem('player-volume',audio.volume);});
  const seek=$('mini-seek');
  seek.addEventListener('input',e=>{if(Number.isFinite(audio.duration)&&audio.duration>0){scrubbing=true;pendingSeek=audio.duration*Number(e.target.value)/1000;$('mini-position').textContent=clock(pendingSeek);}});
  seek.addEventListener('change',()=>{
    if(!Number.isFinite(audio.duration)||audio.duration<=0)return;
    pendingSeek=audio.duration*Number(seek.value)/1000;scrubbing=false;
    try{audio.currentTime=pendingSeek;}catch{pendingSeek=null;timeline();}
  });
  seek.addEventListener('pointercancel',()=>{scrubbing=false;pendingSeek=null;timeline();});
  function timeline(){const position=pendingSeek??audio.currentTime;$('mini-position').textContent=clock(position);$('mini-duration').textContent=clock(audio.duration);seek.disabled=!Number.isFinite(audio.duration)||audio.duration<=0;if(!scrubbing&&pendingSeek===null)seek.value=Number.isFinite(audio.duration)&&audio.duration?1000*audio.currentTime/audio.duration:0;}
  audio.addEventListener('seeked',()=>{if(scrubbing)return;pendingSeek=null;timeline();});
  audio.addEventListener('emptied',()=>{scrubbing=false;pendingSeek=null;timeline();});
  audio.addEventListener('timeupdate',timeline);audio.addEventListener('loadedmetadata',timeline);audio.addEventListener('durationchange',timeline);
  audio.addEventListener('play',controls);audio.addEventListener('pause',controls);audio.addEventListener('ended',()=>{controls();skip(1,true);});
  audio.addEventListener('error',()=>{$('mini-error').textContent='No se puede leer este audio o el formato no es compatible.';$('mini-error').hidden=false;controls();});
  document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
    if(b.dataset.playTransfer){await play(b.dataset.playTransfer,b.dataset.owner);}
    if(b.dataset.revealTransfer){b.disabled=true;await api('revealDownload',{id:b.dataset.revealTransfer,username:b.dataset.owner});}
  }catch(error){toast(error.message,true);}finally{if(b.dataset.revealTransfer)b.disabled=false;}});
  window.miniPlayer={play,sync:controls};
  // Keep previous/next available as transfers complete, without changing playback.
  setInterval(controls,4000);controls();
}
