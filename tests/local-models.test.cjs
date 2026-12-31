const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {folders,relocatedPython}=require('../desktop/cloud-local.cjs');
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gy-local-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.join(dir,'外置 硬盘','GuangyuAI-v8'),base=path.join(dir,'default');
  const file=name=>{
    const p=path.join(root,name);
    fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,'test',{mode:0o700});
  };
  const open=()=>folders(dir,dir,base,[{path:'weights',bytes:4}]);
  return {root,base,open,file};
}
test('MLX custom location persists, reset leaves files untouched',t=>{
  const {root,base,open,file}=setup(t);
  file('runtime/bin/python');file('runtime/bin/mflux-generate-flux2-edit');file('klein/weights');
  const local=open();local.save('local',root);
  const saved=open();assert.equal(saved.info().custom,true);assert.equal(saved.resolve().dir,root);
  assert.throws(()=>saved.save('local',base),/权重/);
  assert.equal(open().info().folder,root);
  saved.save('local',path.join(root,'klein'));
  assert.equal(saved.resolve().dir,root);
  fs.renameSync(root,root+'-off');
  assert.throws(()=>open().resolve(),/权重/);
  fs.renameSync(root+'-off',root);
  assert.equal(open().resolve().model,path.join(root,'klein'));
  saved.save('local');assert.equal(open().info().folder,base);
  assert.ok(fs.existsSync(path.join(root,'klein/weights')));
});
test('incomplete environment cannot replace the active folder',t=>{
  const {root,base,open,file}=setup(t);
  file('klein/weights');assert.throws(()=>open().save('local',root),/运行环境/);
  assert.equal(open().info().folder,base);
  assert.throws(()=>open().save('local','relative'),/无效/);
  assert.throws(()=>open().save('server',root));
});
test('relocation uses disposable venv and leaves the original config unchanged',{skip:process.platform==='win32'},t=>{
  const {root,open,file}=setup(t);
  for(const name of ['klein/weights','runtime/bin/python','runtime/bin/mflux-generate-flux2-edit','runtime/lib/pkg','python/bin/python3.12','runtime/pyvenv.cfg'])file(name);
  const local=open();local.save('local',root);
  const exe=relocatedPython(local.resolve(),path.join(root,'tmp'));
  assert.ok(fs.existsSync(exe));
  assert.ok(fs.readFileSync(path.join(root,'tmp/venv/pyvenv.cfg'),'utf8').includes(path.join(root,'python/bin')));
  assert.equal(fs.readFileSync(path.join(root,'runtime/pyvenv.cfg'),'utf8'),'test');
});
test('NVIDIA and MLX paths are stored independently',t=>{
  const {root,base,open,file}=setup(t);
  const local=open();assert.throws(()=>local.save('loopback',root),/Diffusers/);
  for(const name of ['model_index.json','tokenizer/vocab','scheduler/scheduler_config.json','vae/a.safetensors','text_encoder/b.safetensors','transformer/c.safetensors'])file(name);
  local.save('loopback',root);
  assert.deepEqual(open().info(),{folder:base,custom:false,gpu:root});
  local.save('loopback');assert.equal(open().info().gpu,'');
});
test('offline models, worker and support files are included in every app target',()=>{
  const manifest=require('../desktop/cloud-models.json');
  assert.equal(manifest.filter(f=>/\.(task|tflite)$/.test(f.name)).length,5);
  assert.deepEqual(require('../desktop/cloud-bundle.cjs').inspect(true),{ok:true,missing:[]});
  const sw=fs.readFileSync('sw.js','utf8');
  for(const f of manifest)assert.ok(sw.includes('./assets/ai/'+f.name));
  for(const file of ['index.html','package.json','mobile/build.cjs','sw.js'])assert.ok(fs.readFileSync(file,'utf8').includes('local-vision.js'));
});
