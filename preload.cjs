const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('soul',{
  platform:process.platform,
  call:async(action,payload)=>{
    const r=await ipcRenderer.invoke('soul:command',action,payload);
    if(!r.ok)throw Error(r.error);
    return r.data;
  },
  window:action=>ipcRenderer.send('soul:window',action)
});
