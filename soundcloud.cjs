const validSoundCloudId=id=>typeof id==='string'&&/^\d+$/.test(id);
function soundCloudURL(value){
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
    if(['soundcloud.com','www.soundcloud.com'].includes(url.hostname)&&/^\/[^/]+\/(?!sets(?:\/|$))[^/]+\/?$/.test(url.pathname))return 'https://soundcloud.com'+url.pathname.replace(/\/$/,'');
    if(url.hostname==='api.soundcloud.com'&&/^\/tracks\/\d+$/.test(url.pathname))return url.origin+url.pathname;
  }catch{}
  return null;
}
function soundCloudTarget(query,limit){
  if(/^https?:\/\//i.test(query)){const url=soundCloudURL(query);if(!url)throw Error('Pega el enlace completo de una canción de SoundCloud (soundcloud.com/artista/canción).');return url;}
  return 'scsearch'+limit+':'+query;
}
function soundCloudTracks(data){
  return (data.entries||[data]).filter(v=>v&&validSoundCloudId(String(v.id))&&!['private','premium_only','subscriber_only'].includes(v.availability)).map(v=>({id:String(v.id),kind:'videos',title:v.title||'Sin título',channel:v.uploader||v.channel||'SoundCloud',duration:Number(v.duration)||0,url:soundCloudURL(v.webpage_url)||soundCloudURL(v.url)||'https://api.soundcloud.com/tracks/'+v.id}));
}
module.exports={validSoundCloudId,soundCloudURL,soundCloudTarget,soundCloudTracks};
