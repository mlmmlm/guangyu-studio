// Only the native settings dialog may supply a directory. Never accept renderer paths.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {atomic}=require('./cloud-ai.cjs');
const root=path.join(os.homedir(),'Library/Application Support/GuangyuAI-v8');
const weights=require('./klein-manifest.json').files.filter(f=>!f.path.endsWith('.md')&&f.path!=='NOTICE');
const file=(p,size)=>{try{const s=fs.statSync(p);return s.isFile()&&(size?s.size===size:s.size>0)}catch{return false}};
function resolveMLX(folder,base=root,manifest=weights){
  const model=fs.existsSync(path.join(folder,'klein'))?path.join(folder,'klein'):folder;
  if(!manifest.every(f=>file(path.join(model,f.path),f.bytes)))
    throw Error('没有找到完整的 Klein 4B Q4 权重。请选择 GuangyuAI-v8 或其中的 klein 文件夹，并检查磁盘连接。');
  const env=model!==folder?folder:path.dirname(folder);
  const runtime=dir=>({python:path.join(dir,'runtime/bin/python'),cli:path.join(dir,'runtime/bin/mflux-generate-flux2-edit'),dir,model});
  const found=[env,base].map(runtime).find(r=>file(r.python)&&file(r.cli));
  if(!found)throw Error('模型已找到，但缺少 MLX 运行环境。请将 runtime 和 python 与 klein 放在同一目录。');
  try{fs.accessSync(found.python,fs.constants.X_OK)}catch{throw Error('无法运行该目录的 Python。请检查磁盘执行权限。')}
  return found;
}
function relocatedPython(config,temp){
  const {dir,python}=config;
  const bin=path.join(dir,'python/bin'),lib=path.join(dir,'runtime/lib');
  if(dir===root||!fs.existsSync(bin)||!fs.existsSync(lib))return python;
  // Construct a disposable venv so the original absolute pyvenv.cfg remains untouched.
  const venv=path.join(temp,'venv'),exe=path.join(venv,'bin/python');
  fs.mkdirSync(path.dirname(exe),{recursive:true});
  fs.symlinkSync(fs.realpathSync(python),exe);
  fs.symlinkSync(lib,path.join(venv,'lib'),'dir');
  fs.writeFileSync(path.join(venv,'pyvenv.cfg'),'home = '+bin+'\ninclude-system-site-packages = false\n');
  return exe;
}
function checkGPU(folder){
  if(!file(path.join(folder,'model_index.json'))||
    !['scheduler','tokenizer','text_encoder','transformer','vae'].every(n=>fs.existsSync(path.join(folder,n)))||
    !['text_encoder','transformer','vae'].every(n=>fs.readdirSync(path.join(folder,n)).some(s=>s.endsWith('.safetensors'))))
    throw Error('请选择包含 model_index.json、分词器和完整权重的 FLUX.2 Klein 4B Diffusers 目录。');
}
function folders(dir,home=os.homedir(),base=root,manifest=weights){
  const paths={local:path.join(dir,'guangyu-mlx.json'),loopback:path.join(home,'.guangyu','nvidia.json')};
  function get(mode){
    const fallback=mode==='local'?base:'';
    if(!fs.existsSync(paths[mode]))return fallback;
    try{const p=JSON.parse(fs.readFileSync(paths[mode],'utf8')).folder;if(path.isAbsolute(p))return p}catch{}
    return '';
  }
  let selected=get('local'),gpu=get('loopback');
  function save(mode,p){
    if(!Object.hasOwn(paths,mode))throw Error('请选择本机运行方式。');
    if(p){
      if(!path.isAbsolute(p)||/[\r\n]/.test(p))throw Error('目录无效。');
      if(mode==='local')resolveMLX(p,base,manifest);else checkGPU(p);
      fs.mkdirSync(path.dirname(paths[mode]),{recursive:true,mode:0o700});
      atomic(paths[mode],JSON.stringify({folder:p}));
    }else fs.rmSync(paths[mode],{force:true});
    if(mode==='local')selected=p||base;else gpu=p||'';
  }
  return {save,info:()=>({folder:selected,custom:selected!==base,gpu}),
    resolve:()=>{if(!selected)throw Error('请重新选择本机目录。');return resolveMLX(selected,base,manifest)}};
}
module.exports={root,folders,relocatedPython,resolveMLX};
