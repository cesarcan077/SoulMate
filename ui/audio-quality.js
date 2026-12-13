'use strict';
{
 const cache=new Map();
 const warning='El bitrate del flujo no demuestra que la grabación original no haya sido recodificada. Convertir a MP3 no mejora la calidad.';
 function content(source,id){
  const item=cache.get(source+':'+id);
  let label='Origen sin consultar';
  if(item?.pending)label='Consultando calidad…';
  else if(item?.data){const q=item.data;label=q.codec?String(q.codec).toUpperCase()+(q.bitrate?' ≈ '+Math.round(q.bitrate)+' kbps':' · bitrate desconocido')+(q.sampleRate?' · '+(q.sampleRate/1000)+' kHz':''):'Calidad no disponible';}
  else if(item?.error)label='No se pudo consultar';
  return '<span class="quality-badge">'+esc(label)+'</span><span class="quality-detail">MP3 recodificado · origen no verificado</span>'+(!item?.pending&&!item?.data?'<button type="button" class="text-button" data-quality-source="'+esc(source)+'" data-quality-id="'+esc(id)+'">Ver calidad</button>':'');
 }
 window.sourceQualityCell=(track,source)=>track.kind==='albums'?'Por canción':'<div class="source-quality" data-source="'+esc(source)+'" data-id="'+esc(track.id)+'" title="'+esc(warning)+'">'+content(source,track.id)+'</div>';
 function update(source,id){document.querySelectorAll('.source-quality').forEach(cell=>{if(cell.dataset.source===source&&cell.dataset.id===id)cell.innerHTML=content(source,id);});}
 document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-quality-id]');if(!button)return;
  event.preventDefault();event.stopImmediatePropagation();
  const {qualitySource:source,qualityId:id}=button.dataset,key=source+':'+id;
  if(cache.get(key)?.pending)return;
  cache.set(key,{pending:true});update(source,id);
  try{const data=await api(source+'Quality',{id});if(cache.size>500)cache.delete(cache.keys().next().value);cache.set(key,{data});}
  catch(error){cache.set(key,{error:true});toast(error.message,true);}
  update(source,id);
 },true);
}
