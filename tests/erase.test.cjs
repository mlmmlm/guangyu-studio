const test=require('node:test');
const assert=require('node:assert/strict');
const {eraseFill}=require('../erase-engine.js');
test('removes an object and leaves other pixels unchanged',()=>{
  const w=60,h=60,d=new Uint8ClampedArray(w*h*4).fill(100),hole=new Uint8Array(w*h);
  for(let y=25;y<35;y++)for(let x=25;x<35;x++){d[(y*w+x)*4]=250;hole[y*w+x]=1}
  eraseFill(d,w,h,hole);
  assert.equal(d[(30*w+30)*4],100);assert.equal(d[0],100);
});
const {quickRepair}=require('../erase-engine.js');
test('quick repair reconstructs a gradient on odd sizes without borrowing masked colors',()=>{
  const w=37,h=29,pixels=new Uint8ClampedArray(w*h*4),mask=new Uint8Array(w*h);
  for(let i=0;i<w*h;i++){
    const x=i%w,y=Math.floor(i/w);
    mask[i]=Math.abs(x-15)<4&&Math.abs(y-12)<4;
    pixels.set(mask[i]?[0,255,255,255]:[40+x*3,50+2*y,90,255],4*i);
  }
  const out=quickRepair(pixels,mask,w,h);
  for(let i=0;i<w*h;i++){
    const tolerance=mask[i]?1:0;
    assert.ok(Math.abs(out[3*i]-40-3*(i%w))<=tolerance);
    assert.ok(Math.abs(out[3*i+1]-50-2*Math.floor(i/w))<=tolerance);
    assert.equal(out[3*i+2],90);
  }
});
test('quick repair refuses masks without reference pixels',()=>{
  assert.throws(()=>quickRepair(new Uint8ClampedArray(16),new Uint8Array(4).fill(1),2,2),/参考像素/);
});
