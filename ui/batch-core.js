'use strict';
(function(root){
  const normalize=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  function parse(text){const seen=new Set();return String(text).split(/\r?\n/).map(s=>s.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(s=>{const key=normalize(s);if(!key||seen.has(key))return false;seen.add(key);return true;}).map(query=>({query,status:'Pendiente'}));}
  function matches(query,title){const tokens=normalize(query).split(' ').filter(t=>!['feat','ft','featuring','y','and','e'].includes(t));const actual=new Set(normalize(title).split(' '));return tokens.length>0&&tokens.every(t=>actual.has(t));}
  function edition(item){
    const text=String(typeof item==='string'?item:(item?.title||item?.filename||'')).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/_/g,' ').replace(/clean bandit/g,'');
    const clean=/\b(non[ -]?explicit|not explicit|no explicit|clean|censored|censurad[oa]|radio[ _-]*edit|radio[ _-]*version|edited[ _-]*version)\b/.test(text);
    if(clean)return 'clean';
    if((typeof item==='object'&&(item.explicit===true||item.isExplicit===true||item.is_explicit===true))||/\b(explicit|uncensored|un[ _-]*censored|sin[ _-]*censura)\b|[[(]\s*(dirty|uncut)\s*[)\]]|\bdirty[ _-]*(version|edit|mix)\b/.test(text))return 'explicit';
    return 'unknown';
  }
  const editionScore=item=>({explicit:2,unknown:1,clean:0}[edition(item)]);
  function preferred(candidates){
    const explicit=candidates.find(item=>edition(item)==='explicit');
    if(explicit)return explicit;
    if(candidates.some(item=>edition(item)==='clean'))return undefined;
    return candidates.find(item=>edition(item)!=='clean');
  }
  function videoCandidates(query,rows){return rows.filter(item=>matches(query,item.title+' '+item.channel));}
  function selectVideo(query,rows){return preferred(videoCandidates(query,rows));}
  function fileCandidates(query,responses){return responses.flatMap(r=>(r.files||[]).filter(f=>!f.isLocked&&/\.mp3$/i.test(f.filename)&&matches(query,f.filename)).map(f=>({...f,username:r.username,free:!!r.hasFreeUploadSlot,speed:r.uploadSpeed||0,queue:r.queueLength||0})));}
  function select(query,responses){return preferred(fileCandidates(query,responses).sort((a,b)=>editionScore(b)-editionScore(a)||Number(b.free)-Number(a.free)||a.queue-b.queue||(b.bitRate||0)-(a.bitRate||0)||b.speed-a.speed));}
  function transferFor(item, transfers){
    const ref=item.transfer;
    if(ref){
      const candidates=transfers.filter(t=>ref.id?String(t.id)===String(ref.id)&&t.username===ref.username:t.username===ref.username&&t.filename===ref.filename&&Number(t.size)===Number(ref.size));
      return candidates.length===1?candidates[0]:null;
    }
    // Older lists did not store transfer identity. Recover only a unique match.
    if(item.status!=='En cola')return null;
    const provider=['YouTube','SoundCloud'].find(name=>String(item.detail).startsWith(name));
    const candidates=transfers.filter(t=>provider?t.username===provider&&matches(item.query,(t.title||t.filename)+' '+(t.channel||'')):!['YouTube','SoundCloud'].includes(t.username)&&matches(item.query,t.filename));
    return candidates.length===1?candidates[0]:null;
  }
  function sync(items,transfers){
    let changed=false;
    for(const item of items){
      const t=transferFor(item,transfers);if(!t)continue;
      const ref=['YouTube','SoundCloud'].includes(t.username)?{id:t.id,username:t.username}:{username:t.username,filename:t.filename,size:t.size};
      const raw=String(t.state||'');
      const status=raw.includes('Succeeded')?'Completada':raw.includes('Cancelled')?'Cancelada':/Errored|Rejected|TimedOut/.test(raw)?'Error':raw.includes('InProgress')?'Descargando':'En cola';
      const progress=status==='Completada'?100:t.size>0?Math.max(0,Math.min(100,Math.floor(100*(Number(t.bytesTransferred)||0)/t.size))):null;
      const detail=(['YouTube','SoundCloud'].includes(t.username)?t.username:'Soulseek')+' · MP3'+(status==='Error'&&t.exception?' · '+String(t.exception).slice(0,200):'');
      if(JSON.stringify(item.transfer)!==JSON.stringify(ref)||item.status!==status||item.progress!==progress||item.detail!==detail){Object.assign(item,{transfer:ref,status,progress,detail});changed=true;}
    }
    return changed;
  }
  const core={normalize,parse,matches,select,edition,editionScore,preferred,videoCandidates,selectVideo,fileCandidates,transferFor,sync};if(typeof module==='object')module.exports=core;else root.batchCore=core;
})(globalThis);
