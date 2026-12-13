// Capture the real renderer with isolated, fictional fixtures. Never starts slskd.
const {app,BrowserWindow,ipcMain,protocol}=require('electron');
const fs=require('node:fs/promises'),path=require('node:path');
const {audioResponse}=require('../media-response.cjs');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const output=path.resolve(process.argv[3]||path.join(root,'demo-output'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.setPath('userData',path.join(output,'isolated-profile'));
protocol.registerSchemesAsPrivileged([{scheme:'soul-audio',privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true}}]);
app.commandLine.appendSwitch('disable-audio-output');
const rows=[{query:'Evening Walk — Aurora Demo',status:'Completada',detail:'Soulseek · MP3',transfer:{id:'demo-1',username:'demo_library',filename:'Aurora Demo\\Evening Walk.mp3',size:7200000}},{query:'Blue Hour — Studio Demo',status:'Descargando',progress:42,detail:'YouTube · MP3',transfer:{id:'yt-demo-2',username:'YouTube'}},{query:'After the Rain — Night Lab',status:'En cola',detail:'SoundCloud · MP3',transfer:{id:'sc-demo-3',username:'SoundCloud'}},{query:'Sunday Morning — Studio Demo',status:'Revisar',detail:'Coincidencia por revisar'}];
let jobs=[{id:'demo-1',username:'demo_library',filename:'Aurora Demo\\Evening Walk.mp3',size:7200000,bytesTransferred:7200000,state:'Completed, Succeeded',metadata:{status:'complete',message:'Etiquetas guardadas'}},{id:'yt-demo-2',source:'youtube',username:'YouTube',title:'Blue Hour',filename:'Blue Hour.mp3',size:6800000,bytesTransferred:2856000,averageSpeed:850000,state:'InProgress',phase:'Descargando audio'},{id:'sc-demo-3',source:'soundcloud',username:'SoundCloud',filename:'After the Rain.mp3',size:8000000,bytesTransferred:0,state:'Requested',phase:'En cola'}];
const soulRows=[{username:'demo_library',hasFreeUploadSlot:true,uploadSpeed:2400000,queueLength:0,files:[{id:'result-1',filename:'Aurora Demo\\Evening Walk.mp3',extension:'mp3',bitRate:320,length:180,size:7200000}]}];
const tracks={youtube:[{id:'abcdefghijk',kind:'videos',catalog:'music',title:'Evening Walk — Aurora Demo',channel:'Aurora Demo',duration:180,url:'https://music.youtube.com/watch?v=abcdefghijk'}],soundcloud:[{id:'123',title:'Evening Walk — Aurora Demo',channel:'Aurora Demo',duration:180,url:'https://api.soundcloud.com/tracks/123'}]};
function groups(){return jobs.map(job=>({username:job.username,directories:[{directory:'Demo',files:[job]}]}));}
ipcMain.handle('soul:command',async(_,action,p)=>{
 try{
  let data;
  if(action==='settings')data={username:'demo_listener',hasPassword:true,downloads:'Descargas de demostración',shares:[],remember:false,uploadLimit:1000,language:'es',preview:true,version:'1.0.0',engineVersion:'0.26.2'};
  else if(action==='status')data={engineReady:true,isLoggedIn:true,username:'demo_listener'};
  else if(action==='downloads')data=groups();
  else if(['uploads','searchList','rooms','privateList'].includes(action))data=[];
  else if(action==='uploadMetrics')data={totalBytes:0,activeCount:0};
  else if(action==='search')data={id:'demo-search'};
  else if(action==='results')data={isComplete:true,responseCount:1,responses:soulRows};
  else if(action==='stopSearch'||action==='setLanguage')data=true;
  else if(action==='youtubeSearch'||action==='soundcloudSearch'){await wait(600);data=tracks[action==='youtubeSearch'?'youtube':'soundcloud'];}
  else if(action.endsWith('Quality')){await wait(350);data={codec:action==='youtubeQuality'?'opus':'aac',bitrate:action==='youtubeQuality'?131:128,sampleRate:48000,authenticity:'unverified'};}
  else if(action==='media')data={url:'soul-audio://demo/sample',id:p.id,title:'Evening Walk (demo).wav',username:'Aurora Demo'};
  else if(action==='aboutMusic')data=null;
  else throw Error('Acción no disponible en esta demostración');
  return {ok:true,data};
 }catch(error){return {ok:false,error:error.message};}
});
app.whenReady().then(async()=>{
 await fs.mkdir(path.join(output,'frames'),{recursive:true});
 const sound=path.join(output,'sample.wav');const bytes=Buffer.alloc(44+48000*180*2);
 bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(48000,24);bytes.writeUInt32LE(96000,28);bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(bytes.length-44,40);await fs.writeFile(sound,bytes);
 protocol.handle('soul-audio',request=>audioResponse(sound,request));
 const win=new BrowserWindow({width:1600,height:1000,useContentSize:true,show:false,frame:false,backgroundColor:'#10151f',webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 win.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,callback)=>callback({cancel:true}));
 win.webContents.session.setPermissionRequestHandler((_,__,cb)=>cb(false));
 const js=code=>win.webContents.executeJavaScript(code);
 await win.loadFile(path.join(root,'ui/index.html'));await wait(500);
 await js('localStorage.clear();localStorage.setItem("batch-queue",'+JSON.stringify(JSON.stringify(rows))+');localStorage.setItem("player-volume","0");');
 const loaded=new Promise(resolve=>win.webContents.once('did-finish-load',resolve));win.webContents.reload();await loaded;await wait(500);
 await js(`(async()=>{await document.fonts.ready;state.settings.preview=false;state.settings.username='demo_listener';state.settings.hasPassword=true;state.status={engineReady:true,isLoggedIn:true,username:'demo_listener'};state.downloads=${JSON.stringify(jobs)};$('query').value='';$('preview-label').hidden=false;$('preview-label').textContent='DEMOSTRACIÓN · DATOS FICTICIOS';$('batch-input').value=${JSON.stringify(rows.map(r=>r.query).join('\n'))};$('batch-youtube').checked=true;$('batch-soundcloud').checked=true;$('batch-explicit').checked=false;renderStatus();renderTransfers();showView('search');document.querySelector('#source-youtube').click();document.querySelector('#source-soundcloud').click();})()`);
 const start=Date.now();let typed=-1,searched=false,quality=false,batch=false,downloads=false,played=false,end=false;const shots=new Set();
 for(let frame=0;frame<150;frame++){
  const t=frame/5;
  if(t<2.5){const count=Math.min(12,Math.floor(t*6));if(count!==typed){typed=count;await js(`$('query').value=${JSON.stringify('Evening Walk'.slice(0,count))};`);}}
  if(t>=2.6&&!searched){searched=true;await js("$('search-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));");}
  if(t>=4.5&&!quality){quality=true;await js("document.querySelector('[data-quality-source=\"youtube\"]')?.click();");}
  if(t>=10&&!batch){batch=true;await js("document.querySelector('.nav[data-view=\"batch\"]').click();document.querySelector('main').scrollTop=70;");}
  if(t>=18&&!downloads){downloads=true;await js("showView('downloads');document.querySelector('main').scrollTop=0;");}
  if(t>=19&&!played){played=true;await js("document.querySelector('#mini-audio').muted=true;window.miniPlayer.play('demo-1','demo_library');");}
  if(t>=10&&t<27){const progress=Math.min(92,42+Math.floor((t-10)*3));jobs[1].bytesTransferred=Math.round(jobs[1].size*progress/100);await js(`state.downloads=${JSON.stringify(jobs)};window.batchQueue.sync(state.downloads);renderTransfers();`);}
  if(t>=27&&!end){end=true;await js(`(()=>{const card=document.createElement('div');card.style='position:fixed;inset:0;z-index:10000;background:#0d141f;display:flex;align-items:center;justify-content:center;text-align:center;color:#dcecff';card.innerHTML='<div><img src="../app.png" width="180" alt=""><h1 style="font-size:64px;color:#a8cdff;margin:18px">SoulMate</h1><p style="font-size:25px">Windows · Mac M1 y posteriores · Mac Intel</p><p style="font-size:26px;color:#a8cdff">github.com/cesarcan077/SoulMate</p><p style="font-size:18px;color:#8da2bd">Mac experimental · Demostración con datos ficticios</p></div>';document.body.append(card);})()`);}
  const picture=await win.capturePage();
  await fs.writeFile(path.join(output,'frames',String(frame).padStart(4,'0')+'.png'),picture.toPNG());
  for(const [at,name] of [[8,'busqueda.png'],[16,'lista-automatica.png'],[25,'descargas-reproductor.png']])if(t>=at&&!shots.has(name)){shots.add(name);await fs.writeFile(path.join(output,name),picture.toPNG());}
  await wait(Math.max(0,start+(frame+1)*200-Date.now()));
 }
 await fs.writeFile(path.join(output,'capture-report.json'),JSON.stringify({frames:150,fps:5,duration:30,network:'blocked',data:'fictional',desktopCaptured:false},null,2));
 win.destroy();app.quit();
}).catch(async error=>{await fs.mkdir(output,{recursive:true});await fs.writeFile(path.join(output,'capture-error.txt'),error.stack);app.exit(1);});
app.on('window-all-closed',()=>app.quit());
