const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {executable}=require('../platform.cjs');
test('native executables have Windows suffix only on Windows',()=>{
 for(const tool of ['slskd','yt-dlp','ffmpeg','ffprobe']){
  assert.equal(executable('tools',tool,'win32'),path.join('tools',tool+'.exe'));
  assert.equal(executable('tools',tool,'darwin'),path.join('tools',tool));
 }
});
