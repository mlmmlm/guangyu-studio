// Credentials and the network request stay in the desktop main process.
const fs=require('node:fs'),path=require('node:path');
const limit=85;
const base='https://api.cloudflare.com/client/v4/accounts/';
function validate(account,token){
  if(typeof account!=='string'||!(/^[a-f0-9]{32}$/i).test(account))throw Error('请填写 32 位 Cloudflare 账户 ID。');
  if(typeof token!=='string'||!(/^[A-Za-z0-9._-]{20,512}$/).test(token))throw Error('请检查 Workers AI API 令牌。');
}
function atomic(file,data){
  const temp=file+'.new';
  fs.writeFileSync(temp,data,{mode:0o600});
  fs.renameSync(temp,file);
}
function createCloud({dir,safeStorage,nativeImage,request=fetch,clock=()=>new Date()}){
  const file=path.join(dir,'guangyu-cloud-v1.bin'),ledger=path.join(dir,'guangyu-cloud-usage.json');
  let config=null,active=null,locked=false,verified=false;
  function vault(){
    if(!safeStorage.isEncryptionAvailable()||safeStorage.getSelectedStorageBackend?.()==='basic_text')throw Error('系统安全存储不可用，无法保存令牌。');
  }
  function decode(bytes){
    vault();
    const c=JSON.parse(safeStorage.decryptString(bytes));validate(c.account,c.token);return c;
  }
  // Reading the OS keychain can require user interaction after an app update.
  // The offline editor and the settings screen must not wait for that prompt.
  let pending=fs.existsSync(file);
  function unlock(){
    if(pending){
      pending=false;
      try{config=decode(fs.readFileSync(file))}catch{locked=true}
    }
    if(locked)throw Error('无法读取云端凭据，请在 FLUX.2 设置中重新授权。');
    return config;
  }
  function usage(){
    const date=clock().toISOString().slice(0,10);
    if(!fs.existsSync(ledger))return {date,count:0};
    const data=JSON.parse(fs.readFileSync(ledger,'utf8'));
    if(!Number.isSafeInteger(data.count)||data.count<0||typeof data.date!=='string')throw Error('无法读取云端用量记录。');
    return data.date===date?data:{date,count:0};
  }
  function status(){
    let remaining=0;
    try{remaining=Math.max(0,limit-usage().count)}catch{}
    return {cloud:pending||!!config,locked,verified,remaining,limit};
  }
  async function run(c,input,prompt,seed,save=false){
    if(active)throw Error('请等待当前云端任务完成。');
    if(!c)throw Error('请先配置云端生成。');
    const data=usage();
    if(data.count>=limit)throw Error('已达本机每日云端请求上限，明天再试。');
    const img=nativeImage.createFromBuffer(input);
    const size=img.getSize();
    if(img.isEmpty()||size.width!==512||size.height!==512)throw Error('无法读取 512 像素选区。');
    const small=img.resize({width:496,height:496,quality:'best'}).toPNG();
    const form=new FormData();
    form.set('input_image_0',new Blob([small],{type:'image/png'}),'region.png');
    form.set('prompt',prompt);form.set('width','512');form.set('height','512');form.set('seed',String(seed>>>0));
    const ctrl=active=new AbortController();
    let timeout=false;
    const timer=setTimeout(()=>{timeout=true;ctrl.abort()},120000);
    try{
      atomic(ledger,JSON.stringify({...data,count:data.count+1}));
      const url=base+c.account+'/ai/run/@cf/black-forest-labs/flux-2-klein-4b';
      let res,bytes;
      try{
        res=await request(url,{method:'POST',headers:{Authorization:'Bearer '+c.token},body:form,redirect:'error',signal:ctrl.signal});
        if(res.ok){
          const chunks=[];let length=0;
          for await(const chunk of res.body){
            length+=chunk.length;if(length>8*1024*1024)throw Error();
            chunks.push(Buffer.from(chunk));
          }
          bytes=Buffer.concat(chunks);
        }
      }catch{
        if(ctrl.signal.aborted)throw Error(timeout?'云端生成超时，请稍后再试。':'已取消生成');
        throw Error('无法连接 Cloudflare，请检查网络。');
      }
      if(ctrl.signal.aborted)throw Error('已取消生成');
      if([401,403].includes(res.status))throw Error('授权失败，请核对账户 ID 和 Workers AI 读取、编辑权限。');
      if(res.status===429)throw Error('Cloudflare 额度已用完或请求过快，请稍后再试。');
      if(!res.ok)throw Error('Cloudflare 生成失败（HTTP '+res.status+'）。请检查账户和模型权限。');
      if(!res.headers.get('content-type')?.startsWith('image/')){
        let json;
        try{json=JSON.parse(bytes.toString('utf8'))}catch{}
        const b64=json?.result?.image??json?.image;
        if(json?.success===false||typeof b64!=='string')throw Error('Cloudflare 没有返回生成图像。');
        bytes=Buffer.from(b64.replace(/^data:image\/(png|jpeg);base64,/,''),'base64');
      }
      const out=nativeImage.createFromBuffer(bytes);
      if(out.isEmpty()||out.getSize().width!==512||out.getSize().height!==512)throw Error('云端返回的图像无效或尺寸不符，已保留原图。');
      if(save){
        if(out.toPNG().equals(input))throw Error('测试图没有变化，请检查模型服务。');
        const encrypted=safeStorage.encryptString(JSON.stringify(c));
        const next=decode(encrypted);
        atomic(file,encrypted);config=next;pending=false;locked=false;verified=true;
      }
      return new Uint8Array(out.toPNG());
    }finally{clearTimeout(timer);active=null}
  }
  return {
    status,enabled:()=>pending||!!config,busy:()=>!!active,cancel:()=>active?.abort(),
    edit:async(input,prompt,seed)=>run(unlock(),input,prompt,seed),
    async connect({account,token}={}){
      let c=account||token?null:unlock();
      if(account||token){validate(account,token);c={account,token}}
      if(!c)throw Error('请提供 Cloudflare 账户 ID 和令牌。');
      vault();
      // Generated locally. No personal photo is needed for the connection test.
      const input=testImage(nativeImage);
      await run(c,input,'Change the orange circle to blue. Keep the white background and centered composition.',37,true);
      return status();
    },
    disconnect(){
      if(active)throw Error('请先等待生成完成。');
      fs.rmSync(file,{force:true});config=null;pending=false;locked=false;verified=false;
    }
  };
}
function testImage(nativeImage){
  const pixels=Buffer.alloc(512*512*4,255);
  for(let i=0;i<pixels.length;i+=4){
    const inside=((i/4)%512-256)**2+(Math.floor(i/2048)-256)**2<150**2;
    if(inside){pixels[i]=40;pixels[i+1]=140;pixels[i+2]=235}
  }
  return nativeImage.createFromBitmap(pixels,{width:512,height:512}).toPNG();
}
module.exports={createCloud,testImage,atomic};
