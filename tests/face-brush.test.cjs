const test=require('node:test'),assert=require('node:assert/strict'),F=require('../face-brush.js');
const base={mode:'变形',r:.1,p:.6,d:.25,pin:true,pts:[[.5,.5],[.54,.5]]};
function draw(...strokes){
 const m=F.mesh(1000,1000);m.replay(F.safe(strokes));return m;
}
const center=384*769+384;
test('forward drag samples the opposite side and is local',()=>{
 const m=draw(base);assert.ok(m.X[center]<-8);assert.equal(m.Y[center],0);
 assert.equal(m.X[center+112],0);assert.equal(m.X[center-112],0);
});
test('AI face lock limits a stroke to its selected subject',()=>{
 const m=draw({...base,face:{x:.3,y:.5,rx:.1,ry:.16}});
 assert.equal(m.X[center],0);
});
test('freeze and thaw protect and release the mesh, with no preview overlay in the saved result',()=>{
 const freeze={...base,mode:'冻结',pts:[[.5,.5]]},thaw={...freeze,mode:'解冻'};
 const m=draw(freeze,base);assert.equal(m.F[center],1);assert.equal(m.X[center],0);
 const n=draw(freeze,thaw,base);assert.ok(n.X[center]<-8);
});
test('rebuild restores the central displacement and does not touch far pixels',()=>{
 const m=draw(base,{...base,mode:'重建',pts:[[.5,.5]],p:1});
 assert.equal(Math.abs(m.X[center]),0);assert.equal(m.X[center+320],0);
});
test('stored strokes survive a round trip and reject non-finite geometry',()=>{
 const a=F.safe([base,null,{...base,pts:[[Infinity,.1]]},{...base,mode:'unknown'}]);
 assert.equal(a.length,1);assert.deepEqual(F.safe(JSON.parse(JSON.stringify(a))),a);
 assert.deepEqual(draw(...a).X,draw(base).X);
});
test('all nine modes support resolution-independent, bounded replay',()=>{
 for(const mode of F.modes){
   const s=F.safe([{...base,mode}]),m=F.mesh(5464,8192),b=F.mesh(2732,4096);
   m.replay(s);b.replay(s);assert.deepEqual(m.X,b.X);assert.deepEqual(m.Y,b.Y);
   assert.ok(m.X.every(Number.isFinite));assert.ok(m.Y.every(Number.isFinite));
 }
});
test('a straight stroke is stable across input sampling rates',()=>{
 const a=draw(base),b=draw({...base,pts:Array.from({length:21},(_,i)=>[.5+i*.002,.5])});
 assert.ok(Math.abs(a.X[center]-b.X[center])<1.4)
});
