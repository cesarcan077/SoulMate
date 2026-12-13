const test=require('node:test'),assert=require('node:assert/strict');
const {audioQuality}=require('../audio-quality.cjs');
const {createYouTube}=require('../youtube.cjs');
test('audio quality uses selected audio stream and never certifies original 320',()=>{
 const q=audioQuality({acodec:'opus',vcodec:'none',abr:131.5,asr:48000,formats:[{acodec:'mp3',vcodec:'none',abr:320}]});
 assert.equal(q.codec,'opus');assert.equal(q.bitrate,131.5);assert.equal(q.sampleRate,48000);assert.equal(q.authenticity,'unverified');assert.equal(q.basis,'reported');
 assert.equal(audioQuality({acodec:'mp3',vcodec:'none',abr:320}).authenticity,'unverified');
});
test('combined video bandwidth is not presented as audio bitrate',()=>{
 assert.equal(audioQuality({acodec:'aac',vcodec:'avc1',tbr:4000}).bitrate,null);
 assert.equal(audioQuality({formats:[{vcodec:'none',acodec:'opus',tbr:128},{vcodec:'avc1',acodec:'aac',tbr:5000}]}).bitrate,128);
 const q=audioQuality({duration:100,formats:[{vcodec:'none',acodec:'opus',filesize_approx:1600000}]});assert.equal(q.bitrate,128);assert.equal(q.basis,'estimated');
 assert.equal(audioQuality({acodec:'opus',vcodec:'none',abr:'NA',tbr:-10}).bitrate,null);
});
test('quality lookup checks registered IDs, uses metadata only and caches concurrent requests',async()=>{
 let probes=0;const calls=[];
 const service=createYouTube({toolsDir:'.',dataDir:'.',downloadRoot:()=>'.',nodePath:process.execPath,toolRunner:args=>{calls.push(args);return {promise:Promise.resolve(JSON.stringify(args.includes('--flat-playlist')?{entries:[{id:'abcdefghijk',title:'Test'}]}:(probes++,{id:'abcdefghijk',vcodec:'none',acodec:'opus',abr:130})))}}});
 await assert.rejects(service.quality('abcdefghijk'),/resultados/);await service.search('Test');
 const [a,b]=await Promise.all([service.quality('abcdefghijk'),service.quality('abcdefghijk')]);assert.deepEqual(a,b);assert.equal(probes,1);assert.equal(a.bitrate,130);
 const probe=calls.find(args=>args.includes('--format'));assert.equal(probe.includes('--skip-download'),true);assert.equal(probe.includes('--extract-audio'),false);assert.equal(probe.at(-1),'https://music.youtube.com/watch?v=abcdefghijk');
});
test('failed metadata lookup can be retried without retaining a failed cache entry',async()=>{
 let fail=true;const service=createYouTube({toolsDir:'.',dataDir:'.',downloadRoot:()=>'.',nodePath:process.execPath,toolRunner:args=>({promise:args.includes('--flat-playlist')?Promise.resolve(JSON.stringify({entries:[{id:'abcdefghijk'}]})):fail?Promise.reject(Error('offline')):Promise.resolve(JSON.stringify({id:'abcdefghijk',acodec:'aac',vcodec:'none',abr:128}))})});
 await service.search('Test');await assert.rejects(service.quality('abcdefghijk'),/offline/);fail=false;assert.equal((await service.quality('abcdefghijk')).bitrate,128);
});

test('quality control updates the source cell and clearly separates converted MP3',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');let click,calls=0;
 const cell={dataset:{source:'youtube',id:'abcdefghijk'},innerHTML:''};
 const context={window:{},document:{addEventListener:(name,fn)=>click=fn,querySelectorAll:()=>[cell]},esc:value=>String(value).replaceAll('<','&lt;'),api:async(action,payload)=>{calls++;assert.equal(action,'youtubeQuality');assert.equal(payload.id,'abcdefghijk');return {codec:'opus',bitrate:131,sampleRate:48000};},toast:()=>{}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../ui/audio-quality.js'),'utf8'),context);
 assert.match(context.window.sourceQualityCell({id:'abcdefghijk'},'youtube'),/Ver calidad/);
 assert.equal(context.window.sourceQualityCell({id:'PLexample',kind:'albums'},'youtube'),'Por canción');
 await click({target:{closest:()=>({dataset:{qualitySource:'youtube',qualityId:'abcdefghijk'}})},preventDefault(){},stopImmediatePropagation(){}});
 assert.equal(calls,1);assert.match(cell.innerHTML,/OPUS ≈ 131 kbps · 48 kHz/);assert.match(cell.innerHTML,/MP3 recodificado/);assert.match(cell.innerHTML,/origen no verificado/);assert.doesNotMatch(cell.innerHTML,/Ver calidad/);
});
