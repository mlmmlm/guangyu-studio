const {app,BrowserWindow,shell,dialog,ipcMain}=require('electron');
const {startServer}=require('./serve.cjs');
let server,quitRequested=false;
// macOS keeps running after the last window closes. Resume a pending Cmd+Q
// after the asynchronous project save, including when Quit was clicked twice.
app.on('before-quit',()=>{quitRequested=true});
function openEditor(){
  const win=new BrowserWindow({width:1440,height:900,minWidth:760,minHeight:560,
    ...(process.platform==='darwin'?{titleBarStyle:'hiddenInset',trafficLightPosition:{x:10,y:14}}:{}),
    backgroundColor:'#16151d',webPreferences:{preload:require("node:path").join(__dirname,"preload.cjs"),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  const origin='http://127.0.0.1:'+server.address().port;
  const target=origin+(process.platform==='darwin'?'/?mac=1':'/');
  let loaded=false;
  win.webContents.once('did-finish-load',()=>{loaded=true});
  const engine=require('./ai-engine.cjs');
  const allowed=e=>e.sender===win.webContents&&e.senderFrame===win.webContents.mainFrame;
  require('./cloud-settings.cjs').install(win,engine,allowed);
  ipcMain.handle('local-ai-people',(e,png,mode)=>allowed(e)?require('./people.cjs').detect(png,app.isPackaged,mode):null);
  ipcMain.handle('local-ai-available',e=>allowed(e)&&engine.available());
  ipcMain.handle('local-ai-edit',async(e,payload)=>{
    if(!allowed(e))throw Error('无法访问本机修图服务');
    return engine.edit(payload,n=>{if(!win.isDestroyed())win.webContents.send('local-ai-progress',n)});
  });
  const cancelAI=e=>{if(allowed(e))engine.cancel()};
  ipcMain.on('local-ai-cancel',cancelAI);
  win.once('closed',()=>{
    engine.cancel();ipcMain.removeHandler('local-ai-available');ipcMain.removeHandler('local-ai-people');ipcMain.removeHandler('local-ai-edit');
    ipcMain.off('local-ai-cancel',cancelAI);
  });
  const watches=new Map();
  const stop=slot=>{watches.get(slot)?.();watches.delete(slot)};
  const choose=async(event,slot)=>{
    if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||![0,1].includes(slot))return;
    const {canceled,filePaths}=await dialog.showOpenDialog(win,{properties:['openDirectory'],title:'选择相机接收目录（只导入新增照片）'});
    if(canceled||!filePaths.length)return;
    stop(slot);
    const emit=payload=>{if(!win.isDestroyed())win.webContents.send('capture-photo',{...payload,slot})};
    watches.set(slot,await require('./folder.cjs').watch(filePaths[0],emit,error=>emit({error})));
    return require('node:path').basename(filePaths[0]);
  };
  const cancel=(event,slot)=>{if(event.sender===win.webContents)stop(slot)};
  ipcMain.handle('capture-folder',choose);ipcMain.on('capture-stop',cancel);
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('did-start-navigation',()=>{stop(0);stop(1)});
  let saving=false,allowClose=false;
  win.on('close',async event=>{
    if(!loaded||allowClose||win.webContents.isDestroyed()||win.webContents.isCrashed())return;
    event.preventDefault();
    if(saving)return;
    saving=true;
    const saved=await win.webContents.executeJavaScript('typeof saveNow==="function"?saveNow():true').catch(()=>false);
    if(!saved&&saved!==undefined){
      const answer=await dialog.showMessageBox(win,{type:'warning',message:'项目未能保存',buttons:['返回编辑','仍然关闭'],cancelId:0});
      if(!answer.response){saving=false;quitRequested=false;return}
    }
    allowClose=true;
    if(quitRequested)app.quit();
    else win.close();
  });
  win.on('closed',()=>{stop(0);stop(1);ipcMain.removeHandler('capture-folder');ipcMain.off('capture-stop',cancel)});
  // The desktop bundle already contains all assets. Drop only the obsolete
  // web offline worker here, preserving projects in IndexedDB and preferences.
  async function start(){
    try{await win.webContents.session.clearStorageData({origin,storages:['serviceworkers']})}
    catch(err){console.warn('Unable to clear old worker',err.message)}
    while(!win.isDestroyed()&&!loaded){
      try{await win.loadURL(target);return}
      catch{
        if(win.isDestroyed()||loaded)return;
        const answer=await dialog.showMessageBox(win,{type:'warning',message:'工作台加载失败，已保留原有项目。',buttons:['重试','退出'],cancelId:1});
        if(answer.response===1){app.quit();return}
      }
    }
  }
  start();
  win.webContents.setWindowOpenHandler(({url})=>{
    if(/^https:\/\//.test(url))shell.openExternal(url);
    return {action:'deny'};
  });
}
// Keep the browser origin stable so the local library persists across launches.
if(!app.requestSingleInstanceLock())app.quit();
else app.whenReady().then(async()=>{
  try{server=await startServer(48971);openEditor()}
  catch{dialog.showErrorBox('光屿修图','本机项目服务端口 48971 不可用，请关闭占用端口的程序后重新打开。');app.quit()}
});
app.on('second-instance',()=>{const win=BrowserWindow.getAllWindows()[0];if(win){win.show();win.focus()}});
app.on('activate',()=>{if(server&&BrowserWindow.getAllWindows().length===0)openEditor()});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
app.on('will-quit',()=>server?.close());
