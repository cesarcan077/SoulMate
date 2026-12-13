const test=require('node:test'),assert=require('node:assert/strict');
const {albumFromDirectoryResponse}=require('../album-utils.cjs');
test('reads the array of directories returned by Soulseek and ignores cover art',()=>{
  const dir='@@share\\Artist\\Album';
  const result=albumFromDirectoryResponse('peer',dir,[{name:dir,files:[{filename:'01 - Track.mp3',size:123},{filename:'02 - Track.flac',size:456},{filename:'cover.jpg',size:789}]}]);
  assert.equal(result.files.length,2);assert.equal(result.files[0].filename,dir+'\\01 - Track.mp3');assert.equal(result.title,'Album');
});
test('selects only the requested album when multiple directories are returned',()=>{
  const dir='Music\\Album';
  const result=albumFromDirectoryResponse('peer',dir,[{name:'Music\\Other',files:[{filename:'wrong.mp3',size:1}]},{name:dir,files:[{filename:'correct.mp3',size:2}]}]);
  assert.equal(result.files.length,1);assert.equal(result.files[0].filename,dir+'\\correct.mp3');
  assert.throws(()=>albumFromDirectoryResponse('peer','Music\\Missing',[{name:'Music\\Other',files:[]},{name:'Music\\Another',files:[]}]),/No se encontraron/);
});
