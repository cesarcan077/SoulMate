const {executable}=require('./platform.cjs');
const {createMetadata}=require('./metadata.cjs');
const {audioQuality}=require('./audio-quality.cjs');
const fs=require('node:fs/promises');
const path=require('node:path');
const {publishNamedMp3}=require('./download-names.cjs');
const {spawn,execFile}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {validSoundCloudId,soundCloudTarget,soundCloudTracks}=require('./soundcloud.cjs');
const validVideo=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id);
const validPlaylist=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{12,128}$/.test(id);
function createYouTube({toolsDir,dataDir,downloadRoot,nodePath,provider='youtube',toolRunner,metadataService}){
  if(!['youtube','soundcloud'].includes(provider))throw Error('Fuente no válida');
  const isSoundCloud=provider==='soundcloud',label=isSoundCloud?'SoundCloud':'YouTube',prefix=isSoundCloud?'sc-':'yt-',validTrack=isSoundCloud?validSoundCloudId:validVideo;
  const exe=executable(toolsDir,'yt-dlp'),file=path.join(dataDir,provider+'-downloads.json');
  const choices=new Map(),playlists=new Map(),children=new Map();let jobs=[],writing=Promise.resolve(),running=false;
  const common=['--ignore-config','--no-playlist','--no-warnings','--socket-timeout','20','--extractor-retries','1','--js-runtimes','node:'+nodePath];
  const metadata=metadataService||(toolRunner?null:createMetadata({toolsDir}));
  const qualityCache=new Map();let qualityActive=0;
  async function quality(id){
    if(!validTrack(id)||!choices.has(id))throw Error('Selecciona una canción de los resultados.');
    const cached=qualityCache.get(id);if(cached&&cached.until>Date.now())return cached.promise;
    if(qualityActive>=3)throw Error('Consulta otras calidades cuando terminen las actuales.');
    qualityActive++;
    const promise=(async()=>{
      const output=await run(['--dump-single-json','--skip-download','--format','bestaudio',choices.get(id).url],{timeout:25000}).promise;
      const data=JSON.parse(output);if(String(data.id)!==String(id))throw Error('La fuente devolvió otra canción.');
      return audioQuality(data);
    })().catch(error=>{qualityCache.delete(id);throw error;}).finally(()=>qualityActive--);
    if(qualityCache.size>=300)qualityCache.delete(qualityCache.keys().next().value);
    qualityCache.set(id,{promise,until:Date.now()+600000});return promise;
  }
  function persist(){const data=JSON.stringify(jobs.slice(-200),null,2);writing=writing.catch(()=>{}).then(async()=>{await fs.mkdir(dataDir,{recursive:true});await fs.writeFile(file+'.tmp',data);await fs.rename(file+'.tmp',file);});return writing;}
  function run(args,{timeout=60000,onLine}={}){
    if(toolRunner)return toolRunner(args,{timeout,onLine});
    const child=spawn(exe,[...common,...args],{windowsHide:true,detached:process.platform!=='win32',env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},stdio:['ignore','pipe','pipe']});
    child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
    let output='',errors='',pending='';
    const promise=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{terminate(child);reject(Error(label+' ha tardado demasiado en responder. Vuelve a intentarlo.'));},timeout);
      child.stdout.on('data',buffer=>{const text=buffer.toString('utf8');output=(output+text).slice(-8_000_000);pending+=text;const lines=pending.split(/\r?\n/);pending=lines.pop();for(const line of lines)onLine?.(line);});
      child.stderr.on('data',buffer=>{errors=(errors+buffer.toString('utf8')).slice(-4000);});
      child.once('error',()=>{clearTimeout(timer);reject(Error('No se pudo iniciar yt-dlp. Comprueba la carpeta tools de la aplicación.'));});
      child.once('close',code=>{clearTimeout(timer);if(pending)onLine?.(pending);if(code===0)resolve(output);else reject(Error(friendlyError(errors)));});
    });
    return {child,promise};
  }
  function terminate(child){
    if(child.exitCode!==null||!child.pid)return;
    if(process.platform==='win32')execFile('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true},()=>{});
    else{try{process.kill(-child.pid,'SIGTERM');}catch{try{child.kill('SIGTERM');}catch{}}const timer=setTimeout(()=>{if(child.exitCode===null){try{process.kill(-child.pid,'SIGKILL');}catch{}}},3000);timer.unref();}
  }
  function friendlyError(text){
    if(/sign in|confirm.*bot|login required|cookies|PO Token/i.test(text))return label+' requiere identificación. Prueba otra coincidencia pública.';
    if(/private video|unavailable|removed|not available/i.test(text))return 'El vídeo ya no está disponible o no permite descargar audio.';
    if(/403|Forbidden|429|Too Many Requests/i.test(text))return label+' ha rechazado la descarga temporalmente. Prueba otra coincidencia o inténtalo más tarde.';
    return (text.split(/\r?\n/).filter(x=>x.startsWith('ERROR:')).pop()||'No se pudo obtener el audio de '+label+'.').slice(0,500);
  }
  async function ffmpeg(){for(const candidate of [executable(toolsDir,'ffmpeg'),'C:\\Program Files\\Jellyfin\\Server\\ffmpeg.exe','C:\\ffmpeg\\bin\\ffmpeg.exe']){try{await fs.access(candidate);return candidate;}catch{}}throw Error('No se encuentra FFmpeg para convertir a MP3.');}
  async function init(){try{jobs=JSON.parse(await fs.readFile(file,'utf8'));if(!Array.isArray(jobs))jobs=[];for(const job of jobs)if(!String(job.state).includes('Completed')){job.state='Completed, Errored';job.exception='La aplicación se cerró antes de terminar.';}}catch{} }
  async function search(query,limit=30,kind='videos'){
    if(typeof query!=='string'||!query.trim()||query.length>200)throw Error('Escribe un artista o una canción.');
    if(!Number.isInteger(limit)||limit<1||limit>300)throw Error('El límite de búsqueda debe estar entre 1 y 300 vídeos.');
    if(!['videos','albums'].includes(kind))throw Error('Tipo de búsqueda no válido.');
    if(isSoundCloud&&kind!=='videos')throw Error('SoundCloud admite canciones individuales.');
    const fetchResults=async(target,music=false)=>{
      const output=await run(['--flat-playlist','--dump-single-json','--skip-download','--playlist-end',String(limit),target],{timeout:music?30000:90000}).promise;
      let data;try{data=JSON.parse(output);}catch{throw Error('No se pudo leer la respuesta de '+label+'.');}
      if(isSoundCloud)return soundCloudTracks(data);
      return (data.entries||[]).filter(v=>v&&(kind==='albums'?validPlaylist(v.id):validVideo(v.id))&&v.live_status!=='is_live').map(v=>({id:v.id,kind,title:v.title||'Sin título',channel:v.channel||v.uploader||'YouTube',duration:Number(v.duration)||0,catalog:music?'music':'videos',url:kind==='albums'?'https://www.youtube.com/playlist?list='+v.id:'https://'+(music?'music':'www')+'.youtube.com/watch?v='+v.id}));
    };
    let videos;
    if(isSoundCloud)videos=await fetchResults(soundCloudTarget(query.trim(),limit));
    else if(kind==='albums')videos=await fetchResults('https://www.youtube.com/results?'+new URLSearchParams({search_query:query.trim(),sp:'EgIQAw=='}));
    else{
      let music=[];try{music=await fetchResults('https://music.youtube.com/search?'+new URLSearchParams({q:query.trim()})+'#songs',true);}catch{/* Public video search remains available if Music cannot answer. */}
      videos=[...new Map(music.map(track=>[track.id,track])).values()].slice(0,limit);
      if(videos.length<limit){
        try{const fallback=await fetchResults('ytsearch'+limit+':'+query.trim());const seen=new Set(videos.map(track=>track.id));for(const track of fallback){if(!seen.has(track.id)){videos.push(track);seen.add(track.id);}if(videos.length>=limit)break;}}
        catch(error){if(!videos.length)throw error;}
      }
    }
    for(const video of videos){if(kind==='albums')playlists.set(video.id,video);else choices.set(video.id,video);}
    return videos;
  }
  async function downloadVideo(id){
    if(isSoundCloud||!validVideo(id))throw Error('Vídeo de YouTube no válido.');
    const {promise}=run(['--dump-single-json','--skip-download','https://www.youtube.com/watch?v='+id],{timeout:20000});
    const data=JSON.parse(await promise);
    if(data.id!==id||data.is_live)throw Error('Selecciona un vídeo individual que no esté en directo.');
    choices.set(id,{id,title:data.title||'YouTube',channel:data.channel||data.uploader||'YouTube',duration:Number(data.duration)||0,url:'https://www.youtube.com/watch?v='+id});
    return download(id);
  }
  async function playlist(id){
    if(!validPlaylist(id)||!playlists.has(id))throw Error('Selecciona un disco o lista de los resultados.');
    const item=playlists.get(id);
    const {promise}=run(['--yes-playlist','--flat-playlist','--dump-single-json','--skip-download','--playlist-end','200',item.url],{timeout:90000});
    const data=JSON.parse(await promise);
    const tracks=(data.entries||[]).filter(v=>v&&validVideo(v.id)&&v.availability!=='private'&&v.availability!=='premium_only').map(v=>({id:v.id,title:v.title||'Sin título',channel:v.channel||v.uploader||item.channel,duration:Number(v.duration)||0,url:'https://www.youtube.com/watch?v='+v.id}));
    if(!tracks.length)throw Error('La lista no contiene vídeos públicos disponibles.');
    for(const track of tracks)choices.set(track.id,track);
    item.tracks=tracks;
    return {title:data.title||item.title,tracks,source:'youtube',id,limited:Number(data.playlist_count||data.n_entries||0)>tracks.length};
  }
  async function downloadPlaylist(id,ids){
    const item=playlists.get(id);
    if(!item?.tracks||!Array.isArray(ids)||!ids.length||ids.length>200)throw Error('Selecciona las canciones de un disco o lista.');
    const allowed=new Set(item.tracks.map(t=>t.id));
    if(ids.some(videoId=>!allowed.has(videoId)))throw Error('Hay canciones que no pertenecen a esta lista.');
    await ffmpeg();
    const queued=[],failed=[];
    for(const videoId of [...new Set(ids)]){try{queued.push(await download(videoId,item.title));}catch(e){failed.push({id:videoId,error:e.message});}}
    return {queued:queued.length,failed};
  }
  async function download(id,albumTitle=''){
    if(!validTrack(id)||!choices.has(id))throw Error('Selecciona uno de los vídeos de los resultados.');
    const root=downloadRoot();
    const albumFolder=albumTitle?'Album - '+String(albumTitle).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,100):'';
    const dir=path.join(root,label,albumFolder);
    const previous=jobs.find(j=>j.videoId===id&&j.directory===dir&&!/Errored|Cancelled/.test(j.state));if(previous)return previous;
    await ffmpeg();
    const video=choices.get(id);
    await fs.mkdir(dir,{recursive:true});
    const job={id:prefix+randomUUID(),videoId:id,source:provider,username:label,title:video.title,channel:video.channel,filename:video.title+'.mp3',size:0,bytesTransferred:0,averageSpeed:0,state:'Requested',phase:'En cola',requestedAt:new Date().toISOString(),url:video.url,downloadRoot:root,directory:dir};
    jobs.push(job);await persist();pump();return job;
  }
  function pump(){if(running)return;const job=jobs.find(j=>j.state==='Requested');if(job){running=true;processJob(job);}}
  async function processJob(job){
    job.state='InProgress';job.phase='Descargando audio';
    let finalFile='';
    const staging=isSoundCloud?null:path.join(job.directory,'.soulmate-tmp',job.id);
    const outputDir=staging||job.directory;
    try{
      const encoder=await ffmpeg();
      await fs.mkdir(outputDir,{recursive:true});
      const task=run(['--newline','--windows-filenames','--no-overwrites','--format','bestaudio/best','--extract-audio','--audio-format','mp3','--audio-quality','0','--embed-metadata','--embed-thumbnail','--convert-thumbnails','jpg','--ffmpeg-location',path.dirname(encoder),'--paths',outputDir,'--output',isSoundCloud?'%(title).180B [%(id)s].%(ext)s':'%(title).180B.%(ext)s','--progress-template','download:SM_PROGRESS:%(progress.downloaded_bytes)s:%(progress.total_bytes_estimate)s:%(progress.speed)s','--print','after_move:SM_FILE:%(filepath)j',job.url],{timeout:600000,onLine:line=>{
        if(line.startsWith('SM_PROGRESS:')){const [,bytes,total,speed]=line.split(':');job.bytesTransferred=Number(bytes)||job.bytesTransferred;job.size=Number(total)||Math.max(job.size,job.bytesTransferred);job.averageSpeed=Number(speed)||0;}
        if(line.includes('[ExtractAudio]'))job.phase='Convirtiendo a MP3';
        if(line.startsWith('SM_FILE:')){try{finalFile=JSON.parse(line.slice(8));}catch{}}
      }});
      children.set(job.id,task.child);await task.promise;
      if(job.state==='Completed, Cancelled')return;
      if(!finalFile||path.extname(finalFile).toLowerCase()!=='.mp3')throw Error('La conversión no generó un MP3.');
      let real=await fs.realpath(finalFile);const dir=await fs.realpath(outputDir),relative=path.relative(dir,real);
      if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw Error('Ruta de descarga no válida.');
      job.phase='Completando metadatos';
      if(metadata)job.metadata=await metadata.enrich(real,{cancelled:()=>job.state==='Completed, Cancelled'});
      if(job.state==='Completed, Cancelled')return;
      if(staging)real=await publishNamedMp3(real,job.directory);
      const stat=await fs.stat(real);job.localFilename=real;job.filename=path.basename(real);job.size=stat.size;job.bytesTransferred=stat.size;job.state='Completed, Succeeded';job.phase='Completada';job.endedAt=new Date().toISOString();job.averageSpeed=0;
    }catch(e){if(job.state!=='Completed, Cancelled'){job.state='Completed, Errored';job.exception=e.message;job.endedAt=new Date().toISOString();}}
    finally{children.delete(job.id);if(staging){const relative=path.relative(path.resolve(job.directory),path.resolve(staging));if(relative.startsWith('.soulmate-tmp'+path.sep)&&!relative.split(path.sep).includes('..'))await fs.rm(staging,{recursive:true,force:true}).catch(()=>{});}await persist();running=false;pump();}
  }
  async function cancel(id){const job=jobs.find(j=>j.id===id);if(!job)throw Error('No se encuentra la descarga.');if(String(job.state).includes('Completed'))return;job.state='Completed, Cancelled';job.endedAt=new Date().toISOString();const child=children.get(id);if(child)terminate(child);await persist();}
  function get(id){return jobs.find(j=>j.id===id);}
  function groups(){return jobs.length?[{username:label,directories:[{directory:label,files:jobs.map(({localFilename,downloadRoot,directory,...job})=>job)}]}]:[];}
  async function clear(errors=false){const before=jobs.length;jobs=jobs.filter(j=>{const s=String(j.state);return errors?(!s.includes('Completed')||s.includes('Succeeded')):!s.includes('Succeeded');});await persist();return before-jobs.length;}
  function stop(){for(const child of children.values())terminate(child);}
  return {init,search,quality,downloadVideo,playlist,downloadPlaylist,download,cancel,get,groups,clear,stop};
}
module.exports={createYouTube,validVideo};
