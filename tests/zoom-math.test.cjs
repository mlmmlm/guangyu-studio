const test=require('node:test');
const assert=require('node:assert/strict');
const {previewPinchScale,previewWheelDelta}=require('../zoom-math.js');
test('pinch responds smoothly and reverses without accumulated drift',()=>{
  const up=previewPinchScale(1,100,120);
  assert.ok(up>1.2);
  assert.ok(Math.abs(previewPinchScale(up,120,100)-1)<1e-9);
  assert.equal(previewPinchScale(2,0,100),2);
});
test('wheel units are normalized',()=>{
  assert.equal(previewWheelDelta(3,1,800),48);
  assert.equal(previewWheelDelta(1,2,800),800);
  assert.equal(previewWheelDelta(3,0,800),3);
});
test('preview resolution is capped independently of zoom, orientation and display density',()=>{
  const {previewLongEdge}=require('../zoom-math.js');
  for(const zoom of [.14,.38,.76,2,4]){
    assert.equal(previewLongEdge(5464,8192,false,3000,zoom,2),3000);
    assert.equal(previewLongEdge(8192,5464,false,4000,zoom,2),4000);
  }
  assert.equal(previewLongEdge(5464,8192,false,2000),2000);
  assert.equal(previewLongEdge(5464,8192,true,4000),1800);
  assert.equal(previewLongEdge(5464,8192,false,9999),3000);
  assert.equal(previewLongEdge(870,560,false),870);
});
test('draft preview adapts to measured frame cost with hysteresis and preserves the selected final quality',()=>{
  const {adaptivePreview,previewLongEdge}=require('../zoom-math.js');
  const preview=adaptivePreview(),limit=previewLongEdge(5464,8192,false,4000);
  assert.equal(preview.edge(limit,true),800);
  preview.sample(50);assert.equal(preview.edge(limit,true),800);
  preview.sample(60);assert.equal(preview.edge(limit,true),640);
  for(let n=0;n<8;n++)preview.sample(100);
  assert.equal(preview.edge(limit,true),480);
  for(let n=0;n<40;n++)preview.sample(11);
  assert.equal(preview.edge(limit,true),1280);
  assert.equal(preview.edge(limit,false),1024);
  assert.equal(preview.edge(190,true),190);
  assert.equal(limit,4000);
});
