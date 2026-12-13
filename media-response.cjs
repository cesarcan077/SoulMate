const {open}=require('node:fs/promises');
const {Readable}=require('node:stream');
const path=require('node:path');
const types={'.mp3':'audio/mpeg','.wav':'audio/wav','.flac':'audio/flac','.m4a':'audio/mp4','.aac':'audio/aac','.ogg':'audio/ogg','.opus':'audio/ogg','.aiff':'audio/aiff','.alac':'audio/mp4'};
async function audioResponse(file,request){
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  const handle=await open(file,'r');
  try{
    const {size}=await handle.stat();let start=0,end=size-1,status=200;
    const headers={'Accept-Ranges':'bytes','Content-Type':types[path.extname(file).toLowerCase()]||'application/octet-stream'};
    const range=request.headers.get('range');
    if(range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(range);
      if(match&&(match[1]||match[2])){
        if(match[1]){start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),size-1):size-1;}
        else{start=Math.max(0,size-Number(match[2]));}
      }else{start=NaN;}
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start){await handle.close();return new Response(null,{status:416,headers:{...headers,'Content-Range':`bytes */${size}`}});}
      status=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`;
    }
    headers['Content-Length']=String(Math.max(0,end-start+1));
    if(request.method==='HEAD'||size===0){await handle.close();return new Response(null,{status,headers});}
    const body=Readable.toWeb(handle.createReadStream({start,end,autoClose:true}));
    return new Response(body,{status,headers});
  }catch(error){await handle.close().catch(()=>{});throw error;}
}
module.exports={audioResponse};
