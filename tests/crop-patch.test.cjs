const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../crop.js'),P=require('../patch-math.js');
const img={naturalWidth:8192,naturalHeight:5464};
const cropBox={x:.127,y:.149,w:.4111,h:.5131};
test('free crop accepts all handles, constrains moves and rejects corrupt data',()=>{
  assert.equal(C.safe({x:0,y:0,w:0,h:1}),null);
  assert.equal(C.safe({...cropBox,y:NaN}),null);
  for(const handle of ['n','nw','ne','e','s','se','sw','w','move']){
    const b=C.drag(cropBox,handle,.025,-.04,.01,.01);
    assert.notDeepEqual(b,cropBox);
    for(const d of [-2,2]){
      const c=C.drag(b,handle,d,d,.01,.01);
      assert.ok(c.x>=0&&c.y>=0&&c.x+c.w<=1.000001&&c.y+c.h<=1.000001);
      assert.ok(c.w>.00999&&c.h>.00999);
    }
  }
});
test('pixel snapped crop survives save, rotation, and full resolution export',()=>{
  const s={rotation:0,crop:'free',cropBox};
  const base=C.pixels(img,s);assert.equal(base.width,3368);assert.equal(base.height,2804);
  for(let j=1;j<=4;j++){
    const p=C.pixels(img,s);
    s.cropBox=C.rotate(C.snap(img,s),1);s.rotation=j%4;
    const q=C.pixels(img,JSON.parse(JSON.stringify(s)));
    assert.deepEqual([q.x,q.y,q.width,q.height],[p.H-p.y-p.height,p.x,p.height,p.width]);
  }
  assert.deepEqual(C.pixels(img,s),base);
  assert.equal(C.pixels(img,{crop:'1:1',rotation:0}).width,5464);
});
test('portrait patch maps back from each cropped orientation to the same source',()=>{
  const s={crop:'free',cropBox:{x:.125,y:.25,w:.5,h:.5},rotation:0};
  let face={x:.25,y:.375,rx:.0625,ry:.125};
  const tile=()=>P.faceArea(C.pixels(img,s),face,s.rotation);
  const base=tile();
  for(let j=1;j<=3;j++){
    s.cropBox=C.rotate(s.cropBox,1);s.rotation=j;
    face={x:1-face.y,y:face.x,rx:face.ry,ry:face.rx};
    const next=tile();
    assert.ok(Math.abs(next.rect.x-base.rect.x)*8192<=1.001);
    assert.ok(Math.abs(next.rect.y-base.rect.y)*5464<=1.001);
    assert.equal(next.rect.side,base.rect.side);
  }
  assert.deepEqual([0,1,2,3].map(r=>P.originalIndex(0,r,4)),[0,12,15,3]);
});
test('only masked skin with moderate changes receives generated pixels',()=>{
  const rgb=new Uint8ClampedArray(512*512*4).fill(100),result=rgb.slice();
  const skin=new Float32Array(512*512);skin[1]=skin[2]=1;
  result.fill(121,0,8);result.fill(255,8,12);
  const {pixels,alpha}=P.portrait(rgb,result,skin,1);
  assert.equal(alpha.filter(Boolean).length,1);
  assert.equal(pixels[P.originalIndex(1,1)*3],121);
  assert.throws(()=>P.portrait(rgb,result,skin.fill(0),0),/面部皮肤/);
});
test('erase corrects a color cast without flattening texture or covering outside pixels',()=>{
  const n=64,a=new Uint8ClampedArray(n*n*4).fill(110),b=new Uint8ClampedArray(n*n*4).fill(135);
  const m=new Uint8Array(n*n);
  for(let y=16;y<48;y++)m.fill(1,y*n+16,y*n+48);
  b[32*n*4+32*4]=145;
  const out=P.matchEdges(a,b,m,n);
  assert.equal(out[0],0);assert.equal(out[(32*n+32)*3],120);
  assert.equal(out[(32*n+33)*3],110);
  for(let p=0;p<n*n;p++)if(m[p])b.set([255,0,211,255],4*p);
  assert.throws(()=>P.matchEdges(a,b,m,n),/残留/);
});
test('desktop, mobile and offline packages include the crop and patch engines',()=>{
  const fs=require('node:fs');
  for(const name of ['crop.js','patch-math.js','repair.js']){
    assert.ok(require('../package.json').build.files.includes(name));
    for(const f of ['index.html','mobile/build.cjs','sw.js'])assert.ok(fs.readFileSync(f,'utf8').includes(name));
  }
});
test('automatic retouch selections exclude features and isolate the active face',()=>{
  const w=100,h=100,labels=new Uint8Array(w*h).fill(3);
  const f={face:{x:.3,y:.4,rx:.2,ry:.25},eyes:[{x:.26,y:.36,rx:.035,ry:.016}],lips:{x:.3,y:.52,rx:.05,ry:.025}};
  const seg={w,h,labels},m=P.regionMask('skin',seg,f);
  assert.ok(m[4430]);assert.equal(m[3626],0);assert.equal(m[5230],0);assert.equal(m[4480],0);
  assert.ok(P.regionMask('eye',seg,f)[3926]);
  assert.ok(P.regionMask('chin',seg,f)[6430]);
  assert.equal(P.regionMask('skin',seg,null).some(Boolean),false);
});
test('scene, fabric and hair use independent segmentation masks',()=>{
  const labels=new Uint8Array(100);labels[23]=1;labels[75]=4;
  const f={face:{x:.4,y:.45,rx:.25,ry:.25}},seg={w:10,h:10,labels};
  assert.equal(P.regionMask('scene',seg,f)[23],0);
  assert.equal(P.regionMask('hair',seg,f)[23],1);
  assert.equal(P.regionMask('fabric',seg,f)[75],1);
  assert.equal(P.regionMask('snow',seg,f)[75],0);
  assert.equal(P.regionMask('christmas',seg,f)[20],1);
});
test('generative skin selections exclude both nostrils and keep the bridge',()=>{
  const f={face:{x:.5,y:.5,rx:.3,ry:.38},nose:{x:.5,y:.48,rx:.065,ry:.09}};
  const m=P.regionMask('skin',{w:100,h:100,labels:new Uint8Array(10000).fill(3)},f);
  assert.equal(m[5545],0);assert.equal(m[5554],0);assert.equal(m[4650],1);
});
test('gaze, closed eye, expression and hair masks use different landmarks',()=>{
 const f={face:{x:.5,y:.5,rx:.3,ry:.34},lips:{x:.5,y:.65,rx:.075,ry:.04},
   eyes:[{x:.4,y:.46,rx:.04,ry:.01},{x:.6,y:.46,rx:.04,ry:.03}]};
 const seg={w:100,h:100,labels:new Uint8Array(10000).fill(3)},at=(k,n)=>P.regionMask(k,seg,f)[n];
 assert.ok(at('openEyes',4640));assert.equal(at('openEyes',4660),0);
 assert.ok(at('gaze',4660));assert.equal(at('gaze',6550),0);
 assert.ok(at('smile',6550));assert.equal(at('smile',4640),0);assert.ok(at('bangs',2250));
 assert.equal(at('tattoo',6550),0);
});
test('AI hand and foot selection requires visible landmarks',()=>{
 const seg={w:100,h:100,labels:new Uint8Array(10000).fill(2)};
 const body={hands:[{box:{x:.75,y:.55,rx:.05,ry:.06}}],pose:[]};
 for(const i of [28,30,32])body.pose[i]={x:.65,y:.88,v:1};
 assert.ok(P.regionMask('hand',seg,null,body)[5575]);
 assert.ok(P.regionMask('feet',seg,null,body)[8865]);
 body.pose[30].v=.01;assert.ok(!P.regionMask('feet',seg,null,body).some(Boolean));
});
