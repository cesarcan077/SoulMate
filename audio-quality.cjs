const positive=value=>Number.isFinite(Number(value))&&Number(value)>0?Number(value):null;
function audioQuality(data){
 const audio=f=>f&&f.vcodec==='none'&&f.acodec&&f.acodec!=='none';
 const selected=[...(data.requested_downloads||[]),...(data.requested_formats||[]),data].find(audio)||(data.formats||[]).filter(audio).at(-1);
 if(!selected)return {codec:null,bitrate:null,authenticity:'unverified'};
 const reported=positive(selected.abr)||positive(selected.tbr);
 const estimated=positive(selected.filesize||selected.filesize_approx)&&positive(data.duration)?Number(selected.filesize||selected.filesize_approx)*8/Number(data.duration)/1000:null;
 return {codec:String(selected.acodec).slice(0,40),bitrate:reported||estimated,sampleRate:positive(selected.asr),basis:reported?'reported':estimated?'estimated':'unknown',authenticity:'unverified'};
}
module.exports={audioQuality};
