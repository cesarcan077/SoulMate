const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {resolveDownloadedFile}=require('../local-media.cjs');
test('resolves the exact completed event, including renamed collisions',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-media-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const file=path.join(root,'track (2).mp3');await fs.writeFile(file,'audio');
  const result=await resolveDownloadedFile({id:'completed',filename:'remote\\track.mp3',state:'Completed, Succeeded',size:5},root,[{data:JSON.stringify({transfer:{id:'completed'},localFilename:file})}]);
  assert.equal(result,await fs.realpath(file));
});
test('does not open unfinished downloads, unrelated files or traversal paths',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-media-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const audio=path.join(root,'track.mp3');await fs.writeFile(audio,'audio');
  await assert.rejects(resolveDownloadedFile({id:'x',filename:'track.mp3',state:'InProgress',size:5},root),/completada/);
  await assert.rejects(resolveDownloadedFile({id:'x',filename:'..\\track.mp3',state:'Completed, Succeeded',size:5},root),/no válido/);
  const outside=path.join(root,'..','outside.mp3');
  await assert.rejects(resolveDownloadedFile({id:'x',filename:'track.mp3',state:'Completed, Succeeded',size:5},root,[{data:{transfer:{id:'x'},localFilename:outside}}]),/No se encuentra/);
});
