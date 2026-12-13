const fs=require('node:fs/promises');
const path=require('node:path');
const audio=/\.(mp3|flac|m4a|aac|ogg|opus|wav|aiff|alac)$/i;
function get(object,name){if(!object||typeof object!=='object')return undefined;const key=Object.keys(object).find(k=>k.toLowerCase()===name.toLowerCase());return key?object[key]:undefined;}
function eventPath(events,id){
  for(const event of events||[]){
    try{
      const value=get(event,'data');const data=typeof value==='string'?JSON.parse(value):value;
      if(String(get(get(data,'transfer'),'id')).toLowerCase()===String(id).toLowerCase())return get(data,'localFilename');
    }catch{}
  }
  return undefined;
}
async function resolveDownloadedFile(transfer,root,events=[]){
  if(!transfer||!String(transfer.state).includes('Succeeded'))throw Error('La descarga todavía no está completada.');
  const parts=String(transfer.filename||'').split(/[\\/]/);
  if(parts.some(p=>p==='..')||!audio.test(parts.at(-1)||''))throw Error('Archivo de audio no válido.');
  const recorded=eventPath(events,transfer.id);
  const candidates=recorded?[recorded]:[path.join(root,parts.at(-2)||'',parts.at(-1)),path.join(root,parts.at(-1))];
  const realRoot=await fs.realpath(root);
  for(const candidate of candidates){
    try{
      const file=await fs.realpath(candidate),relative=path.relative(realRoot,file);
      if(!relative||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative)||!audio.test(file))continue;
      const stat=await fs.stat(file);
      if(stat.isFile()&&stat.size===Number(transfer.size))return file;
    }catch{}
  }
  throw Error('No se encuentra el archivo descargado. Puede haberse movido o cambiado la carpeta de descargas.');
}
module.exports={resolveDownloadedFile,eventPath};
