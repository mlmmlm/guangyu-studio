const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createCloud}=require('../desktop/cloud-ai.cjs');
const cred={account:'a'.repeat(32),token:'abc-123'.repeat(6)};
function stub(data){
  return {isEmpty:()=>false,getSize:()=>({width:512,height:512}),resize:({width,height})=>{
    assert.equal(width,496);assert.equal(height,496);return stub('small')
  },toPNG:()=>Buffer.from(data)};
}
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guangyu-cloud-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const safeStorage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s.split('').reverse().join('')),decryptString:b=>b.toString().split('').reverse().join('')};
  const nativeImage={createFromBuffer:stub,createFromBitmap:()=>stub('dummy')};
  const opts={dir,nativeImage,safeStorage,request:async (url,init)=>{
    assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+cred.account+'/ai/run/@cf/black-forest-labs/flux-2-klein-4b');
    assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer '+cred.token);
    assert.equal(await init.body.get('input_image_0').text(),'small');
    assert.equal(init.body.get('width'),'512');
    return Response.json({success:true,result:{image:Buffer.from('result').toString('base64')}})
  }};
  return opts;
}
test('cloud is opt-in, verified before switching, stored outside projects and removable',async t=>{
 const opts=fixture(t),cloud=createCloud(opts);
 assert.equal(cloud.enabled(),false);
 await assert.rejects(cloud.connect({...cred,account:'../test'}),/账户/);
 await cloud.connect(cred);
 assert.equal(cloud.status().verified,true);
 assert.equal(cloud.status().remaining,84);
 assert.equal(JSON.stringify(cloud.status()).includes(cred.token),false);
 const next=createCloud(opts);
 assert.equal(next.enabled(),true);assert.equal(next.status().verified,false);
 assert.equal(Buffer.from(await next.edit(Buffer.from('input'),'edit',3)).toString(),'result');
 next.disconnect();assert.equal(createCloud(opts).enabled(),false);
 assert.equal(createCloud(opts).status().remaining,83);
});
test('cloud rejection, corrupt output and unavailable secure storage leave local mode untouched',async t=>{
 const opts=fixture(t);
 for(const r of [new Response('',{status:403}),new Response('',{status:429}),Response.json({success:false}),Response.json({result:{}})]){
  const c=createCloud({...opts,request:async()=>r});await assert.rejects(c.connect(cred));assert.equal(c.enabled(),false);
 }
 const c=createCloud({...opts,safeStorage:{isEncryptionAvailable:()=>false}});
 await assert.rejects(c.connect(cred),/安全存储/);assert.equal(c.status().remaining,81);
});
test('a canceled request is not retried and cannot run concurrently',async t=>{
 const opts=fixture(t);
 const c=createCloud({...opts,request:(_,o)=>new Promise((resolve,reject)=>o.signal.addEventListener('abort',reject))});
 const p=c.connect(cred);await assert.rejects(c.connect(cred),/等待/);c.cancel();
 await assert.rejects(p,/取消/);assert.equal(c.status().remaining,84);assert.equal(c.enabled(),false);
});
test('per-device request cap persists on restart, resets at UTC midnight',async t=>{
 const opts=fixture(t);let day=1;
 opts.clock=()=>new Date(Date.UTC(2026,11,day));
 const c=createCloud(opts);await c.connect(cred);
 fs.writeFileSync(path.join(opts.dir,'guangyu-cloud-usage.json'),JSON.stringify({date:'2026-12-01',count:85}));
 await assert.rejects(createCloud(opts).connect(cred),/上限/);day++;
 assert.equal(c.status().remaining,85);
});
test('starting the offline editor does not access the keychain or send a request',async t=>{
  const opts=fixture(t);
  await createCloud(opts).connect(cred);
  let reads=0;
  const cloud=createCloud({...opts,safeStorage:{...opts.safeStorage,decryptString(){reads++;throw Error('locked')}}});
  assert.equal(cloud.status().cloud,true);
  assert.equal(cloud.enabled(),true);
  assert.equal(reads,0);
  await assert.rejects(cloud.edit(Buffer.from('test'),'test',1),/重新授权/);
  assert.equal(reads,1);assert.equal(cloud.status().locked,true);
  assert.equal(cloud.enabled(),false);
});

test('a second user profile cannot reuse the first profile’s Cloudflare settings',async t=>{
  const owner=fixture(t), fresh=fixture(t);
  await createCloud(owner).connect(cred);
  let requests=0;
  const isolated=createCloud({...fresh,request:async()=>{requests++;throw Error('Unexpected request')}});
  assert.equal(isolated.enabled(),false);
  assert.equal(isolated.status().remaining,85);
  await assert.rejects(isolated.connect(),/账户 ID/);
  await assert.rejects(isolated.edit(Buffer.from('sample'),'edit',1),/配置云端/);
  assert.equal(requests,0);
  assert.deepEqual(fs.readdirSync(fresh.dir),[]);
  assert.equal(createCloud(owner).enabled(),true);
});
