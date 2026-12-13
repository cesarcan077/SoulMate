const test=require('node:test'),assert=require('node:assert/strict');
const {createYouTube}=require('../youtube.cjs');
function service(answer){const calls=[];return {calls,api:createYouTube({toolsDir:'.',dataDir:'.',downloadRoot:()=>'.',nodePath:process.execPath,toolRunner:args=>{calls.push(args.at(-1));return {promise:Promise.resolve().then(()=>answer(args.at(-1))).then(data=>JSON.stringify(data))};}})};}
const song=(id,title='Song')=>({id,title});
test('Music songs precede videos, duplicates retain Music link, limit is respected',async()=>{
 const {api,calls}=service(url=>({entries:url.includes('music.youtube.com/search')?[song('abcdefghijk')]:[song('abcdefghijk'),song('ZYXWVUTSRQP'),song('123456789ab')]}));
 const rows=await api.search('Artist & Song',2);assert.equal(calls.length,2);const first=new URL(calls[0]);assert.equal(first.hostname,'music.youtube.com');assert.equal(first.searchParams.get('q'),'Artist & Song');assert.equal(first.hash,'#songs');assert.deepEqual(rows.map(row=>row.catalog),['music','videos']);assert.equal(rows[0].url,'https://music.youtube.com/watch?v=abcdefghijk');assert.equal(rows.length,2);
});
test('a full Music result avoids querying normal video search',async()=>{
 const {api,calls}=service(()=>({entries:[song('abcdefghijk')]}));assert.equal((await api.search('Song',1))[0].catalog,'music');assert.equal(calls.length,1);
});
test('Music errors or empty results fall back to normal videos',async()=>{
 for(const failure of [true,false]){const {api,calls}=service(url=>{if(url.includes('music.youtube.com/search')){if(failure)throw Error('Music unavailable');return {entries:[]};}return {entries:[song('abcdefghijk')]};});assert.equal((await api.search('Song',1))[0].catalog,'videos');assert.equal(calls.length,2);}
});
test('partial Music results survive fallback errors; both failures remain visible',async()=>{
 const {api}=service(url=>{if(url.includes('music.youtube.com/search'))return {entries:[song('abcdefghijk')]};throw Error('Video unavailable');});assert.equal((await api.search('Song',2)).length,1);
 const failed=service(()=>{throw Error('offline');});await assert.rejects(failed.api.search('Song'),/offline/);
});
