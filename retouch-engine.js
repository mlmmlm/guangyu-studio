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
  const weighted=new Float32Array(w*h);
  for(let i=0;i<weighted.length;i++)weighted[i]=p[i]*weight[i];
  const num=proBox(weighted,w,h,r),den=proBox(weight,w,h,r);
  for(let i=0;i<num.length;i++)num[i]=den[i]>.001?num[i]/den[i]:p[i];
  return num;
}
// Exclude the entire nose base, including both nostrils and the crease under
// the tip. Use the alar landmarks when available and keep a conservative
// fallback for older projects. The falloff is feathered in face coordinates.
function proProtectNose(mask,w,h,face){
  const n=face.nose;if(!n)return;
  const [left,base,right]=face.noseBase||[];
  const rx=n.rx*w,ry=n.ry*h;
  if(rx<=0||ry<=0)return;
  const cx=n.x*w,cy=(n.y+.84*n.ry)*h;
  const slope=left&&right?proClamp((right.y-left.y)*h/Math.max(1,Math.abs(right.x-left.x)*w),-.55,.55):0;
  const chin=base?proClamp(base.y*h,cy-.17*ry,cy+.12*ry):cy;
  for(let y=Math.max(0,Math.floor(cy-1.5*ry));y<Math.min(h,cy+1.5*ry);y++){
    for(let x=Math.max(0,Math.floor(cx-1.65*rx));x<Math.min(w,cx+1.65*rx);x++){
      const dx=x+.5-cx,dy=y+.5-cy;
      const q=(dx/(1.3*rx))**2+((dy-dx*slope)/(.42*ry))**2;
      const q2=(dx/(1.25*rx))**2+((y+.5-chin)/(.38*ry))**2;
      mask[y*w+x]*=proRamp(.66,1.57,Math.min(q,q2));
    }
  }
  return mask;
}
// Build independent spot confidence maps. Classification is independent of
// slider strength so a blemish cannot abruptly change size or disappear.
function proSpotMaps(Y,R,G,skin,w,h,fw){
  const n=w*h,red=new Float32Array(n);
  for(let i=0;i<n;i++)red[i]=R[i]-G[i];
  const radius=Math.max(3,Math.round(fw*.032));
  const bg=proMasked(Y,skin,w,h,radius),bgRed=proMasked(red,skin,w,h,radius);
  const lum=proBox(Y,w,h,1),chroma=proBox(red,w,h,1);
  const classes=new Uint8Array(n),maps=Array.from({length:4},()=>new Float32Array(n));
  for(let i=0;i<n;i++)if(skin[i]>.76){
    const shade=bg[i]-lum[i],flush=chroma[i]-bgRed[i];
    if(flush>5&&flush>shade*.38)classes[i]=1;
    else if(shade>6)classes[i]=2;
    else if(shade< -12&&chroma[i]<=bgRed[i]+1)classes[i]=4;
  }
  const stack=[],part=[],maxArea=Math.max(33,(fw*.056)**2);
  for(let seed=0;seed<n;seed++){
    let type=classes[seed];if(!type)continue;
    let l=w,t=h,r=0,b=0,peak=0,edge=false;
    function visit(j){
      if(j<0||j>=n||skin[j]<.68){edge=true;return}
      if(classes[j]===type){classes[j]=0;stack.push(j)}
    }
    part.length=0;visit(seed);
    while(stack.length){
      const i=stack.pop(),x=i%w,y=i/w|0;
      part.push(i);l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
      peak=Math.max(peak,type===1?chroma[i]-bgRed[i]:Math.abs(lum[i]-bg[i]));
      if(x>0)visit(i-1);if(x<w-1)visit(i+1);visit(i+w);visit(i-w);
    }
    const a=r-l+1,d=b-t+1;
    if(edge||part.length<3||part.length>maxArea||Math.max(a,d)>2.45*Math.min(a,d)||part.length<a*d*.38)continue;
    // A mole must be compact. A long dark patch is normally a natural fold.
    if(type===2&&peak>31&&Math.max(a,d)<=Math.max(6,fw*.038))type=3;
    if(type===3&&(a>1.85*d||d>1.85*a))continue;
    // Reject a strand, a specular ridge, makeup or a shadow boundary even
    // when thresholding has broken it into a nearly round island. A spot
    // must be a local extremum on a ring of similar, unprotected skin.
    const cx=Math.round((l+r)/2),cy=Math.round((t+b)/2),mid=cy*w+cx;
    const rad=Math.max(4,Math.ceil(Math.max(a,d)*.70+fw*.004));
    const tone=type===1?chroma:lum;
    let samples=0,votes=0,lowest=255,highest=-255,redLo=255,redHi=-255;
    for(let k=0;k<16;k++){
      const angle=k*Math.PI/8,x=cx+Math.round(rad*Math.cos(angle)),y=cy+Math.round(rad*Math.sin(angle));
      if(x<1||x>=w-1||y<1||y>=h-1||skin[y*w+x]<.87)continue;
      const j=y*w+x;
      lowest=Math.min(lowest,lum[j]);highest=Math.max(highest,lum[j]);
      redLo=Math.min(redLo,chroma[j]);redHi=Math.max(redHi,chroma[j]);
      samples++;if((tone[mid]-tone[j])*(type===2||type===3?-1:1)>Math.max(3,.24*peak))votes++;
    }
    if(samples<14||votes<samples*.82||part.length<a*d*.55)continue;
    const uniform=(1-proRamp(13,34,highest-lowest))*(1-proRamp(7,18,redHi-redLo));
    const strength=uniform*(type===4?proRamp(14,34,peak):proRamp(6,16,peak));
    if(!strength)continue;
    for(const j of part)maps[type-1][j]=strength;
  }
  // Continuous feather, including the interior: never replace a detected
  // component wholesale. At small sizes keep the centre responsive.
  const grow=Math.max(1,Math.round(fw*.0037));
  for(let j=0;j<maps.length;j++){
    const data=maps[j];
    if(!data.some(Boolean))continue;
    const blurred=proBox(proBox(data,w,h,grow),w,h,Math.max(1,grow-1));
    for(let i=0;i<n;i++)data[i]=proRamp(0,.78,blurred[i])*skin[i];
  }
  return maps;
}
function proBlemishMask(R,G,B,skin,w,h,fw,strength,channel='all'){
  const y=R.map((v,i)=>.299*v+.587*G[i]+.114*B[i]);
  const [red,dark,mole,sweat]=proSpotMaps(y,R,G,skin,w,h,fw);
  return red.map((v,i)=>strength*(channel==='red'?v:channel==='dark'?dark[i]:channel==='mole'?mole[i]:channel==='sweat'?sweat[i]:Math.max(v,dark[i],mole[i]*.8)));
}
function proSkinDelta(R,G,B,skin,w,h,fw,o,cache={}){
  const n=w*h,src=[R,G,B],make=()=>new Float32Array(n);
  const delta=cache.delta??=[make(),make(),make()];
  const Y=cache.luma??=R.map((v,i)=>v*.299+G[i]*.587+B[i]*.114);
  const radius=Math.max(2,Math.round(fw*.035)),fineR=Math.max(1,Math.round(fw*.005));
  const texture=o.texture??.6;
  const doSpots=o.blemish||o.red||o.spots||o.mole||o.sweat;
  if(doSpots&&!cache.maps){
    cache.maps=proSpotMaps(Y,R,G,skin,w,h,fw);
    const clean=make(),[red,dark,mole,sweat]=cache.maps;
    for(let i=0;i<n;i++)clean[i]=Math.max(red[i],dark[i],mole[i],sweat[i])>.06?0:skin[i];
    cache.fill=src.map(p=>{
      const fill=proMasked(p,clean,w,h,Math.max(4,Math.round(fw*.031)));
      for(let i=0;i<n;i++)fill[i]-=p[i];
      return fill;
    });
    // Scale the luminance correction and chroma separately. Neighbouring
    // lipstick or hair must not tint the skin. Use a radius smaller than
    // the detected spot to put the original fine variation back.
    const grain=proBox(Y,w,h,1);
    for(let i=0;i<n;i++){
      const dr=cache.fill[0][i],dg=cache.fill[1][i],db=cache.fill[2][i];
      const dl=dr*.299+dg*.587+db*.114;
      const cap=mole[i]>.05?98:sweat[i]>.05?15+24*proRamp(33,66,-dl):42;
      // Isolated dark spots, moles and highlights primarily need luminance.
      // Continuous confidence prevents visible color rings around a threshold.
      const chromaLimit=1.2+13.8*proRamp(.02,.55,red[i]);
      const ratio=Math.min(1,chromaLimit/Math.max(.001,Math.abs(dr-dl),Math.abs(dg-dl),Math.abs(db-dl)));
      const lift=proClamp(dl,-cap,cap)*.94+proClamp(Y[i]-grain[i],-4,4)*.46;
      for(let j=0;j<3;j++)cache.fill[j][i]=lift+(cache.fill[j][i]-dl)*ratio;
    }
    cache.cover=make();
  }
  if(o.smooth&&!cache.mid){
    const fine=proMasked(Y,skin,w,h,fineR),base=proGuided(fine,w,h,radius,280);
    cache.mid=make();cache.grain=make();
    for(let i=0;i<n;i++)if(skin[i]){
      const x=i%w,grad=Math.max(Math.abs(fine[x?i-1:i]-fine[x<w-1?i+1:i]),Math.abs(fine[i>=w?i-w:i]-fine[i<n-w?i+w:i]));
      const protect=(1-proRamp(5,22,grad))*(1-proRamp(9,27,Math.abs(Y[i]-fine[i])));
      cache.mid[i]=protect*proClamp(base[i]-fine[i],-18,18);
      cache.grain[i]=protect*(fine[i]-Y[i]);
    }
  }
  if(o.even&&!cache.even)cache.even=src.map(p=>{
    const chroma=make();
    for(let i=0;i<n;i++)chroma[i]=p[i]-Y[i];
    const near=proMasked(chroma,skin,w,h,fineR*2),far=proMasked(chroma,skin,w,h,Math.max(2,Math.round(fw*.22)));
    for(let i=0;i<n;i++)near[i]=proClamp(far[i]-near[i],-12,12)*.55;
    return near;
  });
  if(o.dullness&&!cache.shadow){
    // Neutral dodge on soft local troughs only. A strong edge is usually
    // hair, a crease or the rim of the nose. Never transfer surrounding RGB.
    const soft=proMasked(Y,skin,w,h,Math.max(1,fineR*2));
    const base=proMasked(soft,skin,w,h,radius*2);
    cache.shadow=make();
    for(let i=0;i<n;i++)if(skin[i]){
      const gap=base[i]-soft[i],detail=Math.abs(Y[i]-soft[i]);
      cache.shadow[i]=proRamp(1,8,gap)*(1-proRamp(12,29,gap))*
        (1-proRamp(6,19,detail))*proRamp(40,95,soft[i])*Math.min(5.5,Math.max(0,gap)*.57);
    }
  }
  if(o.shine&&!cache.glare){
    const local=proMasked(Y,skin,w,h,radius*2),soft=proMasked(Y,skin,w,h,fineR);
    cache.glare=make();
    for(let i=0;i<n;i++){
      const peak=proRamp(2,24,soft[i]-local[i]),bright=proRamp(148,228,soft[i]);
      cache.glare[i]=bright*(4+peak*22);
    }
  }
  const mid=(o.smooth||0)*(1.32-.48*texture**3);
  const high=(o.smooth||0)*((1-texture)**1.5*.92-(o.high||0)*.65);
  const red=Math.max(o.red||0,o.blemish||0),dark=Math.max(o.spots||0,o.blemish||0);
  const mole=Math.max(o.mole||0,(o.blemish||0)*.8),sweat=o.sweat||0;
  const maps=cache.maps;
  for(let i=0;i<n;i++){
    if(!skin[i])continue;
    const cover=doSpots?Math.max(maps[0][i]*red,maps[1][i]*dark,maps[2][i]*mole,maps[3][i]*sweat):0;
    if(doSpots)cache.cover[i]=cover;
    let lift=0;
    if(o.smooth)lift=(cache.mid[i]*mid+cache.grain[i]*high)*(1-cover);
    if(o.dullness)lift+=cache.shadow[i]*o.dullness*(1-cover);
    if(o.shine)lift-=cache.glare[i]*o.shine;
    if(cover)lift+=cover*(o.retention??texture)*proClamp(Y[i]-(cache.fine??=proBox(Y,w,h,1))[i],-3,3)*.68;
    for(let j=0;j<3;j++)delta[j][i]=skin[i]*(lift+(cover?cache.fill[j][i]*cover:0)+(o.even?cache.even[j][i]*o.even:0));
  }
  delta.coverage=doSpots?cache.cover:null;
  return delta;
}
// Compare each orbital shadow with the cheek on the same side. Suppress
// low-frequency contrast only, so lashes and pores do not get painted over.
function proEyeDelta(delta,Y,skin,w,h,eyes,o,cache){
  const scale=Math.max(...eyes.map(e=>e.rx*w));
  const near=cache.eyeFine??=proMasked(Y,skin,w,h,Math.max(1,Math.round(scale*.08)));
  const far=cache.eyeBase??=proMasked(Y,skin,w,h,Math.max(2,Math.round(scale*.44)));
  eyes.forEach((e,j)=>{
    const side=j?'R':'L',dark=(o['dark'+side]??o.dark??0)/100,bag=(o['bag'+side]||0)/100;
    if(!dark&&!bag)return;
    const r=e.rx*w,cx=e.x*w,top=(e.y+e.ry)*h,cy=top+.53*r;
    let sum=0,weight=0;
    for(let y=Math.max(0,Math.floor(top+1.03*r));y<Math.min(h,top+1.6*r);y++){
      for(let x=Math.max(0,Math.floor(cx-.72*r));x<Math.min(w,cx+.72*r);x++){
        const i=y*w+x;sum+=skin[i]*near[i];weight+=skin[i];
      }
    }
    for(let y=Math.max(0,Math.floor(top));y<Math.min(h,top+1.14*r);y++){
      for(let x=Math.max(0,Math.floor(cx-1.4*r));x<Math.min(w,cx+1.4*r);x++){
        const i=y*w+x;if(!skin[i])continue;
        const q=((x-cx)/(1.36*r))**2+((y-cy)/(.53*r))**2;
        const m=skin[i]*(1-proRamp(.08,1,q))*(1-proRamp(12,30,Math.abs(near[i]-Y[i])));
        if(!m)continue;
        const shadow=weight?proClamp(sum/weight-near[i],0,35):0;
        const value=m*proClamp(dark*.68*shadow+bag*.87*proClamp(far[i]-near[i],-12,21),-12,26);
        for(const channel of delta)channel[i]+=value;
      }
    }
  });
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
  for(const [index,p] of out.entries()){
    const x=p.x*w,y=p.y*h,t=(y-eyeY)/Math.max(1,chin-eyeY);
    if(t<=0)continue;
    const side=x-cx;
    const slim=Math.sin(Math.PI*Math.min(1,t*.85+.1));
    const vee=Math.exp(-(((t-.78)/.2)**2));
    const jaw=Math.exp(-(((t-.6)/.22)**2)),cheek=Math.exp(-(((t-.22)/.2)**2));
    const before=out[(index+out.length-2)%out.length],after=out[(index+2)%out.length];
    const smooth=o.contour||0;
    const residual=proClamp((before.x+after.x)*w*.5-x,-fw*.045,fw*.045);
    const amount=name=>o[name+(side<0?'L':'R')]??o[name]??0;
    const pull=amount('slim')*.145*slim+amount('vchin')*.19*vee+amount('jaw')*.16*jaw+amount('cheek')*.115*cheek;
    controls.push({x,y,dx:-side*proClamp(pull,-.20,.24)+smooth*residual*.92,
      dy:-(chin-eyeY)*((o.short||0)*.09*proRamp(.35,1,t)+smooth*.017*jaw)});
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
function proWarp(data,w,h,face,o,fast=false){
  const field=proFaceField(face,w,h,o);if(!field)return;
  const rx=face.face.rx*w*1.6,ry=face.face.ry*h*1.5;
  const l=Math.max(0,Math.floor(face.face.x*w-rx)),r=Math.min(w,Math.ceil(face.face.x*w+rx));
  const t=Math.max(0,Math.floor(face.face.y*h-ry)),b=Math.min(h,Math.ceil(face.face.y*h+ry));
  const src=new Uint8ClampedArray(data),step=fast?Math.max(4,Math.round(face.face.rx*w/24)):Math.max(1,Math.min(8,Math.round(face.face.rx*w/40)));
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
    if(!fast&&x0>0&&y0>0&&x1<w-1&&y1<h-1){
      const row=a=>cubic(src[a-4],src[a],src[a+4],src[a+8],ax);
      for(let k=0;k<4;k++){
        const lo=Math.min(src[p+k],src[q+k],src[u+k],src[v+k]),hi=Math.max(src[p+k],src[q+k],src[u+k],src[v+k]);
        data[n+k]=proClamp(cubic(row(p+k-w*4),row(p+k),row(u+k),row(u+k+w*4),ay),lo,hi);
      }
    }else for(let k=0;k<4;k++)data[n+k]=(src[p+k]*(1-ax)+src[q+k]*ax)*(1-ay)+(src[u+k]*(1-ax)+src[v+k]*ax)*ay;
  }
}
if(typeof module!=='undefined')module.exports={proEyeDelta,proProtectNose,proBox,proGuided,proBlemishMask,proSkinDelta,proUnderEye,proFaceField,proWarp};
