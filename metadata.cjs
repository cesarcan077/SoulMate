const {executable}=require('./platform.cjs');
const fs=require('node:fs/promises'),path=require('node:path'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const exec=promisify(execFile),norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s*[-–]\s*topic$/,'').replace(/[^a-z0-9]+/g,' ').trim();
const text=s=>String(s||'').trim().slice(0,500);
const credit=r=>(r['artist-credit']||[]).map(a=>(a.name||a.artist?.name||'')+(a.joinphrase||'')).join('');
function identify(tags,filename){
 let title=tags.title,artist=tags.artist;
 const base=path.basename(filename,path.extname(filename)).replace(/^\d+[ ._-]+/,'');
 const split=String(title||base).match(/^(.+?)\s+[-–—]\s+(.+)$/);if(split&&(!artist||!title&&norm(artist)===norm(split[1]))){artist=artist||split[1];title=split[2];}
 return {title:text(title||base),artist:text(artist)};
}
function matchRecording(rows,known,duration){
 const matches=rows.filter(r=>Number(r.score)>=95&&!/\b(clean|censored|radio edit)\b/i.test(r.disambiguation||'')&&norm(r.title)===norm(known.title)&&norm(credit(r))===norm(known.artist)&&(!duration||!r.length||Math.abs(r.length/1000-duration)<4));
 const unique=[...new Map(matches.map(r=>[r.id,r])).values()];return unique.length===1?unique[0]:null;
}
let gate=Promise.resolve(),last=0;
function createMetadata({toolsDir,fetcher=fetch,runner=exec,wait=ms=>new Promise(r=>setTimeout(r,ms))}){
 const cache=new Map();
 async function get(url,json=true){
  if(url.startsWith('https://musicbrainz.org/')){const previous=gate;let unlock;gate=new Promise(r=>unlock=r);await previous;try{await wait(Math.max(0,1100-(Date.now()-last)));last=Date.now();return await request(url,json);}finally{unlock();}}
  return request(url,json);
 }
 async function request(url,json){const response=await fetcher(url,{headers:{'User-Agent':'SoulMate/1.0 (Windows music metadata client)','Accept':json?'application/json':'image/*'},signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('Metadatos no disponibles ('+response.status+')');if(json)return response.json();const reader=response.body.getReader(),chunks=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>5*1024*1024)throw Error('Portada demasiado grande');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}const data=Buffer.concat(chunks);if(!(data[0]===255&&data[1]===216)&&data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Portada no válida');return data;}
 async function lookup(known,duration){
  if(!known.artist||!known.title)return null;
  const key=norm(known.artist)+'|'+norm(known.title)+'|'+Math.round(duration||0);if(cache.has(key))return cache.get(key);
  const escape=s=>s.replace(/[+\-!(){}\[\]^"~*?:\\/]/g,' ');
  const url=new URL('https://musicbrainz.org/ws/2/recording/');url.search=new URLSearchParams({query:'recording:"'+escape(known.title)+'" AND artist:"'+escape(known.artist)+'"',fmt:'json',limit:'10'});
  const result=matchRecording((await get(url.href)).recordings||[],known,duration);if(cache.size>300)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
 }
 async function enrich(file,{cancelled=()=>false}={}){
  const suffix=path.extname(file).toLowerCase();if(!['.mp3','.m4a','.flac','.ogg','.opus','.wav'].includes(suffix))return {status:'review',message:'Formato sin etiquetas compatibles'};
  const temporary=path.join(path.dirname(file),'.soulmate-tags-'+require('node:crypto').randomUUID()+suffix),image=temporary+'.jpg';
  try{
   const {stdout}=await runner(executable(toolsDir,'ffprobe'),['-v','error','-show_format','-show_streams','-of','json',file],{windowsHide:true,timeout:20000,maxBuffer:2e6});const probe=JSON.parse(stdout);
   const tags=Object.fromEntries(Object.entries(probe.format?.tags||{}).map(([k,v])=>[k.toLowerCase(),v]));const known=identify(tags,file),updates={};
   if(!tags.title&&known.title)updates.title=known.title;if(!tags.artist&&known.artist)updates.artist=known.artist;
   const hasCover=(probe.streams||[]).some(s=>s.disposition?.attached_pic===1);let recording=null,release=null,cover=false,warning='';
   if(!tags.title||!tags.artist||!tags.album||!tags.date||!hasCover){
    try{recording=await lookup(known,Number(probe.format?.duration));if(recording){
     const releases=(recording.releases||[]).filter(r=>r.id&&(!tags.album||norm(r.title)===norm(tags.album)));
     const albumNames=new Set(releases.map(r=>norm(r.title)));if(albumNames.size===1)release=releases.find(r=>r.status==='Official')||releases[0];
     if(!tags.title)updates.title=recording.title;if(!tags.artist)updates.artist=credit(recording);
     if(release){if(!tags.album)updates.album=release.title;if(!tags.date&&release.date)updates.date=release.date;
      try{const detail=await get('https://musicbrainz.org/ws/2/release/'+release.id+'?inc=recordings+artist-credits&fmt=json');
       if(!tags.album_artist&&!tags.albumartist&&credit(detail))updates.album_artist=credit(detail);
       const tracks=(detail.media||[]).flatMap(m=>(m.tracks||[]).filter(t=>t.recording?.id===recording.id).map(t=>({track:t.number,disc:m.position})));
       if(tracks.length===1){if(!tags.track&&!tags.tracknumber)updates.track=tracks[0].track;if(!tags.disc&&!tags.discnumber)updates.disc=tracks[0].disc;}
      }catch{warning='Información de pista no disponible';}
     }
     updates.MUSICBRAINZ_TRACKID=recording.id;if(release)updates.MUSICBRAINZ_ALBUMID=release.id;
    }}catch{warning='MusicBrainz no disponible; se conservan los datos conocidos';}
   }
   if(!hasCover&&release&&/^[a-f0-9-]{36}$/.test(release.id)){try{await fs.writeFile(image,await get('https://coverartarchive.org/release/'+release.id+'/front-500',false));cover=true;}catch{warning=warning||'Portada no disponible';}}
   if(cancelled())return {status:'cancelled'};
   if(Object.keys(updates).length||cover){const args=['-nostdin','-v','error','-y','-i',file];if(cover)args.push('-i',image);args.push('-map','0','-map_metadata','0');if(cover)args.push('-map','1:v:0');args.push('-c','copy');if(cover)args.push('-disposition:v:0','attached_pic','-metadata:s:v:0','title=Album cover','-metadata:s:v:0','comment=Cover (front)');for(const [k,v]of Object.entries(updates))args.push('-metadata',k+'='+text(v));if(suffix==='.mp3')args.push('-id3v2_version','3');args.push(temporary);await runner(executable(toolsDir,'ffmpeg'),args,{windowsHide:true,timeout:60000,maxBuffer:1e6});if(!cancelled())await fs.rename(temporary,file);}
   return {status:warning||!['title','artist','album'].every(k=>tags[k]||updates[k])||!(hasCover||cover)?'review':'complete',message:warning||(!recording&&(!tags.album||!hasCover)?'Datos incompletos; sin coincidencia inequívoca en MusicBrainz':'Etiquetas guardadas'),musicbrainzId:recording?.id};
  }catch{return {status:'review',message:'No se pudieron completar las etiquetas; archivo conservado'};}
  finally{await fs.rm(temporary,{force:true}).catch(()=>{});await fs.rm(image,{force:true}).catch(()=>{});}
 }
 return {enrich,lookup};
}
module.exports={createMetadata,identify,matchRecording};
