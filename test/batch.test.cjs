const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parse,matches,select}=require('../ui/batch-core.js');
test('batch removes numbering, blank lines and duplicate accent variants',()=>{assert.deepEqual(parse('1. Canción — Artista\n\n2) Cancion - Artista').map(x=>x.query),['Canción — Artista']);});
test('batch requires all title and artist tokens, handling accents',()=>{assert.equal(matches('Canción — Artista','01 Artista - Cancion.mp3'),true);assert.equal(matches('Canción — Artista','Otro - Cancion.mp3'),false);assert.equal(matches('','Anything'),false);});
test('batch rejects locked and non MP3 files and prioritizes available peers',()=>{const result=select('Song Artist',[{username:'a',files:[{filename:'Artist Song.flac'},{filename:'Artist Song.mp3',isLocked:true}]},{username:'queued',queueLength:5,files:[{filename:'Artist Song.mp3',bitRate:320}]},{username:'free',hasFreeUploadSlot:true,files:[{filename:'Artist Song.mp3',bitRate:256}]}]);assert.equal(result.username,'free');assert.equal(select('Different',[]),undefined);});

const vm=require('node:vm');
const fs=require('node:fs');
function harness(handler){
  const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',checked:id==='batch-soulseek',append(){},replaceChildren(){}});return nodes.get(id);};
  const calls=[];const document={createElement:()=>({dataset:{},append(){}}),querySelector:()=>({append(){}})};
  const context={window:{},document,$:node,showView(){},toast(){},state:{settings:{},status:{isLoggedIn:true}},localStorage:{getItem:()=>null,setItem(){}},batchCore:require('../ui/batch-core.js'),refreshTransfers(){},setTimeout,api:async(action,payload)=>{calls.push({action,payload});return handler(action,payload,node);}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../ui/batch.js'),'utf8'),context);
  return {node,calls,sync:context.window.batchQueue.sync};
}
test('batch queues matched MP3, uses optional fallback and skips unclear titles',async()=>{
  const h=harness(async(action,p)=>{if(action==='search')return {id:p.query};if(action==='results')return {isComplete:true,responses:p.id==='Song Artist'?[{username:'peer',files:[{filename:'Artist Song.mp3',size:100}]}]:[]};if(action==='youtubeSearch')return [{id:'video',title:'Other Singer',channel:'Official'}];return {};});
  h.node('batch-input').value='Song Artist\nOther Singer\nUnknown';h.node('batch-load').onclick();h.node('batch-youtube').checked=true;await h.node('batch-start').onclick();
  assert.equal(h.calls.filter(x=>x.action==='download').length,1);assert.equal(h.calls.filter(x=>x.action==='youtubeDownload').length,1);assert.match(h.node('batch-summary').textContent,/2 en cola .*\/ 3/);
});
test('pause during lookup prevents download and preserves pending item',async()=>{
  const h=harness(async(action)=>{if(action==='search')return {id:'s'};if(action==='results'){h.node('batch-pause').onclick();return {isComplete:true,responses:[{username:'peer',files:[{filename:'Song.mp3'}]}]};}return {};});
  h.node('batch-input').value='Song';h.node('batch-load').onclick();await h.node('batch-start').onclick();assert.equal(h.calls.some(x=>x.action==='download'),false);assert.equal(h.node('batch-start').disabled,false);assert.equal(h.calls.some(x=>x.action==='stopSearch'),true);
});

const {sync}=require('../ui/batch-core.js');
test('transfer lifecycle updates exact Soulseek file and persists completion after history clearing',()=>{
  const items=[{query:'Song',status:'En cola',transfer:{username:'peer',filename:'folder/Song.mp3',size:100}}];
  const transfer={id:'a',username:'peer',filename:'folder/Song.mp3',size:100,state:'InProgress',bytesTransferred:42};
  assert.equal(sync(items,[{...transfer,username:'other',state:'Completed, Succeeded'}]),false);
  sync(items,[transfer]);assert.equal(items[0].status,'Descargando');assert.equal(items[0].progress,42);
  sync(items,[{...transfer,state:'Completed, Succeeded'}]);assert.equal(items[0].status,'Completada');assert.equal(items[0].progress,100);
  const restored=JSON.parse(JSON.stringify(items));assert.equal(sync(restored,[]),false);assert.equal(restored[0].status,'Completada');
});
test('YouTube uses job identity even when titles are identical and reflects failures',()=>{
  const items=[{query:'Song',status:'En cola',transfer:{id:'yt-1',username:'YouTube'}}];
  sync(items,[{id:'yt-2',username:'YouTube',title:'Song',state:'Completed, Succeeded'}]);assert.equal(items[0].status,'En cola');
  sync(items,[{id:'yt-1',username:'YouTube',state:'Completed, Errored',exception:'Conversion failed'}]);assert.equal(items[0].status,'Error');assert.match(items[0].detail,/Conversion failed/);
  sync(items,[{id:'yt-1',username:'YouTube',state:'Completed, Cancelled'}]);assert.equal(items[0].status,'Cancelada');
});
test('legacy queue recovers unique completed YouTube match but leaves ambiguous entries unchanged',()=>{
  const old=[{query:'Song Artist',status:'En cola',detail:'YouTube · MP3'}];
  const transfer={id:'yt-1',username:'YouTube',title:'Song',channel:'Artist',state:'Completed, Succeeded'};
  assert.equal(sync(old,[transfer,{...transfer,id:'yt-2'}]),false);assert.equal(old[0].status,'En cola');
  sync(old,[transfer]);assert.equal(old[0].status,'Completada');assert.equal(old[0].transfer.id,'yt-1');
});
test('transfer refresh updates rendered batch summary',async()=>{
  const h=harness(async(action)=>action==='search'?{id:'s'}:action==='results'?{isComplete:true,responses:[{username:'peer',files:[{filename:'Song.mp3',size:100}]}]}:{});
  h.node('batch-input').value='Song';h.node('batch-load').onclick();await h.node('batch-start').onclick();
  h.sync([{username:'peer',filename:'Song.mp3',size:100,state:'Completed, Succeeded'}]);
  assert.match(h.node('batch-summary').textContent,/0 en cola.*1 completadas/);
});

function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('cancel unlocks immediately while a search is stuck and ignores late responses',async()=>{
  const delayed=deferred();
  const h=harness(async(action)=>action==='search'?delayed.promise:{});
  h.node('batch-input').value='Old Song\nAnother';h.node('batch-load').onclick();const old=h.node('batch-start').onclick();
  h.node('batch-cancel').onclick();assert.equal(h.node('batch-load').disabled,false);assert.equal(h.node('batch-input').disabled,false);assert.equal(h.node('batch-start').disabled,true);
  delayed.resolve({id:'old'});await old;
  assert.equal(h.calls.some(x=>x.action==='results'||x.action==='download'),false);assert.equal(h.calls.some(x=>x.action==='stopSearch'&&x.payload.id==='old'),true);
});
test('clear allows a new list while old YouTube search is pending; stale completion cannot affect it',async()=>{
  const delayed=deferred();
  const h=harness(async(action,p)=>{if(action==='search')return {id:p.query};if(action==='results')return {isComplete:true,responses:[]};if(action==='youtubeSearch')return delayed.promise;return {};});
  h.node('batch-input').value='Old';h.node('batch-load').onclick();h.node('batch-youtube').checked=true;const old=h.node('batch-start').onclick();await tick();
  h.node('batch-clear').onclick();assert.equal(h.node('batch-input').value,'');assert.match(h.node('batch-summary').textContent,/\/ 0 canciones/);
  h.node('batch-input').value='New';h.node('batch-load').onclick();h.node('batch-youtube').checked=false;await h.node('batch-start').onclick();const summary=h.node('batch-summary').textContent;
  delayed.resolve([{id:'old-video',title:'Old',channel:'Artist'}]);await old;assert.equal(h.node('batch-summary').textContent,summary);assert.equal(h.calls.some(x=>x.action==='youtubeDownload'),false);
});
test('cancel during download submission does not cancel already submitted transfers or queue another song',async()=>{
  const delayed=deferred();
  const h=harness(async(action,p)=>{if(action==='search')return {id:p.query};if(action==='results')return {isComplete:true,responses:[{username:'peer',files:[{filename:'Song.mp3',size:1}]}]};if(action==='download')return delayed.promise;return {};});
  h.node('batch-input').value='Song\nSecond';h.node('batch-load').onclick();const old=h.node('batch-start').onclick();await tick();h.node('batch-cancel').onclick();
  assert.equal(h.node('batch-load').disabled,false);delayed.resolve({});await old;
  assert.equal(h.calls.filter(x=>x.action==='search').length,1);assert.equal(h.calls.some(x=>x.action==='cancelDownload'),false);
});

test('only selected SoundCloud source is used without a Soulseek login',async()=>{
 const h=harness(async(action)=>action==='soundcloudSearch'?[{id:'123',title:'Song',channel:'Artist'}]:action==='soundcloudDownload'?{id:'sc-job',username:'SoundCloud',state:'Requested'}:{});
 h.node('batch-soulseek').checked=false;h.node('batch-soundcloud').checked=true;h.node('batch-input').value='Song Artist';h.node('batch-load').onclick();await h.node('batch-start').onclick();
 assert.deepEqual(h.calls.map(c=>c.action),['soundcloudSearch','soundcloudDownload']);h.sync([{id:'sc-job',username:'SoundCloud',state:'Completed, Succeeded'}]);assert.match(h.node('batch-summary').textContent,/1 completadas/);
});
test('selected online sources fall back from YouTube to SoundCloud',async()=>{
 const h=harness(async(action)=>action==='youtubeSearch'?[]:action==='soundcloudSearch'?[{id:'123',title:'Song',channel:'Artist'}]:{id:'sc-job',username:'SoundCloud',state:'Requested'});
 h.node('batch-soulseek').checked=false;h.node('batch-youtube').checked=true;h.node('batch-soundcloud').checked=true;h.node('batch-input').value='Song Artist';h.node('batch-load').onclick();await h.node('batch-start').onclick();assert.deepEqual(h.calls.map(c=>c.action),['youtubeSearch','soundcloudSearch','soundcloudDownload']);
});
test('no selected sources prevents any request',async()=>{
 const h=harness(async()=>({}));h.node('batch-soulseek').checked=false;h.node('batch-input').value='Song';h.node('batch-load').onclick();await h.node('batch-start').onclick();assert.equal(h.calls.length,0);
});

const {edition,editionScore,selectVideo}=require('../ui/batch-core.js');
test('Explicit and uncensored versions win over Clean and better-quality unknown files',()=>{
 const result=select('Song Artist',[{username:'fast',hasFreeUploadSlot:true,files:[{filename:'Artist Song (Clean).mp3',bitRate:320},{filename:'Artist Song.mp3',bitRate:320}]},{username:'explicit',files:[{filename:'Artist Song [Explicit].mp3',bitRate:192}]}]);assert.equal(result.username,'explicit');
 assert.equal(selectVideo('Song Artist',[{title:'Song (Clean)',channel:'Artist'},{title:'Song',channel:'Artist'},{title:'Song (Uncensored)',channel:'Artist'}]).title,'Song (Uncensored)');
});
test('ambiguous unlabelled results beside Clean are left for review',()=>{
 assert.equal(selectVideo('Song Artist',[{title:'Song (Radio Edit)',channel:'Artist'},{title:'Song',channel:'Artist'}]),undefined);
 assert.equal(select('Song Artist',[{username:'peer',files:[{filename:'Artist Song [Censored].mp3'}]}]),undefined);
});
test('edition detection does not use age restrictions or confuse artist and song names',()=>{
 assert.equal(edition({title:'Rockabye',channel:'Clean Bandit'}),'unknown');assert.equal(edition('Clean Bandit - Rockabye.mp3'),'unknown');assert.equal(edition('Michael Jackson - Dirty Diana.mp3'),'unknown');assert.equal(edition({title:'Song',ageLimit:18}),'unknown');assert.equal(edition('Song [Dirty]'),'explicit');assert.equal(edition('Song sin censura'),'explicit');assert.equal(edition('Song (Explicit / Clean)'),'clean');assert.equal(editionScore({title:'Song',explicit:true}),2);
});
test('automatic selection checks another source for Explicit before downloading an unlabelled Soulseek file',async()=>{
 const h=harness(async(action)=>action==='search'?{id:'s'}:action==='results'?{isComplete:true,responses:[{username:'peer',files:[{filename:'Artist Song.mp3',size:10}]}]}:action==='youtubeSearch'?[{id:'explicit-video',title:'Song (Explicit)',channel:'Artist'}]:{id:'yt-explicit',username:'YouTube',state:'Requested'});
 h.node('batch-input').value='Song Artist';h.node('batch-load').onclick();h.node('batch-youtube').checked=true;await h.node('batch-start').onclick();assert.equal(h.calls.some(c=>c.action==='download'),false);assert.equal(h.calls.find(c=>c.action==='youtubeDownload').payload.id,'explicit-video');
});
test('automatic list never queues a Clean track when Explicit cannot be confirmed',async()=>{
 const h=harness(async(action)=>action==='youtubeSearch'?[{id:'clean',title:'Song [Clean]',channel:'Artist'},{id:'unknown',title:'Song',channel:'Artist'}]:{});
 h.node('batch-soulseek').checked=false;h.node('batch-youtube').checked=true;h.node('batch-input').value='Song Artist';h.node('batch-load').onclick();await h.node('batch-start').onclick();assert.equal(h.calls.some(c=>c.action.endsWith('Download')),false);assert.match(h.node('batch-summary').textContent,/0 en cola/);
});

test('strict hip-hop preference requires positively identified Explicit and never assumes an unlabelled version is explicit',async()=>{
 const h=harness(async(action)=>action==='youtubeSearch'?[{id:'unknown',title:'Song',channel:'Artist'}]:{});
 h.node('batch-soulseek').checked=false;h.node('batch-youtube').checked=true;h.node('batch-explicit').checked=true;h.node('batch-input').value='Song Artist';h.node('batch-load').onclick();await h.node('batch-start').onclick();assert.equal(h.calls.some(c=>c.action==='youtubeDownload'),false);
});

test('underscored edition tags are recognized and non-explicit never counts as Explicit',()=>{
 assert.equal(edition('Artist_Song_EXPLICIT.mp3'),'explicit');assert.equal(edition('Artist_Song_CLEAN.mp3'),'clean');assert.equal(edition('Song [Non-Explicit]'),'clean');
});
