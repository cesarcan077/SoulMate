'use strict';
const http=require('node:http');
const {validVideo}=require('./youtube.cjs');
async function startBrowserBridge({extensionId,port=17849,enqueue}){
  const origin='chrome-extension://'+extensionId;const pending=new Map();
  const server=http.createServer(async(req,res)=>{
    const send=(status,data)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin'});res.end(JSON.stringify(data));};
    if(req.headers.host!=='127.0.0.1:'+server.address().port||req.headers.origin!==origin)return send(403,{error:'Origen no autorizado.'});
    if(req.url!=='/youtube')return send(404,{error:'Ruta no disponible.'});
    if(req.method==='OPTIONS'){
      res.writeHead(204,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type, X-SoulMate-Client','Vary':'Origin'});return res.end();
    }
    if(req.method!=='POST')return send(405,{error:'Método no permitido.'});
    if(req.headers['x-soulmate-client']!==extensionId||req.headers['content-type']!=='application/json')return send(403,{error:'Cliente no autorizado.'});
    let length=0,body='';
    try{
      for await(const chunk of req){length+=chunk.length;if(length>1024)return send(413,{error:'Solicitud demasiado grande.'});body+=chunk.toString('utf8');}
      let data;try{data=JSON.parse(body);}catch{return send(400,{error:'Solicitud no válida.'});}
      if(!validVideo(data?.id)||Object.keys(data).some(k=>k!=='id'))return send(400,{error:'Vídeo no válido.'});
      if(!pending.has(data.id)){
        if(pending.size>=3)return send(429,{error:'Hay varios vídeos procesándose. Espera un momento.'});
        const task=Promise.resolve().then(()=>enqueue(data.id));pending.set(data.id,task);
        task.finally(()=>pending.delete(data.id)).catch(()=>{});
      }
      const job=await pending.get(data.id);
      send(202,{ok:true,id:job.id,completed:String(job.state).includes('Succeeded')});
    }catch(error){send(502,{error:error.message||'No se pudo añadir la descarga.'});}
  });
  server.requestTimeout=10000;server.headersTimeout=10000;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  return {port:server.address().port,close(){server.close();server.closeAllConnections();}};
}
module.exports={startBrowserBridge};
