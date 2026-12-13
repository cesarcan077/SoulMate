const normalize=value=>String(value||'').replaceAll('/',String.fromCharCode(92)).replace(/^[\\]+|[\\]+$/g,'');
function albumFromDirectoryResponse(username,directory,response){
  const directories=Array.isArray(response)?response:[response];
  const target=directories.find(d=>normalize(d?.name||d?.directory)===normalize(directory))||(directories.length===1?directories[0]:null);
  const files=(target?.files||[]).filter(f=>typeof f.filename==='string'&&/\.(mp3|flac|m4a|aac|ogg|opus|wav|aiff|alac)$/i.test(f.filename)&&!f.filename.split(/[\\/]/).includes('..')).map(f=>({...f,filename:/[\\/]/.test(f.filename)?f.filename:directory+String.fromCharCode(92)+f.filename}));
  if(!files.length)throw Error('No se encontraron canciones disponibles en esta carpeta.');
  return {source:'soulseek',username,title:normalize(directory).split(String.fromCharCode(92)).at(-1),directory,files:files.slice(0,500),totalFiles:files.length};
}
module.exports={albumFromDirectoryResponse};
