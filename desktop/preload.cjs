const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('cameraBridge',{
  folder:slot=>ipcRenderer.invoke('capture-folder',slot),
  stop:slot=>ipcRenderer.send('capture-stop',slot),
  onPhoto:fn=>ipcRenderer.on('capture-photo',(_,payload)=>fn(payload))
});
contextBridge.exposeInMainWorld('localAI',{
  cloudInfo:()=>ipcRenderer.invoke('cloud-info'),
  cloudSettings:page=>ipcRenderer.invoke('cloud-open',page==='updates'?'updates':'ai'),
  onUpdate:fn=>ipcRenderer.on('update-state',(_,s)=>fn(s)),
  onCloud:fn=>ipcRenderer.on('cloud-status',(_,s)=>fn(s)),
  people:(png,mode)=>ipcRenderer.invoke('local-ai-people',png,mode),
  available:()=>ipcRenderer.invoke('local-ai-available'),
  edit:payload=>ipcRenderer.invoke('local-ai-edit',payload),
  cancel:()=>ipcRenderer.send('local-ai-cancel'),
  watch:fn=>{
    const cb=(_,n)=>fn(n);
    ipcRenderer.on('local-ai-progress',cb);
    return ()=>ipcRenderer.removeListener('local-ai-progress',cb);
  }
});
