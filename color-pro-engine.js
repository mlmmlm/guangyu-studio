// Local colour tools. All calculations operate on pixels in the browser.
const cpClamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const cpDist=(a,b)=>Math.abs(((a-b+540)%360)-180);
function cpRgbHsl(r,g,b){
  r/=255;g/=255;b/=255;
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,l=(hi+lo)/2;
  let h=0,s=0;
  if(d){s=d/(1-Math.abs(2*l-1));h=hi===r?((g-b)/d)%6:hi===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360}
  return [h,s,l];
}
function cpHslRgb(h,s,l){
  h=((h%360)+360)%360;s=cpClamp(s,0,1);l=cpClamp(l,0,1);
  const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;
  const v=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return v.map(n=>(n+m)*255);
}
function cpSafeEditors(list){
  if(!Array.isArray(list))return [];
  return list.slice(0,12).filter(v=>v&&typeof v==='object').map(v=>({
    hue:cpClamp(Number(v.hue)||0,0,360),sat:cpClamp(Number(v.sat)||0,0,100),
    width:cpClamp(Number(v.width)||35,5,180),smooth:cpClamp(Number.isFinite(v.smooth)?v.smooth:50,0,100),
    lumSmooth:cpClamp(Number.isFinite(v.lumSmooth)?v.lumSmooth:50,0,100),
    uniformH:cpClamp(Number(v.uniformH)||0,0,100),uniformS:cpClamp(Number(v.uniformS)||0,0,100),
    uniformL:cpClamp(Number(v.uniformL)||0,0,100),invert:!!v.invert,
    lumCenter:cpClamp(Number.isFinite(v.lumCenter)?v.lumCenter:50,0,100),
    lumWidth:cpClamp(Number(v.lumWidth)||50,5,100),
    dh:cpClamp(Number(v.dh)||0,-180,180),ds:cpClamp(Number(v.ds)||0,-100,100),dl:cpClamp(Number(v.dl)||0,-100,100)
  }));
}
function cpSmooth(a,b,x){const t=cpClamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
function cpEditorWeight(h,s,l,e){
  const feather=Math.max(.01,e.width*e.smooth/100);
  const hue=1-cpSmooth(Math.max(0,e.width-feather),e.width,cpDist(h,e.hue));
  const lumFeather=Math.max(.01,e.lumWidth*e.lumSmooth/100);
  const lum=1-cpSmooth(Math.max(0,e.lumWidth-lumFeather),e.lumWidth,Math.abs(l*100-e.lumCenter));
  const sat=1-.5*cpSmooth(.15,.8,Math.abs(s*100-e.sat)/100);
  const w=hue*lum*cpSmooth(0,.12,s)*sat;
  return e.invert?1-w:w;
}
function cpApplyEditors(data,edits){
  const active=cpSafeEditors(edits).filter(e=>e.dh||e.ds||e.dl||e.uniformH||e.uniformS||e.uniformL);if(!active.length)return;
  for(let n=0;n<data.length;n+=4){
    const [h,s,l]=cpRgbHsl(data[n],data[n+1],data[n+2]);let dh=0,ds=0,dl=0;
    for(const e of active){
      const w=cpEditorWeight(h,s,l,e),diff=((e.hue-h+540)%360)-180;
      dh+=(e.dh+diff*e.uniformH/100)*w;
      ds+=(e.ds/100+(e.sat/100-s)*e.uniformS/100)*w;
      dl+=(e.dl/200+(e.lumCenter/100-l)*e.uniformL/100)*w;
    }
    const rgb=cpHslRgb(h+dh,s+ds,l+dl);data[n]=rgb[0];data[n+1]=rgb[1];data[n+2]=rgb[2];
  }
}
function cpAnalyze(data){
  const bins=new Array(256).fill(0);let r=0,g=0,b=0,count=0;
  for(let i=0;i<data.length;i+=4){
    const R=data[i],G=data[i+1],B=data[i+2],l=.2126*R+.7152*G+.0722*B;
    bins[Math.floor(l)]++;
    const spread=Math.max(R,G,B)-Math.min(R,G,B);
    const w=(l>25&&l<230)?Math.max(0,1-spread/75):0;
    r+=R*w;g+=G*w;b+=B*w;count+=w;
  }
  const total=data.length/4;
  const percentile=p=>{let sum=0;for(let i=0;i<256;i++){sum+=bins[i];if(sum>=total*p)return i}return 255};
  const R=r/Math.max(1,count),G=g/Math.max(1,count),B=b/Math.max(1,count);
  const neutral=count>total*.015;
  return {
    warmth:neutral?cpClamp((B-R)/.96,-24,24):0,
    tint:neutral?cpClamp((G-(R+B)/2)/.7,-18,18):0,
    brightness:cpClamp((118-percentile(.5))/1.5,-20,20),
    highlights:cpClamp((238-percentile(.98))/.45,-22,14),
    shadows:cpClamp((18-percentile(.02))/.45,-12,24)
  };
}
if(typeof module!=='undefined'&&module.exports)module.exports={cpClamp,cpDist,cpRgbHsl,cpHslRgb,cpSafeEditors,cpEditorWeight,cpApplyEditors,cpAnalyze};
