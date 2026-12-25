const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(require.resolve('../skin-detail.js'),'utf8'),context);
const adjust=vm.runInContext('skinAdjustPixel',context);
function bands(fineValue,lowValue){
  const w=5,h=5,fine=new Uint8ClampedArray(w*h*4),low=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<w*h;i++)for(let k=0;k<3;k++){fine[i*4+k]=fineValue;low[i*4+k]=lowValue}
  return {w,h,fine,low};
}
test('zero adjustment leaves the pixel unchanged',()=>{
  const p=new Uint8ClampedArray([120,90,70,255]);adjust(p,0,bands(90,130),48,0,0);
  assert.deepEqual([...p],[120,90,70,255]);
});
test('smoothing retains the fine residual in a uniform neighborhood',()=>{
  const p=new Uint8ClampedArray([120,120,120,255]);adjust(p,0,bands(110,110),48,1,0);
  assert.ok(p[0]>=119&&p[0]<=120);
});
test('blemish correction ignores flat skin',()=>{
  const p=new Uint8ClampedArray([120,120,120,255]);adjust(p,0,bands(120,120),48,0,1);
  assert.equal(p[0],120);
});
test('dark spot is corrected while an edge is protected',()=>{
  const b=bands(90,120),p=new Uint8ClampedArray([90,90,90,255]);
  adjust(p,0,b,48,0,1);assert.ok(p[0]>90);
  for(let k=0;k<3;k++)b.fine[44+k]=200;
  const edge=new Uint8ClampedArray([90,90,90,255]);adjust(edge,0,b,48,0,1);
  assert.ok(edge[0]<p[0]);
});
test('software blur preserves a flat image and alpha',()=>{
  const blur=vm.runInContext('skinBoxBlur',context);
  const src=new Uint8ClampedArray(9*7*4);
  for(let i=0;i<src.length;i+=4){src[i]=80;src[i+1]=100;src[i+2]=120;src[i+3]=255}
  assert.deepEqual([...blur(src,9,7,2)],[...src]);
});
