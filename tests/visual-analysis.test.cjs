const test=require('node:test'),assert=require('node:assert/strict');
const V=require('../visual-analysis.js');
const encode=(n,fn)=>Buffer.from(Array.from({length:n*n},(_,p)=>fn(p%n,p/n|0))).toString('base64');
const seg=(w,h,v)=>({w,h,labels:new Uint8Array(w*h).fill(v)});
function split(){
  return {w:10,h:10,ids:Uint16Array.from({length:100},(_,i)=>i%10<7?5:9),persons:[{id:5,count:70},{id:9,count:30}]};
}
test('attention overrides size without rewriting instance IDs',()=>{
  const map=split(),before=map.ids.slice();
  V.roles(map,{grid:10,attention:encode(10,x=>x<7?5:232)});
  assert.equal(map.focus,true);
  assert.deepEqual(map.persons.map(p=>[p.id,p.keep]),[[9,true],[5,false]]);
  assert.deepEqual(before,map.ids);
});
test('joint subjects stay protected and empty saliency has a fallback',()=>{
  const map=V.roles(split(),{grid:10,attention:encode(10,x=>x<7?210:205)});
  assert.ok(map.persons.every(p=>p.keep));
  assert.equal(V.roles(split(),null).persons[0].keep,true);
  assert.equal(V.roles(split(),{grid:10,attention:encode(10,()=>0)}).focus,false);
});
test('scene recognition follows tile scores, excludes people, and abstains on missing classes',()=>{
  const a=seg(20,20,0);a.labels[5*20+5]=3;
  const batch={w:20,h:20,regions:[{x:0,y:0,w:12,h:12,tags:{grass:.81}}]};
  const [m]=V.suggestions('grass',a,batch);
  assert.equal(m[5*20+5],0);assert.equal(m[5*20+6],1);assert.equal(m[18*20+6],0);
  assert.ok(!V.topic('summer',batch,a).some(Boolean));
  assert.ok(!V.topic('grass',null,a).some(Boolean));
  assert.ok(!V.topic('tattoo',batch,a).some(Boolean));
});
test('garment suggestions cannot include a second person',()=>{
  const batch={grid:20,people:[encode(20,x=>x<10?255:0),encode(20,x=>x>=10?255:0)]};
  const [m]=V.suggestions('garment',seg(20,20,4),batch,{face:{x:.8,y:.4,rx:.1,ry:.1}},null,true);
  assert.equal(m[7],0);assert.equal(m[16],1);
  assert.deepEqual(V.suggestions('garment',seg(20,20,4),null,null,null,true),[]);
});
test('object mask excludes people and duplicate proposals',()=>{
  const person=encode(20,x=>x<10?255:0),item=encode(20,(x,y)=>x>=12&&y>=5?220:0);
  const batch={grid:20,people:[person],objects:[person,item,item]};
  const list=V.suggestions('prop',seg(20,20,0),batch);
  assert.equal(list.length,1);assert.ok(list[0][12*20+15]);assert.equal(list[0][12*20+5],0);
});
test('pet regions require animal landmarks and fur requires a matching instance',()=>{
  const animal={points:[[.3,.3],[.5,.4],[.7,.3]],eyes:[[.3,.3],[.7,.3]],nose:[.5,.4]};
  const batch={w:100,h:100,grid:100,animals:[animal],objects:[]};
  const [m]=V.petMasks('petEye',batch);
  assert.ok(m[3030]&&m[3070]);assert.ok(!m[4050]);
  assert.equal(V.petMasks('petFur',batch).length,0);
  batch.objects.push(encode(100,(x,y)=>y<60?255:0));
  assert.equal(V.petMasks('petFur',batch).length,1);
  batch.animals=[];assert.equal(V.petMasks('petEye',batch).length,0);
});
test('blink model can select neither eye, both, or the eye with the stronger blink',()=>{
  const face={face:{x:.5,y:.5,rx:.25,ry:.3},eyes:[{x:.4,y:.4,rx:.04,ry:.02},{x:.6,y:.4,rx:.04,ry:.025}]};
  const mask=blink=>V.suggestions('openEyes',seg(100,100,3),null,{...face,blink})[0];
  assert.ok(!mask([.04,.03]).some(Boolean));
  assert.ok(mask([.89,.91])[4040]&&mask([.89,.91])[4060]);
  assert.ok(mask([.02,.91])[4060]&&!mask([.02,.91])[4040]);
});
test('strand classifier rejects blank skin and does not cross the model skin boundary',()=>{
  const s=seg(60,60,2),rgba=new Uint8Array(60*60*4).fill(180);
  const predict=()=>V.suggestions('bodyHair',s,null,null,null,false,rgba)[0];
  assert.ok(!predict().some(Boolean));
  for(let j=10;j<50;j++)rgba.fill(135,4*(30*60+j),4*(30*60+j)+3);
  assert.ok(predict()[30*60+25]);
  s.labels.fill(3);assert.ok(!predict().some(Boolean));
});
