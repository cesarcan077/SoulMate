'use strict';
(()=>{
  let host,button,message,current=null,scheduled=false;const pending=new Set();
  function id(){try{const url=new URL(location.href);const value=url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.startsWith('/shorts/')?url.pathname.split('/')[2]:null;return /^[A-Za-z0-9_-]{11}$/.test(value||'')?value:null;}catch{return null;}}
  function update(){
    scheduled=false;const next=id();if(!next){host?.remove();current=null;return;}
    if(!host){
      host=document.createElement('div');host.id='soulmate-youtube-extension';const shadow=host.attachShadow({mode:'closed'});
      const style=document.createElement('style');style.textContent=':host{position:fixed;right:24px;bottom:90px;z-index:2147483647;font-family:Arial,sans-serif}button{display:flex;align-items:center;gap:9px;background:#193454;color:#d8eaff;border:1px solid #94bff7;border-radius:24px;padding:12px 18px;box-shadow:0 4px 20px #0008;font:600 14px Arial;cursor:pointer}button:hover{background:#294e79}button:disabled{opacity:.7;cursor:wait}.plus{font-size:25px;line-height:18px}p{background:#142236;color:#e2edfc;border-radius:8px;padding:12px;max-width:280px;line-height:1.5;font-size:13px}p:empty{display:none}';
      button=document.createElement('button');button.type='button';button.title='Añadir audio MP3 a SoulMate';button.setAttribute('aria-label','Añadir este vídeo a las descargas MP3 de SoulMate');
      const plus=document.createElement('span');plus.className='plus';plus.textContent='+';const label=document.createElement('span');label.textContent='SoulMate';button.append(plus,label);
      message=document.createElement('p');message.setAttribute('role','status');message.setAttribute('aria-live','polite');
      shadow.append(style,button,message);
      button.addEventListener('click',async event=>{
        if(!event.isTrusted)return;const video=id();if(!video||pending.has(video))return;
        pending.add(video);button.disabled=true;message.textContent='Añadiendo a SoulMate…';
        try{const result=await chrome.runtime.sendMessage({type:'soulmate-download',id:video,url:location.href});if(id()===video)message.textContent=result?.ok?(result.completed?'Este MP3 ya está descargado.':'Añadida a la cola MP3 de SoulMate.'):result?.error||'No se pudo añadir la descarga.';}
        catch{if(id()===video)message.textContent='Recarga YouTube para activar la extensión.';}
        finally{pending.delete(video);if(id()===video)button.disabled=false;}
      });
    }
    if(!host.isConnected)document.documentElement.append(host);
    if(current!==next){current=next;message.textContent='';}button.disabled=pending.has(next);
  }
  function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(update);}}
  new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener('yt-navigate-finish',schedule);document.addEventListener('yt-page-data-updated',schedule);window.addEventListener('yt-navigate-finish',schedule);window.addEventListener('popstate',schedule);update();
})();
