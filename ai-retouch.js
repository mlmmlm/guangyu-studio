// Local inference using the bundled MediaPipe models.
const aiCache=new WeakMap(), aiJobs=new WeakMap();
let aiRuntime,aiFace,aiSegment,aiHair,aiHands,aiPose,aiBodyRuntime,aiStatus='未加载模型';
const aiAsset=p=>new URL('./assets/ai/'+p,document.baseURI).href;
const aiGeometry=s=>String(s.rotation||0)+'/'+(s.crop||'original')+(s.crop==='free'?JSON.stringify(s.cropBox):'');
async function aiInit(){
  if(!aiRuntime)aiRuntime=(async()=>{
    const v=window.LumaVision;
    if(!v)throw Error('模型运行组件未加载');
    const files=await v.FilesetResolver.forVisionTasks(aiAsset('wasm'));
    aiFace=await v.FaceLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetPath:aiAsset('face_landmarker.task'),delegate:'CPU'},
      runningMode:'IMAGE',numFaces:12,outputFaceBlendshapes:true
    });
    aiSegment=await v.ImageSegmenter.createFromOptions(files,{
      baseOptions:{modelAssetPath:aiAsset('selfie_multiclass.tflite'),delegate:'CPU'},
      runningMode:'IMAGE',outputCategoryMask:true,outputConfidenceMasks:false
    });
    try{
      aiHair=await v.ImageSegmenter.createFromOptions(files,{
        baseOptions:{modelAssetPath:aiAsset('hair_segmenter.tflite'),delegate:'CPU'},
        runningMode:'IMAGE',outputCategoryMask:false,outputConfidenceMasks:true
      });
    }catch(e){console.warn('Hair refinement unavailable:',e)}
  })().catch(e=>{aiRuntime=null;throw e});
  return aiRuntime;
}
async function aiBodyInit(){
  if(!aiBodyRuntime)aiBodyRuntime=(async()=>{
    const files=await window.LumaVision.FilesetResolver.forVisionTasks(aiAsset('wasm'));
    const v=window.LumaVision;
    aiPose=await v.PoseLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetPath:aiAsset('pose_landmarker_lite.task'),delegate:'CPU'},runningMode:'IMAGE',numPoses:6
    });
    aiHands=await v.HandLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetPath:aiAsset('hand_landmarker.task'),delegate:'CPU'},runningMode:'IMAGE',numHands:8
    });
  })().catch(e=>{aiBodyRuntime=null;throw e});
  return aiBodyRuntime;
}
function aiHandBox(points){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
  return {x:(l+r)/2,y:(t+b)/2,rx:Math.max(.005,(r-l)/2),ry:Math.max(.005,(b-t)/2)};
}
function aiBodyRegions(input,faces){
  const poses=aiPose.detect(input).landmarks||[];
  const hands=aiHands.detect(input).landmarks||[];
  const clean=p=>({x:aiClamp(p.x),y:aiClamp(p.y),v:Math.max(0,Math.min(1,p.visibility??1))});
  if(!faces.length){
    // A cropped hand or a person seen from behind can still have valid landmarks.
    const pose=poses.slice().sort((a,b)=>b.reduce((s,p)=>s+(p.visibility||0),0)-a.reduce((s,p)=>s+(p.visibility||0),0))[0];
    if(!pose&&!hands.length)return [];
    return [{pose:(pose||[]).map(clean),hands:hands.map(h=>{
      const points=h.map(clean);return {points,box:aiHandBox(points)};
    })}];
  }
  const result=faces.map(()=>({pose:[],hands:[]}));
  const nearest=(x,y,centers)=>centers.reduce((best,p,n)=>{
    const dist=(p.x-x)**2+(p.y-y)**2;return dist<best.dist?{n,dist}:best;
  },{n:-1,dist:Infinity});
  for(const pose of poses){
    const p=pose.map(clean),head=p[0];if(!head||head.v<.3||!faces.length)continue;
    const match=nearest(head.x,head.y,faces.map(f=>f.face));
    if(match.dist<.12)result[match.n].pose=p;
  }
  for(const hand of hands){
    const points=hand.map(clean),box=aiHandBox(points),wrist=points[0];
    if(!faces.length)continue;
    let match=nearest(box.x,box.y,faces.map(f=>f.face));
    let best=Infinity;
    result.forEach((entry,n)=>{
      for(const id of [15,16])if(entry.pose[id]?.v>.35){
        const q=entry.pose[id],dist=(q.x-wrist.x)**2+(q.y-wrist.y)**2;
        if(dist<best&&dist<.04){best=dist;match={n,dist}}
      }
    });
    if(match.n>=0&&(best<Infinity||match.dist<.16))result[match.n].hands.push({points,box});
  }
  return result;
}
const aiClamp=v=>Math.max(0,Math.min(1,v));
function aiBox(points,ids){
  const p=ids.map(n=>points[n]).filter(Boolean);
  if(!p.length)return null;
  const xs=p.map(v=>v.x),ys=p.map(v=>v.y);
  const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
  return {x:(l+r)/2,y:(t+b)/2,rx:Math.max(.004,(r-l)/2),ry:Math.max(.004,(b-t)/2)};
}
const aiSets={
  face:[10,152,234,454], jaw:[172,136,150,149,176,148,152,377,400,378,379,365,397],
  nose:[1,2,4,5,6,19,94,168,197,195,98,327],
  lips:[61,291,0,17,13,14,78,308],
  eyes:[[33,133,159,145,160,144],[263,362,386,374,385,380]],
  brows:[[70,63,105,66,107],[336,296,334,293,300]],
  cheeks:[[50,101,205,187],[280,330,425,411]],
  outline:[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
};
function aiFaceRegions(points){
  const out={face:aiBox(points,aiSets.face),jaw:aiBox(points,aiSets.jaw),nose:aiBox(points,aiSets.nose),lips:aiBox(points,aiSets.lips)};
  for(const type of ['eyes','brows','cheeks']){
    out[type]=aiSets[type].map(ids=>aiBox(points,ids)).filter(Boolean).sort((a,b)=>a.x-b.x);
  }
  out.noseBase=[98,2,327].map(n=>({x:points[n].x,y:points[n].y}));
  out.outline=aiSets.outline.map(n=>({x:points[n].x,y:points[n].y}));
  const polygon=ids=>ids.map(n=>points[n]).filter(Boolean).map(p=>({x:p.x,y:p.y}));
  const eyeIds=[[33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],
    [263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249]];
  const irisIds=[[468,469,470,471,472],[473,474,475,476,477]];
  out.eyeOutlines=eyeIds.map(polygon);
  out.irises=irisIds.map(ids=>aiBox(points,ids));

  out.lipOutline=[61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146].map(n=>({x:points[n].x,y:points[n].y}));
  out.mouth=[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95].map(n=>({x:points[n].x,y:points[n].y}));
  return out;
}
// MediaPipe single-channel category masks require aligned scanlines.
function aiAlignedImage(source,limit){
  const k=Math.min(1,limit/Math.max(source.width,source.height));
  const w=4*Math.max(1,Math.round(source.width*k/4)),h=Math.max(1,Math.round(source.height*k));
  if(source.width===w&&source.height===h)return source;
  const c=newCanvas(w,h);c.getContext('2d').drawImage(source,0,0,w,h);
  return c;
}
async function aiAnalyze(i,force=false){
  if(!i)return;
  const key=aiGeometry(i.settings);
  if(!force&&aiCache.get(i)?.key===key&&i.settings.aiGeometry===key)return;
  if(aiJobs.has(i))return aiJobs.get(i);
  const job=(async()=>{
    aiStatus='正在加载并分析…';if(current()===i)renderPanel();
    try{
      await aiInit();
      if(aiGeometry(i.settings)!==key)return;
      const input=aiAlignedImage(geometry(i.img,i.settings,1536),1536);
      const resultFace=aiFace.detect(input),faces=resultFace.faceLandmarks||[];
      const segmentation=aiSegment.segment(input);
      const mask=segmentation.categoryMask;
      if(!mask)throw Error('未返回人物分割');
      const mw=mask.width,mh=mask.height,labels=new Uint8Array(mask.getAsUint8Array());
      segmentation.close();
      // The hair model is intended for close, single-person portraits.
      if(aiHair&&faces.length===1){
        try{
          const hairResult=aiHair.segment(input),hair=hairResult.confidenceMasks?.[1];
          if(hair){
            const confidence=hair.getAsFloat32Array(),hw=hair.width,hh=hair.height;
            for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){
              const n=y*mw+x,label=labels[n],hx=Math.min(hw-1,Math.floor((x+.5)*hw/mw)),hy=Math.min(hh-1,Math.floor((y+.5)*hh/mh));
              if((label===0||label===5)&&confidence[hy*hw+hx]>.8)labels[n]=1;
            }
          }
          hairResult.close();
        }catch(e){console.warn('Hair refinement skipped:',e)}
      }
      if(aiGeometry(i.settings)!==key)return;
      const regions=faces.map((landmarks,index)=>{
        const region=aiFaceRegions(landmarks);
        const scores=resultFace.faceBlendshapes?.[index]?.categories;
        if(scores){
          // Blendshapes follow anatomical left/right. The first eye
          // contour in the face mesh is the subject's right eye.
          region.blink=['eyeBlinkRight','eyeBlinkLeft'].map(name=>scores.find(s=>s.categoryName===name)?.score??0);
        }
        return region;
      }).sort((a,b)=>b.face.rx*b.face.ry-a.face.rx*a.face.ry);
      const s=i.settings;
      if(s.aiGeometry&&s.aiGeometry!==key)delete s.aiMaskStrokes;
      try{
        await aiBodyInit();
        if(aiGeometry(i.settings)!==key)return;
        s.aiBody=aiBodyRegions(input,regions);
      }catch(e){console.warn('Body landmarks unavailable:',e);delete s.aiBody}
      if(i.settings!==s||aiGeometry(s)!==key)return;
      s.aiFaces=regions;
      aiCache.set(i,{key,w:mw,h:mh,labels});
      s.aiGeometry=key;
      // Preserve existing edits when the same geometry is analyzed again.
      if(!s.people?.length){
        s.people=regions.map((f,n)=>({name:'人物 '+(n+1),x:f.face.x,y:f.face.y,zones:{}}));
        if(!s.people.length)delete s.people;
        s.personIndex=0;s.zones=s.people?.[0]?.zones||{};
      }else if(!Object.keys(s.fine||{}).length&&regions.length){
        s.people=regions.map((f,n)=>({name:'人物 '+(n+1),x:f.face.x,y:f.face.y,zones:s.people[n]?.zones||{}}));
        s.personIndex=0;s.zones=s.people[0].zones;
      }
      if(!s.fineScales)s.fineScales=[];
      regions.forEach((f,n)=>{
        const u=Math.min(input.width,input.height);
        s.fineScales[n]=Math.max(5,Math.min(60,Math.round(f.face.rx*input.width/u*100)));
      });
      aiStatus='分析完成 · '+regions.length+' 张人脸';
      if(current()===i){renderPanel();schedule();toast(aiStatus)}
    }catch(e){
      aiStatus='分析失败，请检查本地模型并重试';
      console.error('Local AI analysis:',e);
      if(current()===i){renderPanel();toast(aiStatus)}
    }
  })();
  aiJobs.set(i,job);
  try{await job}finally{
    aiJobs.delete(i);
    if(current()===i){
      renderPanel();
      if(aiGeometry(i.settings)!==key)schedule();
    }
  }
}
// Face-aware positions are used until the user manually places a region.
const aiOriginalBounds=fineBounds;
fineBounds=function(c,s,d,key,e){
  if(Number.isFinite(e?.x))return aiOriginalBounds(c,s,d,key,e);
  if(s.aiGeometry!==aiGeometry(s))return aiOriginalBounds(c,s,d,key,e);
  const n=Number(key.split(':')[0])||0,f=s.aiFaces?.[n];
  if(!f?.face)return aiOriginalBounds(c,s,d,key,e);
  let box=f.face;
  const name=d.name,side=name.endsWith('右')?1:0;
  if(d.group===G6&&!d.side&&/红血丝|眼白|眼镜|红眼/.test(name)&&f.eyes?.length===2){
    const [a,b]=f.eyes,l=Math.min(a.x-a.rx,b.x-b.rx),r=Math.max(a.x+a.rx,b.x+b.rx);
    box={x:(l+r)/2,y:(a.y+b.y)/2,rx:(r-l)/2,ry:Math.max(a.ry,b.ry)*1.4};
  }else if(/眼|眼睛|眼白|眼镜/.test(name)||d.group===G6){
    box=f.eyes[side]||box;
    if(/眼周|眼袋|黑眼圈/.test(name))box={...box,y:box.y+box.ry*.8,rx:box.rx*1.25,ry:box.ry*1.4};
  }else if(/眉/.test(name)){box=f.brows[side]||box}
  else if(name==='祛鼻孔瑕疵'&&f.nose){
    const n=f.nose;box={...n,y:n.y+.84*n.ry,rx:n.rx*1.23,ry:n.ry*.5};
  }else if(/鼻/.test(name)){box=f.nose||box}
  else if(/唇|嘴|牙|龈|人中/.test(name)){box=f.lips||box}
  else if(/脸颊|颧|法令/.test(name)){box=f.cheeks[side]||box}
  else if(/下颌|下巴|颌面|木偶/.test(name)){box=f.jaw||box}
  else if(d.group===G8||d.group===G9||d.group===G10||d.group===G11||/身体|颈纹|锁骨/.test(name)){
    return aiOriginalBounds(c,s,d,key,e);
  }else if(d.group===G3&&d.x!==0){
    const b=f.face;box={x:b.x+Math.sign(d.x)*b.rx*.72,y:b.y+d.y*b.rx,rx:b.rx*.4,ry:b.ry*.42};
  }
  const u=Math.min(c.width,c.height)*(s.fineScales?.[n]||20)/100;
  const defaultSize=box===f.face;
  return {x:box.x*c.width,y:box.y*c.height,
    rx:Math.max(3,(e?.rx??d.rx)*(defaultSize?u:box.rx*c.width/d.rx)),
    ry:Math.max(3,(e?.ry??d.ry)*(defaultSize?u:box.ry*c.height/d.ry))};
};
const aiFields=[
  ['smooth','皮肤柔化',0,100],['acne','局部瑕疵淡化',0,100],['tone','肤色提亮',-50,50],
  ['hairHue','发色偏移',-180,180],['hairSat','发色饱和度',-50,50],
  ['clothSat','服装饱和度',-50,50],['clothLight','服装亮度',-50,50],['lip','唇色浓度',0,100]
];
function safeAIAdjust(a){
  return Object.fromEntries(aiFields.map(([k,,lo,hi])=>[k,Number.isFinite(a?.[k])?Math.max(lo,Math.min(hi,a[k])):0]));
}
function aiHue(r,g,b,shift,sat){
  const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
  if(delta<.01)return [r,g,b];
  let h=max===r?((g-b)/delta)%6:max===g?(b-r)/delta+2:(r-g)/delta+4;
  h=(h*60+shift+360)%360;
  const chroma=delta*Math.max(0,1+sat/100),x=chroma*(1-Math.abs((h/60)%2-1)),m=(max+min)/2-chroma/2;
  const v=h<60?[chroma,x,0]:h<120?[x,chroma,0]:h<180?[0,chroma,x]:h<240?[0,x,chroma]:h<300?[x,0,chroma]:[chroma,0,x];
  return v.map(n=>Math.max(0,Math.min(255,n+m)));
}
function aiApply(c,s){
  const a=s.aiAdjust;if(!a||!aiFields.some(([k])=>a[k]))return;
  const seg=aiEditedSegment(s);
  if(!seg||seg.key!==aiGeometry(s))return;
  const ctx=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height;
  const faceSkin=(s.aiFaces||[]).some(f=>f?.face);
  if(faceSkin&&(a.smooth||a.acne)){
    for(const [j,f] of s.aiFaces.entries())if(f?.face){
      const pro=s.proPerson==null||s.proPerson===j?s.pro||{}:{};
      const fine=d=>s.fine?.[j+':'+fineGroups[d[0]].find(x=>x.name===d[1]).id]?.value||0;
      const smooth=Math.max(0,(a.smooth||0)-Math.max(pro.smooth||0,fine([G2,'质感磨皮']),fine([G2,'高低频磨皮（脸部）'])));
      const blemish=Math.max(0,(a.acne||0)-Math.max(pro.blemish||0,fine([G1,'祛斑祛痘'])));
      if(smooth||blemish)proApplySkin(c,s,{smooth,blemish,texture:63},seg,[f]);
    }
  }
  const otherAdjustments=aiFields.some(([k])=>k!=='smooth'&&k!=='acne'&&a[k]);
  const needsSkin=(a.smooth||a.acne)&&(!faceSkin||seg.labels.includes(2));
  if(!otherAdjustments&&!needsSkin)return;
  const im=ctx.getImageData(0,0,w,h),d=im.data;
  const lips=(s.aiFaces||[]).map(f=>f.lips).filter(Boolean);
  const eyes=(s.aiFaces||[]).flatMap(f=>[...(f.eyes||[]),...(f.brows||[])]);
  function inBox(x,y,b,scale=1){return ((x-b.x)/(b.rx*scale))**2+((y-b.y)/(b.ry*scale))**2<1}
  function inPolygon(x,y,poly){
    let inside=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const a=poly[i],b=poly[j];
      if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    }
    return inside;
  }
  if(needsSkin){
    const faces=s.aiFaces||[];
    const faceWidth=faces[0]?.face?.rx*2*w||w*.35;
    skinRetouchImageData(im,(a.smooth||0)/100,(a.acne||0)/100,(x,y)=>{
      const mx=Math.min(seg.w-1,Math.floor(x*seg.w/w)),my=Math.min(seg.h-1,Math.floor(y*seg.h/h));
      const label=seg.labels[my*seg.w+mx];
      if(label!==2&&label!==3)return 0;
      if(label===3&&faceSkin)return 0;
      if(label===3&&(lips.some(z=>inBox(x/w,y/h,z,1.3))||eyes.some(z=>inBox(x/w,y/h,z,1.5))))return 0;
      return 1;
    },faceWidth);
    if(!otherAdjustments){ctx.putImageData(im,0,0);return}
  }
  for(let y=0,n=0;y<h;y++)for(let x=0;x<w;x++,n+=4){
    const mx=Math.min(seg.w-1,Math.floor(x*seg.w/w)),my=Math.min(seg.h-1,Math.floor(y*seg.h/h));
    const label=seg.labels[my*seg.w+mx];
    const originalR=d[n],originalG=d[n+1],originalB=d[n+2];
    let r=originalR,g=originalG,b=originalB;
    if(label===2||label===3){
      const nx=x/w,ny=y/h;
      const protectedArea=label===3&&(lips.some(z=>inBox(nx,ny,z,1.15))||eyes.some(z=>inBox(nx,ny,z,1.35)));
      if(!protectedArea){
        const t=(a.tone||0)*.35;r+=t;g+=t;b+=t;
      }
    }
    if(label===1&&(a.hairHue||a.hairSat)){
      [r,g,b]=aiHue(r,g,b,a.hairHue||0,a.hairSat||0);
    }
    if(label===4&&(a.clothSat||a.clothLight)){
      [r,g,b]=aiHue(r,g,b,0,a.clothSat||0);const t=(a.clothLight||0)*.45;r+=t;g+=t;b+=t;
    }
    if(a.lip&&lips.some(z=>inBox(x/w,y/h,z,1.05))&&
      (s.aiFaces||[]).some(f=>f.lips&&inBox(x/w,y/h,f.lips,1.05)&&
        (!f.lipOutline||inPolygon(x/w,y/h,f.lipOutline))&&(!f.mouth||!inPolygon(x/w,y/h,f.mouth)))){
      const k=a.lip/100*.24;r+=k*(200-r);g+=k*(65-g);b+=k*(85-b);
    }
    // Interpolate category boundaries when enlarging the model mask.
    const fx=Math.max(0,Math.min(seg.w-1,(x+.5)*seg.w/w-.5)),fy=Math.max(0,Math.min(seg.h-1,(y+.5)*seg.h/h-.5));
    const x0=Math.floor(fx),y0=Math.floor(fy),x1=Math.min(seg.w-1,x0+1),y1=Math.min(seg.h-1,y0+1),tx=fx-x0,ty=fy-y0;
    const same=(xx,yy)=>seg.labels[yy*seg.w+xx]===label?1:0;
    const alpha=(same(x0,y0)*(1-tx)+same(x1,y0)*tx)*(1-ty)+(same(x0,y1)*(1-tx)+same(x1,y1)*tx)*ty;
    d[n]=originalR+(r-originalR)*alpha;d[n+1]=originalG+(g-originalG)*alpha;d[n+2]=originalB+(b-originalB)*alpha;
  }
  ctx.putImageData(im,0,0);
}
const aiImageCache=new WeakMap();
const aiEditedCache=new WeakMap();
let aiMaskVisible=false,aiMaskOpen=false,aiMaskClass=1,aiMaskRadius=.03,aiMaskErase=false,aiDrawing=null;
const aiClassNames=['背景','头发','身体皮肤','面部皮肤','衣物','其他'];
function aiEditedSegment(s){
  const base=aiImageCache.get(s);if(!base)return null;
  const strokes=s.aiMaskStrokes||[];
  if(!strokes.length)return base;
  const old=aiEditedCache.get(s);
  if(old?.base===base&&old.count===strokes.length)return old.seg;
  const incremental=old?.base===base&&old.count<strokes.length;
  const labels=new Uint8Array(incremental?old.seg.labels:base.labels);
  for(const p of strokes.slice(incremental?old.count:0)){
    const x=p.x*base.w,y=p.y*base.h,r=p.r*Math.min(base.w,base.h);
    for(let yy=Math.max(0,Math.floor(y-r));yy<Math.min(base.h,y+r);yy++)
      for(let xx=Math.max(0,Math.floor(x-r));xx<Math.min(base.w,x+r);xx++){
        if((xx-x)**2+(yy-y)**2>r*r)continue;
        const n=yy*base.w+xx;labels[n]=p.erase?base.labels[n]:p.label;
      }
  }
  const seg={...base,labels};aiEditedCache.set(s,{base,count:strokes.length,seg});return seg;
}
const beforeAIImageRender=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){
  beforeAIImageRender(c,img,s,limit,raw);
  if(!raw)aiApply(c,s);
};
const beforeAIAnalyze=aiAnalyze;
// Associate masks with settings, including after undo or project restoration.
aiAnalyze=async function(i,force=false){
  await beforeAIAnalyze(i,force);
  const seg=aiCache.get(i);
  if(seg&&seg.key===aiGeometry(i.settings)){
    aiImageCache.set(i.settings,seg);
    if(current()===i)schedule();
  }
};
const safeBeforeAI=safeSettings;
safeSettings=function(s){
  const out=safeBeforeAI(s);out.aiAdjust=safeAIAdjust(s?.aiAdjust);
  if(Array.isArray(s?.aiBody))out.aiBody=s.aiBody.slice(0,12).map(entry=>{
    const point=p=>({x:aiClamp(Number(p.x)||0),y:aiClamp(Number(p.y)||0),v:aiClamp(Number(p.v)||0)});
    return {pose:(entry.pose||[]).slice(0,33).map(point),hands:(entry.hands||[]).slice(0,4).map(hand=>{
      const points=(hand.points||[]).slice(0,21).map(point);
      return points.length?{points,box:aiHandBox(points)}:null;
    }).filter(Boolean)};
  });
  if(Array.isArray(s?.aiFaces))out.aiFaces=s.aiFaces.slice(0,12).filter(f=>f?.face).map(f=>{
    const box=b=>b&&[b.x,b.y,b.rx,b.ry].every(Number.isFinite)?{x:aiClamp(b.x),y:aiClamp(b.y),rx:Math.max(.004,Math.min(1,b.rx)),ry:Math.max(.004,Math.min(1,b.ry))}:null;
    const poly=p=>Array.isArray(p)?p.slice(0,50).filter(v=>Number.isFinite(v?.x)&&Number.isFinite(v?.y)).map(v=>({x:aiClamp(v.x),y:aiClamp(v.y)})):undefined;
    return {blink:Array.isArray(f.blink)&&f.blink.length===2&&f.blink.every(Number.isFinite)?f.blink.map(aiClamp):undefined,face:box(f.face),outline:poly(f.outline),jaw:box(f.jaw),nose:box(f.nose),noseBase:poly(f.noseBase),lips:box(f.lips),lipOutline:poly(f.lipOutline),mouth:poly(f.mouth),
      eyes:(f.eyes||[]).slice(0,2).map(box),brows:(f.brows||[]).slice(0,2).map(box),cheeks:(f.cheeks||[]).slice(0,2).map(box),
      eyeOutlines:(f.eyeOutlines||[]).slice(0,2).map(poly),irises:(f.irises||[]).slice(0,2).map(box)};
  });
  if(typeof s?.aiGeometry==='string')out.aiGeometry=s.aiGeometry;
  if(Array.isArray(s?.aiMaskStrokes))out.aiMaskStrokes=s.aiMaskStrokes.slice(0,2000).filter(p=>
    p&&[p.x,p.y,p.r,p.label].every(Number.isFinite)).map(p=>({
      x:aiClamp(p.x),y:aiClamp(p.y),r:Math.max(.005,Math.min(.15,p.r)),
      label:Math.max(0,Math.min(5,Math.round(p.label))),erase:!!p.erase
    }));
  return out;
};
const beforeAIPanel=renderPanel;
let aiPanelOpen=false;
renderPanel=function(){
  beforeAIPanel();
  if(!['portrait','cos','clothes'].includes(rail))return;
  const i=current(),p=$('panel'),box=document.createElement('details');box.className='feature-card ai-panel';box.open=aiPanelOpen;
  const title=document.createElement('summary');title.textContent='AI 自动精修';box.append(title);p.prepend(box);
  box.ontoggle=()=>aiPanelOpen=box.open;
  const body=document.createElement('div');body.className='feature-body';box.append(body);
  if(!i){sectionNote(body,'请先导入照片。');return}
  const ready=aiCache.get(i)?.key===aiGeometry(i.settings);
  sectionNote(body,aiJobs.has(i)?'正在分析照片…':ready?'本地分析完成 · '+(i.settings.aiFaces?.length||0)+' 张人脸':'尚未分析当前照片');
  toolButtons(body,[
    ['分析 / 重新分析',()=>{aiPanelOpen=true;aiAnalyze(i,true)}],
    ['自然精修',()=>{
      if(!ready){toast('请先分析照片');return}
      snapshot();i.settings.aiAdjust={...safeAIAdjust(i.settings.aiAdjust),smooth:28,acne:35,tone:5};
      clearPreset(i);mode='edit';renderPanel();schedule();
    }],
    ['Coser 色彩',()=>{
      if(!ready){toast('请先分析照片');return}
      snapshot();i.settings.aiAdjust={...safeAIAdjust(i.settings.aiAdjust),hairSat:12,clothSat:10,lip:25};
      clearPreset(i);mode='edit';renderPanel();schedule();
    }],
    ['自然轮廓',()=>{
      if(!ready||!i.settings.aiFaces?.length){toast('请先分析含人脸的照片');return}
      const d=fineGroups[G3].find(v=>v.name==='小脸');if(!d)return;
      snapshot();if(!i.settings.fine)i.settings.fine={};
      i.settings.aiFaces.forEach((f,n)=>{
        const key=n+':'+d.id,old=i.settings.fine[key]||{};
        i.settings.fine[key]={...old,value:12,rx:old.rx??d.rx,ry:old.ry??d.ry};
      });
      clearPreset(i);mode='edit';renderPanel();schedule();
    }],
    ['重置 AI 效果',()=>{snapshot();i.settings.aiAdjust=safeAIAdjust();clearPreset(i);renderPanel();schedule()}]
  ]);
  const a=safeAIAdjust(i.settings.aiAdjust);
  for(const [k,name,min,max] of aiFields)control(body,'ai-'+k,name,min,max,a[k],v=>{
    if(!i.settings.aiAdjust)i.settings.aiAdjust=safeAIAdjust();
    i.settings.aiAdjust[k]=v;clearPreset(i);mode='edit';
  });
  const maskBox=document.createElement('details');maskBox.className='tool-section';const maskTitle=document.createElement('summary');
  maskTitle.textContent='分割预览与修正';maskBox.append(maskTitle);body.append(maskBox);
  const select=document.createElement('select');select.setAttribute('aria-label','画笔分区');
  aiClassNames.forEach((name,n)=>{const o=document.createElement('option');o.value=n;o.textContent=name;select.append(o)});
  select.value=aiMaskClass;select.onchange=()=>{aiMaskClass=Number(select.value);schedule()};maskBox.append(select);
  toolButtons(maskBox,[
    [aiMaskVisible?'隐藏分割':'显示分割',()=>{aiMaskVisible=!aiMaskVisible;aiMaskOpen=true;renderPanel();schedule()}],
    ['涂抹分区',()=>{if(!ready){toast('请先分析照片');return}aiMaskErase=false;aiMaskVisible=true;aiMaskOpen=true;tool='aiMask';mode='edit';renderPanel();schedule()}],
    ['恢复原分区',()=>{if(!ready)return;aiMaskErase=true;aiMaskVisible=true;aiMaskOpen=true;tool='aiMask';mode='edit';renderPanel();schedule()}],
    ['结束画笔',()=>{tool='none';updateButtons()}],
    ['清除修正',()=>{snapshot();delete i.settings.aiMaskStrokes;tool='none';renderPanel();schedule()}]
  ]);
  control(maskBox,'ai-mask-radius','画笔大小',1,15,Math.round(aiMaskRadius*100),v=>aiMaskRadius=v/100,false);
  maskBox.open=aiMaskOpen;maskBox.ontoggle=()=>aiMaskOpen=maskBox.open;
  sectionNote(body,'人物区域由模型估计。彩色假发、浓妆和遮挡可能影响定位，可用各项目的「定位」手动修正。');
};
const addImageBeforeAI=addImage;
addImage=function(img,src,name){
  addImageBeforeAI(img,src,name);
  const i=items[items.length-1];setTimeout(()=>aiAnalyze(i),300);
};
// Rebuild masks after reopening a project or changing crop/rotation.
const scheduleBeforeAI=schedule;
let aiTimer;
schedule=function(){
  scheduleBeforeAI();
  const i=current();if(!i)return;
  const key=aiGeometry(i.settings);
  if(i.settings.aiGeometry===key&&aiCache.get(i)?.key===key){aiImageCache.set(i.settings,aiCache.get(i));return}
  if(!aiJobs.has(i)){
    clearTimeout(aiTimer);aiTimer=setTimeout(()=>{if(current()===i&&(aiCache.get(i)?.key!==aiGeometry(i.settings)||i.settings.aiGeometry!==aiGeometry(i.settings)))aiAnalyze(i)},450);
  }
};

function aiMaskOverlay(){
  if(!aiMaskVisible||!['portrait','cos','clothes'].includes(rail)||mode!=='edit')return;
  const i=current(),seg=i&&aiEditedSegment(i.settings),c=$('canvas');
  if(!seg||!c.width||seg.key!==aiGeometry(i.settings))return;
  const small=document.createElement('canvas');small.width=seg.w;small.height=seg.h;
  const sc=small.getContext('2d'),im=sc.createImageData(seg.w,seg.h);
  for(let n=0;n<seg.labels.length;n++){
    if(seg.labels[n]!==aiMaskClass)continue;
    im.data[n*4]=40;im.data[n*4+1]=190;im.data[n*4+2]=255;im.data[n*4+3]=105;
  }
  sc.putImageData(im,0,0);c.getContext('2d').drawImage(small,0,0,c.width,c.height);
}
function aiPolyWeight(poly,x,y,w,h,feather=2){
  if(!poly||poly.length<3)return 0;
  let inside=false,dist=Infinity;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    const ax=(a.x-x)*w,ay=(a.y-y)*h,bx=(b.x-x)*w,by=(b.y-y)*h;
    const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));
    dist=Math.min(dist,Math.hypot(ax+t*dx,ay+t*dy));
  }
  return skinRamp(-feather,feather,inside?dist:-dist);
}
function aiFineWeight(s,d,c){
  const seg=aiEditedSegment(s);
  if(!seg||seg.key!==aiGeometry(s)||![G1,G2,G5,G6,G7,G8,G9,G10].includes(d.group))return null;
  const protectSkin=[G1,G2].includes(d.group)&&
    ['smooth','wrinkle','textureSmooth','frequencySmooth','moisture','blemish','spots','redness'].includes(d.op)&&
    !/眼|唇|鼻孔/.test(d.name);
  const noses=protectSkin?(s.aiFaces||[]).map(f=>f.nose).filter(Boolean):[];
  const features=protectSkin?(s.aiFaces||[]).flatMap(f=>[...(f.eyes||[]),...(f.brows||[]),f.lips].filter(Boolean)):[];
  const allowed=d.group===G8?(d.op==='flyaway'?[0,1,5]:d.op==='partFill'?[1,3,5]:[1]):[G9,G10].includes(d.group)?[2,3]:d.group===G7&&/眉/.test(d.name)?[1,2,3,5]:[G5,G6].includes(d.group)?[2,3,5]:
    /胡须|体毛/.test(d.name)?[1,2,3]:/眼|唇|鼻孔/.test(d.name)?[2,3,5]:[2,3];
  return (x,y,r=128,g=128,b=128)=>{
    const nx=x/c.width,ny=y/c.height;
    const xx=Math.max(0,Math.min(seg.w-1,(x+.5)*seg.w/c.width-.5));
    const yy=Math.max(0,Math.min(seg.h-1,(y+.5)*seg.h/c.height-.5));
    const x0=Math.floor(xx),y0=Math.floor(yy),x1=Math.min(seg.w-1,x0+1),y1=Math.min(seg.h-1,y0+1);
    const tx=xx-x0,ty=yy-y0,has=(a,b)=>allowed.includes(seg.labels[b*seg.w+a])?1:0;
    let weight=(has(x0,y0)*(1-tx)+has(x1,y0)*tx)*(1-ty)+(has(x0,y1)*(1-tx)+has(x1,y1)*tx)*ty;
    for(const n of noses){
      const q=((nx-n.x)/(n.rx*1.3))**2+((ny-n.y-.84*n.ry)/(n.ry*.51))**2;
      weight*=skinRamp(.68,1.5,q);
    }
    // A nostril repair may reduce isolated hairs, never lift the dark aperture.
    if(d.name==='祛鼻孔瑕疵')weight*=skinRamp(48,115,.299*r+.587*g+.114*b);
    for(const f of features){
      const dist=((nx-f.x)/f.rx)**2+((ny-f.y)/f.ry)**2;
      weight*=skinRamp(1.5,3.5,dist);
    }
    if(d.group===G8&&['flyaway','partFill'].includes(d.op)){
      const ix=Math.round(xx),iy=Math.round(yy),rad=Math.max(2,Math.round(seg.w*.012));
      let near=false;
      for(let a=-rad;a<=rad&&!near;a+=rad)for(let b=-rad;b<=rad;b+=rad){
        const px=ix+a,py=iy+b;
        if(px>=0&&px<seg.w&&py>=0&&py<seg.h&&seg.labels[py*seg.w+px]===1){near=true;break}
      }
      if(!near)weight=0;
    }
    const faces=s.aiFaces||[];
    if(d.group===G6&&/亮眼|红血丝|眼白|红眼/.test(d.name)){
      let eye=0,iris=0;
      for(const f of faces){
        for(const p of f.eyeOutlines||[])eye=Math.max(eye,aiPolyWeight(p,nx,ny,c.width,c.height));
        for(const z of f.irises||[])if(z){
          const rad=Math.sqrt(((nx-z.x)/z.rx)**2+((ny-z.y)/z.ry)**2);
          iris=Math.max(iris,1-skinRamp(.82,1.18,rad));
        }
      }
      if(eye>0||iris>0)weight*=/亮眼|红眼/.test(d.name)?iris*eye:eye*(1-iris);
      else if(faces.some(f=>f.eyeOutlines?.length))weight=0;
    }
    if((d.group===G7&&/唇妆/.test(d.name))||(d.group===G5&&/牙齿/.test(d.name))){
      let region=0;
      for(const f of faces){
        if(d.group===G5)region=Math.max(region,aiPolyWeight(f.mouth,nx,ny,c.width,c.height));
        else region=Math.max(region,aiPolyWeight(f.lipOutline,nx,ny,c.width,c.height)*(1-aiPolyWeight(f.mouth,nx,ny,c.width,c.height)));
      }
      if(faces.some(f=>f.lipOutline))weight*=region;
      if(d.group===G5){
        const lum=.2126*r+.7152*g+.0722*b,chroma=Math.max(r,g,b)-Math.min(r,g,b);
        weight*=skinRamp(65,135,lum)*(1-skinRamp(28,70,chroma));
      }
    }
    return weight;
  };
}
const previewBeforeAIOverlay=renderPreview;
renderPreview=function(){previewBeforeAIOverlay();aiMaskOverlay()};
function aiPaint(p){
  const i=current();if(!i||aiCache.get(i)?.key!==aiGeometry(i.settings))return;
  if(!i.settings.aiMaskStrokes)i.settings.aiMaskStrokes=[];
  const strokes=i.settings.aiMaskStrokes;if(strokes.length>=2000){toast('画笔修正已达到上限');return}
  strokes.push({x:p.x,y:p.y,r:aiMaskRadius,label:aiMaskClass,erase:aiMaskErase});schedule();
}
canvasEl.addEventListener('pointerdown',e=>{
  if(tool!=='aiMask'||!current()||mode==='original')return;
  snapshot();const p=point(e);aiDrawing={id:e.pointerId,p};canvasEl.setPointerCapture(e.pointerId);aiPaint(p);
});
canvasEl.addEventListener('pointermove',e=>{
  if(!aiDrawing||aiDrawing.id!==e.pointerId)return;
  const p=point(e),old=aiDrawing.p,dist=Math.hypot(p.x-old.x,p.y-old.y);
  const steps=Math.max(1,Math.ceil(dist/Math.max(.004,aiMaskRadius*.45)));
  for(let n=1;n<=steps;n++)aiPaint({x:old.x+(p.x-old.x)*n/steps,y:old.y+(p.y-old.y)*n/steps});
  aiDrawing.p=p;
});
for(const event of ['pointerup','pointercancel'])canvasEl.addEventListener(event,e=>{if(aiDrawing?.id===e.pointerId)aiDrawing=null});
const pngBeforeAI=png;
png=async function(i){
  if(i.settings.skinTarget||i.settings.clarity||aiFields.some(([k])=>i.settings.aiAdjust?.[k])||Object.values(i.settings.fine||{}).some(v=>v.value)||i.settings.aiMaskStrokes?.length){
    await aiAnalyze(i);
    const seg=aiImageCache.get(i.settings);
    if(!seg||seg.key!==aiGeometry(i.settings))throw Error('本地分割未完成');
  }
  return pngBeforeAI(i);
};
const blendBeforeAI=blendPreset;
blendPreset=function(i){
  blendBeforeAI(i);
  const p=[...builtins,...personal].find(v=>v.id===i.presetId);
  if(!p?.extra?.aiAdjust||!i.base)return;
  const a=safeAIAdjust(i.base._aiAdjust),b=safeAIAdjust(p.extra.aiAdjust),t=i.strength/100;
  i.settings.aiAdjust=Object.fromEntries(aiFields.map(([k])=>[k,Math.round(a[k]+(b[k]-a[k])*t)]));
};
const applyPresetBeforeAI=applyPreset;
applyPreset=function(p){
  const i=current(),before=i?safeAIAdjust(i.settings.aiAdjust):null;
  applyPresetBeforeAI(p);
  if(i?.base){i.base._aiAdjust=before;blendPreset(i);schedule()}
};
const savePresetBeforeAI=$('presetForm').onsubmit;
$('presetForm').onsubmit=e=>{
  const n=personal.length,a=safeAIAdjust(current()?.settings.aiAdjust);
  savePresetBeforeAI(e);
  if(personal.length>n){const p=personal[personal.length-1];p.extra={...(p.extra||{}),aiAdjust:a};persist()}
};
renderPanel();schedule();
