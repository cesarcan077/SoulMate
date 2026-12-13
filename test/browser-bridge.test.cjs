const test=require('node:test'),assert=require('node:assert/strict');
const {startBrowserBridge}=require('../browser-bridge.cjs');
const {createHash}=require('node:crypto');
const config=require('../browser-bridge-config.json'),manifest=require('../chrome-extension/manifest.json');
test('extension public key matches the only accepted browser origin',()=>{
 const digest=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest().subarray(0,16);
 const id=[...digest].map(b=>String.fromCharCode(97+(b>>4),97+(b&15))).join('');assert.equal(id,config.extensionId);assert.deepEqual(manifest.content_scripts[0].matches,['https://www.youtube.com/*','https://m.youtube.com/*']);
});
test('browser bridge queues an exact video only for the authorized extension',async t=>{
 const calls=[];const bridge=await startBrowserBridge({extensionId:config.extensionId,port:0,enqueue:async id=>{calls.push(id);return {id:'yt-job',state:'Requested'};}});t.after(()=>bridge.close());
 const base='http://127.0.0.1:'+bridge.port;
 const headers={Origin:'chrome-extension://'+config.extensionId,'Content-Type':'application/json','X-SoulMate-Client':config.extensionId};
 const send=(body,extra={})=>fetch(base+'/youtube',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)});
 assert.equal((await send({id:'abcdefghijk'},{Origin:'https://www.youtube.com'})).status,403);
 assert.equal((await send({id:'abcdefghijk'},{Origin:'https://evil.test'})).status,403);
 assert.equal((await send({id:'abcdefghijk'},{'X-SoulMate-Client':'wrong'})).status,403);
 assert.equal((await send({id:'invalid'})).status,400);
 assert.equal((await send({id:'abcdefghijk',url:'https://evil.test'})).status,400);
 assert.equal(calls.length,0);
 const response=await send({id:'abcdefghijk'});assert.equal(response.status,202);assert.deepEqual(await response.json(),{ok:true,id:'yt-job',completed:false});assert.deepEqual(calls,['abcdefghijk']);
 const preflight=await fetch(base+'/youtube',{method:'OPTIONS',headers:{Origin:headers.Origin}});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),headers.Origin);
});
test('duplicate bridge requests share one pending enqueue and preserve queue errors',async t=>{
 let resolve,count=0;const pending=new Promise(r=>resolve=r);
 const bridge=await startBrowserBridge({extensionId:config.extensionId,port:0,enqueue:async()=>{count++;return pending;}});t.after(()=>bridge.close());
 const request=()=>fetch('http://127.0.0.1:'+bridge.port+'/youtube',{method:'POST',headers:{Origin:'chrome-extension://'+config.extensionId,'Content-Type':'application/json','X-SoulMate-Client':config.extensionId},body:JSON.stringify({id:'abcdefghijk'})});
 const first=request(),second=request();await new Promise(r=>setTimeout(r,40));assert.equal(count,1);resolve({id:'same',state:'Completed, Succeeded'});const responses=await Promise.all([first,second]);for(const response of responses)assert.equal((await response.json()).completed,true);
});

const vm=require('node:vm');
const nodefs=require('node:fs');
test('extension background validates YouTube sender and sends only video ID to the local endpoint',async()=>{
 let listener;const calls=[];const context={URL,AbortSignal,chrome:{runtime:{id:'extension',onMessage:{addListener:fn=>listener=fn}}},fetch:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({ok:true,id:'yt-job'})};}};
 vm.runInNewContext(nodefs.readFileSync(require.resolve('../chrome-extension/background.js'),'utf8'),context);
 let result;listener({type:'soulmate-download',id:'abcdefghijk',url:'https://www.youtube.com/watch?v=abcdefghijk'},{id:'extension',url:'https://evil.test/watch?v=abcdefghijk'},r=>result=r);assert.equal(result.ok,false);assert.equal(calls.length,0);
 await new Promise(resolve=>listener({type:'soulmate-download',id:'abcdefghijk',url:'https://www.youtube.com/watch?v=abcdefghijk'},{id:'extension',url:'https://www.youtube.com/watch?v=abcdefghijk'},r=>{result=r;resolve();}));assert.equal(result.ok,true);assert.equal(calls[0].url,'http://127.0.0.1:17849/youtube');assert.deepEqual(JSON.parse(calls[0].options.body),{id:'abcdefghijk'});
});

test('YouTube internal navigation uses current URL even when sender document still reports the old video or homepage',async()=>{
 let listener;const sent=[];
 const context={URL,AbortSignal,chrome:{runtime:{id:'extension',onMessage:{addListener:fn=>listener=fn}}},fetch:async(url,options)=>{sent.push(JSON.parse(options.body));return {ok:true,json:async()=>({ok:true})};}};
 vm.runInNewContext(nodefs.readFileSync(require.resolve('../chrome-extension/background.js'),'utf8'),context);
 const send=(id,url,senderUrl)=>new Promise(resolve=>listener({type:'soulmate-download',id,url},{id:'extension',frameId:0,url:senderUrl},resolve));
 for(const old of ['https://www.youtube.com/watch?v=oldvideo123','https://www.youtube.com/']){
  assert.equal((await send('abcdefghijk','https://www.youtube.com/watch?v=abcdefghijk',old)).ok,true);
  assert.equal((await send('ZYXWVUTSRQP','https://www.youtube.com/watch?v=ZYXWVUTSRQP',old)).ok,true);
  assert.equal((await send('123456789ab','https://www.youtube.com/shorts/123456789ab',old)).ok,true);
 }
 assert.deepEqual(sent.map(x=>x.id),['abcdefghijk','ZYXWVUTSRQP','123456789ab','abcdefghijk','ZYXWVUTSRQP','123456789ab']);
 const count=sent.length;
 assert.equal((await send('abcdefghijk','https://www.youtube.com/watch?v=ZYXWVUTSRQP','https://www.youtube.com/')).ok,false);
 assert.equal((await send('abcdefghijk','https://evil.test/watch?v=abcdefghijk','https://www.youtube.com/')).ok,false);
 assert.equal((await send('abcdefghijk','https://www.youtube.com/watch?v=abcdefghijk','https://evil.test/')).ok,false);
 assert.equal(sent.length,count);
});
