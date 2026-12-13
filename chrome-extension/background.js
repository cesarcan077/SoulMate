'use strict';
function videoId(value){try{const url=new URL(value);if(url.protocol!=='https:'||!['www.youtube.com','m.youtube.com'].includes(url.hostname))return null;const id=url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.startsWith('/shorts/')?url.pathname.split('/')[2]:null;return /^[A-Za-z0-9_-]{11}$/.test(id||'')?id:null;}catch{return null;}}
function youtubeOrigin(value){try{const url=new URL(value);return url.protocol==='https:'&&['www.youtube.com','m.youtube.com'].includes(url.hostname)&&!url.username&&!url.password;}catch{return false;}}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message?.type!=='soulmate-download')return;
  // sender.url can retain the initial document URL after YouTube's internal navigation.
  // Authenticate the sender's origin, then validate the current URL captured by our content script.
  if(sender.id!==chrome.runtime.id||(sender.frameId!==undefined&&sender.frameId!==0)||!youtubeOrigin(sender.url||sender.tab?.url)||!youtubeOrigin(message.url)||videoId(message.url)!==message.id){respond({ok:false,error:'Abre un vídeo de YouTube para enviarlo a SoulMate.'});return;}
  (async()=>{
    try{
      const response=await fetch('http://127.0.0.1:17849/youtube',{method:'POST',headers:{'Content-Type':'application/json','X-SoulMate-Client':chrome.runtime.id},body:JSON.stringify({id:message.id}),signal:AbortSignal.timeout(25000)});
      const data=await response.json();respond(response.ok?data:{ok:false,error:data.error||'SoulMate no pudo añadir este vídeo.'});
    }catch{respond({ok:false,error:'No se pudo conectar. Abre o reinicia SoulMate y vuelve a pulsar +.'});}
  })();return true;
});
