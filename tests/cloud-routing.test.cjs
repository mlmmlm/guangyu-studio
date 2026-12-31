const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createRouter,endpoint}=require('../desktop/cloud-routing.cjs');

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guangyu-routing-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const safeStorage={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v),decryptString:b=>b.toString()};
  const nativeImage={createFromBitmap:()=>({toPNG:()=>Buffer.from('sample')}),createFromBuffer:b=>({toPNG:()=>b,isEmpty:()=>false,getSize:()=>({width:512,height:512})})};
  const calls=[];
  const result=Buffer.alloc(40);Buffer.from('89504e470d0a1a0a','hex').copy(result);result.writeUInt32BE(512,16);result.writeUInt32BE(512,20);
  const options={dir,nativeImage,safeStorage,request:async (url,init)=>{
    calls.push([url,JSON.parse(init.body)]);
    assert.equal(init.redirect,'error');
    if(init.headers.Authorization!=='Bearer '+'a'.repeat(40))return new Response(null,{status:401});
    return new Response(result,{headers:{'content-type':'image/png'}});
  }};
  const cloud={enabled:()=>true,status:()=>({cloud:true,remaining:84}),busy:()=>false,cancel(){},edit(){throw Error('Unexpected cloud request')}};
  let local=false;
  return {dir,calls,options,create:()=>createRouter(options,cloud,()=>local),setLocal:v=>local=v};
}
const server={mode:'server',url:'https://example.org/guangyu/',token:'a'.repeat(40)};
test('v18 cloud stays enabled and failure never switches destinations',async t=>{
  const x=fixture(t),r=x.create();
  assert.equal(r.status().mode,'cloud');
  await assert.rejects(r.configure('connect',{...server,token:'z'.repeat(40)}),/拒绝/);
  await assert.rejects(r.configure('choose',{mode:'local'}),/未找到/);
  assert.equal(r.status().mode,'cloud');
  assert.equal(r.status().server.saved,false);
  x.setLocal(true);await r.configure('choose',{mode:'local'});x.setLocal(false);
  const next=x.create();assert.equal(next.usesNative(),true);assert.equal(next.enabled(),false);
  await assert.rejects(next.edit(),/未切换/);
});
test('local CUDA is pinned to loopback; separate device tokens never cross destinations',async t=>{
  const x=fixture(t),r=x.create();
  await r.configure('connect',server);
  assert.equal(x.calls[0][0],'https://example.org/guangyu/v1/edit');
  assert.equal(JSON.stringify(r.status()).includes(server.token),false);
  await assert.rejects(r.configure('connect',{...server,url:'https://another.example.org',token:''}),/专用/);
  assert.equal(x.calls.length,1);
  await r.configure('connect',{...server,mode:'loopback'});
  assert.equal(x.calls[1][0],'http://127.0.0.1:8765/v1/edit');
  const next=x.create();assert.equal(next.status().mode,'loopback');
  await next.configure('choose',{mode:'server'});
  await next.edit(Buffer.from('patch'),'edit',127);
  assert.equal(x.calls[2][1].seed,127);assert.equal(x.calls[2][0],x.calls[0][0]);
  await next.configure('disconnect',{mode:'server'});
  assert.equal(x.create().enabled(),false);assert.equal(next.status().loopback.saved,true);
  await next.configure('choose',{mode:'cloud'});
  assert.equal(next.status().remaining,84);
});
test('reject insecure service URLs and protect against changes after failed validation',async t=>{
  for(const value of ['ftp://x.com','http://1.2.3.4','https://a:b@host','https://x.com?key=3','https://x.com/#secret'])assert.throws(()=>endpoint(value,false));
  assert.equal(endpoint('https://test.org/v1/edit/',false),'https://test.org');
  const x=fixture(t);
  x.options.request=async()=>new Response('invalid');
  const r=x.create();await assert.rejects(r.configure('connect',server),/图片/);
  assert.equal(r.status().mode,'cloud');
});
test('cancel in flight during validation and never overwrite config',async t=>{
  const x=fixture(t);
  x.options.request=async(url,init)=>new Promise((resolve,reject)=>init.signal.addEventListener('abort',reject));
  const r=x.create(),job=r.configure('connect',server);
  await assert.rejects(r.configure('choose',{mode:'local'}),/等待/);
  r.cancel();await assert.rejects(job,/取消/);assert.equal(r.status().mode,'cloud');
});
