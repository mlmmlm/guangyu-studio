// Pure portrait retouching maths (no DOM), shared by the app and Node tests.
// Faces use coordinates normalised to the image; see aiFaceRegions().
const proClamp=(v,a=0,b=1)=>v<a?a:v>b?b:v;
function proRamp(a,b,x){const t=proClamp((x-a)/(b-a));return t*t*(3-2*t)}
// Running-sum box mean, O(1) per pixel for any radius.
function proBox(src,w,h,r){
  if(r<1)return Float32Array.from(src);
  const tmp=new Float32Array(w*h),out=new Float32Array(w*h),d=2*r+1;
  for(let y=0;y<h;y++){
    const o=y*w;let s=0;for(let j=-r;j<=r;j++)s+=src[o+proClamp(j,0,w-1)];
    for(let x=0;x<w;x++){tmp[o+x]=s/d;s+=src[o+Math.min(w-1,x+r+1)]-src[o+Math.max(0,x-r)]}
  }
  for(let x=0;x<w;x++){
    let s=0;for(let j=-r;j<=r;j++)s+=tmp[proClamp(j,0,h-1)*w+x];
    for(let y=0;y<h;y++){out[y*w+x]=s/d;s+=tmp[Math.min(h-1,y+r+1)*w+x]-tmp[Math.max(0,y-r)*w+x]}
  }
  return out;
}
// Self-guided filter: flattens blotches but keeps real edges.
function proGuided(p,w,h,r,eps){
  const mean=proBox(p,w,h,r),sq=proBox(p.map(v=>v*v),w,h,r),a=new Float32Array(w*h),b=new Float32Array(w*h);
  for(let i=0;i<w*h;i++){const v=Math.max(0,sq[i]-mean[i]*mean[i]);a[i]=v/(v+eps);b[i]=mean[i]*(1-a[i])}
  const ma=proBox(a,w,h,r),mb=proBox(b,w,h,r);
  return p.map((v,i)=>ma[i]*v+mb[i]);
}
// Mean that ignores pixels outside the weight mask (hair, background, spots).
function proMasked(p,weight,w,h,r){
  const num=proBox(p.map((v,i)=>v*weight[i]),w,h,r),den=proBox(weight,w,h,r);
  return num.map((v,i)=>den[i]>.001?v/den[i]:p[i]);
}
// Small dark or red spots. Large components (brows, shadows) are rejected.
function proBlemishMask(R,G,B,skin,w,h,faceWidth,strength){
  const Y=R.map((v,i)=>.299*v+.587*G[i]+.114*B[i]),red=R.map((v,i)=>v-G[i]);
  const r=Math.max(3,Math.round(faceWidth*.035));
  const bgY=proMasked(Y,skin,w,h,r),bgR=proMasked(red,skin,w,h,r);
  const fineY=proBox(Y,w,h,1),fineR=proBox(red,w,h,1);
  const gain=1.7-strength,hit=new Uint8Array(w*h);
  for(let i=0;i<w*h;i++)if(skin[i]>.6)
    hit[i]=(bgY[i]-fineY[i])>7*gain||(fineR[i]-bgR[i])>7*gain?1:0;
  const out=new Float32Array(w*h),seen=new Uint8Array(w*h),maxArea=Math.max(12,(faceWidth*.065)**2),stack=[];
  for(let s=0;s<w*h;s++){
    if(!hit[s]||seen[s])continue;
    const part=[];stack.push(s);seen[s]=1;
    while(stack.length){
      const i=stack.pop();part.push(i);const x=i%w;
      for(const n of [x?i-1:-1,x<w-1?i+1:-1,i-w,i+w])if(n>=0&&n<w*h&&hit[n]&&!seen[n]){seen[n]=1;stack.push(n)}
    }
    if(part.length<3||part.length>maxArea)continue;
    let l=w,t=h,r=0,b=0;
    for(const i of part){const x=i%w,y=i/w|0;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
    const dx=r-l+1,dy=b-t+1;
    if(Math.max(dx,dy)>3*Math.min(dx,dy)||part.length<dx*dy*.29)continue;
    for(const i of part)out[i]=1;
  }
  const grow=Math.max(1,Math.round(faceWidth*.006));
  return proBox(out,w,h,grow).map((v,i)=>proClamp(v*2.5)*skin[i]);
}
// Per-channel low-resolution correction. Adding it to the full-size photo keeps
// detail finer than the working scale (pores, lashes).
function proSkinDelta(R,G,B,skin,w,h,faceWidth,o){
  const n=w*h,src=[R,G,B],delta=[new Float32Array(n),new Float32Array(n),new Float32Array(n)];
  const spots=o.blemish>0?proBlemishMask(R,G,B,skin,w,h,faceWidth,o.blemish):null;
  const healed=src.map(p=>{
    if(!spots)return p;
    const clean=skin.map((v,i)=>v*(spots[i]>.05?0:1));
    const fill=proMasked(p,clean,w,h,Math.max(3,Math.round(faceWidth*.03)));
    const local=proBox(p,w,h,1);
    return p.map((v,i)=>v+(fill[i]-v+.65*proClamp(v-local[i],-5,5))*spots[i]*proClamp(o.blemish*1.3));
  });
  const radius=Math.max(2,Math.round(faceWidth*.035)),fineR=Math.max(1,Math.round(faceWidth*.005));
  // Dodge and burn on the mid-frequency luminance band. Strong edges,
  // fine grain, and the hue of each pixel are independent of this adjustment.
  const Y=healed[0].map((v,i)=>v*.299+healed[1][i]*.587+healed[2][i]*.114);
  const fine=o.smooth?proMasked(Y,skin,w,h,fineR):null;
  const base=o.smooth?proGuided(fine,w,h,radius,105):null;
  for(let i=0;i<n;i++){
    if(!skin[i])continue;
    let lift=0;
    if(base){
      const x=i%w;
      const grad=Math.max(Math.abs(fine[x?i-1:i]-fine[x<w-1?i+1:i]),
        Math.abs(fine[i>=w?i-w:i]-fine[i<n-w?i+w:i]));
      const protect=(1-proRamp(5,22,grad))*(1-proRamp(9,27,Math.abs(Y[i]-fine[i])));
      const mid=proClamp(base[i]-fine[i],-10,10);
      lift=protect*o.smooth*(mid*(.78-.3*o.texture)+(fine[i]-Y[i])*(1-o.texture)*.18);
    }
    for(let k=0;k<3;k++)delta[k][i]=healed[k][i]-src[k][i]+lift;
  }
  if(o.even>0){
    const Y=R.map((v,i)=>.299*v+.587*G[i]+.114*B[i]);
    src.forEach((p,k)=>{
      const chroma=p.map((v,i)=>v-Y[i]);
      const near=proMasked(chroma,skin,w,h,fineR*2),far=proMasked(chroma,skin,w,h,Math.round(faceWidth*.22));
      for(let i=0;i<n;i++)delta[k][i]+=proClamp(far[i]-near[i],-12,12)*o.even*.55;
    });
  }
  for(const d of delta)for(let i=0;i<n;i++)d[i]*=skin[i];
  return delta;
}
// Under-eye brightening weight for one face, evaluated in pixel coordinates.
function proUnderEye(face,x,y,w,h){
  let best=0;
  for(const e of face.eyes||[]){
    const rx=e.rx*w*1.25,ry=e.rx*w*.48,cy=e.y*h+ry*1.45;
    const q=((x-e.x*w)/rx)**2+((y-cy)/ry)**2;
    best=Math.max(best,1-proRamp(.25,1.2,q));
  }
  return best;
}
// Displacement field driven by the face outline, eyes and nose.
function proFaceField(face,w,h,o){
  const out=face.outline,eyes=face.eyes||[];
  if(!out||out.length<10||eyes.length<2)return null;
  const fw=face.face.rx*w*2,cx=face.face.x*w,eyeY=(eyes[0].y+eyes[1].y)*h/2;
  const chin=Math.max(...out.map(p=>p.y*h)),controls=[];
  for(const p of out){
    const x=p.x*w,y=p.y*h,t=(y-eyeY)/Math.max(1,chin-eyeY);
    if(t<=0)continue;
    const side=x-cx;
    const slim=Math.sin(Math.PI*Math.min(1,t*.85+.1));
    const vee=Math.exp(-(((t-.78)/.2)**2));
    const jaw=Math.exp(-(((t-.6)/.22)**2)),cheek=Math.exp(-(((t-.22)/.2)**2));
    controls.push({x,y,dx:-side*((o.slim||0)*.11*slim+(o.vchin||0)*.15*vee+(o.jaw||0)*.13*jaw+(o.cheek||0)*.1*cheek),
      dy:-(chin-eyeY)*(o.short||0)*.09*proRamp(.35,1,t)});
  }
  const sigma=fw*.14;
  return (x,y)=>{
    let sx=x,sy=y,sum=0,dx=0,dy=0,peak=0;
    for(const c of controls){
      const d2=(x-c.x)**2+(y-c.y)**2;if(d2>sigma*sigma*9)continue;
      const k=Math.exp(-d2/(2*sigma*sigma));sum+=k;dx+=k*c.dx;dy+=k*c.dy;if(k>peak)peak=k;
    }
    // Inverse mapping: sample from the side opposite to the movement.
    if(sum){sx-=dx/sum*peak;sy-=dy/sum*peak}
    if(o.eyes)for(const e of eyes){
      const ex=e.x*w,ey=e.y*h,R=e.rx*w*2.3,q=((x-ex)**2+(y-ey)**2)/(R*R);
      if(q<1){const k=o.eyes*.2*(1-q)**2;sx-=(x-ex)*k;sy-=(y-ey)*k}
    }
    const nose=face.nose;
    if(o.nose&&nose){
      const nx=nose.x*w,ny=nose.y*h+nose.ry*h*.35,rx=nose.rx*w*2.1,ry=nose.ry*h*1.1;
      const q=((x-nx)/rx)**2+((y-ny)/ry)**2;
      if(q<1)sx+=(x-nx)*o.nose*.3*(1-q)**2;
    }
    return [sx,sy];
  };
}
// Warp one face inside its bounding box; fades to identity at the box border.
function proWarp(data,w,h,face,o){
  const field=proFaceField(face,w,h,o);if(!field)return;
  const rx=face.face.rx*w*1.6,ry=face.face.ry*h*1.5;
  const l=Math.max(0,Math.floor(face.face.x*w-rx)),r=Math.min(w,Math.ceil(face.face.x*w+rx));
  const t=Math.max(0,Math.floor(face.face.y*h-ry)),b=Math.min(h,Math.ceil(face.face.y*h+ry));
  const src=new Uint8ClampedArray(data),step=Math.max(1,Math.min(8,Math.round(face.face.rx*w/40)));
  const gw=Math.ceil((r-l)/step)+1,gh=Math.ceil((b-t)/step)+1,grid=new Float32Array(gw*gh*2);
  const border=Math.max(4,face.face.rx*w*.3);
  for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){
    const x=l+i*step,y=t+j*step,[sx,sy]=field(x,y);
    const fade=proRamp(0,border,Math.min(x-l,r-1-x,y-t,b-1-y));
    grid[(j*gw+i)*2]=(sx-x)*fade;grid[(j*gw+i)*2+1]=(sy-y)*fade;
  }
  // Cubic interpolation avoids the softness of bilinear warps on lashes.
  function cubic(a,b,c,d,t){return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))}
  for(let y=t;y<b;y++)for(let x=l;x<r;x++){
    const gx=(x-l)/step,gy=(y-t)/step,i=Math.floor(gx),j=Math.floor(gy),fx=gx-i,fy=gy-j;
    const a=(j*gw+i)*2,c=a+2,d=a+gw*2,e=d+2;
    const mix=k=>(grid[a+k]*(1-fx)+grid[c+k]*fx)*(1-fy)+(grid[d+k]*(1-fx)+grid[e+k]*fx)*fy;
    const dx=mix(0),dy=mix(1);if(Math.abs(dx)<.01&&Math.abs(dy)<.01)continue;
    const sx=proClamp(x+dx,0,w-1),sy=proClamp(y+dy,0,h-1);
    const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),ax=sx-x0,ay=sy-y0;
    const n=(y*w+x)*4,p=(y0*w+x0)*4,q=(y0*w+x1)*4,u=(y1*w+x0)*4,v=(y1*w+x1)*4;
    if(x0>0&&y0>0&&x1<w-1&&y1<h-1){
      const row=a=>cubic(src[a-4],src[a],src[a+4],src[a+8],ax);
      for(let k=0;k<4;k++){
        const lo=Math.min(src[p+k],src[q+k],src[u+k],src[v+k]),hi=Math.max(src[p+k],src[q+k],src[u+k],src[v+k]);
        data[n+k]=proClamp(cubic(row(p+k-w*4),row(p+k),row(u+k),row(u+k+w*4),ay),lo,hi);
      }
    }else for(let k=0;k<4;k++)data[n+k]=(src[p+k]*(1-ax)+src[q+k]*ax)*(1-ay)+(src[u+k]*(1-ax)+src[v+k]*ax)*ay;
  }
}
if(typeof module!=='undefined')module.exports={proBox,proGuided,proBlemishMask,proSkinDelta,proUnderEye,proFaceField,proWarp};
