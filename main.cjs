const {executable}=require('./platform.cjs');
const {createMetadata}=require('./metadata.cjs');
const {app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu, protocol} = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const {spawn} = require('node:child_process');
const {randomBytes} = require('node:crypto');
const {audioResponse}=require('./media-response.cjs');
const {pathToFileURL} = require('node:url');
const {registerAccount} = require('./registration.cjs');
const {resolveDownloadedFile,eventPath} = require('./local-media.cjs');
const {startBrowserBridge}=require('./browser-bridge.cjs');
const browserBridgeConfig=require('./browser-bridge-config.json');
let browserBridge;
const {createYouTube} = require('./youtube.cjs');
const {UploadLedger,roomName,roomMessage}=require('./community.cjs');
let uploadLedger;
const {albumFromDirectoryResponse} = require('./album-utils.cjs');
protocol.registerSchemesAsPrivileged([{scheme:'soul-audio',privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true}}]);
const mediaTokens=new Map();
const localFiles=new Map();
const preview = process.argv.includes('--preview');
const smoke = process.argv.includes('--smoke');
const smokeTrace=stage=>{if(smoke)require('node:fs').appendFileSync(path.join(__dirname,'smoke-trace.log'),stage+'\n');};
smokeTrace('main-loaded');
if(smoke)process.on('uncaughtException',e=>{require('node:fs').writeFileSync(path.join(__dirname,'smoke-error.txt'),e.stack||String(e));app.exit(1);});
if (smoke || preview) app.setPath('userData', path.join(__dirname, 'test-profile'));
let win, child, base, apiKey, starting, settings, password = '', engineError = '', generation = 0;
let registering=false;
let youtube,soundcloud;
const metadataService=createMetadata({toolsDir:path.join(__dirname,'tools')});
const metadataSeen=new Set(),metadataResults=new Map();let metadataQueue=Promise.resolve();
const metadataStarted=Date.now();
async function taggedDownloads(groups){
 for(const user of groups||[])for(const directory of user.directories||[])for(const file of directory.files||[]){
  const key=String(file.id);const stored=metadataResults.get(key);
  if(stored){file.metadata=stored.metadata;if(stored.size)file.size=file.bytesTransferred=stored.size;continue;}
  if(!String(file.state).includes('Completed')){metadataSeen.add(key);continue;}
  if(!String(file.state).includes('Succeeded')||(!metadataSeen.has(key)&&Date.parse(file.requestedAt||'')<metadataStarted)||(!metadataSeen.has(key)&&!file.requestedAt))continue;
  metadataResults.set(key,{metadata:{status:'pending',message:'Completando metadatos'}});
  metadataQueue=metadataQueue.catch(()=>{}).then(async()=>{
   try{
    const events=[];for(let offset=0;offset<5000;offset+=500){const page=await request('GET',`/events?offset=${offset}&limit=500`);events.push(...page);if(eventPath(page,file.id)||page.length<500)break;}
    const local=await resolveDownloadedFile(file,settings.downloads,events);
    const metadata=await metadataService.enrich(local);const size=(await fs.stat(local)).size;
    localFiles.set(file.id,local);metadataResults.set(key,{metadata,size});
    await fs.writeFile(path.join(dataDir(),'metadata-results.json'),JSON.stringify([...metadataResults].filter(([,v])=>v.size)));
   }catch{metadataResults.set(key,{metadata:{status:'review',message:'No se pudieron completar las etiquetas; archivo conservado'}});}
  });
  file.metadata=metadataResults.get(key).metadata;
 }
 return groups;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uiURL = pathToFileURL(path.join(__dirname, 'ui/index.html')).href;
app.setName('SoulMate');
// Keep the existing profile so the rename preserves credentials, queues and history.
if(!smoke&&!preview)app.setPath('userData',path.join(app.getPath('appData'),'Soul Modern'));
if(process.platform==='win32')app.setAppUserModelId('local.soulmate.desktop');
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_event,argv) => { if(win) { win.restore(); win.focus(); if(argv.includes('--reload-interface'))win.webContents.reload(); } });
const dataDir = () => app.getPath('userData');
const settingsPath = () => path.join(dataDir(), 'preferences.json');

async function loadSettings() {
  let stored = {};
  try { stored = JSON.parse(await fs.readFile(settingsPath(), 'utf8')); } catch(e) { if(e.code !== 'ENOENT') engineError='No se pudieron leer las preferencias. Revisa tu cuenta en Ajustes.'; }
  settings = {username: '', downloads: smoke ? path.join(dataDir(),'test-downloads') : path.join(app.getPath('downloads'), 'SoulMate'), shares: [], remember: false, uploadLimit: 1000, ...stored};
  if(stored.secret) {
    try { password = safeStorage.decryptString(Buffer.from(stored.secret, 'base64')); } catch { engineError='No se pudo desbloquear la contraseña. Vuelve a introducirla en Ajustes.'; }
  }
  delete settings.secret;
}
function publicSettings() { return {...settings, hasPassword: !!password, preview, version: app.getVersion(), engineVersion: '0.26.2'}; }
async function saveSettings(input) {
  if(!input || typeof input.username !== 'string') throw Error('Introduce un usuario válido.');
  const username = input.username.trim();
  if(username.length > 30) throw Error('El usuario no puede superar los 30 caracteres.');
  const nextPassword = input.clearPassword ? '' : (input.password || (username===settings.username ? password : ''));
  if(typeof nextPassword !== 'string' || nextPassword.length > 1024) throw Error('Contraseña no válida.');
  const downloads = typeof input.downloads === 'string' ? input.downloads : settings.downloads;
  const shares = Array.isArray(input.shares) ? [...new Set(input.shares)] : settings.shares;
  if(!path.isAbsolute(downloads) || shares.some(p => typeof p !== 'string' || !path.isAbsolute(p))) throw Error('Selecciona carpetas absolutas.');
  for(const folder of shares) { if(!(await fs.stat(folder)).isDirectory()) throw Error('No existe una de las carpetas compartidas.'); }
  const limit=Number(input.uploadLimit);
  if(!Number.isInteger(limit) || limit < 1 || limit > 100000) throw Error('El límite de subida debe estar entre 1 y 100000 KB/s.');
  const next = {username, downloads, shares, remember: !!input.remember, uploadLimit: limit,language:settings.language||'es'};
  await persistSettings(next,nextPassword);
  settings=next; password=nextPassword;
  if(!preview) { await stopEngine(); await startEngine(); }
  return publicSettings();
}
async function persistSettings(next,nextPassword) {
  const disk = {...next};
  if(next.remember && nextPassword) {
    if(!safeStorage.isEncryptionAvailable()) throw Error('El sistema no permite cifrar la contraseña en este momento. Desactiva Recordar contraseña.');
    disk.secret = safeStorage.encryptString(nextPassword).toString('base64');
  }
  await fs.mkdir(dataDir(), {recursive: true});
  await fs.writeFile(settingsPath()+'.tmp', JSON.stringify(disk, null, 2), {mode: 0o600});
  await fs.rename(settingsPath()+'.tmp', settingsPath());
}
async function registerNewAccount(input) {
  const previousSettings=settings,previousPassword=password;
  registering=true;
  try {
    const wasOnline=(await request('GET','/server')).isLoggedIn;
    const result=await registerAccount(input,{
      stage:async credentials=>{
        await stopEngine();
        settings={...previousSettings,username:credentials.username,remember:credentials.remember};
        password=credentials.password;
        await startEngine();
      },
      connect:()=>request('PUT','/server'),
      status:()=>request('GET','/server',undefined,2500),
      wait:sleep,
      commit:()=>persistSettings(settings,password),
      rollback:async()=>{
        await stopEngine();settings=previousSettings;password=previousPassword;
        await startEngine();
        if(wasOnline)await request('PUT','/server');
      }
    });
    return {...result,settings:publicSettings()};
  }finally{registering=false;}
}
async function freePort() {
  const srv=net.createServer();
  await new Promise((resolve,reject)=>{srv.once('error',reject);srv.listen(0,'127.0.0.1',resolve);});
  const port=srv.address().port;
  await new Promise(resolve=>srv.close(resolve));
  return port;
}
async function stopEngine() {
  generation++;
  const current=child; child=null; starting=null;
  if(!current || current.exitCode !== null) return;
  await new Promise(resolve=>{
    const timer=setTimeout(resolve,5000);
    current.once('exit',()=>{clearTimeout(timer);resolve();});
    current.kill();
  });
}
async function startEngine() {
  if(starting) return starting;
  const myGeneration=++generation;
  starting=(async()=>{
    engineError='';
    const port=await freePort();
    apiKey=randomBytes(32).toString('hex'); base=`http://127.0.0.1:${port}/api/v0`;
    const engineDir=path.join(dataDir(),'engine');
    await fs.mkdir(engineDir,{recursive:true});
    await fs.mkdir(settings.downloads,{recursive:true});
    const config={
      headless:true, remote_configuration:false, remote_file_management:false,
      flags:{no_connect:true,no_version_check:true},
      directories:{downloads:settings.downloads,incomplete:path.join(engineDir,'incomplete')},
      shares:{directories:settings.shares},
      transfers:{upload:{speed_limit:settings.uploadLimit},download:{destination:{exists:'rename'}}},
      web:{port,ip_address:'127.0.0.1',https:{disabled:true},authentication:{username:'local',password:randomBytes(32).toString('hex'),api_key:apiKey}},
      soulseek:{listen_port:smoke ? await freePort() : 50310},
    };
    // JSON is valid YAML. Credentials and API key are supplied only in the child environment.
    delete config.web.authentication.api_key;
    delete config.web.authentication.password;
    const configPath=path.join(engineDir,'slskd.yml');
    await fs.writeFile(configPath,JSON.stringify(config,null,2));
    const env={...process.env,SLSKD_API_KEY:apiKey,SLSKD_PASSWORD:randomBytes(32).toString('hex'),SLSKD_SLSK_USERNAME:settings.username,SLSKD_SLSK_PASSWORD:password};
    const exe=executable(path.join(__dirname,'engine'),'slskd');
    child=spawn(exe,['--app-dir',engineDir,'--config',configPath],{cwd:path.dirname(exe),env,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const current=child;
    current.stdout.on('data',()=>{});
    current.stderr.on('data',()=>{});
    current.once('error',()=>{engineError='No se pudo iniciar el motor slskd.';});
    current.once('exit',code=>{if(myGeneration===generation){engineError=`El motor se ha detenido (${code}). Abre Ajustes para reiniciarlo.`;starting=null;}});
    for(let i=0;i<100;i++) {
      if(myGeneration!==generation) throw Error('El motor se ha reiniciado.');
      if(current.exitCode!==null || engineError) throw Error(engineError || 'El motor no ha arrancado.');
      try { await request('GET','/server',undefined,1500); return; } catch {}
      await sleep(300);
    }
    engineError='El motor tarda demasiado en arrancar. Revisa la carpeta de datos.';
    throw Error(engineError);
  })();
  return starting;
}
async function request(method, route, body, timeout=25000) {
  const response=await fetch(base+route,{method,headers:{'X-API-Key':apiKey,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(timeout)});
  const text=await response.text();
  if(!response.ok) {
    const messages={401:'El motor rechazó la autorización local.',404:'El usuario o archivo ya no está disponible.',409:'No se puede completar la operación en este estado.',429:'Demasiadas solicitudes. Espera unos segundos.'};
    throw Error(messages[response.status] || `No se pudo completar la operación (${response.status}).`);
  }
  if(!text)return null;
  try{return JSON.parse(text);}catch{return text;}
}
function str(value,max=256) {if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Valor no válido.');return value;}
const enc=value=>encodeURIComponent(str(value));
function filesInput(files) {
  if(!Array.isArray(files)||!files.length||files.length>500) throw Error('Selecciona entre 1 y 500 archivos.');
  return files.map(f=>{
    str(f.filename,4096);
    if(!Number.isSafeInteger(f.size)||f.size<0)throw Error('Tamaño de archivo no válido.');
    if(!/\.(mp3|flac|m4a|aac|ogg|opus|wav|aiff|alac)$/i.test(f.filename)) throw Error('Solo se permiten archivos de audio.');
    if(f.filename.includes('\0') || f.filename.split(/[\\/]/).some(s=>s==='..')) throw Error('Ruta remota no válida.');
    return {filename:f.filename,size:f.size};
  });
}
async function command(action,p={}) {
  if(registering&&!['settings','status'].includes(action))throw Error('Espera a que termine la creación de la cuenta.');
  if(action==='settings')return publicSettings();
  if(action==='setLanguage'){if(!['es','en'].includes(p.language))throw Error('Idioma no válido');settings.language=p.language;await persistSettings(settings,password);return true;}
  if(action==='saveSettings')return saveSettings(p);
  if(action==='pickFolder') {
    const result=await dialog.showOpenDialog(win,{title:settings.language==='en'?'Select a folder':'Selecciona una carpeta',properties:['openDirectory','createDirectory']});
    return result.canceled ? null : result.filePaths[0];
  }
  if(action==='openDownloads') {await shell.openPath(settings.downloads);return true;}
  if(action==='openData') {await shell.openPath(dataDir());return true;}
  if(action==='source') {await shell.openExternal('https://github.com/slskd/slskd/tree/0.26.2');return true;}
  if(action==='aboutMusic'){
    const destination=path.join(dataDir(),'about-keygen.mp3');
    let musicFile=destination;
    try{await fs.access(musicFile);}catch{musicFile=path.join(__dirname,'ui','assets','about-keygen.mp3');try{await fs.access(musicFile);}catch{return null;}}
    const token=randomBytes(24).toString('hex');mediaTokens.set(token,musicFile);
    if(mediaTokens.size>50)mediaTokens.delete(mediaTokens.keys().next().value);
    return {url:'soul-audio://track/'+token};
  }
  if(preview) throw Error('Vista de demostración: no se realizan conexiones ni descargas.');
  if(action==='soundcloudSearch')return soundcloud.search(str(p.query,200),p.limit??30);
  if(action==='soundcloudDownload')return soundcloud.download(p.id);
  if(action==='youtubeQuality')return youtube.quality(str(p.id,128));
  if(action==='soundcloudQuality')return soundcloud.quality(str(p.id,128));
  if(action==='youtubeSearch')return youtube.search(str(p.query,200),p.limit??30,p.kind??'videos');
  if(action==='youtubeDownload')return youtube.download(p.id);
  if(action==='youtubePlaylist')return youtube.playlist(p.id);
  if(action==='youtubeDownloadPlaylist')return youtube.downloadPlaylist(p.id,p.ids);
  if(action==='status') {
    if(engineError)return {engineReady:false,error:engineError};
    try {const s=await request('GET','/server',undefined,2500);return {...s,engineReady:true};}catch{return {engineReady:false,error:'Iniciando el motor local…'};}
  }
  await startEngine();
  switch(action) {
    case 'media':case 'revealDownload':{
      const ytJob=String(p.id).startsWith('sc-')?soundcloud.get(p.id):String(p.id).startsWith('yt-')?youtube.get(p.id):null;
      if(/^(yt|sc)-/.test(String(p.id))&&!ytJob)throw Error('No se encuentra la descarga de audio.');
      const transfer=ytJob||await request('GET',`/transfers/downloads/${enc(p.username)}/${enc(p.id)}`);
      const tagged=metadataResults.get(String(p.id));if(tagged?.size)transfer.size=tagged.size;
      let events=[];
      if(ytJob){events=[{data:{transfer:{id:p.id},localFilename:ytJob.localFilename}}];}
      else if(!localFiles.has(p.id)){
        for(let offset=0;offset<5000;offset+=500){
          const page=await request('GET',`/events?offset=${offset}&limit=500`);
          events.push(...page);
          if(eventPath(page,p.id)||page.length<500)break;
        }
      }else events=[{data:{transfer:{id:p.id},localFilename:localFiles.get(p.id)}}];
      const file=await resolveDownloadedFile(transfer,ytJob?.downloadRoot||settings.downloads,events);
      localFiles.set(p.id,file);
      if(action==='revealDownload'){shell.showItemInFolder(file);return true;}
      const token=randomBytes(24).toString('hex');mediaTokens.set(token,file);
      if(mediaTokens.size>50)mediaTokens.delete(mediaTokens.keys().next().value);
      return {url:'soul-audio://track/'+token,id:transfer.id,title:path.basename(file),username:transfer.username||p.username};
    }
    case 'register':return registerNewAccount(p);
    case 'album':{
      const directory=str(p.directory,4096);
      if(directory.split(/[\\/]/).some(part=>part==='..'))throw Error('Carpeta remota no válida.');
      const result=await request('POST',`/users/${enc(p.username)}/directory`,{directory},60000);
      return albumFromDirectoryResponse(p.username,directory,result);
    }
    case 'connect': if(!settings.username||!password)throw Error('Introduce tu usuario y contraseña de Soulseek en Ajustes.');return request('PUT','/server');
    case 'disconnect':return request('DELETE','/server','Desconectado desde SoulMate');
    // slskd 0.26.x interprets searchTimeout in milliseconds despite its API docs.
    // Leave it unset to use the engine's default search window.
    case 'search':return request('POST','/searches',{searchText:str(p.query,200),fileLimit:20000,responseLimit:200});
    case 'searchList':return request('GET','/searches');
    case 'results':return request('GET',`/searches/${enc(p.id)}?includeResponses=true`);
    case 'stopSearch':return request('PUT',`/searches/${enc(p.id)}`);
    case 'downloads':return [...await taggedDownloads(await request('GET','/transfers/downloads')),...youtube.groups(),...soundcloud.groups()];
    case 'uploads':return request('GET','/transfers/uploads');
    case 'uploadMetrics': {uploadLedger??=new UploadLedger(path.join(dataDir(),'upload-ledger.json'));return uploadLedger.observe(await request('GET','/transfers/uploads?includeRemoved=true'));}
    case 'rooms':return {available:await request('GET','/rooms/available'),joined:await request('GET','/rooms/joined')};
    case 'roomJoin':return request('POST','/rooms/joined',roomName(p.name));
    case 'roomLeave':return request('DELETE','/rooms/joined/'+enc(roomName(p.name)));
    case 'privateList':return request('GET','/conversations');
    case 'privateRead':{const username=roomName(p.username);const all=await request('GET','/conversations?includeInactive=true');return all.some(c=>c.username===username)?request('GET','/conversations/'+enc(username)+'/messages'):[];}
    case 'privateSend':return request('POST','/conversations/'+enc(roomName(p.username)),roomMessage(p.message));
    case 'roomRead':return request('GET','/rooms/joined/'+enc(roomName(p.name)));
    case 'roomSend':return request('POST','/rooms/joined/'+enc(roomName(p.name))+'/messages',roomMessage(p.message));
    case 'download':return request('POST',`/transfers/downloads/${enc(p.username)}`,filesInput(p.files),60000);
    case 'cancelDownload':return String(p.id).startsWith('sc-')?soundcloud.cancel(p.id):String(p.id).startsWith('yt-')?youtube.cancel(p.id):request('DELETE',`/transfers/downloads/${enc(p.username)}/${enc(p.id)}`);
    case 'clearDownloads':{
      const errors=p.kind==='errors';const groups=await request('GET','/transfers/downloads');let removed=0,failed=0;
      for(const user of groups)for(const directory of user.directories||[])for(const file of directory.files||[]){
        const status=String(file.state);if(errors?(!status.includes('Completed')||status.includes('Succeeded')):!status.includes('Succeeded'))continue;
        try{await request('DELETE',`/transfers/downloads/${enc(user.username)}/${enc(file.id)}?remove=true`);removed++;}catch{failed++;}
      }
      removed+=await youtube.clear(errors);removed+=await soundcloud.clear(errors);return {removed,failed};
    }
    case 'browse':return request('GET',`/users/${enc(p.username)}/browse`,undefined,60000);
    default:throw Error('Operación desconocida.');
  }
}
ipcMain.handle('soul:command',async(event,action,payload)=>{
  if(event.sender!==win?.webContents || event.senderFrame!==win.webContents.mainFrame || event.senderFrame.url!==uiURL) return {ok:false,error:'Origen no válido.'};
  try { return {ok:true,data:await command(action,payload)}; }catch(e){return {ok:false,error:e.message||'No se pudo completar la operación.'};}
});
ipcMain.on('soul:window',(event,action)=>{
  if(event.sender!==win?.webContents)return;
  if(action==='minimize')win.minimize();
  if(action==='maximize')win.isMaximized()?win.unmaximize():win.maximize();
  if(action==='close')win.close();
});
async function createWindow() {
  win=new BrowserWindow({width:1400,height:900,minWidth:1060,minHeight:720,show:false,frame:false,backgroundColor:'#10151f',title:'SoulMate',icon:path.join(__dirname,'app.png'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,backgroundThrottling:false}});
  Menu.setApplicationMenu(process.platform==='darwin'?Menu.buildFromTemplate([{role:'appMenu'},{role:'editMenu'},{role:'windowMenu'}]):null);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(url!==uiURL)e.preventDefault();});
  win.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
  win.webContents.session.setPermissionCheckHandler(()=>false);
  await win.loadFile(path.join(__dirname,'ui/index.html'));
  if(!smoke)win.show();
}
app.whenReady().then(async()=>{
  smokeTrace('app-ready');
  protocol.handle('soul-audio',async req=>{
    const url=new URL(req.url),file=mediaTokens.get(url.pathname.slice(1));
    if(url.hostname!=='track'||!file)return new Response('Not found',{status:404});
    try{return await audioResponse(file,req);}catch{return new Response('Audio unavailable',{status:404});}
  });
  await loadSettings();
  try{for(const [id,value] of JSON.parse(await fs.readFile(path.join(dataDir(),'metadata-results.json'),'utf8')))metadataResults.set(id,value);}catch{}
  youtube=createYouTube({toolsDir:path.join(__dirname,'tools'),dataDir:dataDir(),downloadRoot:()=>settings.downloads,nodePath:process.execPath});
  await youtube.init();
  soundcloud=createYouTube({toolsDir:path.join(__dirname,'tools'),dataDir:dataDir(),downloadRoot:()=>settings.downloads,nodePath:process.execPath,provider:'soundcloud'});
  await soundcloud.init();
  await createWindow();
  smokeTrace('window-loaded');
  if(!preview&&!smoke){
    try{browserBridge=await startBrowserBridge({...browserBridgeConfig,enqueue:id=>youtube.downloadVideo(id)});}
    catch(error){await dialog.showMessageBox(win,{type:'warning',message:'La conexión con la extensión de Chrome no está disponible.',detail:error.code==='EADDRINUSE'?'El puerto local 17849 está ocupado. Cierra la otra instancia o aplicación y reinicia SoulMate.':error.message});}
  }
  if(!preview)startEngine().catch(e=>{engineError=e.message;});
  if(smoke) {
    try {
      if(!preview) {
        await startEngine();
        const s=await command('status');
        if(!s.engineReady)throw Error('Motor no disponible');
        const unauth=await fetch(base+'/transfers/downloads');
        if(unauth.status!==401)throw Error('API sin protección');
        let rejected=false;try{filesInput([{filename:'..\\escape.mp3',size:1}]);}catch{rejected=true;}
        if(!rejected)throw Error('Validación de ruta fallida');
        const testSecret='SMOKE-'+randomBytes(8).toString('hex');
        if(safeStorage.decryptString(safeStorage.encryptString(testSecret))!==testSecret)throw Error('Cifrado no disponible');
      }
      smokeTrace('checking-interface');
      await sleep(1000);
      if(!preview) await win.webContents.executeJavaScript(`(async()=>{state.status=await api('status');renderStatus();})()`);
      const checks=[];
      if(preview) {
        // Decode and seek actual audio through the same protected protocol as downloads.
        const bytes=Buffer.alloc(44+48000*3*2);
        bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(48000,24);bytes.writeUInt32LE(96000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(bytes.length-44,40);
        const fixture=path.join(dataDir(),'media-test.wav');await fs.writeFile(fixture,bytes);
        mediaTokens.set('test-audio',fixture);
        const audioCheck=await win.webContents.executeJavaScript(`(async()=>{
          const audio=document.querySelector('#mini-audio');
          audio.muted=true;audio.src='soul-audio://track/test-audio';
          const decoded=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('audio timeout')),6000);audio.addEventListener('loadedmetadata',()=>{clearTimeout(timer);resolve(audio.duration);},{once:true});audio.addEventListener('error',()=>{clearTimeout(timer);reject(Error('audio decode failed'));},{once:true});audio.load();});
          await Promise.race([audio.play(),new Promise((_,reject)=>setTimeout(()=>reject(Error('audio playback timeout')),10000))]);
          const slider=document.querySelector('#mini-seek');
          slider.value='750';slider.dispatchEvent(new Event('input'));
          audio.dispatchEvent(new Event('timeupdate'));
          if(slider.value!=='750')throw Error('La barra pierde la posición al arrastrar');
          slider.dispatchEvent(new Event('change'));
          await new Promise(r=>setTimeout(r,200));
          const seek=audio.currentTime;
          slider.value='200';slider.dispatchEvent(new Event('input'));slider.dispatchEvent(new Event('change'));
          await new Promise(r=>setTimeout(r,200));const backward=audio.currentTime;
          audio.pause();audio.removeAttribute('src');audio.load();audio.muted=false;window.miniPlayer.sync();
          return {duration:decoded,seek,backward};
        })()`);
        if(audioCheck.duration<2.9||audioCheck.seek<2||audioCheck.backward<0.5||audioCheck.backward>1.2)throw Error('El minirreproductor no decodifica o no permite avanzar');
        checks.push({audioDecode:true,audioSeek:true,audioBackwardSeek:true,sliderDrag:true});
        const filters=await win.webContents.executeJavaScript(`(()=>{
          document.querySelector('[data-format="mp3"]').click();
          const mp3=document.querySelectorAll('#results tbody tr').length;
          document.querySelector('#quality').value='320';
          document.querySelector('#quality').dispatchEvent(new Event('change'));
          const highQuality=document.querySelectorAll('#results tbody tr').length;
          document.querySelector('#free-only').checked=true;
          document.querySelector('#free-only').dispatchEvent(new Event('change'));
          const free=document.querySelectorAll('#results tbody tr').length;
          document.querySelector('#quality').value='0';document.querySelector('#quality').dispatchEvent(new Event('change'));
          document.querySelector('#free-only').checked=false;document.querySelector('#free-only').dispatchEvent(new Event('change'));
          document.querySelector('[data-format="all"]').click();
          const original=state.responses;
          state.responses=[{username:'<img src=x onerror=alert(1)>',files:[{filename:'<img src=x onerror=alert(1)>.mp3',extension:'mp3',size:10}]}];renderResults();
          const safe=!document.querySelector('#results img')&&document.querySelector('#results').textContent.includes('<img');
          state.responses=original;renderResults();
          return {mp3,highQuality,free,safe};
        })()`);
        if(filters.mp3!==4||filters.highQuality!==3||filters.free!==2||!filters.safe)throw Error('Filtros/escape: '+JSON.stringify(filters));
        checks.push(filters);
        const sourcesUI=await win.webContents.executeJavaScript(`(()=>{
          const sources=['soulseek','youtube','soundcloud'];
          const initial=document.querySelector('#results .source-icon');
          const sourceColumn=Array.from(document.querySelectorAll('#results th')).some(th=>th.textContent==='FUENTE')&&initial?.getAttribute('aria-label')==='Soulseek';
          document.querySelector('#source-youtube').click();document.querySelector('#source-soundcloud').click();
          const filterVisible=!document.querySelector('.youtube-kinds').hidden;
          document.querySelector('[data-youtube-kind="albums"]').click();
          const playlistsSelected=window.sourceSearch.getYouTubeKind()==='albums';
          document.querySelector('[data-youtube-kind="videos"]').click();
          const simultaneous=sources.every(s=>document.querySelector('#source-'+s).getAttribute('aria-pressed')==='true')&&window.multiSearch.active();
          document.querySelector('#source-youtube').click();document.querySelector('#source-soundcloud').click();
          const restored=!window.multiSearch.active();
          return {sourceColumn,simultaneous,restored,filterVisible,playlistsSelected};
        })()`);
        if(!Object.values(sourcesUI).every(Boolean))throw Error('Fuentes simultáneas o columna Fuente no disponibles');
        checks.push(sourcesUI);
        const searchLayout=await win.webContents.executeJavaScript(`(()=>{
          const box=document.querySelector('#search-form').getBoundingClientRect();
          const sources=document.querySelector('#view-search .source-tabs').getBoundingClientRect();
          const results=document.querySelector('#results').getBoundingClientRect();
          const download=document.querySelector('#open-downloads').getBoundingClientRect();
          return {searchAboveSources:box.bottom<=sources.top,resultsBelowSources:results.top>sources.bottom,downloadsAtLeft:download.left<box.left+30};
        })()`);
        if(!Object.values(searchLayout).every(Boolean))throw Error('Distribución de búsqueda incorrecta');
        checks.push(searchLayout);
        const aboutMusicAvailable=await fs.access(path.join(__dirname,'ui','assets','about-keygen.mp3')).then(()=>true,()=>false);
        const aboutUI=await win.webContents.executeJavaScript(`(async()=>{
          const expectMusic=${aboutMusicAvailable};
          document.querySelector('#open-about').click();
          const modal=document.querySelector('#about-dialog'),audio=document.querySelector('#about-audio');
          if(expectMusic)await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('La música About no arranca')),6000);if(!audio.paused){clearTimeout(timeout);resolve();}else audio.addEventListener('playing',()=>{clearTimeout(timeout);resolve();},{once:true});});
          const consoleView=document.querySelector('.about-console'),canvas=document.querySelector('#about-matrix');
          const result={aboutOpen:modal.open,author:modal.textContent.includes('created by GRIFFIX'),console:consoleView.textContent.includes('created by GRIFFIX')&&canvas.width>0,noMusicPicker:!document.querySelector('#about-pick-music'),musicPlaying:expectMusic?!audio.paused:audio.paused};
          result.noMuteButton=!document.querySelector('#about-mute');result.noLanguagePicker=!modal.querySelector('.language-picker');
          document.querySelector('#about-close').click();await new Promise(resolve=>setTimeout(resolve,100));
          result.musicStopped=audio.paused&&!modal.open;return result;
        })()`);
        if(!Object.values(aboutUI).every(Boolean))throw Error('El pop-up About o su música no funcionan: '+JSON.stringify(aboutUI));
        checks.push(aboutUI);
        const languageUI=await win.webContents.executeJavaScript(`(async()=>{
          const file=document.querySelector('#results .file-name'),original=file?.textContent;
          document.querySelector('#open-about').click();window.soulmateI18n.setLanguage('en');
          const english=document.querySelector('[data-view="search"]').textContent.includes('Search music')&&document.querySelector('.console-signature').textContent.includes('created by GRIFFIX');
          const preserved=file?.textContent===original;
          const flags=Array.from(document.querySelectorAll('dialog:not(#about-dialog)')).every(dialog=>dialog.querySelector('.language-picker'));
          window.soulmateI18n.setLanguage('es');const spanish=document.querySelector('.console-signature').textContent.includes('created by GRIFFIX');
          document.querySelector('#about-close').click();return {english,spanish,preserved,flags};
        })()`);
        if(!Object.values(languageUI).every(Boolean))throw Error('Cambio de idioma incorrecto: '+JSON.stringify(languageUI));
        checks.push(languageUI);




      }
      await sleep(200);
      const ui=await win.webContents.executeJavaScript(`({title:document.title,bridge:!!window.soul,nav:document.querySelectorAll('[data-view]').length,body:document.body.innerText,overflow:document.documentElement.scrollWidth>innerWidth})`);
      if(!ui.bridge||ui.nav<4||ui.overflow)throw Error('Comprobación de interfaz fallida: '+JSON.stringify(ui));
      await fs.mkdir(path.join(__dirname,'screenshots'),{recursive:true});
      await fs.writeFile(path.join(__dirname,'screenshots',preview?'preview.png':'onboarding.png'),(await win.capturePage()).toPNG());
      if(preview) {
        await win.webContents.executeJavaScript(`(()=>{
          window.smokeOriginalMultiSearch=createMultiSearch;
          window.smokeSources={};
          const files=state.responses.flatMap(r=>(r.files||[]).map(f=>({...f,username:r.username,source:'soulseek',title:basename(f.filename),channel:r.username,duration:f.length})));
          createMultiSearch=({onUpdate})=>({stop(){},async start(){onUpdate({soulseek:{status:'Lista',rows:files},youtube:{status:'Lista',rows:[{id:'abcdefghijk',source:'youtube',title:'Evening Walk — Official Audio',channel:'Demo Music',duration:284}]}});}});
          document.querySelector('#source-youtube').click();state.settings.preview=false;
          document.querySelector('#search-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
          state.settings.preview=true;createMultiSearch=window.smokeOriginalMultiSearch;
        })()`);
        await sleep(150);
        await fs.writeFile(path.join(__dirname,'screenshots','search-multiple.png'),(await win.capturePage()).toPNG());
        await win.webContents.executeJavaScript("document.querySelector('#source-youtube').click()");
        const communityUI=await win.webContents.executeJavaScript(`(()=>{showView('rooms');window.soulMembers([{username:'Listener <img src=x>',self:false},{username:'demo_listener',self:true}]);const safe=!document.querySelector('#member-list img')&&document.querySelector('#member-list').textContent.includes('<img');document.querySelector('#member-list [data-member]:not(:disabled)').click();return {safe,privateOpen:document.querySelector('#private-dialog').open};})()`);
        if(!communityUI.safe||!communityUI.privateOpen)throw Error('Lista de usuarios o chat privado no disponible');
        checks.push(communityUI);await sleep(150);await fs.writeFile(path.join(__dirname,'screenshots','private-chat.png'),(await win.capturePage()).toPNG());
        await win.webContents.executeJavaScript("document.querySelector('#private-dialog').close()");
        await win.webContents.executeJavaScript("document.querySelector('#open-about').click()");await sleep(200);
        await fs.writeFile(path.join(__dirname,'screenshots','about.png'),(await win.capturePage()).toPNG());
        await win.webContents.executeJavaScript("document.querySelector('#about-close').click();showView('search');window.soulmateI18n.setLanguage('en')");await sleep(100);
        await fs.writeFile(path.join(__dirname,'screenshots','english.png'),(await win.capturePage()).toPNG());
        await win.webContents.executeJavaScript("window.soulmateI18n.setLanguage('es')");
        for(const view of ['downloads','uploads','rooms','settings']) {
          await win.webContents.executeJavaScript(`showView('${view}')`);await sleep(150);
          await fs.writeFile(path.join(__dirname,'screenshots',view+'.png'),(await win.capturePage()).toPNG());
        }
        const registrationUI=await win.webContents.executeJavaScript(`(()=>{
          document.querySelector('#create-account').click();
          return {open:document.querySelector('#new-account-dialog').open,needsConsent:!document.querySelector('#register-consent').checked};
        })()`);
        if(!registrationUI.open||!registrationUI.needsConsent)throw Error('Formulario de alta no disponible o consentimiento preseleccionado');
        await sleep(150);
        await fs.writeFile(path.join(__dirname,'screenshots','create-account.png'),(await win.capturePage()).toPNG());
        const noNetwork=await win.webContents.executeJavaScript(`(()=>{
          document.querySelector('#new-username').value='demo_registration_only';
          document.querySelector('#new-password').value='demo-password';
          document.querySelector('#confirm-password').value='demo-password';
          document.querySelector('#register-consent').checked=true;
          document.querySelector('#new-account-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
          const blocked=document.querySelector('#register-error').textContent.includes('demostración');
          document.querySelector('#cancel-account').click();
          return blocked;
        })()`);
        if(!noNetwork)throw Error('La demostración debe impedir el registro real');
        checks.push({registrationDialog:true,explicitConsent:true,previewBlocksRegistration:true});
        win.setSize(1060,720);await win.webContents.executeJavaScript("showView('search')");await sleep(200);
        await fs.writeFile(path.join(__dirname,'screenshots','compact.png'),(await win.capturePage()).toPNG());
        const overflow=await win.webContents.executeJavaScript("(()=>{const m=document.querySelector('main');return m.scrollWidth>m.clientWidth?Array.from(m.querySelectorAll('*')).filter(e=>e.getBoundingClientRect().right>innerWidth).map(e=>({tag:e.tagName,cls:e.className,w:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})).slice(0,12):null;})()");
        if(overflow)throw Error('Desbordamiento al tamaño mínimo: '+JSON.stringify(overflow));
      }
      await fs.writeFile(path.join(__dirname,preview?'smoke-preview.json':'smoke-engine.json'),JSON.stringify({ok:true,checks,ui,engine:!preview},null,2));
      app.quit();
    }catch(e){await fs.writeFile(path.join(__dirname,'smoke-error.txt'),e.stack);app.quit();}
  }
}).catch(async e=>{if(smoke){await fs.writeFile(path.join(__dirname,'smoke-error.txt'),e.stack||e.message);app.exit(1);return;}await dialog.showMessageBox({type:'error',message:'SoulMate no pudo arrancar',detail:e.message});app.quit();});
let quitting=false;
app.on('before-quit',event=>{if(quitting)return;event.preventDefault();quitting=true;browserBridge?.close();youtube?.stop();soundcloud?.stop();stopEngine().finally(()=>app.quit());});
app.on('window-all-closed',()=>app.quit());


