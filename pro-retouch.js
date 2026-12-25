// One-tap portrait retouching: canvas integration and panel. Loads after ai-retouch.js.
const proFields=[
  ['smooth','中性灰磨皮',0],['texture','纹理保留',0],['blemish','智能祛痘祛斑',0],['even','肤色均匀',0],
  ['white','美白提亮',0],['dark','祛黑眼圈',0],
  ['slim','瘦脸',1],['vchin','V 脸下巴',1],['eyes','大眼',1],['nose','瘦鼻',1]
];
const proLooks=[
  ['自然原生',{smooth:36,texture:92,blemish:48,even:24,white:8,dark:18,slim:0,vchin:0,eyes:0,nose:0}],
  ['清透写真',{smooth:52,texture:82,blemish:70,even:50,white:35,dark:50,slim:30,vchin:20,eyes:20,nose:15}],
  ['商业质感',{smooth:55,texture:95,blemish:80,even:60,white:12,dark:55,slim:18,vchin:12,eyes:8,nose:8}],
  ['Coser 精致',{smooth:62,texture:80,blemish:85,even:60,white:45,dark:65,slim:45,vchin:40,eyes:40,nose:28}]
];
function safePro(p){
  return Object.fromEntries(proFields.map(([k])=>[k,Number.isFinite(p?.[k])?Math.max(0,Math.min(100,p[k])):k==='texture'?60:0]));
}
const proActive=p=>!!p&&proFields.some(([k])=>k!=='texture'&&p[k]>0);
// Skin = segmentation skin classes minus eyes, brows, lips and nostrils.
function proSkinMask(seg,faces,w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d',{willReadFrequently:true});
  const s=document.createElement('canvas');s.width=seg.w;s.height=seg.h;
  const im=new ImageData(seg.w,seg.h);
  for(let n=0;n<seg.labels.length;n++){const v=seg.labels[n]===3?255:0;im.data.set([v,v,v,255],n*4)}
  s.getContext('2d').putImageData(im,0,0);x.drawImage(s,0,0,w,h);
  x.fillStyle=x.strokeStyle='#000';x.lineJoin='round';
  for(const f of faces){
    const fw=f.face.rx*w*2;x.filter='blur('+Math.max(1,fw*.008)+'px)';
    const poly=(p,grow)=>{if(!p?.length)return;x.beginPath();p.forEach((q,n)=>x[n?'lineTo':'moveTo'](q.x*w,q.y*h));x.closePath();x.lineWidth=grow;x.fill();x.stroke()};
    const oval=(cx,cy,rx,ry)=>{x.beginPath();x.ellipse(cx,cy,rx,ry,0,0,Math.PI*2);x.fill()};
    for(const p of f.eyeOutlines||[])poly(p,fw*.045);
    poly(f.lipOutline,fw*.025);
    for(const b of f.brows||[])oval(b.x*w,b.y*h,b.rx*w*1.12,Math.max(b.ry*h*1.25,fw*.022));
    const n=f.nose;if(n)for(const side of [-1,1])oval((n.x+side*n.rx*.45)*w,(n.y+n.ry*.62)*h,n.rx*w*.27,n.ry*h*.12);
  }
  const d=x.getImageData(0,0,w,h).data,out=new Float32Array(w*h);
  for(const {face:f} of faces){
    const rx=f.rx*w,ry=f.ry*h,cx=f.x*w,cy=f.y*h;
    for(let y=Math.max(0,Math.floor(cy-ry*1.13));y<Math.min(h,cy+ry*1.13);y++)
      for(let x=Math.max(0,Math.floor(cx-rx*1.13));x<Math.min(w,cx+rx*1.13);x++){
        const n=y*w+x,dist=((x-cx)/rx)**2+((y-cy)/ry)**2;
        out[n]=Math.max(out[n],d[n*4]/255*(1-proRamp(.82,1.26,dist)));
      }
  }
  return out;
}
function proApplySkin(c,s,p,seg,faces){
  if(!['smooth','blemish','even','white','dark'].some(k=>p[k]))return;
  const w=c.width,h=c.height,faceWidth=Math.max(...faces.map(f=>f.face.rx*w*2));
  const smallest=Math.min(...faces.map(f=>f.face.rx*w*2));
  // Work at a scale where the smallest face is still about 300 px wide.
  const k=Math.min(1,Math.max(300/smallest,200/faceWidth),Math.sqrt(2200000/(w*h)));
  const sw=Math.max(2,Math.round(w*k)),sh=Math.max(2,Math.round(h*k));
  const small=document.createElement('canvas');small.width=sw;small.height=sh;
  const sc=small.getContext('2d',{willReadFrequently:true});sc.imageSmoothingQuality='high';sc.drawImage(c,0,0,sw,sh);
  const d=sc.getImageData(0,0,sw,sh).data,n=sw*sh;
  const R=new Float32Array(n),G=new Float32Array(n),B=new Float32Array(n);
  for(let i=0;i<n;i++){R[i]=d[i*4];G[i]=d[i*4+1];B[i]=d[i*4+2]}
  const skin=proSkinMask(seg,faces,sw,sh);
  for(let j=0;j<n;j++)if(skin[j]){
    const y=.299*R[j]+.587*G[j]+.114*B[j];
    skin[j]*=proRamp(s.fineProtect?.hair?48:18,s.fineProtect?.hair?92:50,y);
    if(s.fineProtect?.makeup)skin[j]*=1-proRamp(65,115,Math.max(R[j],G[j],B[j])-Math.min(R[j],G[j],B[j]));
  }
  const unit=key=>p[key]/100;
  const delta=proSkinDelta(R,G,B,skin,sw,sh,(faces.length>1?smallest:faceWidth)*k,
    {smooth:unit('smooth'),texture:unit('texture'),blemish:unit('blemish'),even:unit('even')});
  const ctx=c.getContext('2d',{willReadFrequently:true}),full=ctx.getImageData(0,0,w,h),o=full.data;
  const under=p.dark?faces.map(f=>proUnderEyeLift(f,R,G,B,sw,sh)):[];
  for(let y=0,at=0;y<h;y++){
    const fy=Math.max(0,Math.min(sh-1,(y+.5)*sh/h-.5)),y0=Math.floor(fy),y1=Math.min(sh-1,y0+1),ty=fy-y0;
    for(let x=0;x<w;x++,at+=4){
      const fx=Math.max(0,Math.min(sw-1,(x+.5)*sw/w-.5)),x0=Math.floor(fx),x1=Math.min(sw-1,x0+1),tx=fx-x0;
      const a=y0*sw+x0,b=y0*sw+x1,cc=y1*sw+x0,dd=y1*sw+x1;
      const lerp=v=>(v[a]*(1-tx)+v[b]*tx)*(1-ty)+(v[cc]*(1-tx)+v[dd]*tx)*ty;
      const m=lerp(skin);if(m<=0)continue;
      let r=o[at]+lerp(delta[0]),g=o[at+1]+lerp(delta[1]),bl=o[at+2]+lerp(delta[2]);
      const Y=.299*r+.587*g+.114*bl;
      for(let f=0;f<under.length;f++){
        const q=proUnderEye(faces[f],x,y,w,h);if(!q)continue;
        const lift=q*m*unit('dark')*Math.min(40,Math.max(0,under[f]-Y))*.7;r+=lift;g+=lift;bl+=lift;
      }
      if(p.white){
        const t=unit('white')*m,l=Math.max(0,Math.min(255,Y))/255,up=t*75*l*(1-l);
        // Brighten midtones and ease yellow without clipping highlights.
        r+=up;g+=up+t*1.5;bl+=up+t*7;
      }
      o[at]=r;o[at+1]=g;o[at+2]=bl;
    }
  }
  ctx.putImageData(full,0,0);
}
// Reference brightness from the cheeks just below both under-eye areas.
function proUnderEyeLift(face,R,G,B,w,h){
  let sum=0,count=0;
  for(const e of face.eyes||[]){
    const rx=e.rx*w,cy=e.y*h+rx*1.7;
    for(let y=Math.floor(cy-rx*.25);y<cy+rx*.25;y++)for(let x=Math.floor(e.x*w-rx*.6);x<e.x*w+rx*.6;x++){
      if(x<0||y<0||x>=w||y>=h)continue;const i=y*w+x;sum+=.299*R[i]+.587*G[i]+.114*B[i];count++;
    }
  }
  return count?sum/count:0;
}
const renderBeforePro=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){
  renderBeforePro(c,img,s,limit,raw);
  if(raw||!proActive(s.pro)||s.aiGeometry!==aiGeometry(s))return;
  const faces=(s.aiFaces||[]).filter((f,n)=>f?.face&&(s.proPerson==null||s.proPerson===n)),seg=aiEditedSegment(s);
  if(!faces.length)return;
  const p=safePro(s.pro);
  if(seg&&seg.key===aiGeometry(s))proApplySkin(c,s,p,seg,faces);
  if(p.slim||p.vchin||p.eyes||p.nose){
    const ctx=c.getContext('2d',{willReadFrequently:true}),im=ctx.getImageData(0,0,c.width,c.height);
    for(const f of faces)proWarp(im.data,c.width,c.height,f,{slim:p.slim/100,vchin:p.vchin/100,eyes:p.eyes/100,nose:p.nose/100});
    ctx.putImageData(im,0,0);
  }
};
function proSet(i,values){
  i.settings.proPerson=fineAllPeople?null:(i.settings.personIndex||0);
  i.settings.pro=safePro(values);clearPreset(i);mode='edit';renderPanel();schedule();
  if(aiCache.get(i)?.key!==aiGeometry(i.settings))aiAnalyze(i);
}
let proOpen=true;
const panelBeforePro=renderPanel;
renderPanel=function(){
  panelBeforePro();
  if(!['portrait','cos'].includes(rail))return;
  const i=current(),box=document.createElement('details');box.className='feature-card pro-panel';box.open=proOpen;
  box.ontoggle=()=>proOpen=box.open;
  const title=document.createElement('summary');title.textContent='一键精修';box.append(title);$('panel').prepend(box);
  const body=document.createElement('div');body.className='feature-body';box.append(body);
  if(!i){sectionNote(body,'请先导入照片。');return}
  const ready=aiCache.get(i)?.key===aiGeometry(i.settings);
  if(!ready)sectionNote(body,'正在等待人脸分析，完成后效果自动生效。');
  else if(!i.settings.aiFaces?.length)sectionNote(body,'未检测到人脸，一键精修不会改动照片。');
  const now=safePro(i.settings.pro);
  toolButtons(body,[...proLooks.map(([name,values])=>[name,()=>{snapshot();proSet(i,values)},proFields.every(([k])=>now[k]===values[k])]),
    ['关闭精修',()=>{snapshot();proSet(i,{})}]]);
  const row=document.createElement('div');row.className='pro-detail-tools';body.append(row);
  button(row,'查看面部',()=>{
    const f=i.settings.aiFaces?.[i.settings.personIndex||0]?.face;
    if(!f){toast('请先分析人脸');return}
    const rect=$('canvasArea').getBoundingClientRect(),size=geometrySize(i.img,i.settings);
    const factor=Math.min(rect.width/(size.width*f.rx*2.8),rect.height/(size.height*f.ry*2.6));
    previewZoomAt(factor,rect.left+rect.width/2,rect.top+rect.height/2,f);schedule();
  });
  button(row,'适合',()=>document.querySelector('[data-tool="fit"]').click());
  button(row,'原图对比',()=>$('split').click());
  for(const [k,name] of proFields)control(body,'pro-'+k,name,0,100,now[k],v=>{
    if(!current())return;current().settings.proPerson=fineAllPeople?null:(current().settings.personIndex||0);current().settings.pro={...safePro(current().settings.pro),[k]:v};clearPreset(current());mode='edit';
  });
};
const safeBeforePro=safeSettings;
safeSettings=function(s){const out=safeBeforePro(s);out.pro=safePro(s?.pro);if(Number.isInteger(s?.proPerson)&&s.proPerson>=0&&s.proPerson<12)out.proPerson=s.proPerson;return out};
const pngBeforePro=png;
png=async function(i){
  if(proActive(i.settings.pro)){
    await aiAnalyze(i);
    if(aiCache.get(i)?.key!==aiGeometry(i.settings))throw Error('本地分析未完成');
  }
  return pngBeforePro(i);
};
const blendBeforePro=blendPreset;
blendPreset=function(i){
  blendBeforePro(i);
  const p=[...builtins,...personal].find(v=>v.id===i.presetId);
  if(!p?.extra?.pro||!i.base)return;
  const a=safePro(i.base._pro),b=safePro(p.extra.pro),t=i.strength/100;
  i.settings.pro=Object.fromEntries(proFields.map(([k])=>[k,Math.round(a[k]+(b[k]-a[k])*t)]));
};
const applyPresetBeforePro=applyPreset;
applyPreset=function(p){
  const i=current(),before=i?safePro(i.settings.pro):null;
  applyPresetBeforePro(p);
  if(i?.base){i.base._pro=before;blendPreset(i);renderPanel();schedule()}
};
const savePresetBeforePro=$('presetForm').onsubmit;
$('presetForm').onsubmit=e=>{
  const n=personal.length,pro=safePro(current()?.settings.pro);savePresetBeforePro(e);
  if(personal.length>n){const p=personal[personal.length-1];p.extra={...(p.extra||{}),pro};persist()}
};
// Sync portrait work too. Manually placed positions stay with their own photo.
const syncBeforePro=$('sync').onclick;
$('sync').onclick=()=>{
  const src=current();if(!src||!selected.size)return;
  const pro=safePro(src.settings.pro),ai=safeAIAdjust(src.settings.aiAdjust);
  const fine=Object.entries(src.settings.fine||{}).filter(([,e])=>e.value);
  syncBeforePro();
  for(const n of selected){
    const i=items[n];if(!i||i===src)continue;
    i.settings.pro={...pro};delete i.settings.proPerson;i.settings.aiAdjust={...ai};
    const own=i.settings.fine||{},next={};
    for(const [key,e] of Object.entries(own))next[key]={...e,value:0};
    for(const [key,e] of fine)next[key]={rx:e.rx,ry:e.ry,...next[key],value:e.value};
    i.settings.fine=next;
  }
  schedule();
};
renderPanel();schedule();
