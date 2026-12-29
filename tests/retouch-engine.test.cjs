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
test('separate acne and spot controls target distinct color signals',()=>{
  const R=spot(172,193),G=flat(140),B=flat(118),i=40*W+40;
  const acne=e.proSkinDelta(R,G,B,skin,W,H,110,{red:1});
  const freckles=e.proSkinDelta(R,G,B,skin,W,H,110,{spots:1});
  assert.ok(acne[0][i]<-12);assert.equal(freckles[0][i],0);
});
test('a unilateral cheek correction leaves the opposite contour in place',()=>{
  const f=e.proFaceField(face,1000,1000,{slimL:.8});
  assert.ok(f(310,580)[0]<305);
  assert.ok(Math.abs(f(690,580)[0]-690)<.01);
});
test('contour smoothing moves outline coordinates and leaves distant points fixed',()=>{
  const field=e.proFaceField(face,1000,1000,{contour:1});
  assert.ok(field(680,596)[0]>681);
  assert.deepEqual(field(50,10),[50,10]);
});
test('extra smoothing reduces mid-band variations while protecting the mask boundary',()=>{
  const p=flat(160).map((v,i)=>v+8*Math.sin(i%W*.51));
  const m=skin.map((v,i)=>i%W<30?0:v);
  const [delta]=e.proSkinDelta(p,p,p,m,W,H,180,{smooth:1,texture:.35});
  const variance=data=>data.slice(40*W+36,40*W+68).reduce((a,v)=>a+(v-160)**2,0);
  assert.ok(variance(p.map((v,i)=>v+delta[i]))<.65*variance(p));
  assert.ok(delta.every((v,i)=>m[i]||v===0));
});
test('a nose base stays intact while a matching mark on the cheek is removed',()=>{
  const fw=130,mask=flat(1),p=flat(175);
  const f={nose:{x:.5,y:.42,rx:.15,ry:.15},noseBase:[{x:.35,y:.56},{x:.5,y:.57},{x:.65,y:.52}]};
  e.proProtectNose(mask,W,H,f);
  for(const x of [12,31,48]){
    for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)p[(44+j)*W+x+k]=63;
  }
  const d=e.proSkinDelta(p,p,p,mask,W,H,fw,{mole:1,spots:1,sweat:.55,shine:.63,smooth:.5});
  assert.ok(d[0][44*W+12]>50);
  for(const x of [31,48])assert.equal(d[0][44*W+x],0);
  const older=flat(1);e.proProtectNose(older,W,H,{nose:f.nose});
  assert.equal(older[44*W+31],0);
  assert.ok(older.some(v=>v>0&&v<1));
});
test('sweat and mole corrections use independent bright and dark maps',()=>{
  const dark=spot(160,84),light=spot(160,240),i=40*W+40;
  const adjust=(p,o)=>e.proSkinDelta(p,p,p,skin,W,H,120,o)[0][i];
  assert.equal(adjust(dark,{sweat:1}),0);
  assert.equal(adjust(light,{mole:1}),0);
  assert.ok(adjust(light,{sweat:1})< -30);
  assert.ok(adjust(dark,{mole:1})>30);
});
test('a shared analysis never keeps the previous strength when a slider is reset',()=>{
  const p=spot(160,95),cache={},i=40*W+40;
  const apply=o=>e.proSkinDelta(p,p,p,skin,W,H,120,o,cache);
  const max=apply({mole:1})[0][i];assert.ok(max>30);
  assert.ok(Math.abs(apply({mole:.5})[0][i]-.5*max)<.01);
  const reset=apply({mole:0});assert.equal(reset.coverage,null);
  assert.ok(reset.every(ch=>ch.every(v=>v===0)));
});
test('unlinked under-eye lift preserves eyelids and the other side',()=>{
  const eyes=[{x:.25,y:.36,rx:.11,ry:.03},{x:.75,y:.36,rx:.11,ry:.03}];
  const p=flat(164),d=[flat(0),flat(0),flat(0)];
  for(let j=32;j<39;j++)p.fill(136,j*W,(j+1)*W);
  e.proEyeDelta(d,p,skin,W,H,eyes,{darkL:100},{});assert.ok(d[0][36*W+20]>5);
  assert.equal(d[0][36*W+60],0);assert.equal(d[0][30*W+20],0);
});
test('fast warp is bounded and preserves alpha on an opaque source',()=>{
  const data=new Uint8ClampedArray(100*100*4).map((_,i)=>i%4===3?255:i%251),before=data.slice();
  e.proWarp(data,100,100,face,{slim:1},true);
  assert.notDeepEqual(data,before);assert.deepEqual(data.slice(0,400),before.slice(0,400));
  assert.ok(data.every((v,i)=>i%4!==3||v===255));
});
test('a warm/cool boundary next to a small dark area must not produce a color patch',()=>{
 const p=spot(160,84),r=p.map((v,i)=>v+(i%W<40?32:-24));
 const out=e.proSkinDelta(r,p,p,skin,W,H,125,{red:1,spots:1,mole:1,sweat:1});
 for(const ch of out)assert.ok(ch.every(v=>Math.abs(v)<1));
});
test('a nose-like specular ridge should not be classified as sweat beads',()=>{
 const p=flat(151);
 for(let y=15;y<65;y++)for(let x=37;x<43;x++)p[y*W+x]=204;
 const d=e.proSkinDelta(p,p,p,skin,W,H,150,{sweat:1});
 assert.equal(d[0][40*W+40],0)
});
test('neutral dodge lifts a broad shallow shadow without transferring chroma or leaving a cached lift',()=>{
 const g=flat(140).map((v,i)=>v-12*Math.exp(-((i%W-40)**2+((i/W|0)-40)**2)/36));
 const r=g.map(x=>x+35),b=g.map(x=>x-15),cache={};
 const adjust=dullness=>e.proSkinDelta(r,g,b,skin,W,H,140,{dullness},cache);
 const full=adjust(1),k=40*W+40;
 assert.ok(full[0][k]>2&&full[0][k]<=5.5);
 assert.equal(full[0][k],full[1][k]);assert.equal(full[1][k],full[2][k]);
 const value=full[0][k];assert.equal(adjust(.5)[0][k],value/2);
 assert.ok(adjust(0).every(ch=>ch.every(v=>!v)));
});
