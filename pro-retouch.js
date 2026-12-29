// One-tap portrait retouching: canvas integration and panel. Loads after ai-retouch.js.
const proFields=[
  ['smooth','中性灰磨皮',0],['texture','纹理保留',0],['blemish','智能祛痘祛斑',0],['even','肤色均匀',0],
  ['white','美白提亮',0],['dark','祛黑眼圈',0],
  ['slim','瘦脸',1],['vchin','V 脸下巴',1],['eyes','大眼',1],['nose','瘦鼻',1]
];
const proLooks=[
  ['自然原生',{smooth:36,texture:92,blemish:48,even:24,white:8,dark:18,slim:18,vchin:10,eyes:0,nose:0}],
  ['清透写真',{smooth:52,texture:82,blemish:70,even:50,white:35,dark:50,slim:30,vchin:20,eyes:20,nose:15}],
  ['商业质感',{smooth:55,texture:95,blemish:80,even:60,white:12,dark:55,slim:18,vchin:12,eyes:8,nose:8}],
  ['Coser 精致',{smooth:62,texture:80,blemish:85,even:60,white:45,dark:65,slim:45,vchin:40,eyes:40,nose:28}]
];
function safePro(p){
  return Object.fromEntries(proFields.map(([k])=>[k,Number.isFinite(p?.[k])?Math.max(0,Math.min(100,p[k])):k==='texture'?60:0]));
}
const proActive=p=>!!p&&proFields.some(([k])=>k!=='texture'&&p[k]>0);
// Skin = segmentation skin classes minus eyes, brows, lips and nostrils.
const proSegments=new WeakMap();
function proSkinMask(seg,faces,w,h,area=null){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d',{willReadFrequently:true});
  let s=proSegments.get(seg);
  if(!s){
    s=document.createElement('canvas');s.width=seg.w;s.height=seg.h;
    const im=new ImageData(seg.w,seg.h);
    for(let n=0;n<seg.labels.length;n++){
      im.data[n*4]=seg.labels[n]===3?255:0;im.data[n*4+3]=255;
    }
    s.getContext('2d').putImageData(im,0,0);proSegments.set(seg,s);
  }
  if(area)x.drawImage(s,area.x*seg.w,area.y*seg.h,area.w*seg.w,area.h*seg.h,0,0,w,h);
  else x.drawImage(s,0,0,w,h);
  x.fillStyle=x.strokeStyle='#000';x.lineJoin='round';
  for(const f of faces){
    const fw=f.face.rx*w*2;x.filter='blur('+Math.max(1,fw*.008)+'px)';
    const poly=(p,grow)=>{if(!p?.length)return;x.beginPath();p.forEach((q,n)=>x[n?'lineTo':'moveTo'](q.x*w,q.y*h));x.closePath();x.lineWidth=grow;x.fill();x.stroke()};
    const oval=(cx,cy,rx,ry)=>{x.beginPath();x.ellipse(cx,cy,rx,ry,0,0,Math.PI*2);x.fill()};
    for(const p of f.eyeOutlines||[])poly(p,fw*.074);
    poly(f.lipOutline,fw*.060);
    for(const e of f.eyes||[])oval(e.x*w,e.y*h,e.rx*w*1.15,e.ry*h*1.33);
    if(f.lips)oval(f.lips.x*w,f.lips.y*h,f.lips.rx*w*1.08,f.lips.ry*h*1.26);
    for(const b of f.brows||[])oval(b.x*w,b.y*h,b.rx*w*1.12,Math.max(b.ry*h*1.25,fw*.022));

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
  for(const f of faces)proProtectNose(out,w,h,f);
  // Erode softly into the skin. Preserve zero coverage on hair, nose and
  // cosmetics even when the low-resolution semantic mask has jagged edges.
  const radius=Math.max(1,Math.round(Math.min(...faces.map(q=>q.face.rx))*w*.025));
  const blur=proBox(proBox(out,w,h,radius),w,h,radius);
  for(let i=0;i<out.length;i++)out[i]*=proRamp(.44,.98,blur[i]);
  return out;
}
function proLocalFace(f,area){
  const pt=p=>p&&({x:(p.x-area.x)/area.w,y:(p.y-area.y)/area.h,rx:p.rx/area.w,ry:p.ry/area.h});
  return ({face:pt(f.face),eyes:f.eyes?.map(pt),lips:pt(f.lips),nose:pt(f.nose),noseBase:f.noseBase?.map(pt),outline:f.outline?.map(pt),brows:f.brows?.map(pt),
    eyeOutlines:f.eyeOutlines?.map(a=>a.map(pt)),lipOutline:f.lipOutline?.map(pt)});
}
// Retain at most two active face analyses. Verify source bytes, landmark
// geometry and the segment object before reuse, also after undo or masking.
const portraitFrames=[];
function proSamePixels(a,b){
  if(a.length!==b.length)return false;
  const u=new Uint32Array(a.buffer,a.byteOffset,a.length/4),v=new Uint32Array(b.buffer,b.byteOffset,b.length/4);
  for(let i=0;i<u.length;i++)if(u[i]!==v[i])return false;
  return true;
}
function proApplySkin(c,s,p,seg,faces){
  if(!['smooth','blemish','even','white','dark','darkL','darkR','bagL','bagR','mole','red','spots','sweat','shine'].some(k=>p[k]))return;
  // Crop expensive filters and pixel copies to the union of face masks.
  const W=c.width,H=c.height;
  const left=Math.max(0,Math.floor(Math.min(...faces.map(f=>f.face.x-1.22*f.face.rx))*W));
  const top=Math.max(0,Math.floor(Math.min(...faces.map(f=>f.face.y-1.22*f.face.ry))*H));
  const w=Math.min(W,Math.ceil(Math.max(...faces.map(f=>f.face.x+1.22*f.face.rx))*W))-left;
  const h=Math.min(H,Math.ceil(Math.max(...faces.map(f=>f.face.y+1.22*f.face.ry))*H))-top;
  if(w<2||h<2)return;
  const area={x:left/W,y:top/H,w:w/W,h:h/H};
  faces=faces.map(f=>proLocalFace(f,area));
  const faceWidth=Math.max(...faces.map(f=>f.face.rx*w*2));
  const smallest=Math.min(...faces.map(f=>f.face.rx*w*2));
  const k=Math.min(1,620/smallest,Math.sqrt(1150000/(w*h)));
  const sw=Math.max(2,Math.round(w*k)),sh=Math.max(2,Math.round(h*k)),n=sw*sh;
  const ctx=c.getContext('2d',{willReadFrequently:true}),full=ctx.getImageData(left,top,w,h),o=full.data;
  let d=o;
  if(k<1){
    const small=newCanvas(sw,sh),sc=small.getContext('2d',{willReadFrequently:true});
    sc.imageSmoothingQuality='high';sc.drawImage(c,left,top,w,h,0,0,sw,sh);
    d=sc.getImageData(0,0,sw,sh).data;
  }
  const key=JSON.stringify([sw,sh,area,faces,s.fineProtect]);
  const reusable=(c===$('canvas')||c.closest?.('.gy-face-dialog'))&&n<840000;
  let frame=reusable&&portraitFrames.find(f=>f.key===key&&f.seg===seg&&proSamePixels(f.data,d));
  if(!frame){
    const R=new Float32Array(n),G=new Float32Array(n),B=new Float32Array(n);
    const skin=proSkinMask(seg,faces,sw,sh,area);
    for(let j=0;j<n;j++){
      R[j]=d[j*4];G[j]=d[j*4+1];B[j]=d[j*4+2];
      if(!skin[j])continue;
      const y=.299*R[j]+.587*G[j]+.114*B[j];
      skin[j]*=proRamp(s.fineProtect?.hair?48:18,s.fineProtect?.hair?92:50,y);
      if(s.fineProtect?.makeup)skin[j]*=1-proRamp(65,115,Math.max(R[j],G[j],B[j])-Math.min(R[j],G[j],B[j]));
    }
    frame={key,seg,data:reusable?d.slice():null,R,G,B,skin,cache:{}};
    if(reusable){portraitFrames.unshift(frame);portraitFrames.length=Math.min(2,portraitFrames.length)}
  }
  const {R,G,B,skin,cache}=frame;
  const unit=key=>(p[key]||0)/100;
  const delta=proSkinDelta(R,G,B,skin,sw,sh,(faces.length>1?smallest:faceWidth)*k,
    {dullness:unit('dullness'),retention:unit('retention'),high:unit('high'),shine:unit('shine'),sweat:unit('sweat'),red:unit('red'),spots:unit('spots'),mole:unit('mole'),smooth:unit('smooth'),texture:unit('texture'),blemish:unit('blemish'),even:unit('even')},cache);
  if(p.dark||p.darkL||p.darkR||p.bagL||p.bagR){
    for(const f of faces)if(f.eyes?.length)proEyeDelta(delta,cache.luma,skin,sw,sh,f.eyes,p,cache);
  }
  if(k===1&&!p.white){
    for(let j=0,off=0;j<n;j++,off+=4)if(skin[j]){
      o[off]+=delta[0][j];o[off+1]+=delta[1][j];o[off+2]+=delta[2][j];
    }
    ctx.putImageData(full,left,top);return;
  }

  for(let y=0,at=0;y<h;y++){
    const fy=Math.max(0,Math.min(sh-1,(y+.5)*sh/h-.5)),y0=Math.floor(fy),y1=Math.min(sh-1,y0+1),ty=fy-y0;
    for(let x=0;x<w;x++,at+=4){
      const fx=Math.max(0,Math.min(sw-1,(x+.5)*sw/w-.5)),x0=Math.floor(fx),x1=Math.min(sw-1,x0+1),tx=fx-x0;
      const a=y0*sw+x0,b=y0*sw+x1,cc=y1*sw+x0,dd=y1*sw+x1;
      const lerp=v=>(v[a]*(1-tx)+v[b]*tx)*(1-ty)+(v[cc]*(1-tx)+v[dd]*tx)*ty;
      const m=lerp(skin);if(m<=0)continue;
      let r=o[at]+lerp(delta[0]),g=o[at+1]+lerp(delta[1]),bl=o[at+2]+lerp(delta[2]);
      if(k<.995){
        const cover=delta.coverage?lerp(delta.coverage):0;
        const strength=m*Math.max(cover*.50,unit('smooth')*(1-unit('texture'))*.79);
        const residual=proClamp((lerp(R)-o[at])*.299+(lerp(G)-o[at+1])*.587+(lerp(B)-o[at+2])*.114,-26,26)*strength;
        r+=residual;g+=residual;bl+=residual;
      }
      const Y=.299*r+.587*g+.114*bl;
      if(p.white){
        const t=unit('white')*m,l=Math.max(0,Math.min(255,Y))/255,up=t*75*l*(1-l);
        // Brighten midtones and ease yellow without clipping highlights.
        r+=up;g+=up+t*1.5;bl+=up+t*7;
      }
      o[at]=r;o[at+1]=g;o[at+2]=bl;
    }
  }
  ctx.putImageData(full,left,top);
}
// Restrict pixel copies to the face and a feathered margin.
function proWarpCanvas(c,f,values){
  const {width:w,height:h}=c,b=f.face;
  const x=Math.max(0,Math.floor((b.x-b.rx*1.65)*w)),y=Math.max(0,Math.floor((b.y-b.ry*1.55)*h));
  const W=Math.min(w,Math.ceil((b.x+b.rx*1.65)*w))-x,H=Math.min(h,Math.ceil((b.y+b.ry*1.55)*h))-y;
  if(W<2||H<2)return;
  const local=proLocalFace(f,{x:x/w,y:y/h,w:W/w,h:H/h});
  const ctx=c.getContext('2d',{willReadFrequently:true}),im=ctx.getImageData(x,y,W,H);
  const live=(c===$('canvas')&&draggingTone)||c.dataset.liveWarp==='1';
  proWarp(im.data,W,H,local,values,live);
  ctx.putImageData(im,x,y);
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
    for(const f of faces)proWarpCanvas(c,f,{slim:p.slim/100,vchin:p.vchin/100,eyes:p.eyes/100,nose:p.nose/100});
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
  if(window.localAI){
    const launch=button(body,'生成式精修 · FLUX.2',()=>openPortraitAI(i));
    launch.className='gy-portrait-ai';launch.hidden=true;
    localModelReady().then(ok=>{
      if(!ok||!launch.isConnected)return;
      launch.hidden=false;launch.disabled=!ready||!i.settings.aiFaces?.length;
      launch.title='仅修饰所选人物的面部皮肤，生成后可对比并调整强度';
    });
  }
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
  const fine=Object.entries(src.settings.fine||{});
  syncBeforePro();
  for(const n of selected){
    const i=items[n];if(!i||i===src)continue;
    i.settings.pro={...pro};delete i.settings.proPerson;i.settings.aiAdjust={...ai};
    const own=i.settings.fine||{},next={};
    for(const [key,e] of Object.entries(own))if(Number.isFinite(e.x))next[key]={...e,value:0};
    for(const [key,e] of fine)next[key]={rx:e.rx,ry:e.ry,...next[key],value:e.value};
    i.settings.fine=next;
  }
  schedule();
};
renderPanel();schedule();

// Collect the unpositioned face controls once per subject. Manual regions use
// the original brush pipeline. All jaw displacements share one resampling pass.
const portraitAutoFields={'祛斑祛痘':'blemish','祛痘':'red','祛斑':'spots','祛痣':'mole','祛黑眼圈':'dark','祛眼袋':'bag','质感保留':'retention','祛油光（脸部）':'shine','祛汗珠（脸部）':'sweat',
          '高频增强（脸部）':'high','低频平整（脸部）':'low',
          '中性灰平整':'dodge','质感磨皮':'detail','高低频磨皮（脸部）':'frequency','水润磨皮（脸部）':'moist',
          '脸部肤色统一':'even','肤色美白':'white'};
function portraitStudioPass(c,s){
  const used=new Set(),warps=[];
  const valid=s.aiGeometry===aiGeometry(s),seg=valid&&aiEditedSegment(s);
  if(valid&&s.fine)for(const [n,f] of (s.aiFaces||[]).entries()){
    if(!f?.face)continue;
    const skin={},shape={};
    for(const d of [...fineGroups[G1],...fineGroups[G2],...fineGroups[G3]]){
      const key=n+':'+d.id,e=s.fine[key];
      if(!e||Number.isFinite(e.x)||e.rx!==d.rx||e.ry!==d.ry)continue;
      const name=d.name.replace(/[左右]$/,'');
      if(d.group===G3){
        const field=({'瘦脸':'slim','颧骨':'cheek','下颌':'jaw','V脸':'vchin','短脸':'short','面部轮廓平滑':'contour'})[name];
        if(!field||!f.outline?.length||f.eyes?.length!==2)continue;
        if(e.value)shape[field+(d.side?(d.side==='左'?'L':'R'):'')]=e.value/100;
      }else{
        if(!seg||seg.key!==s.aiGeometry)continue;
        const field=portraitAutoFields[name];
        if(!field)continue;
        skin[field+(d.side?(d.side==='左'?'L':'R'):'')]=e.value;
      }
      used.add(key);
    }
    if(Object.keys(skin).length){
      const {detail=0,moist=0,dodge=0}=skin;
      const frequency=(skin.frequency||0)*(skin.low??50)/50;
      if(skin.blemish!=null){
        skin.red=skin.blemish*(skin.red??100)/100;
        skin.spots=skin.blemish*(skin.spots??100)/100;
        skin.dullness=Math.min(skin.red,skin.spots)*(1-(skin.retention||0)/100);
        skin.blemish=0;
      }
      skin.high=(skin.high??10)*Math.min(1,(skin.frequency||0)/50);
      // Blemish retention must not silently override a separate smoothing pass.
      skin.smooth=100*(1-(1-detail/100)*(1-Math.min(100,frequency)/100)*(1-moist/100)*(1-dodge/100));
      skin.texture??=(detail*.70+frequency*.36+moist*.2+dodge*.94)*100/Math.max(1,detail+frequency+moist+dodge);
      skin.even=Math.min(100,(skin.even||0)+frequency*.45+moist*.5);
      skin.white=Math.min(100,(skin.white||0)+moist*.37);
      proApplySkin(c,s,skin,seg,[f]);
    }
    if(Object.keys(shape).length)warps.push([f,shape]);
  }
  return {used,reshape(){
    if(!warps.length)return;
    for(const [face,shape] of warps)proWarpCanvas(c,face,shape);
  }};
}
