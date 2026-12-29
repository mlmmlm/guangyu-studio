// Signed color differences let the renderer keep the original full-resolution
// texture, even when inference uses a smaller crop.
const Redraw=(()=>{
  const titles=['祛瑕','美化','质感','重塑','重构'];
  const descriptions=['基础祛瑕，保留五官','深度祛瑕，均匀肤色','增强肤质，微调五官','优化并重塑五官','深度美化与面容重构'];
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
  const ramp=x=>{x=clamp(x);return x*x*(3-2*x)};
  function neckMask(labels,n,{face:f,eyes,lips}){
    const out=new Float32Array(n*n);
    if(!f?.rx||!f.ry||eyes?.length!==2||!lips)return out;
    const dx=lips.x-(eyes[0].x+eyes[1].x)/2,dy=lips.y-(eyes[0].y+eyes[1].y)/2;
    const length=Math.hypot(dx,dy);
    if(length<.25*f.ry)return out;
    const ax=dx/length,ay=dy/length;
    for(let p=0;p<out.length;p++){
      if(labels[p]!==2)continue;
      const x=(p%n+.5)/n-f.x,y=((p/n|0)+.5)/n-f.y;
      const u=Math.abs(ay*x-ax*y)/f.rx,v=(ax*x+ay*y)/f.ry;
      if(u>=.69||v<=.81||v>=1.59)continue;
      const edge=Math.min(p%n,n-1-p%n,p/n|0,n-1-(p/n|0));
      out[p]=ramp((.69-u)/.27)*ramp((v-.81)/.20)*ramp((1.59-v)/.31)*ramp(edge/(.05*n));
    }
    return out;
  }
  function anchors(a,b){
    const f=a?.face,g=b?.face;
    if(!g||!f||!f.rx||!f.ry||Math.abs(g.x-f.x)>f.rx*.29||Math.abs(g.y-f.y)>f.ry*.29||
        Math.abs(g.rx/f.rx-1)>.27||Math.abs(g.ry/f.ry-1)>.27)return null;
    const pairs=[];
    for(const [p,q] of [[a.eyes?.[0],b.eyes?.[0]],[a.eyes?.[1],b.eyes?.[1]],[a.nose,b.nose],[a.lips,b.lips]]){
      if(!p||!q||Math.hypot((p.x-q.x)/f.rx,(p.y-q.y)/f.ry)>.24)return null;
      pairs.push([p.x,p.y,q.x-p.x,q.y-p.y]);
    }
    return pairs;
  }
  // Smooth inverse mapping using paired eye, nose and mouth landmarks.
  function align(src,pairs,n){
    const dst=new Uint8ClampedArray(src.length);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const u=(x+.5)/n,v=(y+.5)/n;
      let sx=0,sy=0,sw=0;
      for(let k=0;k<pairs.length;k++){
        const a=pairs[k],w=1/(.0003+(u-a[0])**2+(v-a[1])**2);
        sx+=w*a[2];sy+=w*a[3];sw+=w;
      }
      const px=clamp(x+n*sx/sw,0,n-1.001),py=clamp(y+n*sy/sw,0,n-1.001);
      const i=((py|0)*n+(px|0))*4,fx=px%1,fy=py%1;
      for(let c=0;c<3;c++){
        const j=i+c,k=j+n*4;
        dst[(y*n+x)*4+c]=(src[j]*(1-fx)+src[j+4]*fx)*(1-fy)+(src[k]*(1-fx)+src[k+4]*fx)*fy;
      }
    }
    return dst;
  }
  function smooth(data,n,r){
    const temp=new Float32Array(data.length),out=new Float32Array(data.length);
    for(let j=0;j<n;j++){
      let sum=0;
      for(let i=-r;i<n;i++){
        if(i+r<n)sum+=data[j*n+i+r];
        if(i-r>0)sum-=data[j*n+i-r-1];
        if(i>=0)temp[j*n+i]=sum/(1+Math.min(i,r)+Math.min(n-1-i,r));
      }
    }
    for(let j=0;j<n;j++){
      let sum=0;
      for(let i=-r;i<n;i++){
        if(i+r<n)sum+=temp[(i+r)*n+j];
        if(i-r>0)sum-=temp[(i-r-1)*n+j];
        if(i>=0)out[i*n+j]=sum/(1+Math.min(i,r)+Math.min(n-1-i,r));
      }
    }
    return out;
  }
  function encode({rgb,skin,r,faceMask,protect},generated,level,kind,rotate){
    const n=Math.sqrt(skin.length),light=['light','deShadow','softShadow'].includes(kind);
    const expression=['grin','closedSmile','closeLips'].includes(kind);
    const luma=new Float32Array(skin.length);
    for(let p=0;p<skin.length;p++){
      const j=p*4;
      luma[p]=.299*(generated[j]-rgb[j])+.587*(generated[j+1]-rgb[j+1])+.114*(generated[j+2]-rgb[j+2]);
    }
    const base=smooth(smooth(luma,n,light?9:3),n,light?7:2);
    const pixels=new Uint8ClampedArray(3*skin.length).fill(128),alpha=new Uint8Array(skin.length).fill(255);
    const gain=[0,.29,.48,.61,.77,.92][level],change=[0,0,0,.22,.72,1][level];
    // Neutralise global white-balance and exposure changes produced by the
    // generator. Retain local shading, without a bright halo at the jaw.
    let sum=0,samples=0;
    const cast=[0,0,0];
    if(!light)for(let p=0;p<skin.length;p++){
      if(protect[p]||skin[p]<.7||Math.abs(luma[p])>100)continue;
      sum+=luma[p];samples++;
      for(let k=0;k<3;k++)cast[k]+=generated[p*4+k]-rgb[p*4+k]-luma[p];
    }
    const average=sum/Math.max(1,samples),exposure=average-clamp(average,-6,9);
    let total=0;
    for(let p=0;p<skin.length;p++){
      if(protect[p]||!faceMask[p])continue;
      const a=4*p,b=3*rotate(p,r,n);
      // Dark lashes and irises are particularly prone to doubled contrast
      // after alignment. Fade in reconstruction on true midtones.
      const featureGain=(.32+.5*ramp((rgb[a+1]-15)/80))*(1-.58*ramp((rgb[a+1]-200)/50));
      const amount=faceMask[p]*(light?1:skin[p]+(1-skin[p])*change*featureGain);
      const y=rgb[a]*.299+rgb[a+1]*.587+rgb[a+2]*.114;
      if(expression){
        for(let k=0;k<3;k++){
          const delta=generated[a+k]-rgb[a+k]-exposure-cast[k]/Math.max(1,samples);
          pixels[b+k]+=faceMask[p]*clamp(delta/2,-127,127);
        }
      }else if(light){
        const shadow=(1-ramp((y-78)/140))*ramp((y-12)/56);
        const lift=kind==='softShadow'?13:kind==='deShadow'?36:24;
        const features=.15+.85*skin[p];
        const dy=clamp(base[p]*.68+lift*.32,0,lift)*shadow*amount*features;
        for(let k=0;k<3;k++)pixels[b+k]+=dy;
      }else{
        const cap=[0,12,19,28,45,66][level];
        const detail=luma[p]-base[p];
        const dy=clamp(base[p]-exposure,-cap,cap)+clamp(detail,-cap,cap)*(level<3?.48:level===3?.73:.92);
        const chroma=level*2.6;
        for(let k=0;k<3;k++){
          const hue=clamp(generated[a+k]-rgb[a+k]-luma[p]-cast[k]*.85/Math.max(1,samples),-chroma,chroma);
          pixels[b+k]+=amount*gain*(dy+hue);
        }
      }
      total+=Math.abs(pixels[b+1]-128);
    }
    if(total<1)throw Error('没有可安全应用的改动，请重新生成');
    return {pixels,alpha};
  }
  function combine(data,delta,amount){
    for(let i=0;i<data.length;i+=4){
      if(!delta[i+3])continue;
      const k=amount*delta[i+3]/255;
      data[i]+=(delta[i]-128)*k;data[i+1]+=(delta[i+1]-128)*k;data[i+2]+=(delta[i+2]-128)*k;
    }
  }
  // Adjust low-frequency chroma, preserving luminance, pores and highlights.
  function safeTone(v){
    if(!v||!Array.isArray(v.color)||v.color.length!==3||!v.color.every(Number.isFinite))return null;
    const val=a=>Number.isFinite(a)?clamp(Math.round(a),0,100):60;
    return {color:v.color.map(c=>clamp(Math.round(c),0,255)),face:val(v.face),body:val(v.body)};
  }
  function toneMap(data,face,body,opts,n){
    const len=n*n,w=new Float32Array(len),red=w.slice(),blue=w.slice();
    const out=new Uint8ClampedArray(len*4);
    const y=(a,b,c)=>.299*a+.587*b+.114*c,target=y(...opts.color);
    for(let i=0;i<len;i++){
      const j=i*4,l=y(data[j],data[j+1],data[j+2]);
      const a=w[i]=Math.max(face[i],body[i])*ramp((l-24)/52)*ramp((254-l)/35);
      red[i]=(data[j]-l)*a;blue[i]=(data[j+2]-l)*a;
    }
    const r=smooth(red,n,5),b=smooth(blue,n,5),mass=smooth(w,n,5);
    for(let i=0;i<len;i++){
      const j=i*4,k=Math.max(face[i]*opts.face,body[i]*opts.body)*.01*w[i]*ramp((mass[i]-.16)/.62);
      const dr=clamp(opts.color[0]-target-r[i]/Math.max(.01,mass[i]),-20,20)*k;
      const db=clamp(opts.color[2]-target-b[i]/Math.max(.01,mass[i]),-20,20)*k;
      out[j]=128+dr;out[j+1]=128-(dr*.299+db*.114)/.587;out[j+2]=128+db;out[j+3]=255;
    }
    return out;
  }
  return {neckMask,safeTone,toneMap,titles,descriptions,anchors,align,encode,combine,smooth,ramp};
})();
if(typeof module!=='undefined')module.exports=Redraw;
