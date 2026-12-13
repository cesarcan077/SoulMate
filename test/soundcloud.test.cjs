const {executable}=require('../platform.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {soundCloudURL,soundCloudTarget,soundCloudTracks}=require('../soundcloud.cjs');
const {createYouTube}=require('../youtube.cjs');
test('SoundCloud accepts canonical track links and rejects unrelated or credentialed URLs',()=>{
 assert.equal(soundCloudURL('https://soundcloud.com/artist/track?utm_source=share'),'https://soundcloud.com/artist/track');
 for(const url of ['http://soundcloud.com/a/b','https://soundcloud.com.evil.test/a/b','https://user:pass@soundcloud.com/a/b','file:///a','https://soundcloud.com/a/sets/album'])assert.equal(soundCloudURL(url),null);
 assert.equal(soundCloudTarget('Song Artist',10),'scsearch10:Song Artist');assert.throws(()=>soundCloudTarget('https://example.com/file',10),/enlace completo/);
 const tracks=soundCloudTracks({entries:[{id:'123',title:'Song',uploader:'Artist',duration:90},{id:'456',availability:'premium_only'},{id:'https://evil.test'}]});assert.equal(tracks.length,1);assert.equal(tracks[0].channel,'Artist');assert.equal(tracks[0].url,'https://api.soundcloud.com/tracks/123');
});
test('SoundCloud service queues MP3, completes, restores history and clears entries without deleting files',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-sc-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.writeFile(executable(root,'ffmpeg'),'fixture');
 const output=path.join(root,'SoundCloud','Song [123].mp3');let conversionArgs;
 const options={toolsDir:root,dataDir:root,downloadRoot:()=>root,nodePath:process.execPath,provider:'soundcloud',toolRunner:(args,{onLine})=>({child:{exitCode:0},promise:(async()=>{if(args.includes('--skip-download'))return JSON.stringify({entries:[{id:'123',title:'Song',uploader:'Artist'}]});conversionArgs=args;await fs.writeFile(output,'mock audio');onLine('SM_FILE:'+JSON.stringify(output));return '';})()})};
 const service=createYouTube(options);await service.init();await assert.rejects(service.download('999'),/resultados/);await service.search('Song Artist',5);const job=await service.download('123');
 for(let i=0;i<100&&!job.state.includes('Completed');i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(job.state,'Completed, Succeeded');assert.equal(job.source,'soundcloud');assert.equal(job.username,'SoundCloud');assert.match(job.id,/^sc-/);assert.equal(job.localFilename,await fs.realpath(output));assert.equal(conversionArgs.at(-1),'https://api.soundcloud.com/tracks/123');assert.equal(conversionArgs[conversionArgs.indexOf('--audio-format')+1],'mp3');assert.ok(conversionArgs.includes('--embed-metadata'));assert.ok(conversionArgs.includes('--embed-thumbnail'));assert.equal(service.groups()[0].username,'SoundCloud');
 assert.equal((await service.download('123')).id,job.id);
 const restored=createYouTube(options);await restored.init();assert.equal(restored.get(job.id).state,'Completed, Succeeded');assert.equal(await restored.clear(),1);assert.equal(await fs.readFile(output,'utf8'),'mock audio');
});
test('YouTube search and job identification remain separate from SoundCloud',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-yt-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));let target;
 const service=createYouTube({toolsDir:root,dataDir:root,downloadRoot:()=>root,nodePath:process.execPath,toolRunner:args=>{target=args.at(-1);return {promise:Promise.resolve(JSON.stringify({entries:[{id:'abcdefghijk',title:'Video'}]}))};}});
 const results=await service.search('Song',5);assert.equal(target,'ytsearch5:Song');assert.equal(results[0].url,'https://music.youtube.com/watch?v=abcdefghijk');assert.equal(service.groups().length,0);
});

test('browser enqueue resolves metadata for the exact video without a search or playlist',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-browser-video-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.writeFile(executable(root,'ffmpeg'),'fixture');const argsSeen=[];
 const service=createYouTube({toolsDir:root,dataDir:root,downloadRoot:()=>root,nodePath:process.execPath,toolRunner:(args)=>{argsSeen.push(args);return {child:{exitCode:0},promise:Promise.resolve(args.includes('--skip-download')?JSON.stringify({id:'abcdefghijk',title:'Exact video'}):'')};}});
 await assert.rejects(service.downloadVideo('invalid'),/no válido/);const job=await service.downloadVideo('abcdefghijk');assert.equal(job.videoId,'abcdefghijk');assert.equal(job.title,'Exact video');assert.equal(argsSeen[0].at(-1),'https://www.youtube.com/watch?v=abcdefghijk');assert.equal(argsSeen[0].includes('--skip-download'),true);
 for(let i=0;i<100&&!job.state.includes('Completed');i++)await new Promise(r=>setTimeout(r,10));
});

test('YouTube returns only the selected kind and registers playlists for opening',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-yt-kind-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));let target;
 const service=createYouTube({toolsDir:root,dataDir:root,downloadRoot:()=>root,nodePath:process.execPath,toolRunner:args=>{target=args.at(-1);return {promise:Promise.resolve(JSON.stringify({entries:[{id:'abcdefghijk',title:'Video'},{id:'PLexamplePlaylist123',title:'Playlist'}]}))};}});
 const videos=await service.search('Example',10,'videos');assert.equal(target,'ytsearch10:Example');assert.deepEqual(videos.map(v=>v.id),['abcdefghijk']);
 const lists=await service.search('Example',10,'albums');assert.match(target,/sp=EgIQAw/);assert.deepEqual(lists.map(v=>v.id),['PLexamplePlaylist123']);assert.equal(lists[0].kind,'albums');assert.match(lists[0].url,/playlist\?list=/);
});

test('YouTube jobs save title-only MP3 names and keep matching titles separate',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-yt-names-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));await fs.writeFile(executable(root,'ffmpeg'),'fixture');const templates=[];
 const service=createYouTube({toolsDir:root,dataDir:root,downloadRoot:()=>root,nodePath:process.execPath,toolRunner:(args,{onLine})=>({child:{exitCode:0},promise:(async()=>{
  if(args.includes('--skip-download'))return JSON.stringify({entries:[{id:'abcdefghijk',title:'Same title'},{id:'ZYXWVUTSRQP',title:'Same title'}]});
  templates.push(args[args.indexOf('--output')+1]);const output=path.join(args[args.indexOf('--paths')+1],'Same title.mp3');await fs.writeFile(output,args.at(-1));onLine('SM_FILE:'+JSON.stringify(output));return '';
 })()})});
 await service.init();await service.search('Same title');const first=await service.download('abcdefghijk'),second=await service.download('ZYXWVUTSRQP');
 for(let i=0;i<200&&![first,second].every(job=>job.state.includes('Completed'));i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(first.state,'Completed, Succeeded');assert.equal(second.state,'Completed, Succeeded');assert.equal(first.filename,'Same title.mp3');assert.equal(second.filename,'Same title (2).mp3');assert.equal(templates.every(template=>template==='%(title).180B.%(ext)s'),true);
 assert.match(await fs.readFile(first.localFilename,'utf8'),/abcdefghijk/);assert.match(await fs.readFile(second.localFilename,'utf8'),/ZYXWVUTSRQP/);
});
