const {app,BrowserWindow,ipcMain,safeStorage,nativeImage,shell,dialog}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {createCloud}=require('./cloud-ai.cjs');

function install(win,engine,allowed){
  const options={dir:app.getPath('userData'),nativeImage,safeStorage};
  const local=engine.configureLocal(options.dir);
  const bundled=require('./cloud-bundle.cjs').inspect();
  const cloud=createCloud(options);
  const router=require('./cloud-routing.cjs').createRouter(options,cloud,engine.localAvailable);
  engine.setCloud(router);
  let panel,removing=false;
  const url=pathToFileURL(path.join(__dirname,'cloud.html')).href;
  const status=router.status;
  const details=()=>({...router.settings(),...local.info(),bundled});
  const notify=()=>{if(!win.isDestroyed())win.webContents.send('cloud-status',status())};
  let initialPage='ai';
  const update=require('./cloud-update.cjs').updater({dir:options.dir,current:app.getVersion(),emit:state=>{
    for(const w of [win,panel])if(w&&!w.isDestroyed())w.webContents.send('update-state',state);
  }});
  const daily=()=>update.check(true).catch(()=>{});
  const first=app.isPackaged?setTimeout(daily,12000):null;
  const interval=app.isPackaged?setInterval(daily,3600000):null;
  win.once('closed',()=>{clearTimeout(first);clearInterval(interval);update.cancel()});
  async function software(op,params){
    if(op==='update-state')return {...update.state(),initialPage};
    if(op==='update-options')return update.configure(params);
    if(op==='update-check')return update.check();
    if(op==='update-download')return update.download();
    if(op==='update-cancel'){update.cancel();return update.state()}
    if(op==='update-site')await shell.openExternal('https://mlmmlm.github.io/guangyu-studio/');
    if(op==='update-install'){
      if(engine.busy()||removing)throw Error('请先结束当前生成任务。');
      const mac=process.platform==='darwin';
      const answer=await dialog.showMessageBox(panel,{type:'question',message:'准备更新到 '+update.state().next,
        detail:mac?'光屿将保存项目，打开已校验的压缩包并退出。请将解压出的光屿修图拖入「应用程序」替换旧版。':'光屿将保存项目并启动已校验的安装程序。请按系统提示完成安装。',
        buttons:['稍后','保存并更新'],defaultId:0,cancelId:0});
      if(answer.response===1){
        if(engine.busy()||await win.webContents.executeJavaScript('saveNow()')===false)throw Error('请先保存项目并结束当前任务。');
        const file=await update.verified();
        if(await shell.openPath(file)){shell.showItemInFolder(file);throw Error('请从文件夹中打开更新包。')}
        panel.close();app.quit();
      }
    }
    return update.state();
  }
  function show(page){
    initialPage=page==='updates'?'updates':'ai';
    if(panel&&!panel.isDestroyed()){panel.focus();return}
    panel=new BrowserWindow({parent:win,modal:true,title:'光屿 · 设置',backgroundColor:'#171819',
      width:608,height:806,minWidth:510,minHeight:560,autoHideMenuBar:true,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'cloud-preload.cjs')}});
    panel.webContents.on('will-navigate',e=>e.preventDefault());
    panel.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    panel.on('closed',()=>{panel=null});
    panel.loadURL(url);
  }
  ipcMain.handle('cloud-info',e=>allowed(e)?status():null);
  ipcMain.handle('cloud-open',(e,page)=>{if(allowed(e))show(page)});
  ipcMain.handle('cloud-settings',async(e,op,params)=>{
    if(!panel||panel.isDestroyed()||e.sender!==panel.webContents||e.senderFrame!==panel.webContents.mainFrame||e.senderFrame.url!==url)return;
    if(typeof op==='string'&&op.startsWith('update-')){
      try{return await software(op,params)}catch(err){return {...update.state(),error:err.code?'操作未完成，请检查文件权限。':err.message}}
    }
    try{
      if(op==='status')return details();
      if(op==='dashboard'){await shell.openExternal('https://dash.cloudflare.com/?to=/:account/ai/workers-ai');return details()}
      if(removing||engine.busy())throw Error('请等待当前任务结束。');
      if(op==='pickFolder'||op==='resetFolder'){
        const mode=params?.mode;
        if(!(mode==='loopback'||mode==='local'&&status().apple))throw Error('本机不支持此环境。');
        const mlx=mode==='local';
        let folder;
        if(op==='pickFolder'){
          const result=await dialog.showOpenDialog(panel,{title:mlx?'选择可信的 GuangyuAI-v8 或 klein 文件夹':'选择本机 Diffusers 模型文件夹',
            properties:['openDirectory'],buttonLabel:'检查并使用',message:mlx?'生成时会执行此环境中的 Python。请只选择自己信任的文件夹。':'保存后请用 --desktop 重启本机服务。'});
          if(result.canceled||!result.filePaths.length)return details();
          folder=result.filePaths[0];
        }
        if(engine.busy()||removing)throw Error('请等待任务结束再更改路径。');
        local.save(mode,folder);
        notify();return {...details(),notice:mlx?(folder?'目录检查通过，已保存。':'已恢复默认路径，原文件保留。'):'路径已更新。请用 --desktop 重启本机服务并重新测试。'};
      }
      if(op==='openTrash'&&process.platform==='darwin'){
        const err=await shell.openPath(path.join(app.getPath('home'),'.Trash'));
        if(err)throw Error('请从程序坞打开废纸篓，找到 GuangyuAI-v8 并选择「放回」。');
      }
      else if(['connect','choose','disconnect'].includes(op))await router.configure(op,params);
      else if(op==='trash'){
        if(local.info().custom||status().mode!=='cloud'||!cloud.status().verified||!cloud.enabled()||!engine.localAvailable())throw Error('请先在本次启动中通过云端出图测试。');
        removing=true;
        try{
          const result=await dialog.showMessageBox(panel,{type:'warning',message:'将本机 FLUX.2 移至废纸篓？',
            detail:'仅移除 GuangyuAI-v8 内的模型、Python 和运行环境。此后生成需要联网。照片、项目和本地识别模型会保留。',
            buttons:['保留本机模型','移至废纸篓'],defaultId:0,cancelId:0});
          if(result.response===1){
            const root=engine.root;
            if(local.info().custom||engine.busy()||!cloud.enabled()||!cloud.status().verified||!engine.localAvailable()||
              fs.lstatSync(root).isSymbolicLink()||fs.readdirSync(root).some(n=>!['klein','runtime','python','.DS_Store'].includes(n)))
              throw Error('环境内容或状态有变化，已保留本机文件。');
            await shell.trashItem(root);
          }
        }finally{removing=false}
      }
      notify();return details();
    }catch(err){
      const error=err.code?'操作失败，请检查系统安全存储和文件访问权限。':err.message;
      return {...details(),error};
    }
  });
  win.once('closed',()=>{for(const name of ['cloud-open','cloud-info','cloud-settings'])ipcMain.removeHandler(name)});
}
module.exports={install};
