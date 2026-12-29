const test=require('node:test'),assert=require('node:assert/strict');
const AI=require('../scene-engine.js'),weights=require('../detail-weights.js'),patch=require('../patch-math.js');
test('touching people keep unique ownership, preserve the larger subject and allow reversal',()=>{
  const w=64,h=40,labels=new Uint8Array(w*h).fill(4);
  const poses=[13,52].map(x=>({points:[{x:x/w,y:.2}],mask:Float32Array.from(labels,(_,i)=>+(Math.abs(i%w-x)<7))}));
  const map=AI.people({w,h,labels},[],poses);
  assert.equal(map.persons.length,2);
  const [keep,drop]=map.persons.map(p=>p.id);
  for(const id of [drop,keep]){
    const mask=AI.selection(map,new Set([id]));
    assert(mask.remove.some(Boolean));
    for(let i=0;i<labels.length;i++)if(map.ids[i]!==id){
      assert.equal(mask.remove[i],0);assert.equal(mask.labels[i],1);
    }
  }
  assert(!AI.selection(map,new Set()).remove.some(Boolean));
});
test('unseeded background is safe and detached patches are marked as uncertain',()=>{
  const labels=new Uint8Array(400),seg={w:20,h:20,labels};
  assert.equal(AI.people(seg).persons.length,0);
  labels.fill(3,0,20);labels.fill(4,20,100);
  assert.equal(AI.people(seg).persons[0].fragment,true);
});
test('face seed can recover a small distant person without a matching pose',()=>{
  const labels=new Uint8Array(10000);
  const faces=[.25,.85].map(x=>({face:{x,y:.4,rx:.05,ry:.08}}));
  const map=AI.people({w:100,h:100,labels},faces);
  assert.equal(map.persons.length,2);assert.notEqual(map.ids[4025],map.ids[4085]);
});
test('face, body and background strengths and individual overrides remain separate',()=>{
  const seg={w:5,h:1,labels:[1,2,0,4,3]},faces=[0,.8].map(x=>({face:{x,y:0}}));
  const o=AI.settings({face:100,body:0,background:20,people:[null,{face:0,body:100}]});
  const a=AI.strengths(seg,faces,[],o);
  assert.deepEqual([...a.filter((_,j)=>j%4===0)],[255,0,51,255,0]);
  assert.equal(AI.settings({amount:500,background:-30,people:new Array(200)}).people.length,12);
});
test('flat colors and alpha remain unchanged even with sharpening',()=>{
  const data=new Uint8ClampedArray(20*20*4);
  for(let i=0;i<data.length;i+=4)data.set([147,117,102,i%255],i);
  const maps=AI.analyse(data,20,20,weights),out=data.slice();
  AI.blend(out,data,maps,data,AI.settings({sharp:100}));
  assert.deepEqual(out,data);
});
test('learned residual improves synthetic soft edges and zero amount bypasses edits',()=>{
  const w=128,h=32,src=new Uint8ClampedArray(w*h*4),target=x=>128+60*Math.sin(.6*x);
  for(let i=0;i<w*h;i++){
    const x=i%w,v=.25*target(x-1)+.5*target(x)+.25*target(x+1);
    src.set([v,v,v,255],i*4);
  }
  const maps=AI.analyse(src,w,h,weights),out=src.slice(),mask=new Uint8Array(src.length).fill(255);
  AI.blend(out,src,maps,mask,AI.settings({amount:0}));assert.deepEqual(out,src);
  AI.blend(out,src,maps,mask,AI.settings());
  const mse=a=>a.reduce((sum,v,k)=>k%4?sum:sum+(v-target((k>>2)%w))**2,0);
  assert(mse(out)<mse(src));
});
test('season and ground masks respect subject pixels and the horizon',()=>{
  const seg={w:3,h:2,labels:[0,3,0,0,4,0]};
  assert.deepEqual([...patch.regionMask('grass',seg)],[0,0,0,1,0,1]);
  assert.deepEqual([...patch.regionMask('summer',seg)],[1,0,1,0,0,0]);
  for(const id of patch.sceneKinds)assert(!patch.regionMask(id,seg)[4]);
});
test('truncated arm follows connected colors but stops at a high contrast edge and another subject',()=>{
  const w=64,h=32,ids=new Uint16Array(w*h),rgba=new Uint8ClampedArray(w*h*4);
  ids.fill(1,20*w+10,20*w+20);ids[20*w+23]=2;
  for(let x=10;x<34;x++)rgba.set([190,136,110,255],4*(20*w+x));
  const map={w,h,ids,persons:[{id:1,count:300,face:{x:.2,y:.2,rx:.1,ry:.1}}]};
  AI.completeLimbs(map,rgba);
  assert.equal(ids[20*w+22],1);assert.equal(ids[20*w+23],2);assert.equal(ids[20*w+24],0);
  assert.equal(ids[21*w+20],0);
});

test('extra dilation preserves neighbours and does not wrap rows',()=>{
  const ids=new Uint16Array(400);ids[19]=1;ids[16]=2;
  const map={w:20,h:20,ids},selected=new Set([1]);
  const plain=AI.selection(map,selected),extended=AI.selection(map,selected,6);
  assert.equal(plain.remove[99],0);assert.equal(extended.remove[99],1);
  assert.equal(extended.remove[16],0);assert.equal(extended.remove[20],0);
});
test('inward feather never adds coverage to a protected or unselected pixel',()=>{
  const a=new Uint8Array(19*15).fill(255),k=7*19+7;
  a[k]=0;a[k+1]=126;
  const d=AI.maskDistance(a,19,15),m=AI.featherMask(a,d,3);
  assert.equal(m[k],0);assert.ok(m[k+1]>0&&m[k+1]<126);
  assert.equal(m[k+5],255);assert.ok(m.every((v,j)=>v<=a[j]));
  assert.deepEqual(AI.featherMask(a,d,0),a);
});
test('large failed edits never automatically switch to blur for portrait or landscape',()=>{
 const job={mask:new Uint8Array([1,0,0,0]),rect:{side:.5}};
 assert.equal(AI.largeRemoval(job,1600,900),true);
 assert.equal(AI.largeRemoval(job,900,1600),true);
 job.rect.side=.1;
 assert.equal(AI.largeRemoval(job,900,1600),false);
});
