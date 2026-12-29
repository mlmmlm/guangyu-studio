// Inverse displacement fields anchored to detected facial features.
function portraitWarpSpec(b,d,s,key,w,h){
  if(d.group===G3&&/^(嘴|眼睛)/.test(d.name))d={...d,group:d.name.startsWith('嘴')?G4:G6};
  const f=s.aiFaces?.[Number(key.split(':')[0])||0];
  if(!f?.face||s.aiGeometry!==aiGeometry(s)||![G3,G4,G6,G9,G10,G11].includes(d.group))return null;
  const face={x:f.face.x*w,y:f.face.y*h,rx:f.face.rx*w,ry:f.face.ry*h};
  const side=d.name.endsWith('右')?1:0,sign=side?1:-1;
  let z={...b},kind='local',axisX=face.x;
  if([G9,G10,G11].includes(d.group)){
    const pose=s.aiBody?.[Number(key.split(':')[0])||0]?.pose;
    if(!s.aiBody)return null;
    z={...b,rx:b.rx*1.3,ry:b.ry*1.3};
    axisX=b.x;
    if(/小头/.test(d.name))kind='shrink';
    else if(/增高|长腿|长度|上身/.test(d.name))kind='growY';
    else if(d.op==='lift')kind='lift';
    else if(d.op==='moveY')kind='vertical';
    else if(d.op==='shrinkX'){
      kind='width';
      if(d.group===G11&&!/肩|手臂|脖子/.test(d.name)&&pose?.[11]&&pose?.[12])
        axisX=(pose[11].x+pose[12].x)*w/2;
    }else return null;
  }else if(d.group===G3){
    if(/眉/.test(d.name)){
      z={...b,rx:b.rx*1.45,ry:b.ry*1.8};axisX=b.x;
      kind=d.op==='moveY'?'vertical':d.op==='shrinkY'?'height':'width';
    }else if(/鼻/.test(d.name)){
      const nose=f.nose;if(!nose)return null;
      z={x:nose.x*w,y:nose.y*h,rx:nose.rx*w*1.8,ry:nose.ry*h*1.5};
      if(/鼻翼/.test(d.name)){z.x+=sign*nose.rx*w*.65;z.rx*=.55;z.ry*=.65}
      kind=d.op==='shrinkY'?'height':d.op==='grow'?'grow':'width';axisX=nose.x*w;
    }else if(d.op==='shrinkX'){
      kind=/小脸/.test(d.name)?'shrink':'width';
      if(!d.side)z={...face,rx:face.rx*1.55,ry:face.ry*1.3};
      else z={...b,rx:b.rx*1.8,ry:b.ry*1.6};
    }else if(d.op==='shrinkY'){
      kind='height';z={...b,rx:b.rx*1.4,ry:b.ry*1.35};
    }else if(d.op==='lift'){
      kind='lift';z={...face,rx:face.rx*1.55,ry:face.ry*1.35};
    }else if(d.op==='moveY'||d.op==='grow'){
      kind=d.op==='grow'?'grow':'vertical';z={...b,rx:b.rx*1.5,ry:b.ry*1.5};
    }else return null;
  }else if(d.group===G4){
    const lip=f.lips;if(!lip)return null;
    z={x:lip.x*w,y:lip.y*h,rx:lip.rx*w*1.55,ry:lip.ry*h*1.8};
    axisX=z.x;
    if(/嘴角/.test(d.name)){
      z.x+=sign*lip.rx*w*.85;z.rx=lip.rx*w*.85;kind='smile';
    }else if(/厚度|厚薄/.test(d.name))kind='growY';
    else kind='width';
  }else{
    const eye=f.eyes?.[side];if(!eye)return null;
    z={x:eye.x*w,y:eye.y*h,rx:eye.rx*w*1.65,ry:eye.ry*h*2.0};
    axisX=z.x;
    kind=d.op==='grow'?'grow':d.op==='moveX'?'horizontal':'vertical';
  }
  return {...z,kind,axisX};
}
function portraitWarp(c,z,value){
  const ctx=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height;
  const l=Math.max(0,Math.floor(z.x-z.rx)),t=Math.max(0,Math.floor(z.y-z.ry));
  const r=Math.min(w,Math.ceil(z.x+z.rx)),b=Math.min(h,Math.ceil(z.y+z.ry));
  if(r<=l||b<=t)return;
  const pad=Math.ceil(Math.max(z.rx,z.ry)*.6+4),sl=Math.max(0,l-pad),st=Math.max(0,t-pad);
  const sr=Math.min(w,r+pad),sb=Math.min(h,b+pad),sw=sr-sl;
  const src=ctx.getImageData(sl,st,sw,sb-st).data,dest=ctx.createImageData(r-l,b-t);
  const strength=Math.max(-1,Math.min(1,value/100*(z.dir??1)));
  const cubic=(a,b,c,d,t)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
  for(let y=t,n=0;y<b;y++)for(let x=l;x<r;x++,n+=4){
    const ux=(x-z.x)/z.rx,uy=(y-z.y)/z.ry,rad=Math.sqrt(ux*ux+uy*uy);
    if(rad>=1){
      const i=((y-st)*sw+x-sl)*4;
      for(let k=0;k<4;k++)dest.data[n+k]=src[i+k];
      continue;
    }
    const q=Math.max(0,Math.min(1,(rad-.45)/.55));
    const f=strength*(1-q*q*(3-2*q));
    let sx=x,sy=y;
    if(z.kind==='tilt'){const angle=f*.21,cs=Math.cos(angle),sn=Math.sin(angle);sx=z.x+cs*(x-z.x)+sn*(y-z.y);sy=z.y-sn*(x-z.x)+cs*(y-z.y)}
    if(z.kind==='yaw'){sx-=z.rx*f*(.18-.24*ux*ux);sy+=(y-z.y)*ux*f*.14}
    if(z.kind==='pitch'){sy-=z.ry*f*(.15-.21*uy*uy);sx+=(x-z.x)*uy*f*.12}
    if(z.kind==='arch')sy+=z.ry*f*.45*(1-2*ux*ux);
    if(z.kind==='cupid')sy+=z.ry*f*.26*(-Math.cos(ux*9));
    if(z.kind==='width')sx+=(x-z.axisX)*f*.25;
    if(z.kind==='height')sy+=(y-z.y)*f*.25;
    if(z.kind==='grow'){sx-=(x-z.x)*f*.42;sy-=(y-z.y)*f*.42}
    if(z.kind==='growY')sy-=(y-z.y)*f*.30;
    if(z.kind==='shrink'){sx+=(x-z.x)*f*.25;sy+=(y-z.y)*f*.25}
    if(z.kind==='horizontal')sx-=z.rx*f*.35;
    if(z.kind==='vertical')sy-=z.ry*f*.35;
    if(z.kind==='lift'||z.kind==='smile')sy+=z.ry*f*.32;
    sx=Math.max(sl+1,Math.min(sr-2,sx));sy=Math.max(st+1,Math.min(sb-2,sy));
    const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
    for(let k=0;k<4;k++){
      const row=yy=>{
        const py=Math.max(st,Math.min(sb-1,iy+yy)),base=(py-st)*sw;
        const at=xx=>src[(base+Math.max(0,Math.min(sw-1,ix+xx-sl)))*4+k];
        return cubic(at(-1),at(0),at(1),at(2),fx);
      };
      dest.data[n+k]=cubic(row(-1),row(0),row(1),row(2),fy);
    }
  }
  ctx.putImageData(dest,l,t);
}
// Use visible hand and pose landmarks for body controls when available.
function portraitBodyBounds(c,s,d,key,e){
  if(Number.isFinite(e?.x)||s.aiGeometry!==aiGeometry(s)||![G9,G10,G11].includes(d.group)||!Array.isArray(s.aiBody))return undefined;
  const n=Number(key.split(':')[0])||0,body=s.aiBody[n],face=s.aiFaces?.[n]?.face,w=c.width,h=c.height;
  if(!body||!face)return [];
  if(d.group===G9)return body.hands.map(hand=>({
    x:hand.box.x*w,y:hand.box.y*h,rx:Math.max(5,hand.box.rx*w*1.45),ry:Math.max(5,hand.box.ry*h*1.4)
  }));
  const p=body.pose,visible=ids=>ids.every(id=>p[id]&&p[id].v>.45);
  const box=(ids,ex,ey)=>{
    if(!visible(ids))return [];
    const xs=ids.map(i=>p[i].x*w),ys=ids.map(i=>p[i].y*h);
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
    return [{x:(l+r)/2,y:(t+b)/2,rx:Math.max(face.rx*w*.3,(r-l)/2+ex),ry:Math.max(face.ry*h*.25,(b-t)/2+ey)}];
  };
  const fw=face.rx*w,fh=face.ry*h;
  if(d.group===G10)return [...box([27,29,31],fw*.18,fh*.12),...box([28,30,32],fw*.18,fh*.12)];
  if(/小头/.test(d.name))return [{x:face.x*w,y:face.y*h,rx:fw*1.7,ry:fh*1.5}];
  if(/脖子|天鹅颈/.test(d.name)){
    if(!visible([11,12]))return [];
    const x=(p[11].x+p[12].x)*w/2,y=(p[11].y+p[12].y)*h/2;
    return [{x,y:(y+face.y*h+fh)/2,rx:fw*.65,ry:Math.max(fh*.4,Math.abs(y-face.y*h-fh)*.75)}];
  }
  if(/肩|手臂/.test(d.name)){
    if(!visible([11,12]))return [];
    const pair=[p[11],p[12]].sort((a,b)=>a.x-b.x),side=d.side==='右'?1:0,q=pair[side];
    if(/手臂/.test(d.name)){
      const ids=side===0?(p[11].x<p[12].x?[11,13]:[12,14]):(p[11].x<p[12].x?[12,14]:[11,13]);
      return box(ids,fw*.35,fh*.25);
    }
    return [{x:q.x*w,y:q.y*h,rx:fw*.7,ry:fh*.5}];
  }
  if(/大腿|长腿/.test(d.name))return box([23,24,25,26],fw*.4,fh*.3);
  if(/胸|上身/.test(d.name))return box([11,12,23,24],fw*.3,fh*.25);
  return box([11,12,23,24],fw*.35,fh*.3);
}

// Centred on detected features. Each operation uses its own ellipse, pivot
// and direction. Face pose is a shallow perspective approximation in 2D.
function landmarkSpec(f,d,w,h){
  const side=d.side==='右'?1:0,sign=side?1:-1,name=d.name.replace(/[左右]$/,'');
  const feature=(b,kind,rx=1.65,ry=1.9,dx=0,dy=0,dir=1)=>b&&({
    x:(b.x+b.rx*dx)*w,y:(b.y+b.ry*dy)*h,rx:Math.max(2,b.rx*w*rx),ry:Math.max(2,b.ry*h*ry),axisX:b.x*w,kind,dir
  });
  if(d.name.startsWith('3D'))return feature(f.face,({'3D上下':'pitch','3D左右':'yaw','3D倾斜':'tilt'})[d.name],1.5,1.4);
  if(/眉/.test(name)){
    const b=f.brows?.[side];
    if(name==='眉头长短')return feature(b,'horizontal',.85,2,-sign*.82,0,-sign);
    if(name==='眉尾长短')return feature(b,'horizontal',.85,2,sign*.82,0,sign);
    if(name==='眉距')return feature(b,'horizontal',1.6,2,0,0,sign);
    if(name==='眉毛倾斜')return feature(b,'tilt',1.6,2.1,0,0,-sign);
    return feature(b,'arch',1.35,2.1,sign*.23);
  }
  if(/眼/.test(name)){
    const b=f.eyes?.[side];
    if(name==='眼睛对称'){
      const eyes=f.eyes;if(eyes?.length!==2)return null;
      const n=eyes[0].rx*eyes[0].ry<eyes[1].rx*eyes[1].ry?0:1;
      const z=feature(eyes[n],'grow',1.55,1.95);
      z.dir=Math.min(.42,Math.max(0,Math.sqrt(eyes[1-n].rx*eyes[1-n].ry/(eyes[n].rx*eyes[n].ry))-1)*2.2);
      return z;
    }
    if(name==='眼瞳大小')return feature(f.irises?.slice().filter(Boolean).sort((a,b)=>a.x-b.x)[side],'grow',1.55,1.55);
    if(name==='眼高')return feature(b,'growY');
    if(name==='眼宽')return feature(b,'width',1.65,1.9,0,0,-1);
    if(name==='眼距')return feature(b,'horizontal',1.55,2,0,0,sign);
    if(name==='眼睑下至')return feature(b,'vertical',1.1,1.08,0,.92);
    if(name==='眼睛倾斜')return feature(b,'tilt',1.65,2,0,0,-sign);
    const edge=name==='内眼角'?-sign:sign;
    return feature(b,'horizontal',.7,1.2,.91*edge,0,edge);
  }
  if(name.startsWith('鼻')){
    if(d.name==='鼻梁宽度')return feature(f.nose,'width',1.23,.98,0,-.35,-1);
    return feature(f.nose,d.name==='鼻子左右'?'horizontal':'grow',1.65,1.42,0,.1,.75);
  }
  const lip=f.lips;
  if(name==='嘴部露龈调整')return feature(lip,'vertical',.68,.96,sign*.44,-.35);
  if(name==='丰上唇'||name==='丰下唇')return feature(lip,'vertical',1.2,1.06,0,name==='丰上唇'?-.68:.68,name==='丰上唇'?-1:1);
  if(name==='M唇')return feature(lip,'cupid',1.18,1.24,0,-.49);
  const op=({'嘴巴大小':'grow','嘴巴倾斜':'tilt','嘴巴左右':'horizontal','嘴巴上下':'vertical'})[d.name];
  return op?feature(lip,op,1.6,2):null;
}
