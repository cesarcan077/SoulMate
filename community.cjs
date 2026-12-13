const fs=require('node:fs');
class UploadLedger {
 constructor(file){this.file=file;this.data={since:new Date().toISOString(),transfers:{}};try{this.data=JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}}
 observe(groups){let changed=false;for(const u of groups||[])for(const d of u.directories||[])for(const t of d.files||[]){if(!t.id)continue;const key=JSON.stringify([u.username,t.id]);const old=this.data.transfers[key];const bytes=Math.max(0,Number(t.bytesTransferred)||0,old?.bytes||0);if(!old||old.bytes!==bytes){this.data.transfers[key]={username:u.username,bytes};changed=true;}}
 if(changed){fs.mkdirSync(require('node:path').dirname(this.file),{recursive:true});fs.writeFileSync(this.file+'.tmp',JSON.stringify(this.data));fs.renameSync(this.file+'.tmp',this.file);}
 const users=new Map();for(const t of Object.values(this.data.transfers))users.set(t.username,(users.get(t.username)||0)+t.bytes);
 return {since:this.data.since,total:[...users.values()].reduce((a,b)=>a+b,0),users:[...users].map(([username,bytes])=>({username,bytes})).sort((a,b)=>b.bytes-a.bytes)};
 }
}
function roomName(value){if(typeof value!=='string'||!value.trim()||value.length>256||/[\x00-\x1f\x7f]/.test(value))throw Error('Nombre de sala no válido.');return value;}
function roomMessage(value){if(typeof value!=='string'||!value.trim()||value.length>2000||/\x00/.test(value))throw Error('Escribe un mensaje de hasta 2000 caracteres.');return value;}
module.exports={UploadLedger,roomName,roomMessage};
