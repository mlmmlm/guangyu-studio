// Local edits are stored in original-image space, even on a rotated crop.
const PatchMath=(()=>{
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function faceArea(box,face,rotation){
    const {width:w,height:h,W,H}=box;
    const side=Math.round(Math.min(W,H,Math.max(face.rx*w,face.ry*h)*3.5));
    if(side<48)throw Error('人脸区域太小，请换用更清晰的照片');
    const x=clamp(Math.round(box.x+face.x*w-side/2),0,W-side);
    const y=clamp(Math.round(box.y+face.y*h-side/2),0,H-side);
    const [u,v]=[[x,y],[y,W-x-side],[W-x-side,H-y-side],[H-y-side,x]][rotation];
    const area={x:(x-box.x)/w,y:(y-box.y)/h,w:side/w,h:side/h};
    const rect={x:u/(rotation%2?H:W),y:v/(rotation%2?W:H),side:side/Math.max(W,H)};
    return {x,y,side,area,rect};
  }
  // Index of an upright sample in the unrotated storage tile.
  function originalIndex(p,r,n=512){
    const x=p%n,y=Math.floor(p/n);
    if(r===1)return (n-1-x)*n+y;
    if(r===2)return n*n-1-p;
    if(r===3)return x*n+n-1-y;
    return p;
  }
  // Use bounded luminance and chroma changes, not the generated face wholesale.
  function portrait(rgb,generated,skin,rotation){
    const pixels=new Uint8ClampedArray(3*skin.length),alpha=new Uint8ClampedArray(skin.length);
    for(let p=0;p<skin.length;p++){
      if(!skin[p])continue;
      const a=p*4,q=originalIndex(p,rotation);
      const dr=generated[a]-rgb[a],dg=generated[a+1]-rgb[a+1],db=generated[a+2]-rgb[a+2];
      const dy=.299*dr+.587*dg+.114*db;
      const reject=clamp((95-Math.abs(dy))/50,0,1);
      const light=clamp(dy,-24,32);
      alpha[q]=Math.round(210*skin[p]*reject);
      for(let k=0;k<3;k++)pixels[3*q+k]=rgb[a+k]+light+clamp(generated[a+k]-rgb[a+k]-dy,-12,12);
    }
    if(!alpha.some(Boolean))throw Error('没有可安全融合的面部皮肤，请换一张照片或重新生成');
    return {pixels,alpha};
  }
  // Extend the color difference measured just outside the edit into the
  // replacement. A coarse-to-fine harmonic field preserves generated detail.
  function matchEdges(source,result,mask,n=512,painted=true){
    const out=new Uint8ClampedArray(3*n*n);
    let count=0,pink=0;
    for(let p=0;p<mask.length;p++)if(mask[p]){
      count++;
      if(result[p*4]>200&&result[p*4+1]<70&&result[p*4+2]>155)pink++;
    }
    if(!count||painted&&pink>count*.025)throw Error('仍有残留标记，请补充背景描述后重试，或改用快速填补。');
    const levels=[];
    let size=n,fixed=new Uint8Array(n*n),field=new Float32Array(n*n*3);
    for(let p=0;p<mask.length;p++){
      if(mask[p]||!source[4*p+3])continue;
      fixed[p]=1;
      for(let k=0;k<3;k++)field[p*3+k]=clamp(source[p*4+k]-result[p*4+k],-48,48);
    }
    levels.push({size,fixed,field});
    while(size>16&&size%2===0){
      const half=size/2,locked=new Uint8Array(half*half),avg=new Float32Array(half*half*3);
      for(let p=0;p<size*size;p++)if(fixed[p]){
        const q=(p%size>>1)+Math.floor(p/(2*size))*half;
        locked[q]++;
        for(let k=0;k<3;k++)avg[q*3+k]+=field[p*3+k];
      }
      for(let p=0;p<locked.length;p++)if(locked[p])for(let k=0;k<3;k++)avg[p*3+k]/=locked[p];
      size=half;fixed=locked;field=avg;levels.push({size,fixed,field});
    }
    let previous;
    for(const {size:s,fixed,field:f} of levels.reverse()){
      if(previous)for(let p=0;p<s*s;p++)if(!fixed[p]){
        const q=(p%s>>1)+Math.floor(p/(2*s))*s/2;
        for(let k=0;k<3;k++)f[3*p+k]=previous[3*q+k];
      }
      for(let i=0;i<(s<=16?40:8);i++)for(let p=0;p<s*s;p++)if(!fixed[p]){
        const left=p%s?p-1:p,right=p%s===s-1?p:p+1,up=p<s?p:p-s,down=p>=s*s-s?p:p+s;
        for(let k=0;k<3;k++)f[3*p+k]=(f[3*left+k]+f[3*right+k]+f[3*up+k]+f[3*down+k])*.25;
      }
      previous=f;
    }
    for(let p=0;p<mask.length;p++)if(mask[p])for(let k=0;k<3;k++)out[3*p+k]=result[4*p+k]+previous[3*p+k];
    return out;
  }
  // Intersect predicted regions with the current subject in oriented crop space.
  // The mask is displayed and editable before it is ever passed to the model.
  const sceneKinds=['snow','scene','christmas','repairBG','spring','summer','autumn','grass','studio','beach','special'];
  function regionMask(kind,seg,f,body){
    const {w,h,labels}=seg,mask=new Uint8Array(w*h),face=f?.face;
    const scene=sceneKinds.includes(kind);
    const eyelids=f?.eyes||[],features=[...eyelids,...(f?.brows||[]),f?.lips].filter(Boolean);
    const zones=[];
    const visible=k=>body?.pose?.[k]?.v>.45;
    if(kind==='hand')for(const hand of body?.hands||[])if(hand.box)zones.push(hand.box);
    if(kind==='feet'||kind==='arms'||kind==='shoes'){
      const parts=kind==='arms'?[[11,13],[12,14]]:[[27,29,31],[28,30,32]];
      for(const part of parts)if(part.every(visible)){
        const pts=part.map(k=>body.pose[k]),xx=pts.map(p=>p.x),yy=pts.map(p=>p.y);
        const distance=Math.hypot((xx[0]-xx[1])*w,(yy[0]-yy[1])*h);
        const pad=Math.max(3,distance*.33);
        zones.push({x:(Math.min(...xx)+Math.max(...xx))/2,y:(Math.min(...yy)+Math.max(...yy))/2,
          rx:(Math.max(...xx)-Math.min(...xx))*.5+pad/w,ry:(Math.max(...yy)-Math.min(...yy))*.5+pad/h});
      }
    }
    const garment=['fabric','garment','moire','sweat','lint'].includes(kind);
    const skirt=kind==='skirtVolume'||kind==='hem';
    const hips=skirt&&visible(23)&&visible(24)?(body.pose[23].y+body.pose[24].y)/2:null;
    let bottom=0;
    if(hips!==null)for(let p=0;p<labels.length;p++)if(labels[p]===4)bottom=Math.max(bottom,((p/w|0)+1)/h);
    const weakEye=eyelids.slice().sort((a,b)=>a.ry/a.rx-b.ry/b.rx)[0];
    const blink=f?.blink?.length===2?eyelids.filter((e,i)=>f.blink[i]>.38):[weakEye].filter(Boolean);
    const inside=(poly,u,v)=>{
      let yes=false;
      for(let k=0,j=poly.length-1;k<poly.length;j=k++){
        const a=poly[k],b=poly[j];
        if((a.y>v)!==(b.y>v)&&u<(b.x-a.x)*(v-a.y)/(b.y-a.y)+a.x)yes=!yes;
      }
      return yes;
    };
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const p=y*w+x,label=labels[p],u=(x+.5)/w,v=(y+.5)/h;
      if(scene){
        const region=kind==='grass'||kind==='beach'?v>.55:kind==='summer'?v<.55:true;
        mask[p]=+(label===0&&region);continue
      }
      if(garment){mask[p]=+(label===4);continue}
      if(skirt){
        if(hips===null||bottom<=hips+.05||v<hips||v>bottom+.02)continue;
        if(kind==='hem'&&v<bottom-(bottom-hips)*.32)continue;
        if(label===4)mask[p]=1;
        else if(label===0){
          // Allow a narrow margin for the hem without moving exposed legs.
          const gap=Math.ceil(w*(kind==='hem'?.016:.045));
          if((x>=gap&&labels[p-gap]===4)||(x+gap<w&&labels[p+gap]===4)||(y>=gap&&labels[p-gap*w]===4))mask[p]=1;
        }
        continue;
      }
      if(zones.length){
        mask[p]=+((label===2||kind==='shoes'&&(label===4||label===5||label===0)||kind==='arms'&&(label===0||label===4))&&zones.some(r=>((u-r.x)/r.rx)**2+((v-r.y)/r.ry)**2<1.42));continue;
      }
      if(!face)continue;
      const a=(u-face.x)/face.rx,b=(v-face.y)/face.ry;
      if(Math.abs(a)>1.75||b< -2||b>1.85)continue;
      const oval=(r,sx,sy,offset=0)=>r&&((u-r.x)/(r.rx*sx))**2+((v-r.y)/r.ry-offset)**2/(sy*sy)<1;
      const skin=label===2||label===3;
      let yes=false;
      switch(kind){
        case 'smile':yes=oval(f.lips,1.38,1.75);break;
        case 'gaze':yes=eyelids.some(e=>oval(e,1.12,1.32));break;
        case 'glasses':yes=eyelids.some(e=>oval(e,1.67,2.08));break;
        case 'openEyes':yes=blink.some(e=>oval({...e,ry:Math.max(e.ry,e.rx*w/h*.52)},1.38,1.6));break;
        case 'makeup':yes=oval(f.lips,1.15,1.16)||(f.brows||[]).some(e=>oval(e,1.24,1.6));break;
        case 'bangs':yes=(label===1||label===3)&&a*a+((b+.78)*2.3)**2<.79;break;
        case 'folds':yes=skin&&((Math.abs(a)-.4)/.18)**2+((b-.41)/.29)**2<1&&!oval(f.lips,1.23,1.26)&&!oval(f.nose,1.18,1.25);break;
        case 'chin':yes=skin&&((b-.97)/.29)**2+(a/.87)**2<1;break;
        case 'neck':yes=skin&&b>1.05&&Math.abs(a)<.85;break;
        case 'eye':yes=skin&&eyelids.some(e=>v>e.y+e.ry&&oval(e,1.22,1.16,1.97));break;
        case 'teeth':yes=f.mouth?.length>2?inside(f.mouth,u,v):oval(f.lips,.9,.51);break;
        case 'light':yes=skin&&a*a+b*b<1.18;break;
        case 'oil':case 'skin':yes=label===3&&a*a+b*b<1&&!oval(f.nose,1.35,.55,.84)&&!features.some(r=>oval(r,1.27,1.52));break;
        case 'volume':yes=(label===1||label===0)&&b<-.69&&a*a+((b+1.03)*1.6)**2<1.53;break;
        case 'hair':yes=(label===1||label===3)&&b<-.49&&a*a+(b+.77)**2<1.21;break;
        case 'stray':yes=(label===1||label===0)&&a*a+(b+.34)**2>1.19&&b<.4;break;
      }
      mask[p]=+yes;
    }
    return mask;
  }
  return {faceArea,originalIndex,portrait,matchEdges,regionMask,sceneKinds};
})();
if(typeof module!=='undefined')module.exports=PatchMath;
