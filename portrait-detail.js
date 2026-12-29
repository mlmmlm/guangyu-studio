// Independent, manually positioned portrait adjustments.
const fineGroups={};
const fineById={};
function D(group,name,op,x,y,rx,ry,min=0,max=100,pair='',side=''){
  if(op==='smooth'&&/纹|眼袋/.test(name))op='wrinkle';
  if(!fineGroups[group])fineGroups[group]=[];
  const id='f'+Object.keys(fineById).length;
  const d={id,group,name,op,x,y,rx,ry,min,max,pair,side};
  fineGroups[group].push(d);fineById[id]=d;return d;
}
function P(g,name,op,x,y,rx,ry,min=0,max=100){
  const pair=g+'/'+name;
  D(g,name+'左',op,-x,y,rx,ry,min,max,pair,'左');
  D(g,name+'右',op,x,y,rx,ry,min,max,pair,'右');
}
const G1='祛除瑕疵';
D(G1,'祛斑祛痘','blemish',0,0,1,1.2);
D(G1,'祛痘','redness',0,0,1,1.2);
D(G1,'祛斑','spots',0,0,1,1.2);
D(G1,'质感保留','texture',0,0,1,1.2);
D(G1,'祛痣','blemish',0,0,1,1.2);
D(G1,'祛油光（脸部）','shine',0,0,1,1.2);
D(G1,'祛汗珠（脸部）','blemish',0,0,1,1.2);
P(G1,'祛黑眼圈','bright',.42,-.08,.3,.16);
P(G1,'祛眼袋','smooth',.42,-.06,.3,.18);
D(G1,'祛鼻孔瑕疵','blemish',0,.22,.25,.16);
D(G1,'唇纹修整','smooth',0,.55,.4,.16);
D(G1,'祛双下巴','shrinkY',0,.92,.65,.3);
D(G1,'下颌线增强','sharp',0,.73,.8,.25);
D(G1,'祛胡须','smooth',0,.58,.75,.43);
D(G1,'祛颈纹','smooth',0,1.28,.55,.35);
D(G1,'祛抬头纹','smooth',0,-.72,.7,.25);
D(G1,'祛川字纹','smooth',0,-.38,.22,.25);
P(G1,'祛眼周纹','smooth',.65,-.2,.26,.23);
D(G1,'祛鼻背纹','smooth',0,.02,.23,.45);
P(G1,'祛法令纹','smooth',.36,.39,.2,.36);
P(G1,'祛脸颊纹','smooth',.67,.32,.28,.32);
P(G1,'祛木偶纹','smooth',.37,.69,.18,.27);
D(G1,'祛嘴周纹','smooth',0,.55,.52,.27);
D(G1,'身体祛瑕疵','blemish',0,2,1.4,1.4);
P(G1,'身体局部柔化','smooth',.9,1.5,.4,.6);
D(G1,'祛妊娠纹','smooth',0,2.3,1,.8);
D(G1,'祛生长纹','smooth',0,2.4,1,.8);
D(G1,'纹身区域淡化','desaturate',0,1.8,.5,.5);
D(G1,'体毛区域柔化','smooth',0,1.8,.7,.7);
const G2='皮肤调整';
D(G2,'中性灰平整','smooth',0,0,1,1.2);
D(G2,'中性灰立体','contrast',0,0,1,1.2);
D(G2,'质感磨皮','textureSmooth',0,0,1,1.2);
D(G2,'高低频磨皮（脸部）','frequencySmooth',0,0,1,1.2);
D(G2,'高低频磨皮（身体）','frequencySmooth',0,2,1.4,1.4);
D(G2,'水润磨皮（脸部）','moisture',0,0,1,1.2);
D(G2,'水润磨皮（身体）','moisture',0,2,1.4,1.4);
D(G2,'锁骨增强','sharp',0,1.5,1,.4);
D(G2,'全脸丰盈','expand',0,0,1,1.2);
P(G2,'面部局部丰盈','expand',.55,.18,.4,.4);
D(G2,'光泽度','moisture',0,0,1,1.2,-50,50);
D(G2,'纹理度','sharp',0,0,1,1.2,-50,50);
D(G2,'清晰度','sharp',0,0,1,1.2,-50,50);
D(G2,'肤色透亮','bright',0,0,1,1.2);
D(G2,'肤色美白','whiten',0,0,1,1.2);
D(G2,'皮肤红润','warm',0,0,1,1.2);
D(G2,'脸部肤色统一','desaturate',0,0,1,1.2);
D(G2,'身体肤色统一','desaturate',0,2,1.4,1.4);
D(G2,'多人肤色统一','match',0,0,.85,1);
D(G2,'肤色色温','warm',0,0,1,1.2,-50,50);
D(G2,'肤色色调','tint',0,0,1,1.2,-50,50);
const G3='面部重塑';
P(G3,'瘦脸','shrinkX',.72,.25,.4,.7);
P(G3,'太阳穴','shrinkX',.8,-.5,.32,.38,-50,50);
P(G3,'颧骨','shrinkX',.72,.02,.36,.35,-50,50);
P(G3,'下颌','shrinkX',.62,.58,.4,.43,-50,50);
D(G3,'面部轮廓平滑','shrinkX',0,0,1,1.2);
D(G3,'颌面调整','shrinkX',0,.5,.85,.65,-50,50);
D(G3,'小脸','shrinkX',0,0,1,1.2);
P(G3,'V脸','shrinkX',.5,.7,.45,.4);
D(G3,'短脸','shrinkY',0,0,1,1.2,-50,50);
P(G3,'脸宽','shrinkX',.7,.2,.45,.8,-50,50);
D(G3,'发际线','moveY',0,-1,.9,.3,-50,50);
P(G3,'额头宽度','shrinkX',.55,-.75,.48,.4,-50,50);
P(G3,'额头高度','moveY',.45,-.8,.45,.4,-50,50);
D(G3,'人中','shrinkY',0,.43,.3,.22,-50,50);
D(G3,'中庭','shrinkY',0,.05,.8,.65,-50,50);
D(G3,'下庭','shrinkY',0,.72,.75,.5,-50,50);
D(G3,'下巴长短','shrinkY',0,.9,.4,.28,-50,50);
P(G3,'尖下巴','shrinkX',.22,.85,.28,.3);
D(G3,'收下巴','moveY',0,.9,.45,.3,-50,50);
D(G3,'全脸提拉','lift',0,0,1,1.2);
D(G3,'鼻宽','shrinkX',0,.15,.32,.5,-50,50);
D(G3,'鼻长','shrinkY',0,.12,.3,.5,-50,50);
D(G3,'鼻尖','grow',0,.32,.23,.23,-50,50);
P(G3,'鼻翼','shrinkX',.24,.31,.18,.22,-50,50);
const G4='表情管理';
P(G4,'微笑嘴角','lift',.37,.55,.24,.2,-50,50);
D(G4,'嘴部宽度','shrinkX',0,.55,.5,.23,-50,50);
D(G4,'嘴唇厚度','shrinkY',0,.55,.44,.19,-50,50);
const G5='牙齿美化';
D(G5,'牙齿祛瑕疵','blemish',0,.55,.35,.15);
D(G5,'牙齿美白','whiten',0,.55,.35,.15);
P(G5,'露龈调整','smooth',.22,.49,.22,.13);
const G6='眼睛增强';
P(G6,'大小','grow',.42,-.22,.34,.23,-50,50);
P(G6,'水平','moveX',.42,-.22,.34,.23,-50,50);
P(G6,'垂直','moveY',.42,-.22,.34,.23,-50,50);
P(G6,'亮眼','bright',.42,-.22,.3,.19);
D(G6,'祛红血丝','redness',0,-.22,.9,.23);
D(G6,'眼白净化','whiten',0,-.22,.9,.2);
P(G6,'祛双眼皮贴','smooth',.42,-.39,.3,.15);
D(G6,'眼镜祛反光','shine',0,-.25,1,.3);
const G7='妆容调整';
D(G7,'高光立体','highlight',0,0,.7,1);
D(G7,'阴影立体','contour',0,.2,.8,.8);
P(G7,'眉毛增强','dark',.42,-.43,.36,.13);
P(G7,'眼妆增强','sharp',.42,-.25,.34,.19);
D(G7,'唇妆增强','lipColor',0,.55,.45,.19);
D(G7,'饱和度','sat',0,0,1,1.2,-50,50);
D(G7,'明度','bright',0,0,1,1.2,-50,50);
D(G7,'立体度','contrast',0,0,1,1.2,-50,50);
const G8='头发调整';
D(G8,'发缝填充','partFill',0,-1.15,.32,.45);
D(G8,'颅顶调整','moveY',0,-1.12,1,.55,-50,50);
D(G8,'颅顶调整（头顶）','shrinkY',0,-1.2,.8,.4,-50,50);
P(G8,'发量调整','shrinkX',1,-.2,.5,1,-50,50);
D(G8,'发际线','moveY',0,-.85,.9,.3,-50,50);
D(G8,'祛碎发','flyaway',0,-.8,1.3,.7);
D(G8,'头发柔顺','hairSmooth',0,-.65,1.3,1);
D(G8,'头发光泽','shineAdd',0,-.65,1.3,1);
D(G8,'祛白发','grayHair',0,-.65,1.3,1);
D(G8,'发色统一','hairColor',0,-.65,1.3,1,-100,100);
const G9='手部美化';
D(G9,'手部中性灰','textureSmooth',-1,1.4,.5,.7);
D(G9,'祛青筋','redness',-1,1.4,.5,.7);
D(G9,'手部美型','shrinkX',-1,1.4,.5,.7,-50,50);
const G10='脚部美化';
D(G10,'脚部中性灰','textureSmooth',-.5,2.8,.6,.7);
D(G10,'祛青筋','redness',-.5,2.8,.6,.7);
D(G10,'脚部美型','shrinkX',-.5,2.8,.6,.7,-50,50);
const G11='全身美型';
D(G11,'整体塑形','shrinkX',0,2,1.4,2,-50,50);
D(G11,'瘦身','shrinkX',0,1.9,1.3,1.5,-50,50);
D(G11,'增高','shrinkY',0,2.2,1.4,2,-50,50);
D(G11,'小头','shrinkX',0,-.2,1,1.3,-50,50);
D(G11,'脖子长度','shrinkY',0,1.1,.55,.5,-50,50);
P(G11,'瘦脖子','shrinkX',.27,1.1,.3,.5,-50,50);
P(G11,'天鹅颈','lift',.3,1.25,.35,.45);
P(G11,'直角肩','moveY',.95,1.45,.6,.5,-50,50);
P(G11,'瘦肩','shrinkX',1,1.5,.6,.5,-50,50);
P(G11,'瘦手臂','shrinkX',1.4,2,.5,1,-50,50);
D(G11,'胸位提升','lift',0,1.85,1,.55);
D(G11,'瘦腰','shrinkX',0,2.4,1,.7,-50,50);
D(G11,'腰部长度','shrinkY',0,2.4,1,.65,-50,50);
D(G11,'上身长度','shrinkY',0,1.9,1.3,1,-50,50);
D(G11,'美臀','expand',0,2.9,1,.6,-50,50);
P(G11,'瘦大腿','shrinkX',.53,3.6,.48,.9,-50,50);
P(G11,'瘦小腿','shrinkX',.5,4.9,.37,.8,-50,50);
D(G11,'长腿','shrinkY',0,4,1.1,1.8,-50,50);
// Append new controls to keep saved f-number keys compatible.
P(G3,'眉毛高度','moveY',.42,-.43,.36,.13,-50,50);
P(G3,'眉毛粗细','shrinkY',.42,-.43,.36,.13,-50,50);
P(G3,'眉毛长度','shrinkX',.42,-.43,.36,.13,-50,50);
D(G3,'鼻梁立体','highlight',0,.08,.22,.34,-50,50);
D(G3,'苹果肌丰盈','expand',0,.14,.8,.4,-50,50);
P(G3,'脸颊提拉','moveY',.55,.28,.47,.5,-50,50);
D(G3,'下巴立体','highlight',0,.78,.4,.25,-50,50);
P(G3,'眼睛大小','grow',.42,-.22,.34,.23,-50,50);
P(G3,'眼睛水平','moveX',.42,-.22,.34,.23,-50,50);
P(G3,'眼睛垂直','moveY',.42,-.22,.34,.23,-50,50);
D(G3,'嘴宽','shrinkX',0,.55,.5,.23,-50,50);
D(G3,'嘴唇厚薄','shrinkY',0,.55,.44,.19,-50,50);
P(G3,'嘴角上扬','lift',.37,.55,.24,.2,-50,50);
const frequencyHigh=D(G2,'高频增强（脸部）','sharp',0,0,1,1.2,-100,100);
const frequencyLow=D(G2,'低频平整（脸部）','smooth',0,0,1,1.2);
// Keep all prior numeric preset IDs while grouping the controls on screen.
fineGroups[G2].splice(4,0,...fineGroups[G2].splice(-2));
// New landmark controls are appended so older project and preset keys remain valid.
for(const name of ['眉头长短','眉尾长短','眉距','眉毛倾斜','眉毛形状','眼瞳大小','眼高','眼宽','眼距','内眼角','外眼角','眼睑下至','眼睛倾斜','嘴部露龈调整'])
  P(G3,name,'mesh',.42,-.22,.36,.24,-50,50);
for(const name of ['3D上下','3D左右','3D倾斜','鼻子大小','鼻子左右','鼻梁宽度','嘴巴大小','嘴巴上下','嘴巴左右','M唇','嘴巴倾斜','丰上唇','丰下唇'])
  D(G3,name,'mesh',0,0,.35,.25,-50,50);
D(G6,'祛红眼','redEye',0,-.22,.9,.23);
D(G6,'眼睛对称','mesh',0,-.22,.9,.23);
D(G7,'全脸减淡','desaturate',0,0,1,1.2);
const fineOpsWarp=new Set(['shrinkX','shrinkY','expand','grow','moveX','moveY','lift']);
function finePosition(s,d,entry={}){
  const parts=String(entry.key||'0:').split(':'),person=Number(parts[0])||0;
  const anchor=s.people?.[person]||{x:.5,y:.43},scale=(s.fineScales?.[person]||20)/100;
  return {x:entry.x??null,y:entry.y??null,dx:d.x,dy:d.y,rx:entry.rx??d.rx,ry:entry.ry??d.ry,scale,anchor};
}
function fineBounds(c,s,d,key,e){
  const p=finePosition(s,d,{...e,key}),w=c.width,h=c.height,u=Math.min(w,h)*p.scale;
  return {x:p.x==null?p.anchor.x*w+p.dx*u:p.x*w,y:p.y==null?p.anchor.y*h+p.dy*u:p.y*h,rx:Math.max(3,p.rx*u),ry:Math.max(3,p.ry*u)};
}
function fineWarp(c,b,op,value){
  const ctx=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height;
  const l=Math.max(0,Math.floor(b.x-b.rx)),t=Math.max(0,Math.floor(b.y-b.ry));
  const r=Math.min(w,Math.ceil(b.x+b.rx)),bt=Math.min(h,Math.ceil(b.y+b.ry));
  if(r<=l||bt<=t)return;
  const pad=Math.ceil(Math.max(b.rx,b.ry)*.65);
  const sl=Math.max(0,l-pad),st=Math.max(0,t-pad),sr=Math.min(w,r+pad),sb=Math.min(h,bt+pad);
  const src=ctx.getImageData(sl,st,sr-sl,sb-st),dest=ctx.createImageData(r-l,bt-t),sw=sr-sl;
  const amount=Math.max(-1,Math.min(1,value/100));
  for(let y=t,n=0;y<bt;y++)for(let x=l;x<r;x++,n+=4){
    const nx=(x-b.x)/b.rx,ny=(y-b.y)/b.ry,q=Math.max(0,1-nx*nx-ny*ny),f=q*q*amount;
    let sx=x,sy=y;
    if(op==='shrinkX'||op==='expand'||op==='grow')sx+=(x-b.x)*f*(op==='shrinkX'?1:-1)*.7;
    if(op==='shrinkY'||op==='expand'||op==='grow')sy+=(y-b.y)*f*(op==='shrinkY'?1:-1)*.7;
    if(op==='moveX')sx-=b.rx*f*.6;
    if(op==='moveY')sy-=b.ry*f*.6;
    if(op==='lift')sy+=b.ry*f*.65;
    sx=Math.max(sl,Math.min(sr-1,sx));sy=Math.max(st,Math.min(sb-1,sy));
    const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(sr-1,x0+1),y1=Math.min(sb-1,y0+1),fx=sx-x0,fy=sy-y0;
    const a=((y0-st)*sw+x0-sl)*4,bb=((y0-st)*sw+x1-sl)*4,cc=((y1-st)*sw+x0-sl)*4,dd=((y1-st)*sw+x1-sl)*4;
    for(let k=0;k<4;k++)dest.data[n+k]=(src.data[a+k]*(1-fx)+src.data[bb+k]*fx)*(1-fy)+(src.data[cc+k]*(1-fx)+src.data[dd+k]*fx)*fy;
  }
  ctx.putImageData(dest,l,t);
}
function fineTone(c,b,op,value,protect={},match=null,weightAt=null){
  const ctx=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height;
  const l=Math.max(0,Math.floor(b.x-b.rx)),t=Math.max(0,Math.floor(b.y-b.ry));
  const r=Math.min(w,Math.ceil(b.x+b.rx)),bt=Math.min(h,Math.ceil(b.y+b.ry));
  if(r<=l||bt<=t)return;
  const bw=r-l,bh=bt-t,im=ctx.getImageData(l,t,bw,bh),d=im.data;
  let meanR=0,meanG=0,meanB=0,count=0;
  if(op==='hairColor'){
    for(let n=0;n<d.length;n+=64){
      const x=l+(n/4)%bw,y=t+Math.floor(n/4/bw),weight=weightAt?weightAt(x,y,d[n],d[n+1],d[n+2]):1;
      meanR+=d[n]*weight;meanG+=d[n+1]*weight;meanB+=d[n+2]*weight;count+=weight;
    }
    if(count){meanR/=count;meanG/=count;meanB/=count}
  }
  const skinOp=['smooth','wrinkle','textureSmooth','frequencySmooth','moisture','blemish','spots','redness'].includes(op);
  const spotOp=['blemish','spots','redness'].includes(op);
  const sigma=Math.max(2,Math.min(spotOp?24:64,Math.min(b.rx,b.ry)*(spotOp?.016:op==='wrinkle'?.08:.048)));
  const bands=skinOp?skinBands(im,op==='wrinkle'?Math.max(3,Math.min(32,Math.max(b.rx,b.ry)*.20)):sigma,
    spotOp?.22:op==='wrinkle'?.18:.40):null;
  const hairSource=op==='flyaway'?new Uint8ClampedArray(d):null;
  const hairBands=op==='hairSmooth'?skinBands(im,Math.max(2,Math.min(32,Math.min(b.rx,b.ry)*.025)),.35):null;
  let blur=null;
  if(['texture','sharp'].includes(op)){
    const tmp=document.createElement('canvas');tmp.width=bw;tmp.height=bh;const bc=tmp.getContext('2d',{willReadFrequently:true});
    bc.filter='blur('+Math.max(1,Math.min(b.rx,b.ry)*(['blemish','spots','redness'].includes(op)?.07:.035))+'px)';
    bc.drawImage(c,-l,-t);blur=bc.getImageData(0,0,bw,bh).data;
  }
  for(let y=0,n=0;y<bh;y++)for(let x=0;x<bw;x++,n+=4){
    const q=1-((l+x-b.x)/b.rx)**2-((t+y-b.y)/b.ry)**2;if(q<=0)continue;
    const red=d[n],green=d[n+1],blue=d[n+2],lum=.2126*red+.7152*green+.0722*blue;
    let f=q*q*value/100;
    if(weightAt)f*=weightAt(l+x,t+y,red,green,blue);
    if(!f)continue;
    if(protect.hair&&lum<65)f*=Math.max(0,(lum-35)/30);
    if(protect.makeup)f*=1-Math.min(.9,Math.max(0,(Math.max(red,green,blue)-Math.min(red,green,blue)-35)/100));
    let a=red,g=green,bl=blue;
    const mix=(ar,ag,ab,k)=>{a+=(ar-a)*k;g+=(ag-g)*k;bl+=(ab-bl)*k};
    if(hairBands){
      const j=n,lo=hairBands.low,fi=hairBands.fine;
      for(let k=0;k<3;k++){
        const v=d[n+k]+Math.max(0,f)*((lo[j+k]-fi[j+k])*1.25+(fi[j+k]-d[n+k])*.18);
        if(k===0)a=v;else if(k===1)g=v;else bl=v;
      }
    }
    if(hairSource){
      const step=Math.max(1,Math.min(4,Math.round(Math.min(b.rx,b.ry)*.0025)));
      if(x>=step&&x<bw-step&&y>=step&&y<bh-step){
        let best=0,pa=0,pb=0;
        for(const [dx,dy] of [[step,0],[0,step],[step,step],[step,-step]]){
          const aa=((y+dy)*bw+x+dx)*4,bb=((y-dy)*bw+x-dx)*4;
          const la=skinLuma(hairSource,aa),lb=skinLuma(hairSource,bb);
          const diff=Math.max(Math.min(la,lb)-lum,lum-Math.max(la,lb));
          if(diff>best){best=diff;pa=aa;pb=bb}
        }
        const k=Math.max(0,f)*skinRamp(8,35,best)*.8;
        if(k)for(let channel=0;channel<3;channel++){
          const v=d[n+channel]+((hairSource[pa+channel]+hairSource[pb+channel])/2-d[n+channel])*k;
          if(channel===0)a=v;else if(channel===1)g=v;else bl=v;
        }
      }
    }
    if(bands){
      const isSpot=['blemish','spots','redness'].includes(op);
      skinAdjustPixel(d,n,bands,n,isSpot?0:Math.max(0,f),isSpot?Math.max(0,f):0,op);
      a=d[n];g=d[n+1];bl=d[n+2];
      if(op==='moisture'){a+=f*5;g+=f*4;bl+=f*3}
    }
    if(blur){
      a+=(red-blur[n])*f*1.5;g+=(green-blur[n+1])*f*1.5;bl+=(blue-blur[n+2])*f*1.5;
    }
    if(op==='redEye'&&red>Math.max(green,blue)*1.32+14)a+=(Math.min(green,blue)-red)*Math.min(1,f*2);
    if(op==='bright'){a+=f*35;g+=f*35;bl+=f*35}
    if(op==='highlight'||op==='contour'){
      const nx=(l+x-b.x)/b.rx,ny=(t+y-b.y)/b.ry;
      const spot=(cx,cy,rx,ry)=>Math.exp(-(((nx-cx)/rx)**2+((ny-cy)/ry)**2)*2);
      const region=op==='highlight'?Math.min(1,spot(0,-.62,.32,.26)+spot(0,0,.16,.48)+
        spot(-.56,.02,.32,.21)+spot(.56,.02,.32,.21)+spot(0,.77,.32,.2)):
        Math.min(1,spot(-.78,-.35,.28,.38)+spot(.78,-.35,.28,.38)+
          spot(-.64,.43,.30,.28)+spot(.64,.43,.30,.28)+spot(-.25,.12,.12,.32)+spot(.25,.12,.12,.32));
      const delta=f*region*(op==='highlight'?24:-20);
      a+=delta;g+=delta;bl+=delta;
    }
    if(op==='partFill'){
      const k=Math.max(0,f)*skinRamp(45,135,lum)*.65;
      a+=(48-a)*k;g+=(36-g)*k;bl+=(29-bl)*k;
    }
    if(op==='whiten'){const k=f*.35;a+=k*(240-a);g+=k*(240-g);bl+=k*(240-bl)+f*4}
    if(op==='shine'){const k=f*Math.max(0,lum-145)*.5;a-=k;g-=k;bl-=k}
    if(op==='shineAdd'){const k=f*(8+Math.max(0,lum-35)*.32)*skinRamp(8,75,lum);a+=k;g+=k;bl+=k}
    if(op==='grayHair'){
      const chroma=Math.max(red,green,blue)-Math.min(red,green,blue);
      const k=f*skinRamp(65,150,lum)*(1-skinRamp(20,75,chroma))*38;
      a-=k;g-=k;bl-=k;
    }
    if(op==='warm'){a+=f*14;g+=f*3;bl-=f*10}
    if(op==='tint'){a+=f*12;g-=f*8;bl+=f*10}
    if(op==='dark'){a-=f*28;g-=f*28;bl-=f*28}
    if(op==='contrast'){a+=(a-128)*f*.4;g+=(g-128)*f*.4;bl+=(bl-128)*f*.4}
    if(op==='sat'||op==='desaturate'||op==='lipColor'){
      const k=op==='desaturate'?-f*.55:op==='lipColor'?f*.65:f;
      a+=(a-lum)*k;g+=(g-lum)*k;bl+=(bl-lum)*k;
      if(op==='lipColor'){a+=f*13;bl+=f*3}
    }
    if(op==='hairColor'){
      const meanLum=.2126*meanR+.7152*meanG+.0722*meanB,k=f*.7;
      a+=((meanR-meanLum)-(red-lum))*k;
      g+=((meanG-meanLum)-(green-lum))*k;
      bl+=((meanB-meanLum)-(blue-lum))*k;
    }
    if(op==='match'&&match){
      const k=f*.8;a+=(match.target[0]-match.source[0])*k;g+=(match.target[1]-match.source[1])*k;bl+=(match.target[2]-match.source[2])*k;
    }
    d[n]=a;d[n+1]=g;d[n+2]=bl;
  }
  ctx.putImageData(im,l,t);
}
const renderBeforeFine=renderImage;
function sampleRegion(c,b){
  const t=document.createElement('canvas');t.width=t.height=5;const ctx=t.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(c,b.x-b.rx*.3,b.y-b.ry*.3,b.rx*.6,b.ry*.6,0,0,5,5);
  const d=ctx.getImageData(0,0,5,5).data,s=[0,0,0];let count=0;
  for(let n=0;n<d.length;n+=4)if(d[n+3]){s[0]+=d[n];s[1]+=d[n+1];s[2]+=d[n+2];count++}
  return count?s.map(v=>v/count):[128,128,128];
}
renderImage=function(c,img,s,limit=0,raw=false){
  renderBeforeFine(c,img,s,limit,raw);if(raw)return;
  const pass=portraitStudioPass(c,s);
  for(const [key,e] of Object.entries(s.fine||{})){
    if(pass.used.has(key)||!e.value)continue;const d=fineById[key.split(':')[1]];if(!d)continue;
    // Pending detection, a missing subject or a stale crop must not apply a
    // whole-face filter to the geometric centre of the picture.
    if((d.group===G1||d.group===G2)&&portraitAutoFields[d.name.replace(/[左右]$/,'')]&&
      !Number.isFinite(e.x)&&e.rx===d.rx&&e.ry===d.ry)continue;
    if(d.op==='mesh'){
      const f=s.aiFaces?.[Number(key.split(':')[0])];
      if(f?.face&&s.aiGeometry===aiGeometry(s)){
        const spec=landmarkSpec(f,d,c.width,c.height);
        if(spec)portraitWarp(c,spec,e.value);
      }
      continue;
    }
    const bodyBounds=portraitBodyBounds(c,s,d,key,e);
    const bounds=bodyBounds===undefined?[fineBounds(c,s,d,key,e)]:bodyBounds;
    for(const b of bounds){
    let match=null;
    if(d.op==='match'){
      if(!s.people||s.people.length<2||key.startsWith('0:'))continue;
      const ref=fineBounds(c,s,d,'0:'+d.id,s.fine?.['0:'+d.id]||{});
      match={target:sampleRegion(c,ref),source:sampleRegion(c,b)};
    }
    if(fineOpsWarp.has(d.op)){
      const spec=Number.isFinite(e.x)?null:portraitWarpSpec(b,d,s,key,c.width,c.height);
      if(spec)portraitWarp(c,spec,e.value);else fineWarp(c,b,d.op,e.value);
    }else fineTone(c,b,d.op,e.value,[G1,G2].includes(d.group)?s.fineProtect||{}:{},match,typeof aiFineWeight==='function'?aiFineWeight(s,d,c):null);
    }
  }
  pass.reshape();
};
function safeFine(input){
  const out={};if(!input||typeof input!=='object')return out;
  for(const [key,e] of Object.entries(input).slice(0,2500)){
    const match=/^(\d|1[01]):(f\d+)$/.exec(key),d=match&&fineById[match[2]];
    if(!d||!e||typeof e!=='object')continue;
    const clamp=(v,a,b,f)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):f;
    const z={value:clamp(e.value,d.min,d.max,0),rx:clamp(e.rx,.08,4,d.rx),ry:clamp(e.ry,.08,5,d.ry)};
    if(Number.isFinite(e.x)&&Number.isFinite(e.y)){z.x=clamp(e.x,0,1,.5);z.y=clamp(e.y,0,1,.43)}
    out[key]=z;
  }
  return out;
}
const safeBeforeFine=safeSettings;
safeSettings=function(s){
  const out=safeBeforeFine(s);out.fine=safeFine(s?.fine);
  out.fineProtect={hair:!!s?.fineProtect?.hair,makeup:!!s?.fineProtect?.makeup};
  out.bodyAmounts=Array.isArray(s?.bodyAmounts)?s.bodyAmounts.slice(0,12).map(v=>Math.max(0,Math.min(100,Number(v)||0))):[];
  out.fineScales=Array.isArray(s?.fineScales)?s.fineScales.slice(0,12).map(v=>Math.max(5,Math.min(60,Number(v)||20))):[];
  return out;
};
function fineKey(d){return (current()?.settings.personIndex||0)+':'+d.id}
function fineEntry(i,d){
  if(!i.settings.fine)i.settings.fine={};const key=fineKey(d);
  if(!i.settings.fine[key])i.settings.fine[key]={value:0,rx:d.rx,ry:d.ry};
  return i.settings.fine[key];
}
let fineGroup=G1,fineSelected=null,fineAllPeople=false;
const unlinkedFine=new Set();
function updateFineValue(i,d,value){
  const person=i.settings.personIndex||0;
  const targets=fineAllPeople?Array.from({length:i.settings.people?.length||1},(_,n)=>n):[person];
  if(!i.settings.fine)i.settings.fine={};
  for(const n of targets){
    const key=n+':'+d.id;
    if(!i.settings.fine[key])i.settings.fine[key]={value:0,rx:d.rx,ry:d.ry};
    i.settings.fine[key].value=value;
  }
  clearPreset(i);
  if(d.pair&&!unlinkedFine.has(d.pair)){
    const other=fineGroups[d.group].find(v=>v.pair===d.pair&&v.id!==d.id);
    if(other){
      for(const n of targets){const key=n+':'+other.id;if(!i.settings.fine[key])i.settings.fine[key]={value:0,rx:other.rx,ry:other.ry};i.settings.fine[key].value=value}
      const range=$('fine-'+other.id),num=$('fine-num-'+other.id);if(range)range.value=value;if(num)num.value=value
    }
  }
  if(d.name==='祛斑祛痘'||d.name==='高低频磨皮（脸部）'){
    const group=$('fine-'+d.id)?.closest('.gy-blemish');
    group?.querySelectorAll('.fine-row:not(:first-child) input').forEach(el=>el.disabled=!value);
  }
  mode='edit';schedule();
}
function fineRegionPanel(parent){
  const d=fineById[fineSelected],i=current();if(!d||!i)return;
  const box=document.createElement('section');box.className='feature-card advanced-card fine-region';parent.append(box);
  const title=document.createElement('h3');title.textContent='区域 · '+d.name;box.append(title);
  toolButtons(box,[
    ['定位区域',()=>{tool='finePlace';maskPreview=false;mode='edit';updateButtons();toast('点击画布定位 '+d.name)}],
    ['恢复默认位置',()=>{snapshot();const e=fineEntry(i,d);delete e.x;delete e.y;e.rx=d.rx;e.ry=d.ry;clearPreset(i);renderPanel();schedule()}],
    ['收起',()=>{fineSelected=null;tool='none';renderPanel();updateButtons()}]
  ]);
  const e=i.settings.fine?.[fineKey(d)]||{};
  control(box,'fine-rx','区域宽度',8,400,Math.round((e.rx??d.rx)*100),v=>{fineEntry(i,d).rx=v/100;clearPreset(i)});
  control(box,'fine-ry','区域高度',8,500,Math.round((e.ry??d.ry)*100),v=>{fineEntry(i,d).ry=v/100;clearPreset(i)});
}
function fineDefault(d){
  if(d===frequencyHigh)return 10;
  if(d===frequencyLow)return 50;
  if(d.group===G1&&['祛痘','祛斑'].includes(d.name))return 100;
  return 0;
}
function fineRow(parent,d){
  const i=current(),e=i?.settings.fine?.[fineKey(d)],row=document.createElement('div');row.className='fine-row';
  const head=document.createElement('div');head.className='fine-head';
  const name=document.createElement('span');name.textContent=d.name;head.append(name);
  const locate=document.createElement('button');locate.className='fine-locate';locate.textContent='定位';locate.onclick=()=>{fineSelected=d.id;renderPanel();schedule()};head.append(locate);
  if(d.op==='mesh')locate.hidden=true;
  if(d.group===G3)name.textContent=({'面部轮廓平滑':'AI面部流畅','颌面调整':'颌面矫正','鼻长':'鼻高','3D上下':'上下','3D左右':'左右','3D倾斜':'倾斜'})[d.name]||d.name;
  const num=document.createElement('input');num.type='number';num.min=d.min;num.max=d.max;num.value=e?.value??fineDefault(d);num.id='fine-num-'+d.id;num.setAttribute('aria-label',d.name+'数值');head.append(num);
  const r=document.createElement('input');r.type='range';r.min=d.min;r.max=d.max;r.value=e?.value??fineDefault(d);r.id='fine-'+d.id;r.setAttribute('aria-label',d.name);
  let editing=false;
  const change=v=>{if(!current())return;if(!editing){snapshot();editing=true}v=Math.max(d.min,Math.min(d.max,Number(v)||0));r.value=num.value=v;updateFineValue(current(),d,v)};
  r.oninput=()=>change(r.value);r.onchange=r.onblur=()=>editing=false;
  num.onchange=()=>{change(num.value);editing=false};
  row.append(head,r);parent.append(row);
}
const panelWithoutFine=renderPanel;
renderPanel=function(){
  if(rail!=='portrait'){panelWithoutFine();return}
  const p=$('panel');p.replaceChildren();peoplePanel(p);
  document.querySelectorAll('[data-rail]').forEach(b=>b.classList.toggle('active',b.dataset.rail===rail));
  const i=current();
  const nav=document.createElement('div');nav.className='portrait-nav';p.append(nav);
  for(const group of Object.keys(fineGroups))button(nav,group,()=>{fineGroup=group;fineSelected=null;tool='none';renderPanel();updateButtons()},group===fineGroup);
  const settings=document.createElement('div');settings.className='fine-settings';p.append(settings);
  if(i){
    if((i.settings.people?.length||0)>1){
      const l=document.createElement('label');l.className='fine-link';const c=document.createElement('input');c.type='checkbox';c.checked=fineAllPeople;
      c.onchange=()=>fineAllPeople=c.checked;l.append(c,document.createTextNode('联动所有人物'));settings.append(l);
    }
    const person=i.settings.personIndex||0,scale=i.settings.fineScales?.[person]||20;
    control(settings,'fine-scale','人物区域比例',5,60,scale,v=>{
      const s=current().settings;if(!s.fineScales)s.fineScales=[];s.fineScales[person]=v;clearPreset(current());
    });
  }
  fineRegionPanel(p);
  const card=document.createElement('section');card.className='feature-card advanced-card fine-card';p.append(card);
  const head=document.createElement('div');head.className='fine-card-head';
  const title=document.createElement('h3');title.textContent=fineGroup;head.append(title);
  button(head,'重置本组',()=>{
    if(!i)return;snapshot();for(const d of fineGroups[fineGroup])if(i.settings.fine){
      if(fineAllPeople){for(const key of Object.keys(i.settings.fine))if(key.split(':')[1]===d.id)delete i.settings.fine[key]}
      else delete i.settings.fine[fineKey(d)];
    }
    clearPreset(i);renderPanel();schedule();
  });card.append(head);
  const pairs=fineGroups[fineGroup].some(d=>d.pair);
  if(pairs){
    const l=document.createElement('label');l.className='fine-link';const check=document.createElement('input');check.type='checkbox';check.checked=!unlinkedFine.has(fineGroup);
    check.onchange=()=>check.checked?unlinkedFine.delete(fineGroup):unlinkedFine.add(fineGroup);
    // A group setting controls all its left/right pairs.
    const originalUpdate=check.onchange;check.onchange=()=>{originalUpdate();for(const d of fineGroups[fineGroup])if(d.pair){check.checked?unlinkedFine.delete(d.pair):unlinkedFine.add(d.pair)}};
    l.append(check,document.createTextNode('左右联动'));card.append(l);
  }
  if(i&&[G1,G2].includes(fineGroup)){
    for(const [key,name] of [['hair','保护深色毛发'],['makeup','保护高饱和妆色']]){
      const l=document.createElement('label');l.className='fine-link';const c=document.createElement('input');c.type='checkbox';c.checked=!!i.settings.fineProtect?.[key];
      c.onchange=()=>{snapshot();if(!i.settings.fineProtect)i.settings.fineProtect={};i.settings.fineProtect[key]=c.checked;clearPreset(i);schedule()};
      l.append(c,document.createTextNode(name));card.append(l);
    }
  }
  const body=document.createElement('div');body.className='feature-body';card.append(body);
  if(fineGroup===G1){
    toolButtons(body,[['污点修复画笔',()=>{tool='spot';maskPreview=false;mode='edit';updateButtons()}]]);
  }
  if(fineGroup===G11&&i){
    const fields=fineGroups[G11].filter(d=>['瘦身','瘦腰','瘦肩左','瘦肩右','瘦手臂左','瘦手臂右','瘦大腿左','瘦大腿右','瘦小腿左','瘦小腿右'].includes(d.name));
    const personIndex=i.settings.personIndex||0;
    control(body,'body-reshape','整体塑形强度',0,100,i.settings.bodyAmounts?.[personIndex]||0,v=>{
      const person=current();if(!person)return;
      if(!person.settings.bodyAmounts)person.settings.bodyAmounts=[];person.settings.bodyAmounts[personIndex]=v;
      for(const d of fields)fineEntry(person,d).value=Math.round(v*.4);
      clearPreset(person);
      for(const d of fields){const r=$('fine-'+d.id),n=$('fine-num-'+d.id);if(r)r.value=Math.round(v*.4);if(n)n.value=Math.round(v*.4)}
    });
  }
  sectionNote(body,'局部参数需按照片定位。点击每项的「定位」可调整区域。');
  for(const d of fineGroups[fineGroup])fineRow(body,d);
};
canvasEl.addEventListener('pointerdown',e=>{
  if(tool!=='finePlace')return;const i=current(),d=fineById[fineSelected];if(!i||!d)return;
  snapshot();const p=point(e),v=fineEntry(i,d);v.x=p.x;v.y=p.y;clearPreset(i);tool='none';mode='edit';renderPanel();schedule();updateButtons();
});
const fineUpdateBase=updateButtons;
updateButtons=function(){fineUpdateBase();if(tool==='finePlace')$('modeBadge').textContent='定位 · 点击画布'};
const fineBlendBase=blendPreset;
blendPreset=function(i){
  fineBlendBase(i);const p=[...builtins,...personal].find(v=>v.id===i.presetId);
  if(!p?.extra?.fine||!i.base)return;
  const base=i.base._fine||{},target=safeFine(p.extra.fine),amount=i.strength/100;
  const out=clone(base);
  for(const [key,e] of Object.entries(target)){
    const from=base[key]||{value:fineDefault(fineById[key.split(':')[1]]),rx:e.rx,ry:e.ry};
    out[key]={...from,value:Math.round(from.value+(e.value-from.value)*amount)};
    if(from.x==null&&e.x!=null){out[key].x=e.x;out[key].y=e.y}
  }
  i.settings.fine=out;
  if(p.extra.fineProtect)i.settings.fineProtect=clone(amount>0?p.extra.fineProtect:(i.base._fineProtect||{}));
};
const fineApplyBase=applyPreset;
applyPreset=function(p){
  const i=current(),before=i?clone(i.settings.fine||{}):null,protect=i?clone(i.settings.fineProtect||{}):{};fineApplyBase(p);
  if(i?.base){i.base._fine=before;i.base._fineProtect=protect;blendPreset(i);renderPanel();schedule()}
};
const fineSaveBase=$('presetForm').onsubmit;
$('presetForm').onsubmit=e=>{
  const n=personal.length,fine=clone(current()?.settings.fine||{});fineSaveBase(e);
  if(personal.length>n){const p=personal[personal.length-1];p.extra={...(p.extra||{}),fine,fineProtect:clone(current()?.settings.fineProtect||{})};persist()}
};
renderPanel();schedule();
const previewBeforeFine=renderPreview;
renderPreview=function(){
  previewBeforeFine();
  if(rail!=='portrait'||!fineSelected||mode!=='edit')return;
  const i=current(),d=fineById[fineSelected];if(!i||!d)return;
  const c=$('canvas'),b=fineBounds(c,i.settings,d,fineKey(d),i.settings.fine?.[fineKey(d)]||{}),ctx=c.getContext('2d');
  ctx.save();ctx.strokeStyle='#ffda16';ctx.lineWidth=Math.max(1,c.width/650);ctx.setLineDash([ctx.lineWidth*4,ctx.lineWidth*3]);
  ctx.beginPath();ctx.ellipse(b.x,b.y,b.rx,b.ry,0,0,Math.PI*2);ctx.stroke();ctx.restore();
};
