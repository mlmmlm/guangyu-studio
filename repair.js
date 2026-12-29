// Store one transparent square per accepted repair, in uncropped photo coordinates.
// History and project restore need no running inference session or network.
const repairImages=new WeakMap();
let modelCheck;
function localModelReady(){
  return modelCheck??=window.localAI?.available().catch(()=>false)??Promise.resolve(false);
}
function safeRepairs(list){
  return Array.isArray(list)?list.slice(0,20).filter(v=>v&&[v.x,v.y,v.side].every(Number.isFinite)&&v.x>=0&&v.x<=1&&v.y>=0&&v.y<=1&&v.side>0&&v.side<=1&&
    typeof v.data==='string'&&v.data.length===1398104&&/^[A-Za-z0-9+/]+==$/.test(v.data)).map(({x,y,side,data,kind,opacity})=>({x,y,side,data,
      ...(['portrait','colorize','restore','redraw','expression'].includes(kind)?{kind}:{}),...(Number.isFinite(opacity)?{opacity:Math.min(1,Math.max(0,opacity))}:{})})):[];
}
function paintRepairs(ctx,list,w,h){
  for(const v of list||[]){
    let patch=repairImages.get(v);
    if(!patch){
      const im=new ImageData(512,512),bytes=atob(v.data);
      for(let n=0;n<bytes.length;n++)im.data[n]=bytes.charCodeAt(n);
      patch=newCanvas(512,512);patch.getContext('2d').putImageData(im,0,0);repairImages.set(v,patch);
    }
    const side=v.side*Math.max(w,h);
    if(v.kind==='redraw'||v.kind==='expression'){
      paintRedraw(ctx,patch,v.x*w,v.y*h,side,(v.opacity??1)*(v.kind==='expression'?2:1));continue;
    }
    ctx.save();
    ctx.globalAlpha*=v.opacity??1;
    // Keep fine luminance from the original scan when transferring colors.
    if(v.kind==='colorize'){
      ctx.globalCompositeOperation='color';ctx.drawImage(patch,v.x*w,v.y*h,side,side);
      ctx.globalCompositeOperation='source-over';ctx.globalAlpha*=.28;
    }else if(v.kind==='restore'){ctx.globalCompositeOperation='luminosity';ctx.globalAlpha*=.42}
    ctx.drawImage(patch,v.x*w,v.y*h,side,side);ctx.restore();
  }
}
function makeRepairInput(source,mask,seg,allowLarge=false,softMask=false){
  const w=source.width,h=source.height,d=mask.getContext('2d').getImageData(0,0,w,h).data;
  let l=w,t=h,r=-1,b=-1;
  for(let y=0,n=3;y<h;y++)for(let x=0;x<w;x++,n+=4)if(d[n]>10){
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  if(r<0)throw Error('请先涂抹需要修改的区域');
  const extent=Math.max(r-l+1,b-t+1),side=Math.min(Math.max(w,h),Math.max(Math.min(w,h)*.12,extent*2.1));
  const x=Math.max(0,Math.min(w-side,(l+r-side)/2)),y=Math.max(0,Math.min(h-side,(t+b-side)/2));
  const tmp=newCanvas(512,512),ctx=tmp.getContext('2d',{willReadFrequently:true}),k=512/side;
  function sample(c){
    ctx.clearRect(0,0,512,512);
    ctx.drawImage(c,-x*k,-y*k,w*k,h*k);
    return ctx.getImageData(0,0,512,512).data;
  }
  const rgb=sample(source),a=sample(mask);
  const m=Uint8Array.from({length:512*512},(_,i)=>a[i*4+3]>3?1:0);
  // Grow beyond antialiased object boundaries, feather only the outer fringe.
  const alpha=new Uint8Array(m.length);
  for(let step=0;step<=6;step++){
    const previous=m.slice();
    for(let p=0;p<m.length;p++){
      if(previous[p]||p%512&&previous[p-1]||p%512<511&&previous[p+1]||previous[p-512]||previous[p+512]){
        m[p]=1;if(!alpha[p])alpha[p]=step<=2?255:(7-step)*51;
      }
    }
  }
  if(softMask){
    for(let p=0;p<m.length;p++)alpha[p]=Math.min(alpha[p],a[p*4+3]);
  }
  if(seg){
    for(let p=0;p<m.length;p++)if(m[p]){
      const u=Math.floor((x+(p%512+.5)/k)*seg.w/w),v=Math.floor((y+(Math.floor(p/512)+.5)/k)*seg.h/h);
      if(u<seg.w&&v<seg.h&&seg.labels[v*seg.w+u]!==0)alpha[p]=m[p]=0;
    }
    if(!alpha.some(Boolean))throw Error('当前区域受主体保护，请重新涂抹或关闭保护');
  }
  if(!allowLarge&&m.reduce((a,v)=>a+v,0)>m.length*.74)throw Error('请缩小选区，为周围景物留出空间');
  return {rgb,mask:m,alpha,rect:{x:x/w,y:y/h,side:side/Math.max(w,h)}};
}
function packRepair(input,pixels){
  const raw=new Uint8Array(512*512*4);
  for(let n=0;n<input.alpha.length;n++)if(input.alpha[n]){
    for(let k=0;k<3;k++)raw[n*4+k]=pixels[n*3+k];
    raw[n*4+3]=input.alpha[n];
  }
  let s='';for(let j=0;j<raw.length;j+=8192)s+=String.fromCharCode(...raw.subarray(j,j+8192));
  return {...input.rect,data:btoa(s)};
}
const garmentTools={garment:'AI 衣服精修',moire:'AI 祛摩尔纹',skirtVolume:'裙子蓬松',hem:'裙摆平整',shoes:'鞋子祛污',lint:'衣服祛瑕疵',sweat:'衣服祛汗渍'};
const petTools={petFur:'宠物祛碎毛',petEye:'宠物亮眼',petIris:'宠物虹膜增强',petCatch:'宠物眼神光'};
const editModes={
  ...garmentTools,...petTools,
  spring:'春日樱花',summer:'夏日晴空',autumn:'秋天落叶',grass:'AI 补草地',studio:'AI 布景',beach:'沙滩美化',prop:'智能道具修复',special:'场景特效',
  openEyes:'闭眼修复',gaze:'直视镜头',glasses:'眼镜祛反光',smile:'AI 完美表情',bangs:'AI 补刘海',makeup:'AI 妆容修整',folds:'AI 祛法令纹',oil:'AI 祛油光',hand:'AI 手部精修',feet:'AI 脚部精修',arms:'AI 瘦手臂',tattoo:'AI 祛纹身',bodyHair:'AI 祛体毛',repairBG:'AI 背景修复',
  erase:'智能消除',fill:'创成式填充',skin:'AI 祛痘祛斑',hair:'AI 补缺发',volume:'头发反重力',chin:'AI 祛双下巴',light:'AI 补光',snow:'冬日雪景',scene:'场景增强',fabric:'衣物祛皱',stray:'祛碎发',neck:'AI 祛颈纹',teeth:'牙齿美化',eye:'AI 祛眼袋',christmas:'圣诞雪景特辑'};
function openRepair(pointMode=false,kind='erase'){
  const i=current();if(!i)return;
  if(i.settings.repairs?.length>=20){toast('这张照片已保存 20 次局部生成或修复');return}
  const {d,body}=cpModal(pointMode?'AI 点修':editModes[kind]);d.classList.add('repair-dialog');
  const stage=el(body,'div','repair-stage'),source=geometry(i.img,{rotation:0,crop:'original'},3000);
  const w=source.width,h=source.height,ctx=source.getContext('2d');
  paintRepairs(ctx,i.settings.repairs,w,h);
  const mask=newCanvas(w,h),mx=mask.getContext('2d'),view=newCanvas(w,h),vx=view.getContext('2d');stage.append(view);
  const side=el(body,'aside','repair-settings');
  const controls=el(side,'div','repair-controls');
  const settings=el(controls,'section','repair-card');
  el(settings,'strong','','处理方式');
  let fast=false,seg=null;
  const modes=el(settings,'div','repair-tools');
  function switchMode(v){
    if(fast===v)return;
    fast=v;quick.classList.toggle('active',fast);smart.classList.toggle('active',!fast);
    patch=null;draw();state();if(!fast)suggest();
  }
  const smart=button(modes,'FLUX.2 生成',()=>switchMode(false),true);
  const quick=button(modes,'快速消除',()=>switchMode(true));
  const model=el(settings,'select','gy-model');
  model.setAttribute('aria-label','AI 工具');
  for(const [key,name] of Object.entries(editModes))model.add(new Option(name,key));
  model.value=kind;
  const detail=el(settings,'input','gy-description');
  detail.maxLength=180;detail.setAttribute('aria-label','生成描述');
  let controller,ready;
  detail.oninput=()=>{patch=null;draw();state()};
  model.onchange=()=>{
    candidates.replaceChildren();
    if(strokes.some(s=>s.region)){strokes.splice(0,strokes.length,...strokes.filter(s=>!s.region));replay()}
    protect.checked=false;
    detail.oninput();d.querySelector('h2').textContent=editModes[model.value];
    suggest();
  };
  function suggest(){
    if(!d.open||strokes.length||locating||protect.checked)return;
    if(fast&&model.value!=='erase')return;
    locate.click();
  }
  localModelReady().then(ok=>{if(!d.open)return;ready=ok;if(!ok&&kind==='erase')switchMode(true);state();suggest()});
  const auto=cpCheck(settings,'每次笔触后自动处理',false,()=>{});
  const edit=el(controls,'section','repair-card');
  el(edit,'strong','','编辑范围');
  let locating=false;
  const analyses=new Map();
  async function fullProtection(){
    if(seg)return seg;
    await aiInit();
    const input=aiAlignedImage(source,1200),analysis=aiSegment.segment(input);
    try{
      const mask=analysis.categoryMask;
      seg={w:mask.width,h:mask.height,labels:new Uint8Array(mask.getAsUint8Array())};
      return seg;
    }finally{analysis.close()}
  }
  const locate=button(edit,'AI 自动选区',async()=>{
    const target=model.value,s=i.settings,route=VisualAI.mode(target);
    if(locating||activeStroke||job)return;
    locating=true;state();note.textContent='AI 正在识别「'+editModes[target]+'」的处理范围…';
    let message='';
    try{
      await aiAnalyze(i);
      if(!d.open||current()!==i||i.settings!==s)return;
      const map=aiEditedSegment(s);
      if(!map||map.key!==aiGeometry(s))throw Error('未完成分割，请手动涂抹');
      const n=s.personIndex||0,face=s.aiFaces?.[n],multiple=s.aiFaces?.length>1;
      const scene=PatchMath.sceneKinds.includes(target);
      const key=route+'|'+map.key;
      let analysis=analyses.get(key);
      if(!analysis&&(route!=='subjects'||multiple||scene||VisualAI.clothing.includes(target))){
        const image=geometry(i.img,s,1536);
        analysis=await nativeVision(image,route).catch(()=>null);
        if(analysis)analyses.set(key,analysis);
      }
      if(!d.open||current()!==i||i.settings!==s||target!==model.value||map.key!==aiGeometry(s))return;
      let rgba;
      if(target==='bodyHair'){
        const image=aiAlignedImage(geometry(i.img,s,1536),1536);
        rgba=image.getContext('2d').getImageData(0,0,map.w,map.h).data;
      }
      const options=VisualAI.suggestions(target,map,analysis,face,s.aiBody?.[n],multiple,rgba).filter(m=>m.some(Boolean));
      if(!options.length){
        if(target==='openEyes'&&face?.blink)throw Error('AI 未检测到闭眼，可用画笔指定眼睛。');
        if(!analysis&&route!=='subjects')throw Error('本机识别暂不可用，请用画笔选取目标。');
        throw Error('AI 未找到可靠的'+(route==='animals'?'宠物部位':route==='objects'?'独立物体':'目标区域')+'，请用画笔补选。');
      }
      if(scene){await fullProtection();if(!d.open||i.settings!==s)return;protect.checked=true}
      candidates.replaceChildren();
      function use(index){
        const m=options[index];
        const region=newCanvas(map.w,map.h),rc=region.getContext('2d'),im=rc.createImageData(map.w,map.h);
        for(let p=0;p<m.length;p++)if(m[p]){im.data[4*p]=255;im.data[4*p+1]=55;im.data[4*p+2]=72;im.data[4*p+3]=255}
        rc.putImageData(im,0,0);
        if(strokes[0]?.region)strokes.shift();
        strokes.unshift({region});
        Array.from(candidates.children).forEach((b,k)=>b.setAttribute('aria-pressed',String(k===index)));
        replay();
      }
      if(options.length>1)options.forEach((m,k)=>{
        const b=button(candidates,(route==='animals'?'宠物 ':'物体 ')+(k+1),()=>use(k));
        b.setAttribute('aria-pressed','false');
      });
      if(route!=='objects')use(0);
      else if(options.length===1)button(candidates,'选取物体 1',()=>use(0));
      message=route==='objects'?'AI 找到 '+options.length+' 个候选物体。点选要处理的物体，或用画笔指定范围。':
        (route==='regions'||target==='bodyHair')?'AI 已标出可能的范围，请核对边缘并用橡皮擦修正。':'AI 已标出建议选区，可用画笔和橡皮擦修正。';
    }catch(e){message=e.message}
    finally{
      locating=false;
      if(d.open){state();if(message)note.textContent=message+(ready===false&&!fast?' 生成需本机 FLUX.2。':'')}
    }
  });
  locate.className='gy-portrait-ai';
  const candidates=el(edit,'div','gy-persons gy-targets');
  const tools=el(edit,'div','repair-tools');
  const protect=cpCheck(edit,'主体保护',false,async v=>{
    patch=null;draw();state();if(!v||seg)return;
    try{await fullProtection()}
    catch{protect.checked=false;state();note.textContent='无法分析主体，已关闭保护';return}
    state();
  });
  let erase=false,radius=pointMode?.7:2.5,hardness=80,job=null,patch=null,activeStroke=null,zoomed=false;
  const strokes=[];
  function draw(before=false){
    vx.drawImage(source,0,0);
    if(before)return;
    if(patch)paintRepairs(vx,[patch],w,h);
    else{vx.globalAlpha=.57;vx.drawImage(mask,0,0);vx.globalAlpha=1}
  }
  function stroke(s){
    if(s.region){
      const box=CropMath.snap(i.img,i.settings);
      mx.save();mx.translate(w/2,h/2);mx.rotate(-(i.settings.rotation||0)*Math.PI/2);
      const W=i.settings.rotation%2?h:w,H=i.settings.rotation%2?w:h;
      mx.drawImage(s.region,(box.x-.5)*W,(box.y-.5)*H,box.w*W,box.h*H);mx.restore();return;
    }
    mx.save();mx.strokeStyle='#ff3748';mx.globalCompositeOperation=s.erase?'destination-out':'source-over';
    if(s.soft)mx.filter='blur('+s.soft+'px)';
    strokePath(mx,s,w,h);mx.restore();
  }
  function replay(){
    if(!strokes.some(s=>s.region))for(const b of candidates.children)b.setAttribute('aria-pressed','false');
    mx.clearRect(0,0,w,h);for(const s of strokes)stroke(s);patch=null;draw();state();
  }
  const pen=button(tools,'画笔',()=>choose(false),true),rub=button(tools,'橡皮擦',()=>choose(true));
  function choose(v){erase=v;pen.classList.toggle('active',!v);rub.classList.toggle('active',v)}
  const range=(name,value,fn)=>{
    const row=el(edit,'label','repair-range',name),output=el(row,'output','',String(value)),a=el(row,'input');
    a.type='range';a.min=1;a.max=100;a.value=value;a.setAttribute('aria-label',name);
    a.oninput=()=>{output.value=a.value;fn(+a.value)};
  };
  range('大小',pointMode?7:25,v=>radius=v/10);range('硬度',80,v=>hardness=v);
  const ops=el(edit,'div','repair-tools');
  const undo=button(ops,'撤销一笔',()=>{strokes.pop();replay()}),clear=button(ops,'清空选区',()=>{strokes.length=0;replay()});
  const zoomButton=button(ops,'放大',()=>{zoomed=!zoomed;zoomButton.textContent=zoomed?'适合':'放大';resize()});
  const compare=button(ops,'按住对比',()=>{});
  compare.onpointerdown=e=>{compare.setPointerCapture(e.pointerId);draw(true)};
  compare.onpointerup=compare.onpointercancel=compare.onlostpointercapture=()=>draw();compare.onkeydown=e=>{if(e.key===' ')draw(true)};compare.onkeyup=()=>draw();
  const note=el(side,'p','repair-note','在原片上涂满物体和边缘，再点开始消除。调色和裁剪会在确认后重新应用。');
  const blend=el(side,'label','repair-range','融合强度'),blendVal=el(blend,'output'),blendRange=el(blend,'input');
  blendRange.type='range';blendRange.min=0;blendRange.max=100;blendRange.value=100;
  blendRange.setAttribute('aria-label','融合强度');
  blendRange.oninput=()=>{if(patch){blendVal.value=blendRange.value+'%';patch.opacity=+blendRange.value/100;draw();accept.disabled=!patch.opacity}};
  const run=button(side,'开始消除',generate);run.className='primary';
  const retry=button(side,'重新生成',()=>{patch=null;draw();generate()});
  const footer=el(side,'div','repair-tools');
  const cancel=button(footer,'取消',()=>d.close());
  const accept=button(footer,'确定',()=>{
    if(!patch||current()!==i)return;
    snapshot(i);i.settings.repairs=[...(i.settings.repairs||[]),patch];clearPreset(i);mode='edit';tool='hand';d.close();refresh(true);
  });accept.className='primary';
  function state(){
    for(const b of [run,undo,clear])b.disabled=!!job||!strokes.length||(protect.checked&&!seg);
    cancel.textContent=job?'取消生成':'取消';
    retry.hidden=!patch||fast;retry.disabled=!!job;
    model.hidden=fast;model.disabled=!!job;
    detail.placeholder=model.value==='fill'?'描述要生成的内容':'补充描述（选填）';
    detail.hidden=fast;detail.disabled=!!job;
    for(const b of [smart,quick,pen,rub,auto,protect])b.disabled=!!job||(protect.checked&&!seg);
    locate.hidden=fast&&model.value!=='erase';
    candidates.hidden=locate.hidden;
    for(const b of candidates.children)b.disabled=!!job||locating||!!activeStroke||strokes.some(s=>!s.region);
    if(!fast&&['tattoo','bodyHair'].includes(model.value))detail.placeholder='先涂抹皮肤目标区域';
    locate.disabled=!!job||!!strokes.length||locating||protect.checked;
    if(locating)for(const b of [model,detail,smart,quick,pen,rub,auto,protect,run,undo,clear])b.disabled=true;
    if(!ready){smart.disabled=true;if(!fast)run.disabled=true}
    blend.hidden=!patch;
    if(patch){blendRange.value=Math.round(100*(patch.opacity??1));blendVal.value=blendRange.value+'%'}
    accept.disabled=!patch||!!job||patch.opacity===0;compare.disabled=!patch;
    run.textContent=patch?'继续调整选区':fast?'快速填补':model.value==='erase'?'开始消除':'开始生成';
    if(!job&&!patch)note.textContent=strokes.length
      ? '已涂抹 '+strokes.length+' 笔，确认覆盖物体轮廓后开始。'
      : fast?'涂抹小污点，再点快速填补。':'涂抹要处理的区域，生成后按住对比查看效果。';
    if(locating)note.textContent='AI 正在识别处理范围…';
    if(!locating&&strokes[0]?.region&&!patch&&!job)note.textContent='红色为处理范围，生成前可用画笔和橡皮擦修正。';
    if(ready===false&&!fast)note.textContent='本机未安装 FLUX.2，生成工具不可用。';
  }
  d.addEventListener('keydown',e=>{
    e.stopPropagation();
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo.click()}
    if(e.key==='Enter'&&e.target===d){e.preventDefault();(patch?accept:run).click()}
  });
  function resize(){
    const fit=Math.min(stage.clientWidth/w,stage.clientHeight/h);
    view.style.width=w*fit*(zoomed?2:1)+'px';
    view.style.height=h*fit*(zoomed?2:1)+'px';
  }
  const watcher=new ResizeObserver(resize);watcher.observe(stage);
  function position(e){
    const r=view.getBoundingClientRect();
    return {x:proClamp((e.clientX-r.left)/r.width),y:proClamp((e.clientY-r.top)/r.height)};
  }
  view.onpointerdown=e=>{
    if(locating||job||activeStroke||e.button!==0||(protect.checked&&!seg))return;
    patch=null;view.setPointerCapture(e.pointerId);
    activeStroke={id:e.pointerId,r:radius/100,erase,soft:Math.round((100-hardness)*radius*Math.min(w,h)/60000),pts:[position(e)]};
    stroke(activeStroke);draw();
  };
  view.onpointermove=e=>{
    if(activeStroke?.id!==e.pointerId)return;
    const p=position(e),pts=activeStroke.pts;
    stroke({...activeStroke,pts:[pts.at(-1),p]});pts.push(p);draw();
  };
  view.onpointercancel=()=>{activeStroke=null;replay()};
  view.onpointerup=view.onlostpointercapture=e=>{
    if(activeStroke?.id!==e.pointerId)return;
    strokes.push(activeStroke);activeStroke=null;replay();
    if(auto.checked&&!erase)generate();
  };
  function generate(){
    if(locating||job||activeStroke||!d.open)return;
    if(patch){patch=null;draw();state();return}
    if(!fast&&(!ready||model.value==='fill'&&!detail.value.trim())){note.textContent=ready?'请描述要生成的内容':'本机生成模型不可用';return}
    try{job=makeRepairInput(source,mask,protect.checked?seg:null,!fast&&(PatchMath.sceneKinds.includes(model.value)||Object.hasOwn(garmentTools,model.value)))}catch(e){note.textContent=e.message;return}
    if(fast){
      try{
        patch=packRepair(job,quickRepair(job.rgb,job.mask,512,512));
        note.textContent='快速填补适合小污点。大面积选区建议使用生成式消除。';
      }catch(e){job=null;state();note.textContent=e.message;return}
      job=null;state();draw();return;
    }
    if(!fast){
      state();controller=new AbortController();
      note.textContent='正在本机加载 FLUX.2，首次处理需要一些时间…';
      kleinRepair(job,detail.value,n=>note.textContent='正在本机处理选区 · '+n+' / 4',controller.signal,model.value)
        .then(result=>{
          if(!d.open)return;
          job=null;patch=result;
          if(!['erase','fill','snow','scene','christmas'].includes(model.value))patch.opacity=.8;
          draw();state();note.textContent='按住对比检查边缘，确定后可以撤销。';
        }).catch(e=>{if(d.open){job=null;state();note.textContent=e.message+' 选区已保留。'}});
      return;
    }
  }
  d.addEventListener('close',()=>{controller?.abort();job=null;watcher.disconnect();for(const c of [view,mask,source])c.width=c.height=1});
  state();resize();draw();
  if(pointMode){zoomed=true;zoomButton.textContent='适合';resize();stage.scrollTo((stage.scrollWidth-stage.clientWidth)/2,(stage.scrollHeight-stage.clientHeight)/2)}
}
eraseButton.onclick=()=>openRepair();
eraseButton.title='智能消除 · 本机生成';
searchEntries.push(['智能消除 去杂物 创成式填充',()=>openRepair()]);

// Spot repair uses the live photo, with an explicit apply/cancel transaction.
let spotHardness=50;
const spotPanel=el($('drop'),'div','gy-spot');
spotPanel.hidden=true;
el(spotPanel,'strong','','污点修复画笔');
function spotSlider(name,min,max,value,change){
  const line=el(spotPanel,'label','repair-range',name),out=el(line,'output','',value);
  const r=el(line,'input');r.type='range';r.min=min;r.max=max;r.value=value;r.setAttribute('aria-label',name);
  r.oninput=()=>{out.value=r.value;change(+r.value)};
  return n=>{r.value=n;out.value=String(n)};
}
const spotSize=spotSlider('大小',1,15,brush,n=>{brush=n;$('brushSize').value=n});
spotSlider('硬度',0,100,spotHardness,v=>spotHardness=v);
const spotGuides=cpCheck(spotPanel,'显示参考线',guide,v=>{guide=v;updateGuides()});
const spotOps=el(spotPanel,'div','repair-tools');
let spotSession;
function finishSpot(cancel){
  if(cancel&&spotSession?.item===current()){
    const {item,settings,past,future}=spotSession;
    restore(item,settings);item.past=past;item.future=future;
  }
  spotSession=null;tool='hand';refresh();
}
button(spotOps,'取消',()=>finishSpot(true));
button(spotOps,'确定',()=>finishSpot(false)).className='primary';
const beforeSpotButtons=updateButtons;
updateButtons=function(){
  beforeSpotButtons();
  const i=current(),enabled=tool==='spot'&&!!i;
  spotPanel.hidden=!enabled;
  if(!enabled){spotSession=null;return}
  if(spotSession?.item!==i)spotSession={item:i,settings:state(i),past:i.past.slice(),future:i.future.slice()};
  $('brushControl').hidden=true;spotSize(brush);spotGuides.checked=guide;
};
const quickRetouch=button(document.querySelector('.inspector-head'),'一键精修',()=>{
  aiStudioRetouch();
});
quickRetouch.className='gy-pro-jump';
searchEntries.push(['一键精修 自然原生 清透写真 商业质感 Coser',()=>{setRail('portrait');quickRetouch.click()}]);

// The model sees only a square preview of the requested region. The final
// composite always uses our original alpha, never the model's whole output.
async function runKlein(rgba,kind,detail,progress,signal,steps=4){
  const canvas=newCanvas(512,512),ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.putImageData(new ImageData(rgba,512,512),0,0);
  const source=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  const image=new Uint8Array(await source.arrayBuffer());
  if(signal.aborted)throw Error('已取消');
  const off=window.localAI.watch(progress);
  const cancel=()=>window.localAI.cancel();
  signal.addEventListener('abort',cancel,{once:true});
  try{
    const bytes=await window.localAI.edit({image,kind,detail,steps,seed:Math.floor(Math.random()*1e8)});
    const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
    ctx.drawImage(bitmap,0,0,512,512);bitmap.close();
    return ctx.getImageData(0,0,512,512).data;
  }finally{off();signal.removeEventListener('abort',cancel)}
}
async function kleinRepair(input,detail,progress,signal,kind){
  const rgba=input.rgb.slice();
  if(kind==="erase"||kind==="fill")for(let p=0;p<input.mask.length;p++)if(input.mask[p])rgba.set([255,0,211,255],p*4);
  const out=await runKlein(rgba,kind,detail,progress,signal);
  const rgb=PatchMath.matchEdges(input.rgb,out,input.mask,512,kind==='erase'||kind==='fill');
  return packRepair(input,rgb);
}

// Build a face tile from ungraded source pixels. Keep previous repairs in the
// input, and apply the user's other adjustments only in the regular renderer.
function portraitTile(i,index){
  const s=i.settings,seg=aiEditedSegment(s),f=s.aiFaces?.[index];
  if(!f?.face||!seg||seg.key!==aiGeometry(s))throw Error('请等待人脸分析完成');
  const box=CropMath.pixels(i.img,s),r=s.rotation||0;
  const {x,y,side,area,rect}=PatchMath.faceArea(box,f.face,r);
  const local=proLocalFace(f,area);
  const skin=proSkinMask(seg,[local],512,512,area);
  for(let p=0;p<skin.length;p++){
    const u=area.x+((p%512)+.5)*area.w/512,v=area.y+(Math.floor(p/512)+.5)*area.h/512;
    if(u<0||u>=1||v<0||v>=1)skin[p]=0;
  }
  if(!skin.some(Boolean))throw Error('未检测到可修饰的面部皮肤');
  const bounds={...box,x,y,width:side,height:side};
  const canvas=newCanvas(512,512),ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.save();ctx.imageSmoothingQuality='high';orientPhoto(ctx,i.img,s,bounds);
  ctx.drawImage(i.img,0,0);
  paintRepairs(ctx,s.repairs,i.img.naturalWidth,i.img.naturalHeight);ctx.restore();
  const rgb=ctx.getImageData(0,0,512,512).data;
  return {rgb,skin,r,rect,canvas,bounds,preview:studioTileState(f,area,seg)};
}
function openPortraitAI(i){
  if(i!==current())return;
  const s=i.settings;
  const atLimit=s.repairs?.length>=20;
  const {d,body}=cpModal('AI 精修');d.classList.add('gy-face-dialog');
  const top=el(body,'div','gy-face-top'),who=el(top,'select');
  who.setAttribute('aria-label','选择精修人物');
  s.aiFaces.forEach((f,n)=>{if(f?.face)who.add(new Option(s.people?.[n]?.name||'人物 '+(n+1),String(n)))});
  who.value=String(s.personIndex||0);if(who.selectedIndex<0)who.selectedIndex=0;
  el(top,'span','','本机预览 · 单人');
  const view=newCanvas(512,512),ctx=view.getContext('2d',{willReadFrequently:true});
  body.append(view);
  const inputs=[];
  for(const [name,value] of [['瑕疵修复',85],['高低频磨皮',68],['脸型修正',32]]){
    const row=el(body,'label','gy-face-mix',name),input=el(row,'input'),out=el(row,'output','',value+'%');
    input.setAttribute('aria-label',name);input.type='range';input.min=0;input.max=100;input.value=value;
    input.oninput=()=>{out.value=input.value+'%';queueDraw()};
    input.onchange=()=>draw();inputs.push(input);
  }
  const values=()=>studioFaceValues(...inputs.map(r=>+r.value));
  const line=el(body,'label','gy-face-mix','融合强度'),range=el(line,'input'),amount=el(line,'output','','65%');
  range.type='range';range.min=0;range.max=100;range.value=65;
  const note=el(body,'div','gy-face-status');note.setAttribute('role','status');
  const ops=el(body,'div','gy-face-actions');
  const cancel=button(ops,'取消',()=>d.close());
  const compare=button(ops,'按住对比',()=>{});
  const run=button(ops,'开始生成',generate),apply=button(ops,'应用',()=>{
    if(!tile||busy||i!==current()||s!==i.settings)return;
    snapshot(i);
    s.fine={...s.fine,...studioFaceFields(values(),[+who.value])};
    if(patch?.opacity)s.repairs=[...(s.repairs||[]),patch];
    s.personIndex=+who.value;if(s.people?.[s.personIndex])s.zones=s.people[s.personIndex].zones;clearPreset(i);mode='edit';tool='hand';d.close();refresh(true);
  });
  let tile,patch,busy=false,controller;
  run.hidden=true;
  localModelReady().then(ok=>{run.hidden=atLimit||!ok||!d.open});
  let previewFrame=0;
  function queueDraw(){
    if(!previewFrame)previewFrame=requestAnimationFrame(()=>draw(false,true));
  }
  function draw(before=false,live=false){
    cancelAnimationFrame(previewFrame);previewFrame=0;
    if(!tile||!d.open)return;
    view.dataset.liveWarp=live?'1':'0';
    ctx.drawImage(tile.canvas,0,0);
    if(!before&&patch){
      ctx.save();orientPhoto(ctx,i.img,s,tile.bounds);
      paintRepairs(ctx,[patch],i.img.naturalWidth,i.img.naturalHeight);ctx.restore();
    }
    if(!before){
      tile.preview.fine=studioFaceFields(values(),[0]);tile.preview.fineProtect=s.fineProtect;
      portraitStudioPass(view,tile.preview).reshape();
    }
  }
  function update(){
    who.disabled=busy;run.disabled=busy||!tile;
    compare.disabled=busy||!tile;line.hidden=!patch;range.disabled=busy||!patch;apply.disabled=busy||!tile;
    for(const input of inputs)input.disabled=busy;
    cancel.textContent=busy?'取消生成':'取消';
    run.textContent=busy?'生成中…':patch?'重新生成':'FLUX.2 生成精修';
    apply.classList.add('primary');
  }
  function select(){
    tile=patch=null;ctx.clearRect(0,0,512,512);
    try{
      tile=portraitTile(i,+who.value);
      ['祛斑祛痘','高低频磨皮（脸部）','瘦脸左'].forEach((name,j)=>{
        const d=Object.values(fineById).find(d=>d.name===name);
        const fallback=s.portraitProfile==='儿童'?[46,32,0]:[85,68,32];
        inputs[j].value=s.fine?.[who.value+':'+d.id]?.value??fallback[j];
        inputs[j].nextSibling.value=inputs[j].value+'%';
      });
      draw();
      note.textContent='按住对比查看原片。局部预览不含调色及其他手动调整。';
    }catch(e){note.textContent=e.message}
    update();
  }
  async function generate(){
    if(busy||!tile)return;
    busy=true;update();controller=new AbortController();
    note.textContent='正在加载本机模型，请稍候…';
    try{
      const result=await runKlein(tile.rgb,'portrait','',n=>note.textContent='正在精修面部 · '+n+' / 4',controller.signal);
      if(!d.open)return;
      const {pixels,alpha}=PatchMath.portrait(tile.rgb,result,tile.skin,tile.r);
      patch={...packRepair({rect:tile.rect,alpha},pixels),kind:'portrait',opacity:+range.value/100};
      draw();note.textContent='按住对比查看修饰前的皮肤，拖动滑块调整强度。';
    }catch(e){if(d.open)note.textContent=e.message}
    finally{busy=false;update()}
  }
  range.oninput=()=>{
    amount.value=range.value+'%';
    if(patch){patch.opacity=+range.value/100;queueDraw()}
  };
  range.onchange=()=>draw();
  compare.onpointerdown=e=>{compare.setPointerCapture(e.pointerId);draw(true)};
  compare.onpointerup=compare.onpointercancel=compare.onlostpointercapture=()=>draw();
  compare.onkeydown=e=>{if(e.key===' ')draw(true)};compare.onkeyup=compare.onblur=()=>draw();
  who.onchange=select;
  d.addEventListener('keydown',e=>e.stopPropagation());
  d.addEventListener('close',()=>{cancelAnimationFrame(previewFrame);controller?.abort();view.width=view.height=1});
  select();
}
