const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../redraw-engine.js'),P=require('../patch-math.js');
const n=40,count=n*n,plane=v=>new Float32Array(count).fill(v);
const sample=()=>({rgb:new Uint8ClampedArray(count*4).fill(100),skin:plane(1),faceMask:plane(1),protect:plane(0),r:0});
const encode=(tile,out,level=2,kind='redraw')=>R.encode(tile,out,level,kind,P.originalIndex).pixels;
test('landmarks reject changed camera geometry and missing features',()=>{
 const f={face:{x:.5,y:.5,rx:.32,ry:.34},eyes:[{x:.4,y:.4},{x:.6,y:.4}],nose:{x:.5,y:.55},lips:{x:.5,y:.64}};
 assert.equal(R.anchors(f,{...f,eyes:[]}),null);
 assert.equal(R.anchors(f,{...f,lips:{x:.9,y:.2}}),null);
 assert.equal(R.anchors(f,{...f,face:{...f.face,rx:.5}}),null);
 const pts=R.anchors(f,f),src=sample().rgb;
 assert.equal(pts.length,4);assert.equal(R.align(src,pts,n)[n*8],100);
});
test('two gentle settings preserve eye and mouth zones, all five protect adjacent faces',()=>{
 const t=sample();t.skin[9]=0;t.protect[10]=1;
 const generated=t.rgb.map(()=>135);
 const changes=[];
 for(let level=1;level<=5;level++){
   const v=encode(t,generated,level);
   assert.equal(v[30],128);
   if(level<=2)assert.equal(v[27],128);else assert(v[27]>128);
   changes.push(v[111]-128);
 }
 assert(changes.every((v,k)=>v>0&&v<12&&(!k||v>=changes[k-1])));
});
test('rotated exports store residuals at the inverse original location',()=>{
 const t=sample();t.faceMask.fill(0);t.faceMask[203]=1;
 const out=t.rgb.map(()=>120);
 for(let r=0;r<4;r++){
   t.r=r;const p=encode(t,out,5),k=P.originalIndex(203,r,n);
   assert(p[3*k]>128);assert.equal(p.filter(v=>v!==128).length,3);
 }
});
test('redraw residual preserves original native detail, alpha, and zero strength',()=>{
 const data=new Uint8ClampedArray([50,60,70,210,53,63,73,190]),old=data.slice();
 const diff=new Uint8ClampedArray([134,132,128,255,134,132,128,255]);
 R.combine(data,diff,0);assert.deepEqual(data,old);
 R.combine(data,diff,.5);assert.deepEqual([...data],[53,62,70,210,56,65,73,190]);
});
test('shadow removal protects highlights, neutral hue, and differs from softening',()=>{
 const t=sample(),out=t.rgb.map(()=>145);t.rgb.fill(245,0,4);
 const a=encode(t,out,2,'deShadow'),b=encode(t,out,2,'softShadow');
 assert.equal(a[0],128);assert(a[99]>b[99]);assert.equal(a[98],a[99]);
});
test('expression encoder retains a high contrast transition from dark lips to teeth',()=>{
 const t=sample(),out=t.rgb.slice();t.rgb.fill(20,40,43);out.fill(230,40,43);
 const v=encode(t,out,2,'grin');assert(Math.abs(20+2*(v[30]-128)-230)<3);
});
test('tone sample protects luminance and separates face from body',()=>{
 const opts=R.safeTone({color:[250,130,80],face:100,body:0});
 const t=sample(),face=t.skin;face.fill(0,count/2);
 const body=face.map(x=>1-x),m=R.toneMap(t.rgb,face,body,opts,n);
 const a=m[0]-128,b=m[1]-128,c=m[2]-128;
 assert(a>0&&c<0);assert(Math.abs(.299*a+.587*b+.114*c)<1);
 assert.equal(m[4*(count-1)],128);
 assert.equal(R.safeTone({color:[2,3,NaN]}),null);
 assert.deepEqual(R.safeTone({color:[-1,60,300],body:-8,face:104}),{color:[0,60,255],body:0,face:100});
});
test('garment modes select fabric only, skirt and shoe tools require pose evidence',()=>{
 const seg={w:4,h:2,labels:[0,1,2,3,4,5,4,3]};
 for(const name of ['moire','lint','garment','sweat'])assert.deepEqual([...P.regionMask(name,seg)],[0,0,0,0,1,0,1,0]);
 for(const name of ['shoes','hem','skirtVolume'])assert.equal(P.regionMask(name,seg).some(Boolean),false);
});
test('skirt selection stays under the waist and away from exposed skin',()=>{
 const pose=Array.from({length:33},()=>({v:.8,y:.55,x:.5})),seg={w:n,h:n,labels:plane(4)};
 seg.labels[n*n-1]=2;
 const mask=P.regionMask('skirtVolume',seg,null,{pose});
 assert.equal(mask[100],0);assert.equal(mask[n*n-2],1);assert.equal(mask[n*n-1],0);
});
test('shadow treatment leaves pupil blacks untouched even with strong predicted lift',()=>{
 const t=sample();t.rgb.fill(6,0,4);t.skin[0]=0;
 const v=encode(t,t.rgb.map(()=>180),2,'deShadow');
 assert.deepEqual([...v.slice(0,3)],[128,128,128]);
});
test('neck extends only along the jaw direction into body skin and fades before tile edges',()=>{
 const f={face:{x:.5,y:.5,rx:.21,ry:.24},eyes:[{x:.4,y:.43},{x:.6,y:.43}],lips:{x:.5,y:.62}};
 const labels=new Uint8Array(count).fill(2),k=31*n+20;
 const m=R.neckMask(labels,n,f);
 assert.ok(m[k]>.8);assert.equal(m[8*n+20],0);assert.equal(m[31*n+27],0);
 labels[k]=4;assert.equal(R.neckMask(labels,n,f)[k],0);
 assert.ok(!R.neckMask(labels,n,{face:f.face}).some(Boolean));
});
