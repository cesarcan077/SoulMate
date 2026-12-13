const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {publishNamedMp3}=require('../download-names.cjs');
test('downloads use title only and keep different tracks with identical titles',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-titles-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const stage=path.join(root,'stage');await fs.mkdir(stage);const file=path.join(stage,'Song.mp3');
 await fs.writeFile(file,'first');assert.equal(path.basename(await publishNamedMp3(file,root)),'Song.mp3');
 await fs.writeFile(file,'second');assert.equal(path.basename(await publishNamedMp3(file,root)),'Song (2).mp3');
 assert.equal(await fs.readFile(path.join(root,'Song.mp3'),'utf8'),'first');assert.equal(await fs.readFile(path.join(root,'Song (2).mp3'),'utf8'),'second');
});
test('simultaneous title collisions never overwrite an existing file',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'soul-collision-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const files=await Promise.all(['a','b'].map(async name=>{const dir=path.join(root,name);await fs.mkdir(dir);const file=path.join(dir,'Same.mp3');await fs.writeFile(file,name);return file;}));
 const output=await Promise.all(files.map(file=>publishNamedMp3(file,root)));assert.equal(new Set(output).size,2);assert.deepEqual((await Promise.all(output.map(file=>fs.readFile(file,'utf8')))).sort(),['a','b']);
});
