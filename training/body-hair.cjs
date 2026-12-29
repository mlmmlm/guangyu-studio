// Deterministic logistic model for narrow dark strands vs. freckles, noise,
// broad shadows and steps. No user images or downloads are used.
const fs=require('node:fs'),path=require('node:path');
const {features}=require('../hair-candidates.js');
let seed=739029;
const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
function example(){
  const kind=Math.floor(random()*8),angle=random()*Math.PI,dx=Math.cos(angle),dy=Math.sin(angle);
  const strength=8+random()*70,light=68+random()*166,noise=1+random()*9;
  const width=kind<3?.45+random()*.67:1.6+random()*3;
  const slope=(random()-.5)*2,offset=(random()-.5)*1.2;
  const Y=new Uint8ClampedArray(169);
  for(let y=-6;y<=6;y++)for(let x=-6;x<=6;x++){
    const u=x*dx+y*dy+offset;
    let amount=Math.exp(-u*u/(2*width*width));
    if(kind===3)amount=0;
    if(kind===4)amount=+(u>0);
    if(kind===5)amount=Math.exp(-(x*x+y*y)/5);
    if(kind===6)amount=random()*.45;
    Y[(y+6)*13+x+6]=light+slope*y+(random()+random()-1)*noise-amount*strength;
  }
  return {x:features(Y,13,84),y:+(kind<3)};
}
const data=Array.from({length:18000},example).filter(e=>e.x);
const scale=[1,20,20,20,20,20,160];
const weights=scale.map(()=>0);
for(let epoch=0;epoch<24;epoch++)for(const {x,y} of data){
  const a=[1,...x].map((v,j)=>v/scale[j]);
  const z=a.reduce((s,v,j)=>s+v*weights[j],0),e=y-1/(1+Math.exp(-z));
  for(let j=0;j<a.length;j++)weights[j]+=.036*(a[j]*e-weights[j]*.0001);
}
const params=weights.map((w,i)=>+(w/scale[i]).toFixed(7));
const file=path.join(__dirname,'../hair-candidates.js');
fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(/const weights=\[.*?\];/,'const weights='+JSON.stringify(params)+';'));
console.log('Synthetic training samples:',data.length,'weights:',params);
