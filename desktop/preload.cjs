const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('cameraBridge',{
  folder:slot=>ipcRenderer.invoke('capture-folder',slot),
  stop:slot=>ipcRenderer.send('capture-stop',slot),
  onPhoto:fn=>ipcRenderer.on('capture-photo',(_,payload)=>fn(payload))
});
