const fs=require('node:fs/promises'),path=require('node:path');
const allowed=/\.(jpe?g|png|webp|heic|heif|tiff?|cr[23]|nef|arw|raf|dng|orf|rw2)$/i;
async function scan(folder){
  const map=new Map();
  for(const file of await fs.readdir(folder,{withFileTypes:true})){
    if(!file.isFile()||file.name.startsWith('.')||!allowed.test(file.name))continue;
    const stat=await fs.lstat(path.join(folder,file.name)).catch(()=>null);
    if(stat?.isFile()&&stat.size>0&&stat.size<160*1024*1024)map.set(file.name,stat.size+'-'+stat.mtimeMs);
  }
  return map;
}
async function watch(folder,send,report,delay=1150){
  const seen=await scan(folder);let pending=new Map(),stopped=false,timer;
  async function poll(){
    try{
      const next=await scan(folder);
      for(const [name,stamp] of next){
        if(stopped)return;
        if(seen.get(name)===stamp||pending.get(name)!==stamp)continue;
        const file=path.join(folder,name),stat=await fs.lstat(file);
        if(!stat.isFile()||stat.size+'-'+stat.mtimeMs!==stamp)continue;
        const bytes=await fs.readFile(file);
        if(!stopped&&bytes.length===stat.size){send({name,bytes});seen.set(name,stamp)}
      }
      for(const name of seen.keys())if(!next.has(name))seen.delete(name);
      pending=next;
    }catch{report('无法读取接收目录，请检查权限')}
    if(!stopped)timer=setTimeout(poll,delay);
  }
  timer=setTimeout(poll,delay);
  return ()=>{stopped=true;clearTimeout(timer)};
}
module.exports={watch,scan};
