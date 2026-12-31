// The selected destination is independent of which credentials are installed.
const fs=require('node:fs'),path=require('node:path');
const {atomic,testImage}=require('./cloud-ai.cjs');
const localEndpoint='http://127.0.0.1:8765';
const modes=['cloud','server','local','loopback','off'];
function endpoint(value,loopback){
  if(loopback)return localEndpoint;
  let u;
  try{u=new URL(value)}catch{throw Error('请填写完整的 HTTPS 服务地址。')}
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||/[?#]/.test(value))
    throw Error('请使用 HTTPS 地址，且不要包含凭据、查询参数或片段。');
  return u.href.replace(/\/+$/,'').replace(/\/v1\/edit$/,'');
}
function validateToken(token){
  if(typeof token!=='string'||!/^[a-zA-Z0-9_-]{32,128}$/.test(token))throw Error('请填写服务器专用的 32–128 位密钥。');
}
function createService({dir,nativeImage,safeStorage,request=fetch},loopback=false){
  const file=path.join(dir,loopback?'guangyu-loopback.bin':'guangyu-server.bin');
  let saved,active,locked=false;
  function decode(buffer){
    const c=JSON.parse(safeStorage.decryptString(buffer));
    validateToken(c.token);
    if(c.url!==endpoint(c.url,loopback))throw Error('地址无效');
    return c;
  }
  let pending=fs.existsSync(file);
  function unlock(){
    if(pending){
      pending=false;
      try{saved=decode(fs.readFileSync(file))}catch{locked=true}
    }
    return saved;
  }
  async function run(c,png,prompt,seed){
    if(!c)throw Error('请先连接指定的 FLUX.2 服务。');
    if(active)throw Error('上一项任务还在处理中。');
    const ctrl=active=new AbortController();
    let expired=false;
    const timer=setTimeout(()=>{expired=true;ctrl.abort()},180000);
    try{
      let res,buf;
      try{
        res=await request(c.url+'/v1/edit',{method:'POST',redirect:'error',signal:ctrl.signal,
          headers:{'Content-Type':'application/json',Authorization:'Bearer '+c.token},
          body:JSON.stringify({image:Buffer.from(png).toString('base64'),prompt,seed:seed>>>0})});
        if(res.ok){
          const parts=[];let size=0;
          for await(const part of res.body){
            size+=part.length;if(size>4*1024*1024)throw Error();
            parts.push(Buffer.from(part));
          }
          buf=Buffer.concat(parts);
        }
      }catch{
        if(ctrl.signal.aborted)throw Error(expired?'服务器响应超时，首次启动请先预热模型。':'已取消生成');
        throw Error(loopback?'无法连接 127.0.0.1:8765，请先启动本机服务。':'无法连接服务器，请检查网络、HTTPS 证书和服务地址。');
      }
      if(ctrl.signal.aborted)throw Error('已取消生成');
      if([401,403].includes(res.status))throw Error('服务器拒绝了密钥，请核对设备授权。');
      if([429,503].includes(res.status))throw Error('服务器繁忙或模型尚未就绪，请稍后再试。');
      if(!res.ok)throw Error('服务器返回 HTTP '+res.status+'，请检查服务日志。');
      if(!res.headers.get('content-type')?.startsWith('image/png')||buf.length<33||
        !buf.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||buf.readUInt32BE(16)!==512||buf.readUInt32BE(20)!==512)
        throw Error('返回内容必须是 512 × 512 PNG 图片。');
      const image=nativeImage.createFromBuffer(buf);
      if(image.isEmpty()||image.getSize().width!==512||image.getSize().height!==512)throw Error('无法解码服务器返回的图片。');
      return image.toPNG();
    }finally{clearTimeout(timer);active=null}
  }
  return {
    unlock,status:()=>({saved:pending||!!saved,url:saved?.url||'',locked}),
    busy:()=>!!active,cancel:()=>active?.abort(),
    edit:async(...args)=>new Uint8Array(await run(unlock(),...args)),
    async connect({url,token}={}){
      if(!safeStorage.isEncryptionAvailable()||safeStorage.getSelectedStorageBackend?.()==='basic_text')
        throw Error('系统安全存储不可用。');
      const address=endpoint(url,loopback);
      // Never reuse a saved key on a different endpoint.
      if(!token&&address===unlock()?.url)token=saved.token;
      validateToken(token);
      const c={url:address,token};
      const input=testImage(nativeImage),out=await run(c,input,'Change the orange circle to blue. Keep the white background.',37);
      if(out.equals(input))throw Error('测试图未发生变化，未切换服务。');
      const encrypted=safeStorage.encryptString(JSON.stringify(c));
      const next=decode(encrypted);
      atomic(file,encrypted);saved=next;pending=false;locked=false;
    },
    disconnect(){fs.rmSync(file,{force:true});saved=null;pending=false;locked=false}
  };
}
function createRouter(options,cloud,localAvailable){
  const file=path.join(options.dir,'guangyu-mode.json');
  const services={server:createService(options),loopback:createService(options,true)};
  let mode=cloud.enabled()?'cloud':'local';
  if(fs.existsSync(file)){
    try{mode=JSON.parse(fs.readFileSync(file,'utf8')).mode}catch{mode='off'}
    if(!modes.includes(mode))mode='off';
  }
  function ready(m){
    if(m==='local')return localAvailable();
    if(m==='cloud')return cloud.enabled();
    return !!services[m]?.status().saved;
  }
  function choose(m){
    if(services[m])services[m].unlock();
    if(!modes.includes(m))throw Error('未知的生成模式。');
    if(m!=='off'&&!ready(m))throw Error(m==='local'?'未找到 Apple 芯片版模型，请先恢复或安装。':'请先测试并保存此服务。');
    atomic(file,JSON.stringify({mode:m}));mode=m;
  }
  const backend=()=>mode==='cloud'?cloud:services[mode];
  const busy=()=>cloud.busy()||Object.values(services).some(s=>s.busy());
  return {
    settings(){services.server.unlock();services.loopback.unlock();return this.status()},
    status:()=>({...cloud.status(),mode,ready:ready(mode),local:localAvailable(),apple:process.platform==='darwin'&&process.arch==='arm64',
      server:services.server.status(),loopback:services.loopback.status()}),
    enabled:()=>ready(mode),usesNative:()=>mode==='local',busy,
    cancel(){cloud.cancel();for(const s of Object.values(services))s.cancel()},
    async edit(...args){
      if(!ready(mode)||!backend())throw Error('所选服务不可用，未切换到其他模式。');
      return backend().edit(...args);
    },
    async configure(op,params={}){
      if(busy())throw Error('请等待当前任务完成。');
      const m=params.mode;
      if(op==='choose')return choose(m);
      if(!['server','loopback','cloud'].includes(m))throw Error('无效的生成服务。');
      const service=m==='cloud'?cloud:services[m];
      if(op==='connect'){await service.connect(params);choose(m)}
      else if(op==='disconnect'){if(mode===m)choose('off');service.disconnect()}
      else throw Error('无效操作。');
    }
  };
}
module.exports={createRouter,createService,endpoint};
