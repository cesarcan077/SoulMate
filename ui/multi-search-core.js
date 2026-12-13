'use strict';
(function(root){
  const editions=typeof module==='object'?require('./batch-core.js'):root.batchCore;
  function createMultiSearch({api,onUpdate,now=Date.now,wait=()=>new Promise(r=>setTimeout(r,750))}){
    let current=null;
    const live=run=>current===run&&!run.stopped;
    const stopSoul=run=>{if(run.id)api('stopSearch',{id:run.id}).catch(()=>{});};
    function stop(){if(current){current.stopped=true;stopSoul(current);current=null;}}
    async function soulseek(query,run){
      try{
        const result=await api('search',{query});run.id=result.id;
        const start=now();let stopped=false;
        while(live(run)&&now()-start<35000){
          const result=await api('results',{id:run.id});if(!live(run))return [];
          if(result.isComplete&&!(result.responseCount>0&&!result.responses?.length))return (result.responses||[]).flatMap(r=>(r.files||[]).filter(f=>!f.isLocked&&/\.(mp3|flac|m4a|aac|ogg|opus|wav|aiff|alac)$/i.test(f.filename)).map(f=>({...f,username:r.username,source:'soulseek',title:String(f.filename).split(/[\\/]/).pop(),duration:f.length,channel:r.username})));
          if(!stopped&&now()-start>=12000){stopSoul(run);stopped=true;}
          await wait();
        }
        if(live(run))throw Error('El motor no publicó resultados a tiempo.');return [];
      }finally{stopSoul(run);run.id=null;}
    }
    async function start(query,sources,{youtubeKind='videos'}={}){
      stop();const run={stopped:false,id:null,results:{}};current=run;
      for(const source of sources)run.results[source]={status:'Buscando',rows:[]};
      onUpdate(run.results);
      await Promise.allSettled(sources.map(async source=>{
        try{
          const rows=source==='soulseek'?await soulseek(query,run):(await api(source+'Search',{query,limit:30,kind:source==='youtube'?youtubeKind:'videos'})).map(v=>({...v,source}));
          if(editions)rows.sort((a,b)=>editions.editionScore(b)-editions.editionScore(a));
          if(live(run))run.results[source]={status:'Lista',rows};
        }catch(error){if(live(run))run.results[source]={status:'Error',rows:[],error:error.message};}
        finally{if(live(run))onUpdate(run.results);}
      }));
      if(live(run))current=null;
    }
    return {start,stop};
  }
  if(typeof module==='object')module.exports={createMultiSearch};else root.createMultiSearch=createMultiSearch;
})(globalThis);
