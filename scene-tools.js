// Local scene editors. Persist adjustments and accepted patches only.
const sceneRender=renderImage,sceneSafe=safeSettings;
safeSettings=function(s){
  const out=sceneSafe(s);
  if(s?.skinTarget&&Redraw.safeTone(s.skinTarget))out.skinTarget=Redraw.safeTone(s.skinTarget);
  if(s?.clarity)out.clarity=SceneAI.settings(s.clarity);
  return out;
};
function clarityMatte(seg,s,opts){
  const pixels=SceneAI.strengths(seg,s.aiFaces||[],s.aiBody,opts);
  const c=newCanvas(seg.w,seg.h);
  c.getContext('2d').putImageData(new ImageData(pixels,seg.w,seg.h),0,0);
  return c;
}
// Two rows of untouched input on either side keep 5x5 inference seamless
// without duplicating whole 45 MP buffers during full-resolution exports.
function applyClarity(c,s,seg){
  const w=c.width,h=c.height,ctx=c.getContext('2d',{willReadFrequently:true});
  const matte=clarityMatte(seg,s,s.clarity);
  const rows=512,m=newCanvas(w,Math.min(h,rows)).getContext('2d',{willReadFrequently:true});
  let carry;
  for(let y=0;y<h;y+=rows){
    const count=Math.min(rows,h-y),top=Math.max(0,y-2),height=Math.min(h,y+count+2)-top;
    const tile=ctx.getImageData(0,top,w,height);
    if(carry)tile.data.set(carry);
    const off=(y-top)*w;
    carry=tile.data.slice((off+(count-2)*w)*4,(off+count*w)*4);
    const maps=SceneAI.analyse(tile.data,w,height,detailWeights);
    m.drawImage(matte,0,-y,w,h);
    const data=tile.data.subarray(off*4,(off+w*count)*4);
    SceneAI.blend(data,data,{delta:maps.delta.subarray(off,off+w*count),detail:maps.detail.subarray(off,off+w*count)},m.getImageData(0,0,w,count).data,s.clarity);
    ctx.putImageData(tile,0,top,0,y-top,w,count);
  }
}
renderImage=function(c,img,s,limit=0,raw=false){
  sceneRender(c,img,s,limit,raw);
  if(raw||(!s.clarity?.amount&&!s.skinTarget))return;
  const seg=aiEditedSegment(s);
  if(seg?.key!==aiGeometry(s))return;
  if(s.skinTarget)applyTone(c,toneSource(c,s,seg),s.skinTarget);
  if(s.clarity?.amount)applyClarity(c,s,seg);
};
function sceneSlider(parent,name,value,change,max=100,min=0){
  const row=el(parent,'label','repair-range',name),out=el(row,'output'),a=el(row,'input');
  a.type='range';a.min=min;a.max=max;a.setAttribute('aria-label',name);
  const set=v=>{a.value=v;out.value=a.value};set(value);
  a.oninput=()=>{set(a.value);change(+a.value)};
  a.ondblclick=()=>{set(value);a.oninput()};
  return set;
}
function sceneDialog(title){
  const {d,body}=cpModal(title);d.classList.add('repair-dialog','gy-scenes');
  const stage=el(body,'div','repair-stage'),side=el(body,'aside','repair-settings');
  const note=el(side,'p','repair-note','正在准备预览…');
  d.onkeydown=e=>e.stopPropagation();
  function card(title){
    const p=el(side,'section','repair-card');
    if(title)el(p,'strong','',title);
    return p;
  }
  function footer(action){
    const row=el(side,'div','repair-tools');
    button(row,'取消',()=>d.close());
    const apply=button(row,'应用',action);apply.className='primary';return apply;
  }
  function viewer(view,draw,pan=true){
    stage.append(view);
    const bar=el(side,'div','repair-tools');
    let zoom=false,drag;
    function resize(){
      const fit=Math.min(stage.clientWidth/view.width,stage.clientHeight/view.height);
      const k=zoom?Math.max(2*fit,1):fit;
      view.style.width=view.width*k+'px';view.style.height=view.height*k+'px';
    }
    function toggle(x=.5,y=.5){
      zoom=!zoom;fit.textContent=zoom?'显示全图':'放大检视';resize();
      stage.scrollLeft=x*view.clientWidth-stage.clientWidth/2;
      stage.scrollTop=y*view.clientHeight-stage.clientHeight/2;
    }
    const fit=button(bar,'放大检视',()=>toggle()),compare=button(bar,'按住对比原图',()=>{});
    compare.onpointerdown=e=>{compare.setPointerCapture(e.pointerId);draw(true)};
    compare.onpointerup=compare.onpointercancel=compare.onlostpointercapture=()=>draw(false);
    compare.onkeydown=e=>{if(e.key===' ')draw(true)};compare.onkeyup=compare.onblur=()=>draw(false);
    if(pan){
      view.style.cursor='grab';
      view.ondblclick=e=>toggle(e.offsetX/view.clientWidth,e.offsetY/view.clientHeight);
      view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);drag=[stage.scrollLeft+e.clientX,stage.scrollTop+e.clientY];view.style.cursor='grabbing'};
      view.onpointermove=e=>{if(drag){stage.scrollLeft=drag[0]-e.clientX;stage.scrollTop=drag[1]-e.clientY}};
      view.onlostpointercapture=()=>{drag=null;view.style.cursor='grab'};
    }
    const watcher=new ResizeObserver(resize);watcher.observe(stage);resize();
    d.addEventListener('close',()=>watcher.disconnect());
    return toggle;
  }
  return {d,stage,side,note,viewer,card,footer};
}
async function openClarity(){
  const i=current();if(!i)return toast('请先导入照片');
  const s=i.settings,{d,card,note,viewer,footer}=sceneDialog('AI 超清');
  try{
    await aiAnalyze(i);if(!d.open||i!==current()||i.settings!==s)return d.close();
    const seg=aiEditedSegment(s);
    if(seg?.key!==aiGeometry(s))throw Error('本地分割未完成，请重新分析照片');
    const o=SceneAI.settings(s.clarity),faces=s.aiFaces||[];
    if(!s.clarity&&!seg.labels.some(Boolean))o.background=80;
    if(faces.length===1&&o.people[0])Object.assign(o,o.people[0]);
    const view=newCanvas(1,1);sceneRender(view,i.img,s,2400);
    if(s.skinTarget)applyTone(view,toneSource(view,s,seg),s.skinTarget);
    const w=view.width,h=view.height,ctx=view.getContext('2d',{willReadFrequently:true});
    const src=ctx.getImageData(0,0,w,h),out=ctx.createImageData(w,h),maps=SceneAI.analyse(src.data,w,h,detailWeights);
    const mc=newCanvas(w,h).getContext('2d',{willReadFrequently:true});
    let matte,frame,before=false,index=-1;
    function draw(){
      if(!d.open)return;
      if(!matte){
        mc.drawImage(clarityMatte(seg,s,o),0,0,w,h);matte=mc.getImageData(0,0,w,h).data;
      }
      SceneAI.blend(out.data,src.data,maps,matte,o);
      ctx.putImageData(before?src:out,0,0);
    }
    function update(mask=true){
      if(mask)matte=null;
      cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);
    }
    const focus=viewer(view,v=>{before=v;ctx.putImageData(v?src:out,0,0)});
    if(faces.length===1&&faces[0].face)focus(faces[0].face.x,faces[0].face.y);
    note.textContent='双击放大，拖动查看细节。导出保留原有像素尺寸。';
    const all=card('全图');
    sceneSlider(all,'总程度',o.amount,v=>{o.amount=v;update(false)});
    sceneSlider(all,'锐化',o.sharp,v=>{o.sharp=v;update(false)});
    const portrait=card('人物'),tabs=el(portrait,'div','repair-tools');
    function setRegion(k,v){
      if(index<0||faces.length===1){o[k]=v;for(const p of o.people)if(p)p[k]=v}
      else (o.people[index]??={face:o.face,body:o.body})[k]=v;
      update();
    }
    const face=sceneSlider(portrait,'人脸清晰程度',o.face,v=>setRegion('face',v));
    const body=sceneSlider(portrait,'身体清晰程度',o.body,v=>setRegion('body',v));
    ['全部人物',...faces.map((_,j)=>'人物 '+(j+1))].forEach((name,j)=>{
      button(tabs,name,()=>{
        index=j-1;const p=o.people[index]||o;face(p.face);body(p.body);
        Array.from(tabs.children).forEach((b,k)=>b.classList.toggle('active',j===k));
      },!j);
    });
    sceneSlider(card('背景'),'清晰度',o.background,v=>{o.background=v;update()});
    if(s.clarity)button(all,'移除超清效果',()=>commit(null));
    function commit(val){
      if(current()!==i||i.settings!==s)return d.close();
      snapshot(i);if(val)s.clarity=SceneAI.settings(val);else delete s.clarity;
      clearPreset(i);mode='edit';d.close();refresh(true);
    }
    footer(()=>commit(o.amount?o:null));draw();
  }catch(e){note.textContent=e.message;console.warn(e)}
}

// Scan overlapping crops for people too small for the full-frame detector.
// Re-segment each newly found subject in context for hair and clothing.
function sceneSmallFaces(input,seg,faces){
  const {w,h,labels}=seg,c=newCanvas(384,384),ctx=c.getContext('2d');
  const W=input.width,H=input.height;
  for(const fraction of [.62,.34]){
    const side=Math.round(Math.min(W,H)*fraction);
    if(side<96)continue;
    const nx=Math.min(7,Math.ceil((W-side)/(.72*side))),ny=Math.min(7,Math.ceil((H-side)/(.72*side)));
    for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++){
      if(faces.length>=12)break;
      const l=Math.round(x*(W-side)/nx),t=Math.round(y*(H-side)/ny);
      ctx.drawImage(input,l,t,side,side,0,0,384,384);
      for(const pts of aiFace.detect(c).faceLandmarks||[]){
        const b=aiBox(pts,aiSets.face);if(!b||b.x<.08||b.x>.92||b.y<.08||b.y>.92)continue;
        const f={x:(l+b.x*side)/W,y:(t+b.y*side)/H,rx:b.rx*side/W,ry:b.ry*side/H};
        if(faces.some(({face:q})=>((f.x-q.x)/Math.max(q.rx,f.rx))**2+((f.y-q.y)/Math.max(q.ry,f.ry))**2<1.8))continue;
        // Reject a spurious small face in the body of an existing subject.
        if(faces.some(({face:q})=>q.ry>2*f.ry&&Math.abs(f.x-q.x)<1.5*q.rx&&f.y>q.y&&f.y<q.y+4*q.ry)
           &&labels[Math.floor(f.y*h)*w+Math.floor(f.x*w)]!==3)continue;
        faces.push({face:f});
      }
    }
  }
  for(const {face:f} of faces){
    if(f.rx>.12||f.ry>.19)continue;
    const r=Math.max(f.rx*w,f.ry*h),l=Math.max(0,Math.floor(f.x*w-3.6*r)),t=Math.max(0,Math.floor(f.y*h-3.5*r));
    const width=Math.min(w-l,Math.ceil(f.x*w+3.6*r)-l),height=Math.min(h-t,Math.ceil(f.y*h+7*r)-t);
    c.width=4*Math.ceil(width/4);c.height=height;
    ctx.drawImage(input,l*W/w,t*H/h,width*W/w,height*H/h,0,0,c.width,height);
    const result=aiSegment.segment(c);
    try{
      const m=result.categoryMask,local=m.getAsUint8Array();
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const v=local[Math.floor(y*m.height/height)*m.width+Math.floor(x*m.width/width)];
        if(v)labels[(y+t)*w+x+l]=v;
      }
    }finally{result.close()}
  }
}

async function nativeVision(source,mode='people'){
  if(!window.localAI?.people)return null;
  const scale=Math.min(1,1920/Math.max(source.width,source.height));
  const preview=newCanvas(Math.max(1,Math.round(source.width*scale)),Math.max(1,Math.round(source.height*scale)));
  try{
    preview.getContext('2d').drawImage(source,0,0,preview.width,preview.height);
    const blob=await new Promise(resolve=>preview.toBlob(resolve,'image/png'));
    if(!blob||blob.size>16*1024*1024)return null;
    return await window.localAI.people(new Uint8Array(await blob.arrayBuffer()),mode);
  }finally{preview.width=preview.height=1}
}
async function detectPassers(source){
  const extra=nativeVision(source).catch(()=>null);
  let map;
  try{map=await detectPasserLandmarks(source)}
  catch(error){
    const batch=await extra;
    if(!batch?.tiles?.length)throw error;
    const scale=Math.min(1,960/Math.max(batch.w,batch.h));
    const w=Math.max(1,Math.round(batch.w*scale)),h=Math.max(1,Math.round(batch.h*scale));
    return VisualAI.roles(SceneAI.recoverPeople({w,h,ids:new Uint16Array(w*h),persons:[]},batch),batch);
  }
  const batch=await extra;
  return VisualAI.roles(SceneAI.recoverPeople(map,batch),batch);
}
async function detectPasserLandmarks(source){
  await aiInit();
  const k=Math.min(1,960/Math.max(source.width,source.height));
  // Keep the single-channel category mask rows four-byte aligned.
  const input=newCanvas(4*Math.max(1,Math.round(source.width*k/4)),Math.max(1,Math.round(source.height*k)));
  input.getContext('2d').drawImage(source,0,0,input.width,input.height);
  const result=aiSegment.segment(input);
  let seg;
  try{
    const m=result.categoryMask;
    seg={w:m.width,h:m.height,labels:new Uint8Array(m.getAsUint8Array())};
  }finally{result.close()}
  const faces=(aiFace.detect(input).faceLandmarks||[]).map(aiFaceRegions),poses=[];
  sceneSmallFaces(input,seg,faces);
  const v=window.LumaVision;
  let model,found;
  try{
    const files=await v.FilesetResolver.forVisionTasks(aiAsset('wasm'));
    model=await v.PoseLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetPath:aiAsset('pose_landmarker_lite.task'),delegate:'CPU'},
      runningMode:'IMAGE',numPoses:10,minPoseDetectionConfidence:.35,outputSegmentationMasks:true
    });
    found=model.detect(input);
    for(const [j,m] of (found.segmentationMasks||[]).entries()){
      const raw=m.getAsFloat32Array(),mask=new Float32Array(seg.w*seg.h);
      if(m.width===seg.w&&m.height===seg.h)mask.set(raw);
      else for(let y=0;y<seg.h;y++)for(let x=0;x<seg.w;x++)
        mask[y*seg.w+x]=raw[Math.floor(y*m.height/seg.h)*m.width+Math.floor(x*m.width/seg.w)];
      poses.push({points:found.landmarks[j],mask});
    }
  }catch(err){console.warn('使用人脸和人物分割识别',err)}
  finally{found?.close();model?.close()}
  const map=SceneAI.people(seg,faces,poses);
  input.width=seg.w;input.height=seg.h;
  const ctx=input.getContext('2d');ctx.drawImage(source,0,0,seg.w,seg.h);
  return SceneAI.completeLimbs(map,ctx.getImageData(0,0,seg.w,seg.h).data);
}
function originalScene(i){
  const c=geometry(i.img,{rotation:0,crop:'original'},3000);
  paintRepairs(c.getContext('2d'),i.settings.repairs,c.width,c.height);
  return c;
}
// A generative edit can invent a replacement person. Inspect the actual
// proposed patch at tile scale, including cases where the face is small.
function passerRemains(input,pixels){
  const c=newCanvas(512,512),x=c.getContext('2d'),image=x.createImageData(512,512);
  let area=0;
  for(let p=0;p<input.mask.length;p++){
    const inside=input.mask[p];
    area+=inside;
    for(let j=0;j<3;j++)image.data[p*4+j]=inside?pixels[p*3+j]:input.rgb[p*4+j];
    image.data[p*4+3]=255;
  }
  x.putImageData(image,0,0);
  const faces=aiFace.detect(c).faceLandmarks||[];
  for(const points of faces){
    const f=aiBox(points,aiSets.face);
    if(f&&input.mask[Math.floor(f.y*512)*512+Math.floor(f.x*512)])return true;
  }
  const result=aiSegment.segment(c);
  try{
    const m=result.categoryMask,labels=m.getAsUint8Array();
    let human=0,face=0;
    for(let p=0;p<input.mask.length;p++)if(input.mask[p]){
      const v=labels[Math.floor((p>>9)*m.height/512)*m.width+Math.floor((p%512)*m.width/512)];
      if(v>0&&v<5)human++;
      if(v===3)face++;
    }
    return human>area*.22||face>area*.024;
  }finally{result.close()}
}
async function cleanPassers(job,note,signal,w,h){
  await aiInit();
  const rgba=job.rgb.slice();
  for(let p=0;p<job.mask.length;p++)if(job.mask[p])rgba.set([255,0,211,255],4*p);
  for(let attempt=0;attempt<2;attempt++){
    const status=attempt?'选区仍有残留，正在重新生成':'正在本机生成背景';
    note.textContent=status+'…';
    const progress=n=>note.textContent=status+' · '+n+' / 4';
    const prompt=attempt?'Continue the surrounding background textures across the entire marked area. Empty scene without people.':'Reconstruct only the empty scenery. No people, faces or body parts.';
    const result=await runKlein(rgba,'erase',prompt,progress,signal);
    if(signal.aborted)throw Error('已取消');
    let pink=0,count=0;
    for(let p=0;p<job.mask.length;p++)if(job.mask[p]){
      count++;
      if(result[p*4]>200&&result[p*4+1]<70&&result[p*4+2]>155)pink++;
    }
    if(pink>count*.025)continue;
    const pixels=PatchMath.matchEdges(job.rgb,result,job.mask,512,true);
    if(!passerRemains(job,pixels))return {patch:packRepair(job,pixels)};
  }
  if(SceneAI.largeRemoval(job,w,h))return null;
  return {patch:packRepair(job,quickRepair(job.rgb,job.mask,512,512)),fallback:true};
}

function openPassers(){
  const i=current();if(!i)return toast('请先导入照片');
  const s=i.settings;
  if(s.repairs?.length>=20)return toast('这张照片已保存 20 次局部生成或修复');
  const {d,card,side,note,viewer,footer}=sceneDialog('AI 祛路人');
  const source=originalScene(i),w=source.width,h=source.height;
  const view=newCanvas(w,h),vx=view.getContext('2d'),mask=newCanvas(w,h),mx=mask.getContext('2d',{willReadFrequently:true});
  const selected=new Set(),strokes=[];
  let lasso=false,density=100,feather=0,choice=0,choices=[],jobController,processing=false;
  let expansion=0,map,keep,patch,ready,busy=false,adding=true,editing=false,size=300,hardness=100,opacity=100,pen,frame;
  note.textContent='暂无路人区域，点击「智能识别」试试';
  function draw(before=false){
    vx.drawImage(source,0,0);if(before)return;
    if(patch)paintRepairs(vx,[patch],w,h);
    else{vx.globalAlpha=.57;vx.drawImage(mask,0,0);vx.globalAlpha=1}
  }
  viewer(view,draw,false);
  const ring=el(d,'div','gy-scene-ring');ring.hidden=true;
  const panel=card('路人区域'),ops=el(panel,'div','repair-tools');
  const identify=button(ops,'智能识别',async()=>{
    if(busy||pen)return;
    busy=true;state();note.textContent='正在识别前景主体和背景人物…';
    try{
      map=await detectPassers(source);if(!d.open)return;
      selected.clear();
      for(const p of map.persons)if(!p.keep)selected.add(p.id);
      editing=false;
      rebuild();
    }catch(e){editing=true;note.textContent='识别失败，可手动涂抹。'+e.message}
    finally{busy=false;state()}
  });
  const edit=button(ops,'编辑选区',()=>{editing=!editing;state()});
  const invert=button(ops,'反选人物',()=>{
    if(!map||busy||pen)return;
    for(const p of map.persons)selected.has(p.id)?selected.delete(p.id):selected.add(p.id);
    rebuild();
  });

  const persons=el(panel,'div','gy-persons');
  sceneSlider(panel,'选区扩展',0,v=>{expansion=v;rebuild()},40);
  const protect=cpCheck(panel,'保护保留的人物',true,()=>rebuild());
  const brushes=card('编辑选区'),modes=el(brushes,'div','repair-tools');
  const brush=button(modes,'画笔 B',()=>{lasso=false;state()});
  const loop=button(modes,'套索 L',()=>{lasso=true;state()});
  const buttons=el(brushes,'div','repair-tools');
  const add=button(buttons,'添加',()=>{adding=true;state()}),subtract=button(buttons,'减去',()=>{adding=false;state()});
  sceneSlider(brushes,'不透明度',100,v=>opacity=v,100,1);
  sceneSlider(brushes,'大小',300,v=>size=v,1000,5);
  sceneSlider(brushes,'硬度',100,v=>hardness=v);
  const tools=el(panel,'div','repair-tools');
  const undo=button(tools,'撤销一笔',()=>{strokes.pop();rebuild()});
  const clear=button(tools,'清空选区',()=>{selected.clear();strokes.length=0;rebuild()});
  const methods=card('处理方式'),fast=cpCheck(methods,'快速填补',false,()=>{resetChoices();draw();state()});
  const dual=cpCheck(methods,'生成两张供选择',true,()=>state());
  const variants=card('生成结果'),strip=el(variants,'div','gy-pass-results');
  const adjust=card('蒙版');
  sceneSlider(adjust,'密度',100,v=>{density=v;if(patch){patch.opacity=v/100;draw();state()}});
  let previewFrame;
  sceneSlider(adjust,'羽化',0,v=>{
    feather=v;cancelAnimationFrame(previewFrame);
    previewFrame=requestAnimationFrame(()=>{if(d.open&&choices.length)choose(choice)});
  },32);
  function resetChoices(){
    cancelAnimationFrame(previewFrame);choices=[];choice=0;patch=null;strip.replaceChildren();
  }
  function choose(j){
    const result=choices[j];if(!result)return;
    choice=j;
    if(result.radius!==feather){
      const alpha=SceneAI.featherMask(result.alpha,result.distance,feather);
      result.blended=feather?packRepair({rect:result.rect,alpha},result.pixels):result.raw;
      result.radius=feather;
    }
    patch=result.blended;patch.opacity=density/100;
    choices.forEach((r,k)=>r.button.setAttribute('aria-pressed',String(k===choice)));
    draw();state();
  }
  function addResult(result,job){
    if(choices.some(c=>c.raw.data===result.patch.data))return;
    const j=choices.length,raw=result.patch,rgba=atob(raw.data);
    const pixels=new Uint8Array(512*512*3);
    for(let i=0;i<job.alpha.length;i++)for(let k=0;k<3;k++)pixels[3*i+k]=rgba.charCodeAt(4*i+k);
    const b=button(strip,'',()=>choose(j));
    const c=newCanvas(192,192),g=c.getContext('2d'),side=job.rect.side*Math.max(w,h);
    g.scale(192/side,192/side);g.translate(-job.rect.x*w,-job.rect.y*h);
    g.drawImage(source,0,0);paintRepairs(g,[raw],w,h);b.append(c);
    el(b,'span','',result.fallback||fast.checked?'快速填补':'结果 '+(j+1));
    choices.push({raw,pixels,button:b,alpha:job.alpha,rect:job.rect,distance:SceneAI.maskDistance(job.alpha,512,512)});
    choose(j?choice:0);
  }
  const generate=button(side,'生成',async()=>{
    if(busy||pen)return;
    busy=processing=true;jobController=new AbortController();state();
    const signal=jobController.signal;
    try{
      const job=makeRepairInput(source,mask,protect.checked?keep:null,false,strokes.some(a=>a.opacity<1||a.soft));
      const count=!fast.checked&&dual.checked?2:1;
      let fallback=false, rejected=0;
      for(let j=0;j<count;j++){
        const status={set textContent(v){note.textContent=(j+1)+' / '+count+' · '+v}};
        status.textContent='正在填补背景…';
        const result=fast.checked?{patch:packRepair(job,quickRepair(job.rgb,job.mask,512,512))}:
          await cleanPassers(job,status,signal,w,h);
        if(!d.open||signal.aborted)throw Error('已取消生成');
        if(!result){rejected++;continue}
        if(j===rejected)resetChoices();
        fallback||=!!result.fallback;addResult(result,job);
      }
      if(rejected){
        note.textContent='大范围填补未通过检查，已丢弃失败结果。'+(patch?'可查看已保留的结果。':'请补选遗漏边缘或缩小范围后再生成。');
        return;
      }
      note.textContent=fallback?'检测到残留人物，已用快速填补替代对应结果。请核对背景。':'请选择结果，可调节蒙版密度和羽化。';
    }catch(e){note.textContent=(signal.aborted?'已取消生成。':e.message)+(patch?' 已保留可用结果。':'')}
    finally{jobController=null;busy=processing=false;state()}
  });
  generate.className='primary';
  const cancelJob=button(side,'取消生成',()=>jobController?.abort());
  const apply=footer(()=>{
    if(!patch||busy||!density||i!==current()||s!==i.settings)return;
    cancelAnimationFrame(previewFrame);choose(choice);
    snapshot(i);s.repairs=[...(s.repairs||[]),patch];clearPreset(i);mode='edit';tool='hand';d.close();refresh(true);
  });
  const actions=apply.parentElement;
  actions.classList.add('gy-passer-actions');
  actions.prepend(generate,cancelJob);
  function state(){
    ring.hidden=true;brushes.hidden=!editing;edit.classList.toggle('active',editing);
    add.classList.toggle('active',adding);subtract.classList.toggle('active',!adding);
    for(const a of side.querySelectorAll('section button,section input'))a.disabled=busy;
    variants.hidden=adjust.hidden=!patch;cancelJob.hidden=!processing;
    loop.classList.toggle('active',lasso);brush.classList.toggle('active',!lasso);
    invert.disabled=busy||!map?.persons?.length;dual.disabled=busy||fast.checked;
    for(const r of choices)r.button.disabled=false;
    for(const row of brushes.querySelectorAll('.repair-range'))row.hidden=lasso&&row.querySelector('input').getAttribute('aria-label')!=='不透明度';
    undo.disabled=busy||!strokes.length;
    clear.disabled=busy||(!selected.size&&!strokes.length);
    generate.disabled=clear.disabled||(!ready&&!fast.checked);
    generate.textContent=patch?'重新生成':fast.checked?'快速填补':'加速生成';
    apply.disabled=busy||!patch||!density;view.style.cursor=editing?'crosshair':'pointer';
  }
  function toggle(id){
    if(!id||busy)return;
    selected.has(id)?selected.delete(id):selected.add(id);rebuild();
  }
  function stroke(a){
    mx.save();mx.globalAlpha=a.opacity;mx.strokeStyle='#ff3748';
    if(a.erase)mx.globalCompositeOperation='destination-out';
    if(a.soft)mx.filter='blur('+a.soft+'px)';
    if(a.lasso){
      mx.fillStyle='#ff3748';mx.beginPath();
      a.pts.forEach((p,n)=>mx[n?'lineTo':'moveTo'](p.x*w,p.y*h));
      mx.closePath();mx.fill('evenodd');
    }else strokePath(mx,a,w,h);
    mx.restore();
  }
  function rebuild(){
    resetChoices();mx.clearRect(0,0,w,h);persons.replaceChildren();
    let overlay;
    if(map){
      note.textContent=selected.size?(map.focus?'AI 识别 · ':'')+'已选 '+selected.size+' 位人物，红色为待移除区域。请点选人物确认。':
        strokes.length?'红色为待移除区域。':map.persons.length>1?'请点选要移除的人物。':'未识别到路人区域，请用「编辑选区」手动添加。';
      map.persons.forEach(({id},n)=>{
        const btn=button(persons,'人物 '+(n+1)+' · '+(selected.has(id)?'祛除':'保留'),()=>toggle(id),selected.has(id));
        btn.setAttribute('aria-pressed',String(selected.has(id)));
      });
      keep=SceneAI.selection(map,selected,expansion);
      overlay=newCanvas(map.w,map.h);
      const ctx=overlay.getContext('2d'),im=ctx.createImageData(map.w,map.h);
      for(let p=0;p<keep.remove.length;p++)if(keep.remove[p])im.data.set([255,55,72,255],p*4);
      ctx.putImageData(im,0,0);mx.drawImage(overlay,0,0,w,h);
    }
    for(const a of strokes)stroke(a);
    if(map&&protect.checked&&strokes.length){
      const c=overlay.getContext('2d'),im=c.createImageData(map.w,map.h);
      for(let p=0;p<keep.labels.length;p++)im.data[p*4+3]=keep.labels[p]*255;
      c.putImageData(im,0,0);mx.save();mx.globalCompositeOperation='destination-out';mx.drawImage(overlay,0,0,w,h);mx.restore();
    }
    draw();state();
  }
  function pos(e){
    const r=view.getBoundingClientRect();
    return {x:proClamp((e.clientX-r.left)/r.width),y:proClamp((e.clientY-r.top)/r.height)};
  }
  view.onpointerdown=e=>{
    if(e.button!==0||busy||pen)return;
    const p=pos(e);
    if(!editing&&map)return toggle(map.ids[Math.min(map.h-1,Math.floor(p.y*map.h))*map.w+Math.min(map.w-1,Math.floor(p.x*map.w))]);
    editing=true;resetChoices();state();view.setPointerCapture(e.pointerId);
    const diameter=size*w/(i.img.naturalWidth||i.img.width);
    pen={id:e.pointerId,lasso,pts:[p],erase:!adding,opacity:opacity/100,soft:lasso?0:Math.round(diameter*(100-hardness)/500),r:diameter/2/Math.min(w,h)};
    stroke(pen);draw();
  };
  view.onpointerleave=()=>ring.hidden=true;
  view.onpointermove=e=>{
    ring.hidden=!editing||busy||lasso;
    if(!ring.hidden){
      const r=size*view.clientWidth/(i.img.naturalWidth||i.img.width);
      ring.style.cssText='left:'+e.clientX+'px;top:'+e.clientY+'px;width:'+r+'px;height:'+r+'px';
    }
    if(pen?.id!==e.pointerId)return;
    const p=pos(e);stroke({...pen,lasso:false,soft:pen.soft,r:pen.lasso?1.5/Math.min(w,h):pen.r,pts:[pen.pts.at(-1),p]});pen.pts.push(p);
    cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>draw());
  };
  view.onpointercancel=()=>{pen=null;rebuild()};
  view.onpointerup=view.onlostpointercapture=e=>{
    if(e.pointerId!==pen?.id)return;
    if(!pen.lasso||pen.pts.length>=3)strokes.push(pen);
    pen=null;rebuild();
  };
  d.addEventListener('close',()=>{jobController?.abort();cancelAnimationFrame(previewFrame);cancelAnimationFrame(frame)});
  d.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||busy||pen||!['l','b'].includes(e.key.toLowerCase()))return;
    e.preventDefault();editing=true;lasso=e.key.toLowerCase()==='l';state();
  });
  d.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo.click()}});
  localModelReady().then(ok=>{
    if(!d.open)return;
    ready=ok;if(!ready){fast.checked=true;el(methods,'small','','未安装生成模型，使用本地快速填补。')}
    state();
  });
  draw();state();
  identify.click();
}

function openRestore(){
  const i=current();if(!i)return toast('请先导入照片');
  const s=i.settings;if(s.repairs?.length>=20)return toast('这张照片已保存 20 次局部生成或修复');
  const {d,side,card,note,viewer,footer}=sceneDialog('AI 老照片修复');
  const source=originalScene(i),w=source.width,h=source.height,view=newCanvas(w,h),ctx=view.getContext('2d');
  const controller=new AbortController();
  let patch,amount=100;
  function draw(before=false){
    ctx.drawImage(source,0,0);
    if(patch&&!before)paintRepairs(ctx,[patch],w,h);
  }
  viewer(view,draw);draw();
  const box=card('老照片修复');
  const color=cpCheck(box,'照片上色',true,()=>{patch=null;apply.disabled=true;draw()});
  sceneSlider(box,'融合强度',amount,v=>{amount=v;if(patch){patch.opacity=v/100;draw();apply.disabled=!v}});
  const generate=button(side,'生成',async()=>{
    generate.disabled=color.disabled=apply.disabled=true;
    try{
      const c=newCanvas(512,512),x=c.getContext('2d'),k=512/Math.max(w,h);
      x.fillStyle='#888';x.fillRect(0,0,512,512);x.drawImage(source,0,0,w*k,h*k);
      note.textContent='正在本机修复…';
      const rgba=await runKlein(x.getImageData(0,0,512,512).data,color.checked?'colorize':'restore','',
        n=>note.textContent='正在本机修复 · '+n+' / 4',controller.signal);
      if(!d.open)return;
      const rgb=new Uint8Array(512*512*3),alpha=new Uint8Array(512*512);
      for(let p=0;p<alpha.length;p++){
        if(p%512>=w*k||Math.floor(p/512)>=h*k)continue;
        alpha[p]=255;for(let j=0;j<3;j++)rgb[3*p+j]=rgba[4*p+j];
      }
      patch={...packRepair({alpha,rect:{x:0,y:0,side:1}},rgb),kind:color.checked?'colorize':'restore',opacity:amount/100};
      draw();apply.disabled=!amount;note.textContent='请对比原图，确认上色和五官细节。';
    }catch(e){note.textContent=e.message}
    finally{generate.disabled=color.disabled=false}
  });
  generate.className='primary';generate.disabled=true;
  const apply=footer(()=>{
    if(!patch||i!==current()||s!==i.settings)return;
    snapshot(i);s.repairs=[...(s.repairs||[]),patch];clearPreset(i);mode='edit';d.close();refresh(true);
  });
  apply.disabled=true;
  localModelReady().then(ok=>{generate.disabled=!ok;note.textContent=ok?'本机修复划痕和褪色。自动上色为推测结果。':'需要安装本机 FLUX.2 模型。'});
  d.addEventListener('close',()=>controller.abort());
}
const scenePanel=renderPanel;
renderPanel=function(){
  scenePanel();
  if(rail!=='image'||!current())return;
  const panel=$('panel'),b=studioCard(panel,'背景调整');panel.prepend(b.parentNode);
  const grid=el(b,'div','gy-background');
  for(const id of ['spring','summer','autumn','snow','passers','grass','fill','studio','scene','beach','prop','special']){
    if(id==='passers')button(grid,'AI 祛路人',openPassers);
    else button(grid,editModes[id],()=>openRepair(false,id));
  }
  const more=el(b,'div','repair-tools');
  button(more,'AI 超清',openClarity);button(more,'AI 老照片修复',openRestore);
};
searchEntries.unshift(['AI 祛路人 去路人 移除行人',openPassers],['AI 超清 AI超清 画质增强',openClarity],['AI 老照片修复 照片上色',openRestore]);
