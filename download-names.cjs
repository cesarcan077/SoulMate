const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const path=require('node:path');
async function publishNamedMp3(source,directory){
  const base=path.basename(source),extension=path.extname(base),title=path.basename(base,extension);
  if(extension.toLowerCase()!=='.mp3'||!title)throw Error('Archivo MP3 no válido.');
  for(let number=1;number<=10000;number++){
    const destination=path.join(directory,number===1?base:title+' ('+number+')'+extension);
    try{await fs.copyFile(source,destination,constants.COPYFILE_EXCL);await fs.unlink(source).catch(()=>{});return destination;}
    catch(error){if(error.code!=='EEXIST')throw error;}
  }
  throw Error('Hay demasiados archivos con el mismo título.');
}
module.exports={publishNamedMp3};
