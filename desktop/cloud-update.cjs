// A single official release feed. The renderer can request actions, never URLs or paths.
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
const {atomic}=require('./cloud-ai.cjs');
const repo='mlmmlm/guangyu-studio',latest='https://api.github.com/repos/'+repo+'/releases/latest';
const releases='https://github.com/'+repo+'/releases/';
const maxSize=550*1024*1024,day=86400000;
function assetName(platform,arch){
  if(platform==='darwin'&&['arm64','x64'].includes(arch))return 'Guangyu-mac-'+arch+'.zip';
  if(platform==='win32'&&arch==='x64')return 'Guangyu-Setup-x64.exe';
  throw Error('暂不支持这个系统，请在官网查看下载选项。');
}
function version(s){
  if(!/^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/.test(s))throw Error('无法识别版本号。');
  return s.split('.').map(Number);
}
function selectRelease(data,current,platform,arch){
  if(!data||data.draft||data.prerelease||typeof data.tag_name!=='string'||!data.tag_name.startsWith('v'))throw Error('没有可用的正式版。');
  const next=data.tag_name.slice(1),a=version(next),b=version(current);
  if((a[0]-b[0]||a[1]-b[1]||a[2]-b[2])<=0)return null;
  const name=assetName(platform,arch),url=releases+'download/'+data.tag_name+'/'+name;
  const item=data.assets?.find(x=>x.name===name&&x.state==='uploaded');
  if(!item||item.browser_download_url!==url||!Number.isSafeInteger(item.size)||item.size<=0||item.size>maxSize||
     !/^sha256:[0-9a-f]{64}$/.test(item.digest))throw Error('当前平台的安装包或校验值还未就绪。请稍后再试。');
  return {next,name,url,size:item.size,hash:item.digest.slice(7)};
}
async function getAsset(url,request,signal){
  for(let hop=0;hop<5;hop++){
    const res=await request(url,{signal,redirect:'manual'});
    if(res.status===200)return res;
    await res.body?.cancel();
    if(![301,302,303,307,308].includes(res.status)||!res.headers.get('location'))break;
    const u=new URL(res.headers.get('location'),url);
    if(u.protocol!=='https:'||u.username||u.password||u.port||!['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname))break;
    url=u.href;
  }
  throw Error('下载地址不可用，请稍后重试。');
}
async function hashFile(file,asset){
  try{
    const s=await fsp.lstat(file);
    if(!s.isFile()||s.size!==asset.size)return false;
    const hash=crypto.createHash('sha256');
    for await(const part of fs.createReadStream(file))hash.update(part);
    return hash.digest('hex')===asset.hash;
  }catch{return false}
}
function updater({dir,current,platform=process.platform,arch=process.arch,request=fetch,emit=()=>{},clock=Date.now}){
  const prefs=path.join(dir,'guangyu-update.json'),cache=path.join(dir,'GuangyuUpdates');
  let automatic=true,preload=false,resume=false,last=0,asset,phase='idle',error='',percent=0,ctrl;
  try{
    const saved=JSON.parse(fs.readFileSync(prefs,'utf8'));
    resume=saved.current===current&&saved.pending===true;automatic=saved.automatic!==false;preload=saved.preload===true;
    if(saved.current===current&&Number.isFinite(saved.last)&&saved.last<=clock())last=saved.last;
  }catch{}
  const save=()=>atomic(prefs,JSON.stringify({automatic,preload,last,current,pending:!!asset||resume}));
  const file=()=>path.join(cache,asset.next+'-'+asset.name);
  const state=()=>({current,automatic,preload,last,next:asset?.next,phase,error,percent,mac:platform==='darwin'});
  const notify=()=>emit(state());
  async function check(background=false){
    if(ctrl||background&&(!automatic||!resume&&last&&clock()-last<day))return state();
    ctrl=new AbortController();const timer=setTimeout(()=>ctrl?.abort(),18000);
    phase='checking';error='';notify();
    let downloadNow=false;
    try{
      const r=await request(latest,{signal:ctrl.signal,redirect:'error',headers:{Accept:'application/vnd.github+json','User-Agent':'Guangyu-Studio/'+current}});
      if(r.status!==200)throw Error(r.status===404?'尚未找到公开的正式版本。':'暂时无法检查更新，请稍后重试。');
      asset=selectRelease(await r.json(),current,platform,arch);
      phase=!asset?'current':await hashFile(file(),asset)?'ready':'available';
      resume=false;last=clock();save();downloadNow=phase==='available'&&preload&&automatic;
    }catch(e){phase=asset?'available':'idle';error=e.message&&/[\u4e00-\u9fa5]/.test(e.message)?e.message:'连接 GitHub 失败，请检查网络后重试。'}
    finally{clearTimeout(timer);ctrl=null;notify()}
    return downloadNow?download():state();
  }
  async function download(){
    if(ctrl||!asset)return state();
    ctrl=new AbortController();const timer=setTimeout(()=>ctrl?.abort(),900000);
    const dest=file(),tmp=dest+'.'+crypto.randomUUID()+'.part';
    phase='downloading';percent=0;error='';notify();
    try{
      await fsp.mkdir(cache,{recursive:true,mode:0o700});
      if(!await hashFile(dest,asset)){
        const res=await getAsset(asset.url,request,ctrl.signal);
        const f=await fsp.open(tmp,'wx',0o600);
        let n=0;
        try{
          for await(const chunk of res.body){
            n+=chunk.length;if(n>asset.size)throw Error();
            await f.writeFile(chunk);
            const p=Math.floor(100*n/asset.size);
            if(p!==percent){percent=p;notify()}
          }
        }finally{await f.close()}
        if(!await hashFile(tmp,asset))throw Error();
        await fsp.rename(tmp,dest);
      }
      phase='ready';percent=100;
    }catch{phase='available';error=ctrl.signal.aborted?'下载已停止，可重新下载。':'下载或校验失败，安装已阻止。请检查网络与磁盘空间。'}
    finally{clearTimeout(timer);await fsp.rm(tmp,{force:true}).catch(()=>{});ctrl=null;notify()}
    return state();
  }
  return {state,check,download,cancel:()=>ctrl?.abort(),
    configure(values){
      automatic=values?.automatic===true;preload=automatic&&values?.preload===true;save();notify();return state();
    },
    async verified(){
      if(ctrl||phase!=='ready'||!asset)throw Error('请先下载更新。');
      const dest=file();
      if(!await hashFile(dest,asset)){
        phase='available';notify();throw Error('文件已更改，请重新下载。');
      }
      return dest;
    }
  };
}
module.exports={updater,assetName,selectRelease,getAsset};
