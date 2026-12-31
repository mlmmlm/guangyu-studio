const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('cloud',{onUpdate:fn=>ipcRenderer.on('update-state',(_,state)=>fn(state)),invoke:(op,options)=>ipcRenderer.invoke('cloud-settings',op,options)});
