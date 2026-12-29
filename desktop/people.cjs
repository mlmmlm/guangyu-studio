const path=require('node:path');
const {spawn}=require('node:child_process');
const sig=Buffer.from([137,80,78,71,13,10,26,10]);
let active=Promise.resolve(),pending=0;
async function detect(png,packaged,mode='people'){
  if(!['people','subjects','objects','animals','regions'].includes(mode))return null;
  if(process.platform!=='darwin'||pending>=3||!(png instanceof Uint8Array)||
     png.length>16*1024*1024||!sig.equals(png.subarray(0,8)))return null;
  const bin=path.join(packaged?process.resourcesPath:path.join(__dirname,'bin'),'guangyu-people');
  // Serialize Vision work. A panel opened while the previous one is
  // closing must not silently lose native recognition.
  const previous=active;
  let release;
  active=new Promise(resolve=>{release=resolve});
  pending++;
  await previous;
  try{
    return await new Promise(resolve=>{
      const proc=spawn(bin,[mode],{stdio:['pipe','pipe','ignore']});
      const chunks=[];
      let total=0;
      const timer=setTimeout(()=>proc.kill('SIGKILL'),15000);
      function finish(data){clearTimeout(timer);resolve(data)}
      proc.on('error',()=>finish(null));
      proc.stdin.on('error',()=>proc.kill());
      proc.stdout.on('data',chunk=>{
        total+=chunk.length;
        if(total>16*1024*1024)proc.kill('SIGKILL');
        else chunks.push(chunk);
      });
      proc.on('close',code=>{
        if(code!==0)return finish(null);
        try{finish(JSON.parse(Buffer.concat(chunks).toString('utf8')))}
        catch{finish(null)}
      });
      proc.stdin.end(png);
    });
  }catch{return null}finally{pending--;release()}
}
module.exports={detect};
