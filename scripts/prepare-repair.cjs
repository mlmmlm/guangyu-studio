const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const dir=path.join(__dirname,'../assets/repair');
const digest='1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6';
const url='https://huggingface.co/Carve/LaMa-ONNX/resolve/c3c0c9e468934d62e79c329e35d82dd09ff8c444/lama_fp32.onnx?download=true';
async function valid(file){
  if(!fs.existsSync(file))return false;
  const sum=crypto.createHash('sha256');
  for await(const chunk of fs.createReadStream(file))sum.update(chunk);
  return sum.digest('hex')===digest;
}
async function prepare(){
  fs.mkdirSync(dir,{recursive:true});
  for(const f of ['ort.wasm.min.js','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm'])
    fs.copyFileSync(path.join(__dirname,'../node_modules/onnxruntime-web/dist',f),path.join(dir,f));
  const model=path.join(dir,'lama.onnx');
  if(await valid(model))return;
  const tmp=model+'.part';
  if(process.env.LAMA_MODEL)fs.copyFileSync(process.env.LAMA_MODEL,tmp);
  else{
    console.log('正在下载 LaMa 本地消除模型（208 MB）');
    const res=await fetch(url);
    if(!res.ok)throw Error('下载失败 '+res.status);
    await pipeline(res.body,fs.createWriteStream(tmp));
  }
  if(!await valid(tmp))throw Error('模型校验失败');
  fs.renameSync(tmp,model);
}
prepare().catch(e=>{console.error(e.message);process.exitCode=1});
