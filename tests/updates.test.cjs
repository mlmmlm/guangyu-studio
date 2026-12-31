const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {selectRelease,updater,assetName,getAsset}=require('../desktop/cloud-update.cjs');
const {device}=require('../docs/download.js');
const payload=Buffer.from('verified-package');
function release(){
  const name='Guangyu-mac-arm64.zip';
  return {tag_name:'v21.10.0',assets:[{state:'uploaded',name,size:payload.length,
    browser_download_url:'https://github.com/mlmmlm/guangyu-studio/releases/download/v21.10.0/'+name,
    digest:'sha256:'+crypto.createHash('sha256').update(payload).digest('hex')}]};
}
test('website offers explicit choices when browsers conceal their architecture',()=>{
  assert.equal(device('Intel Mac OS X','MacIntel',0),'mac');
  assert.equal(device('Intel Mac OS X','MacIntel',0,'arm'),'arm64');
  assert.equal(device('Mac OS X','MacIntel',0,'x86'),'x64');
  assert.equal(device('Mac OS X','MacIntel',5),'mobile');
  assert.equal(device('Android','Linux',1),'mobile');
  assert.equal(device('Windows NT 10.0; Win64; x64','Win32',0),'win');
  assert.equal(device('Windows NT 10.0; Win64; x64','Win32',0,'arm'),'other');
  for(const [os,arch] of [['darwin','arm64'],['darwin','x64'],['win32','x64']])
    assert.ok(fs.readFileSync('docs/index.html','utf8').includes('/latest/download/'+assetName(os,arch)));
});
test('only stable releases newer than the current app and for this platform qualify',()=>{
  const pick=r=>selectRelease(r,'21.9.2','darwin','arm64');
  assert.equal(pick(release()).next,'21.10.0');
  assert.equal(selectRelease(release(),'21.10.0','darwin','arm64'),null);
  assert.equal(selectRelease(release(),'22.0.0','darwin','arm64'),null);
  for(const change of [{draft:true},{prerelease:true},{tag_name:'v21.11.0-rc.1'},{assets:[]}]){
    assert.throws(()=>pick({...release(),...change}));
  }
  for(const change of [{size:-1},{size:1e10},{digest:null},{browser_download_url:'https://example.org/evil.exe'}]){
    const data=release();Object.assign(data.assets[0],change);assert.throws(()=>pick(data));
  }
  assert.throws(()=>selectRelease(release(),'21.0.0','win32','x64'));
});
test('rejects redirects to outside hosts or insecure transport',async()=>{
  for(const dest of ['https://other.example/a','http://github.com/file']){
    await assert.rejects(getAsset('https://github.com/',async()=>Response.redirect(dest)));
  }
});
function fixture(t,bytes=payload){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gy-release-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const calls=[];
  const create=()=>updater({dir,platform:'darwin',arch:'arm64',current:'21.9.2',request:async url=>{
    calls.push(url);return url.startsWith('https://api.github.com/')?Response.json(release()):new Response(bytes);
  }});
  return {calls,create,dir};
}
test('background preferences persist and manual checks work when automatic checks are off',async t=>{
  const {create,calls}=fixture(t),u=create();
  u.configure({automatic:false,preload:true});await create().check(true);
  assert.equal(calls.length,0);assert.equal((await u.check()).phase,'available');assert.equal(calls.length,1);
  u.configure({automatic:true,preload:true});await u.check(true);assert.equal(calls.length,1);
  assert.equal((await u.check()).phase,'ready');
  const file=await u.verified();assert.deepEqual(fs.readFileSync(file),payload);
  fs.writeFileSync(file,Buffer.alloc(payload.length));await assert.rejects(u.verified());
  assert.equal(u.state().phase,'available');
});
test('broken downloads cannot be installed or left as partial updates',async t=>{
  const {create,dir}=fixture(t,Buffer.alloc(payload.length)),u=create();
  await u.check();assert.equal((await u.download()).phase,'available');
  await assert.rejects(u.verified());assert.deepEqual(fs.readdirSync(path.join(dir,'GuangyuUpdates')),[]);
});
