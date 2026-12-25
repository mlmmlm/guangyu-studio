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
