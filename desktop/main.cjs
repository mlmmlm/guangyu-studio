const {app,BrowserWindow,shell}=require('electron');
const {startServer}=require('./serve.cjs');
let server;
function openEditor(){
  const win=new BrowserWindow({width:1440,height:900,minWidth:760,minHeight:560,
    backgroundColor:'#16151d',webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.loadURL('http://127.0.0.1:'+server.address().port+'/');
  win.webContents.setWindowOpenHandler(({url})=>{
    if(/^https:\/\//.test(url))shell.openExternal(url);
    return {action:'deny'};
  });
}
app.whenReady().then(async()=>{server=await startServer();openEditor()});
app.on('activate',()=>{if(server&&BrowserWindow.getAllWindows().length===0)openEditor()});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
app.on('will-quit',()=>server?.close());
