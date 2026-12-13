'use strict';
(()=>{
  const dictionary=window.soulmateEnglish||{};let language=localStorage.getItem('soulmate-language')==='en'?'en':'es';
  const originals=new WeakMap(),attributes=new WeakMap();let scheduled=false;
  const protectedSelector='script,style,textarea,input,[data-no-translate],.file-name,.file-dir,.video-channel,.user-link,.history-query,.room-message,.room-choice strong,.member strong,.upload-recipient strong,#room-title,#private-recipient';
  const patterns=[
    [/^Resultados de «(.*)»$/,(_,q)=>'Results for “'+q+'”'],
    [/^Conectado como (.*) · (\d+) descargas en curso$/,(_,u,n)=>'Connected as '+u+' · '+n+' active downloads'],
    [/^Fuentes activas: (.*)\. Se buscan a la vez\.$/,(_,s)=>'Active sources: '+s+'. Searching simultaneously.'],
    [/^Buscar en (.*)$/,(_,s)=>'Search '+s],
    [/^Buscando en (.*)…$/,(_,s)=>'Searching '+s+'…'],
    [/^Consultando las coincidencias de (.*)\.$/,(_,s)=>'Looking up matches on '+s+'.'],
    [/^No se pudo consultar (.*)\.$/,(_,s)=>'Could not search '+s+'.'],
    [/^(\d+) archivos · (\d+) usuarios( · Buscando…)?$/,(_,n,u,b)=>n+' files · '+u+' users'+(b?' · Searching…':'')],
    [/^(\d+) resultados( · Buscando…)?$/,(_,n,b)=>n+' results'+(b?' · Searching…':'')],
    [/^(\d+) de (\d[\d.,]*) resultados$/,(_,a,b)=>a+' of '+b+' results'],
    [/^(\d+) canciones añadidas a Descargas\.$/,(_,n)=>n+' songs added to Downloads.'],
    [/^(\d+) archivos añadidos a la cola\.$/,(_,n)=>n+' files added to the queue.'],
    [/^(\d+) salas disponibles$/,(_,n)=>n+' rooms available'],
    [/^(\d+) usuarios( · Dentro)?( · Privada)?$/,(_,n,a,b)=>n+' users'+(a?' · Joined':'')+(b?' · Private':'')],
    [/^Chats privados( \(\d+\))?$/,(_,n)=>'Private chats'+(n||'')],
    [/^Privado con (.*)$/,(_,n)=>'Private chat with '+n],
    [/^La colección de (.*)$/,(_,n)=>n+"’s collection"],
    [/^(Lista detenida|Procesando…|Pausando…) · (\d+) en cola · (\d+) descargando · (\d+) completadas \/ (\d+) canciones$/,(_,s,a,b,c,d)=>(dictionary[s]||s)+' · '+a+' queued · '+b+' downloading · '+c+' completed / '+d+' songs'],
    [/^(En cola|Descargando|Completada|Cancelada|Error|Pendiente|Buscando|Revisar|Preparando descarga)(.*)$/,(_,s,rest)=>(dictionary[s]||s)+rest],
    [/^Quitar completadas( \(\d+\))?$/,(_,n)=>'Clear completed'+(n||'')],
    [/^Quitar con errores( \(\d+\))?$/,(_,n)=>'Clear errors'+(n||'')],
    [/^Descargar (\d+) canciones$/,(_,n)=>'Download '+n+' songs'],
    [/^(\d+) canciones$/,(_,n)=>n+' songs'],
    [/^(\d+) vídeos$/,(_,n)=>n+' videos'],
    [/^(\d+) discos \/ listas$/,(_,n)=>n+' albums / playlists'],
    [/^Soulseek · Lista$/,()=> 'Soulseek · Ready'],[/^YouTube · Lista$/,()=> 'YouTube · Ready'],[/^SoundCloud · Lista$/,()=> 'SoundCloud · Ready'],
    [/^● Disponible$/,()=> '● Available'],[/^◷ Cola: (\d+)$/,(_,n)=>'◷ Queue: '+n]
  ];
  function translate(raw){if(language!=='en')return raw;const value=raw.trim();let result=dictionary[value];if(result===undefined)for(const [pattern,replacement] of patterns)if(pattern.test(value)){result=value.replace(pattern,replacement);break;}return result===undefined?raw:raw.replace(value,result);}
  const spain='<svg viewBox="0 0 24 16" aria-hidden="true"><path fill="#aa151b" d="M0 0h24v16H0z"/><path fill="#f1bf00" d="M0 4h24v8H0z"/></svg>';
  const usa='<svg viewBox="0 0 24 16" aria-hidden="true"><path fill="#fff" d="M0 0h24v16H0z"/><path stroke="#b22234" stroke-width="1.3" d="M0 .7h24M0 3.2h24M0 5.7h24M0 8.2h24M0 10.7h24M0 13.2h24M0 15.7h24"/><path fill="#3c3b6e" d="M0 0h11v8H0z"/><path fill="#fff" d="M2 1h1v1H2zm3 0h1v1H5zm3 0h1v1H8zM2 4h1v1H2zm3 0h1v1H5zm3 0h1v1H8zM2 6h1v1H2zm3 0h1v1H5zm3 0h1v1H8z"/></svg>';
  function picker(){const box=document.createElement('div');box.className='language-picker';box.dataset.noTranslate='';box.setAttribute('aria-label','Español / English');for(const [lang,flag,label] of [['es',spain,'Español'],['en',usa,'English']]){const button=document.createElement('button');button.type='button';button.dataset.language=lang;button.title=label;button.setAttribute('aria-label',label);button.innerHTML=flag+'<span>'+lang.toUpperCase()+'</span>';button.onclick=()=>setLanguage(lang);box.append(button);}return box;}
  function apply(){
    scheduled=false;document.documentElement.lang=language;
    document.querySelectorAll('dialog:not(#about-dialog)').forEach(dialog=>{if(!dialog.querySelector('.language-picker'))dialog.prepend(picker());});
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;
    while((node=walker.nextNode())){if(!node.nodeValue.trim()||node.parentElement?.closest(protectedSelector))continue;let item=originals.get(node);if(!item||node.nodeValue!==item.last)item={raw:node.nodeValue,last:node.nodeValue};const value=translate(item.raw);item.last=value;originals.set(node,item);if(node.nodeValue!==value)node.nodeValue=value;}
    document.querySelectorAll('[placeholder],[title],[aria-label]').forEach(el=>{if(el.closest(protectedSelector))return;let saved=attributes.get(el)||{};for(const name of ['placeholder','title','aria-label']){const raw=el.getAttribute(name);if(raw===null)continue;let item=saved[name];if(!item||item.last!==raw)item={raw,last:raw};const value=translate(item.raw);item.last=value;saved[name]=item;if(raw!==value)el.setAttribute(name,value);}attributes.set(el,saved);});
    document.querySelectorAll('[data-language]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.language===language)));
  }
  function schedule(){if(!scheduled){scheduled=true;queueMicrotask(apply);}}
  function setLanguage(next){if(!['es','en'].includes(next))return;language=next;localStorage.setItem('soulmate-language',language);apply();window.soul.call('setLanguage',{language}).catch(()=>{});}
  document.querySelector('.titlebar').append(picker());
  new MutationObserver(records=>{if(records.some(r=>r.type==='childList'||r.type==='characterData'||['placeholder','title','aria-label'].includes(r.attributeName)))schedule();}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','title','aria-label']});
  window.soulmateI18n={setLanguage,getLanguage:()=>language,apply,translate};apply();
})();
