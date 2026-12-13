const {executable}=require('../platform.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createMetadata,identify,matchRecording}=require('../metadata.cjs');
const row={id:'11111111-1111-1111-1111-111111111111',score:100,title:'Song','artist-credit':[{name:'Artist'}],length:100000,releases:[]};
test('matches require title and artist, reject ambiguity, duration mismatch and Clean editions',()=>{
 const known={title:'Song',artist:'Artist'};assert.equal(matchRecording([row],known,100),row);assert.equal(matchRecording([row,{...row,id:'other'}],known,100),null);assert.equal(matchRecording([row],known,110),null);assert.equal(matchRecording([{...row,disambiguation:'clean version'}],known,100),null);assert.equal(matchRecording([row],{title:'Other',artist:'Artist'},100),null);
 assert.deepEqual(identify({},'01 Artist - Song.mp3'),known);
});
test('missing tags are enriched without changing audio codec or replacing existing artist',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sm-tags-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'Artist - Song.mp3');await fs.writeFile(file,'original');let remux,requests=0;
 const service=createMetadata({toolsDir:dir,wait:async()=>{},fetcher:async()=>{requests++;return {ok:true,json:async()=>({recordings:[row]})};},runner:async(exe,args)=>{
 if(path.basename(exe).replace(/\.exe$/,'')==='ffprobe')return {stdout:JSON.stringify({format:{duration:'100',tags:{artist:'Artist'}},streams:[{disposition:{attached_pic:1}}]})};
 remux=args;await fs.writeFile(args.at(-1),'tagged');return {stdout:''};}});
 const result=await service.enrich(file);assert.equal(requests,1);assert.equal(await fs.readFile(file,'utf8'),'tagged');assert.equal(remux[remux.indexOf('-c')+1],'copy');assert.ok(remux.includes('title=Song'));assert.ok(!remux.includes('artist=Artist'));assert.equal(result.musicbrainzId,row.id);assert.equal((await fs.readdir(dir)).length,1);
});
test('network and writer failures preserve original file and clean temporary outputs',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sm-tags-fail-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'Artist - Song.mp3');await fs.writeFile(file,'original');
 const service=createMetadata({toolsDir:dir,wait:async()=>{},fetcher:async()=>{throw Error('offline');},runner:async(exe,args)=>{if(path.basename(exe).replace(/\.exe$/,'')==='ffprobe')return {stdout:'{"format":{"tags":{}},"streams":[]}'};await fs.writeFile(args.at(-1),'partial');throw Error('failed');}});
 assert.equal((await service.enrich(file)).status,'review');assert.equal(await fs.readFile(file,'utf8'),'original');assert.deepEqual(await fs.readdir(dir),['Artist - Song.mp3']);
});
test('real MP3 gets readable tags through stream copying',async t=>{
 const {execFile}=require('node:child_process'),run=require('node:util').promisify(execFile),toolsDir=process.env.SOULMATE_TEST_TOOLS||path.join(__dirname,'..','tools');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sm-tags-real-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'Artist - Song.mp3');
 await run(executable(toolsDir,'ffmpeg'),['-nostdin','-v','error','-f','lavfi','-i','sine=frequency=440:duration=1','-c:a','libmp3lame',file],{windowsHide:true});
 const hash=async()=> (await run(executable(toolsDir,'ffmpeg'),['-v','error','-i',file,'-map','0:a','-c','copy','-f','hash','-'],{windowsHide:true})).stdout;
 const before=await hash();const service=createMetadata({toolsDir,wait:async()=>{},fetcher:async()=>({ok:true,json:async()=>({recordings:[]})})});await service.enrich(file);assert.equal(await hash(),before);
 const {stdout}=await run(executable(toolsDir,'ffprobe'),['-v','error','-show_format','-of','json',file],{windowsHide:true});const tags=JSON.parse(stdout).format.tags;assert.equal(tags.title,'Song');assert.equal(tags.artist,'Artist');
});

test('identified album supplies embedded cover and track number in a real MP3',async t=>{
 const run=require('node:util').promisify(require('node:child_process').execFile),toolsDir=process.env.SOULMATE_TEST_TOOLS||path.join(__dirname,'..','tools');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sm-tags-cover-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'Artist - Song.mp3'),png=path.join(dir,'cover.png'),release='22222222-2222-2222-2222-222222222222';
 await run(executable(toolsDir,'ffmpeg'),['-nostdin','-v','error','-f','lavfi','-i','sine=frequency=440:duration=1','-c:a','libmp3lame',file],{windowsHide:true});
 await run(executable(toolsDir,'ffmpeg'),['-nostdin','-v','error','-f','lavfi','-i','color=c=blue:s=64x64','-frames:v','1',png],{windowsHide:true});const image=await fs.readFile(png);
 const service=createMetadata({toolsDir,wait:async()=>{},fetcher:async url=>{
 if(url.startsWith('https://coverartarchive.org/'))return new Response(image);
 return {ok:true,json:async()=>url.includes('/recording/')?{recordings:[{...row,length:1000,releases:[{id:release,title:'Album',date:'2020-01-01',status:'Official'}]}]}:{'artist-credit':[{name:'Artist'}],media:[{position:1,tracks:[{number:'3',recording:{id:row.id}}]}]}};
 }});const result=await service.enrich(file);assert.equal(result.status,'complete');
 const {stdout}=await run(executable(toolsDir,'ffprobe'),['-v','error','-show_format','-show_streams','-of','json',file],{windowsHide:true});const info=JSON.parse(stdout);assert.equal(info.format.tags.album,'Album');assert.equal(info.format.tags.track,'3');assert.equal(info.format.tags.artist,'Artist');assert.ok(info.streams.some(s=>s.disposition?.attached_pic===1));assert.ok(!(await fs.readdir(dir)).some(name=>name.startsWith('.soulmate-tags')));
});
