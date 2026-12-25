const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../develop.js');
const source=[72,48,12,255,30,96,115,180,10,10,10,0,128,130,210,255];
function result(s){
  const d=new Uint8ClampedArray(source);D.process(d,2,2,s);return Array.from(d);
}
test('neutral edits are pixel-identical',()=>assert.deepEqual(result({}),source));
test('exposure increments in tenths of stops and preserves alpha',()=>{
  assert.deepEqual(result({exposure:10}).slice(0,8),[144,96,24,255,60,192,230,180]);
});
test('flip, brush projection and export agree',()=>{
  assert.deepEqual(result({flipX:1}).slice(0,4),source.slice(4,8));
  assert.deepEqual(D.projectPoint(800,400,.25,.5,{flipX:1}),{x:.75,y:.5});
  assert.deepEqual(result({flipY:1}).slice(0,4),source.slice(8,12));
});
test('selective CMYK edits target the selected range',()=>{
  const out=result({c0:100,absolute:1});assert.ok(out[0]<source[0]);assert.deepEqual(out.slice(1),source.slice(1));
});
test('disabled layers and zero opacity have no effect',()=>{
  for(const name of D.looks){
    assert.deepEqual(result({layers:[{name,enabled:false}]}),source);
    assert.deepEqual(result({layers:[{name,amount:0}]}),source);
    assert.notDeepEqual(result({layers:[{name}]}),source);
  }
});
test('film and blend controls change pixels',()=>{
  for(let i=1;i<D.films.length;i++)assert.notDeepEqual(result({film:i}),source);
  for(const blend of ['正常','滤色','正片叠底','柔光'])assert.notDeepEqual(result({layers:[{name:D.looks[0],blend}]}),source);
});
test('preset blend endpoints and input bounds',()=>{
  const a={exposure:10},b={exposure:-10,profile:2};
  assert.deepEqual(D.blend(a,b,0),D.safe(a));assert.deepEqual(D.blend(a,b,1),D.safe(b));
  assert.equal(D.blend(a,b,.5).exposure,0);
  const s=D.safe({layers:[null,{name:'unknown'}],profile:1.4,exposure:Infinity,scale:-40,film:333});
  assert.deepEqual(s.layers,[]);assert.equal(s.profile,1);assert.equal(s.exposure,0);assert.equal(s.scale,50);assert.equal(s.film,9);
});
