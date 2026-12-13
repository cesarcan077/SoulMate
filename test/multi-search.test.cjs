const test=require('node:test'),assert=require('node:assert/strict');
const {createMultiSearch}=require('../ui/multi-search-core.js');
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const tick=()=>new Promise(r=>setImmediate(r));
test('all chosen sources start concurrently and partial results survive one provider failure',async()=>{
 const yt=deferred(),sc=deferred(),soul=deferred(),calls=[],updates=[];
 const runner=createMultiSearch({api:async(action)=>{calls.push(action);if(action==='search')return soul.promise;if(action==='youtubeSearch')return yt.promise;if(action==='soundcloudSearch')return sc.promise;if(action==='results')return {isComplete:true,responses:[{username:'peer',files:[{filename:'Song.mp3',length:180},{filename:'cover.jpg'}]}]};},onUpdate:data=>updates.push(JSON.parse(JSON.stringify(data)))});
 const pending=runner.start('Song',['soulseek','youtube','soundcloud']);assert.deepEqual(calls,['search','youtubeSearch','soundcloudSearch']);
 sc.resolve([{id:'123',title:'SoundCloud Song'}]);await tick();assert.equal(updates.at(-1).soundcloud.rows[0].source,'soundcloud');assert.equal(updates.at(-1).soulseek.status,'Buscando');
 yt.reject(Error('Service unavailable'));soul.resolve({id:'s'});await pending;
 assert.equal(updates.at(-1).youtube.status,'Error');assert.equal(updates.at(-1).soundcloud.rows.length,1);assert.equal(updates.at(-1).soulseek.rows.length,1);
});
test('a late response from a cancelled search never replaces newer results',async()=>{
 const old=deferred();let updates=[];
 const runner=createMultiSearch({api:async(action,{query})=>query==='Old'?old.promise:[{id:'new',title:'New'}],onUpdate:data=>updates.push(JSON.parse(JSON.stringify(data)))});
 const first=runner.start('Old',['youtube']);runner.stop();await runner.start('New',['youtube']);const count=updates.length;
 old.resolve([{id:'old',title:'Old'}]);await first;assert.equal(updates.length,count);assert.equal(updates.at(-1).youtube.rows[0].id,'new');
});
test('stopping before Soulseek allocates its search still closes that search',async()=>{
 const delayed=deferred(),calls=[];
 const runner=createMultiSearch({api:async(action,payload)=>{calls.push({action,payload});return action==='search'?delayed.promise:null;},onUpdate(){}});
 const pending=runner.start('Song',['soulseek']);runner.stop();delayed.resolve({id:'late-search'});await pending;
 assert.equal(calls.some(c=>c.action==='results'),false);assert.equal(calls.some(c=>c.action==='stopSearch'&&c.payload.id==='late-search'),true);
});

test('YouTube playlist filter applies only to YouTube in simultaneous search',async()=>{
 const calls=[];let result;
 const runner=createMultiSearch({api:async(action,payload)=>{calls.push({action,payload});return [{id:action==='youtubeSearch'?'PLexamplePlaylist123':'123',kind:payload.kind,title:'Example'}];},onUpdate:data=>{result=data;}});
 await runner.start('Album',['youtube','soundcloud'],{youtubeKind:'albums'});
 assert.equal(calls.find(c=>c.action==='youtubeSearch').payload.kind,'albums');assert.equal(calls.find(c=>c.action==='soundcloudSearch').payload.kind,'videos');assert.equal(result.youtube.rows[0].kind,'albums');
 await runner.start('Song',['youtube']);assert.equal(calls.at(-1).payload.kind,'videos');
});

test('simultaneous search ranks confirmed Explicit results before Clean within each source',async()=>{
 let results;const runner=createMultiSearch({api:async()=>[{id:'clean',title:'Song (Clean)'},{id:'unknown',title:'Song'},{id:'explicit',title:'Song (Explicit)'}],onUpdate:data=>{results=data;}});await runner.start('Song',['youtube']);assert.deepEqual(results.youtube.rows.map(row=>row.id),['explicit','unknown','clean']);
});
