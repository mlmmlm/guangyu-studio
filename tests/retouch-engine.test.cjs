const test=require('node:test');
const assert=require('node:assert/strict');
const e=require('../retouch-engine.js');
const W=80,H=80,flat=v=>new Float32Array(W*H).fill(v),skin=flat(1);
const spot=(base,v)=>{const p=flat(base);for(let y=38;y<42;y++)for(let x=38;x<42;x++)p[y*W+x]=v;return p};
test('zero strength produces no correction',()=>{
  const p=spot(160,110);
  const d=e.proSkinDelta(p,p,p,skin,W,H,100,{smooth:0,texture:.6,blemish:0,even:0});
  assert.ok(d.every(c=>c.every(v=>v===0)));
});
test('a small spot is detected and lifted',()=>{
  const p=spot(160,110);
  const d=e.proSkinDelta(p,p,p,skin,W,H,100,{smooth:0,texture:.6,blemish:1,even:0});
  assert.ok(d[0][40*W+40]>30);assert.ok(Math.abs(d[0][5*W+5])<.5);
});
test('pixels outside the skin mask are untouched',()=>{
  const p=spot(160,110),none=flat(0);
  const d=e.proSkinDelta(p,p,p,none,W,H,100,{smooth:1,texture:0,blemish:1,even:1});
  assert.ok(d.every(c=>c.every(v=>Math.abs(v)<1e-6)));
});
const face={face:{x:.5,y:.5,rx:.2,ry:.25},eyes:[{x:.42,y:.43,rx:.04,ry:.02},{x:.58,y:.43,rx:.04,ry:.02}],
  nose:{x:.5,y:.52,rx:.04,ry:.06},
  outline:Array.from({length:36},(_,n)=>({x:.5+.2*Math.sin(n*Math.PI/18),y:.5-.25*Math.cos(n*Math.PI/18)}))};
test('slimming pulls the jaw inwards and leaves distant pixels alone',()=>{
  const f=e.proFaceField(face,1000,1000,{slim:1,vchin:0,eyes:0,nose:0});
  assert.ok(f(690,580)[0]>695);assert.ok(f(310,580)[0]<305);
  assert.deepEqual(f(20,20),[20,20]);
});
test('zero shape strength leaves the image identical',()=>{
  const data=new Uint8ClampedArray(100*100*4).map((_,i)=>i%251),before=data.slice();
  e.proWarp(data,100,100,face,{slim:0,vchin:0,eyes:0,nose:0});
  assert.deepEqual(data,before);
});
test('an elongated dark strand is not an isolated blemish',()=>{
  const p=flat(160);
  for(let x=20;x<50;x++)p[36*W+x]=50;
  const d=e.proSkinDelta(p,p,p,skin,W,H,100,{smooth:0,texture:.92,blemish:1,even:0});
  assert.ok(d[0].every(v=>v===0));
});
test('retouch softens uneven luminance while retaining fine detail',()=>{
  const p=spot(160,148).map((v,i)=>v+((i+Math.floor(i/W))%2?3:-3));
  const [d]=e.proSkinDelta(p,p,p,skin,W,H,100,{smooth:.65,texture:.92,blemish:0,even:0});
  const i=39*W+39;
  assert.ok(d[i]+d[i+1]>1);
  assert.ok(p[i+1]+d[i+1]-p[i]-d[i]>6*.92);
});
