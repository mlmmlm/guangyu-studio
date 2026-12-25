const test=require('node:test');
const assert=require('node:assert/strict');
const {cpRgbHsl,cpHslRgb,cpDist,cpSafeEditors,cpApplyEditors,cpAnalyze}=require('../color-pro-engine.js');
test('HSL conversion round trips RGB and wraps hue',()=>{
  for(const rgb of [[0,0,0],[255,255,255],[210,70,40],[15,120,230],[100,100,100]]){
    const out=cpHslRgb(...cpRgbHsl(...rgb));
    out.forEach((v,k)=>assert.ok(Math.abs(v-rgb[k])<1e-6));
  }
  assert.equal(cpDist(355,5),10);
});
test('targeted edits affect matching colors and preserve alpha',()=>{
  const d=new Uint8ClampedArray([255,0,0,77,0,0,255,99]);
  cpApplyEditors(d,[{hue:0,sat:100,width:30,smooth:50,lumCenter:50,lumWidth:50,dh:60,ds:0,dl:0}]);
  assert.ok(d[1]>200);assert.deepEqual([...d.slice(4)],[0,0,255,99]);assert.equal(d[3],77);
});
test('editor input is bounded and neutral calibration is finite',()=>{
  const [e]=cpSafeEditors([{hue:900,width:999,dh:-900,ds:300}]);
  assert.equal(e.hue,360);assert.equal(e.width,180);assert.equal(e.dh,-180);assert.equal(e.ds,100);
  const result=cpAnalyze(new Uint8ClampedArray([120,120,120,255,120,120,120,255]));
  assert.equal(result.warmth,0);assert.equal(result.tint,0);
  assert.ok(Object.values(result).every(Number.isFinite));
});
test('range inversion complements selection and uniformity changes only selected tones',()=>{
  const {cpEditorWeight}=require('../color-pro-engine.js');
  const e=cpSafeEditors([{hue:0,sat:100,width:30,smooth:50,lumSmooth:50,lumCenter:50,lumWidth:50}])[0];
  for(const h of [0,20,90,180])assert.ok(Math.abs(cpEditorWeight(h,1,.5,e)+cpEditorWeight(h,1,.5,{...e,invert:true})-1)<1e-9);
  const d=new Uint8ClampedArray([255,0,0,50,0,0,255,80]);
  cpApplyEditors(d,[{...e,uniformL:100,lumCenter:35}]);
  assert.deepEqual([...d.slice(4)],[0,0,255,80]);assert.equal(d[3],50);
});
