const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {audioResponse}=require('../media-response.cjs');
test('audio serves exact byte ranges for forward and backward seeks',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'soul-seek-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'test.mp3');await fs.writeFile(file,Buffer.from('0123456789'));
 const request=(range,method='GET')=>({method,headers:new Headers(range?{range}:{})});
 for(const [range,body,contentRange] of [['bytes=6-','6789','bytes 6-9/10'],['bytes=1-3','123','bytes 1-3/10'],['bytes=-2','89','bytes 8-9/10'],['bytes=8-99','89','bytes 8-9/10']]){
  const r=await audioResponse(file,request(range));assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),contentRange);assert.equal(r.headers.get('accept-ranges'),'bytes');assert.equal(r.headers.get('content-type'),'audio/mpeg');assert.equal(Number(r.headers.get('content-length')),body.length);assert.equal(await r.text(),body);
 }
 const all=await audioResponse(file,request());assert.equal(all.status,200);assert.equal(await all.text(),'0123456789');
 const head=await audioResponse(file,request('bytes=2-4','HEAD'));assert.equal(head.status,206);assert.equal(head.headers.get('content-length'),'3');assert.equal(await head.text(),'');
 for(const range of ['bytes=20-','bytes=5-2','bytes=-0','bytes=','bytes=0-1,4-5']){const r=await audioResponse(file,request(range));assert.equal(r.status,416);assert.equal(r.headers.get('content-range'),'bytes */10');}
});
