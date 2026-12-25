// Store one transparent square per accepted repair, in uncropped photo coordinates.
// History and project restore need no running inference session or network.
const repairImages=new WeakMap();
let warmWorker=null,releaseWorker;
function takeWorker(){
  clearTimeout(releaseWorker);
  const w=warmWorker||new Worker('./repair-worker.js');
  warmWorker=null;return w;
}
function parkWorker(w){
  w.onmessage=w.onerror=null;
  warmWorker=w;
  releaseWorker=setTimeout(()=>{warmWorker?.terminate();warmWorker=null},45000);
}
function safeRepairs(list){
  return Array.isArray(list)?list.slice(0,20).filter(v=>v&&[v.x,v.y,v.side].every(Number.isFinite)&&v.x>=0&&v.x<=1&&v.y>=0&&v.y<=1&&v.side>0&&v.side<=1&&
    typeof v.data==='string'&&v.data.length===1398104&&/^[A-Za-z0-9+/]+==$/.test(v.data)).map(({x,y,side,data})=>({x,y,side,data})):[];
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
    ctx.drawImage(patch,v.x*w,v.y*h,side,side);
  }
}
function makeRepairInput(source,mask,seg){
  const w=source.width,h=source.height,d=mask.getContext('2d').getImageData(0,0,w,h).data;
  let l=w,t=h,r=-1,b=-1;
  for(let y=0,n=3;y<h;y++)for(let x=0;x<w;x++,n+=4)if(d[n]>10){
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  if(r<0)throw Error('请先涂抹需要移除的物体');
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
  if(seg){
    for(let p=0;p<m.length;p++)if(m[p]){
      const u=Math.floor((x+(p%512+.5)/k)*seg.w/w),v=Math.floor((y+(Math.floor(p/512)+.5)/k)*seg.h/h);
      if(u<seg.w&&v<seg.h&&seg.labels[v*seg.w+u]!==0)alpha[p]=m[p]=0;
    }
    if(!alpha.some(Boolean))throw Error('当前区域受主体保护，请重新涂抹或关闭保护');
  }
  if(m.reduce((a,v)=>a+v,0)>m.length*.74)throw Error('请缩小选区，为周围景物留出空间');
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
function openRepair(pointMode=false){
  const i=current();if(!i)return;
  if(i.settings.repairs?.length>=20){toast('这张照片已保存 20 次智能消除');return}
  const {d,body}=cpModal(pointMode?'AI 点修':'智能消除');d.classList.add('repair-dialog');
  const stage=el(body,'div','repair-stage'),source=geometry(i.img,{rotation:0,crop:'original'},3000);
  const w=source.width,h=source.height,ctx=source.getContext('2d');
  paintRepairs(ctx,i.settings.repairs,w,h);
  const mask=newCanvas(w,h),mx=mask.getContext('2d'),view=newCanvas(w,h),vx=view.getContext('2d');stage.append(view);
  const side=el(body,'aside','repair-settings');
  const settings=el(side,'section','repair-card');
  el(settings,'strong','','消除模式选择');
  let fast=false,seg=null;
  const modes=el(settings,'div','repair-tools');
  function switchMode(v){
    fast=v;quick.classList.toggle('active',fast);smart.classList.toggle('active',!fast);
    patch=null;draw();state();
  }
  const smart=button(modes,'生成式消除',()=>switchMode(false),true);
  const quick=button(modes,'快速消除',()=>switchMode(true));
  const auto=cpCheck(settings,'每次笔触后自动消除',false,()=>{});
  const edit=el(side,'section','repair-card');
  el(edit,'strong','','编辑范围');
  const tools=el(edit,'div','repair-tools');
  const protect=cpCheck(edit,'主体保护',false,async v=>{
    patch=null;draw();state();if(!v||seg)return;
    protect.disabled=true;run.disabled=true;
    try{
      await aiInit();
      const input=geometry(i.img,{rotation:0,crop:'original'},1536);
      const result=aiSegment.segment(input);
      try{
        const m=result.categoryMask;
        seg={w:m.width,h:m.height,labels:new Uint8Array(m.getAsUint8Array())};
      }finally{result.close()}
    }catch{protect.checked=false;state();note.textContent='无法分析主体，已关闭保护';return}
    state()
  });
  let erase=false,radius=pointMode?.7:2.5,hardness=80,job=null,patch=null,activeStroke=null,zoomed=false,worker,timeout;
  const strokes=[];
  function draw(before=false){
    vx.drawImage(source,0,0);
    if(before)return;
    if(patch)paintRepairs(vx,[patch],w,h);
    else{vx.globalAlpha=.57;vx.drawImage(mask,0,0);vx.globalAlpha=1}
  }
  function stroke(s){
    mx.save();mx.strokeStyle='#ff3748';mx.globalCompositeOperation=s.erase?'destination-out':'source-over';
    if(s.soft)mx.filter='blur('+s.soft+'px)';
    strokePath(mx,s,w,h);mx.restore();
  }
  function replay(){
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
  compare.onlostpointercapture=()=>draw();compare.onkeydown=e=>{if(e.key===' ')draw(true)};compare.onkeyup=()=>draw();
  const note=el(side,'p','repair-note','在原片上涂满物体和边缘，再点开始消除。调色和裁剪会在确认后重新应用。');
  const run=button(side,'开始消除',generate);run.className='primary';
  const footer=el(side,'div','repair-tools');
  button(footer,'取消',()=>d.close());
  const accept=button(footer,'确定',()=>{
    if(!patch||current()!==i)return;
    snapshot(i);i.settings.repairs=[...(i.settings.repairs||[]),patch];clearPreset(i);mode='edit';tool='hand';d.close();refresh(true);
  });accept.className='primary';
  function state(){
    for(const b of [run,undo,clear])b.disabled=!!job||!strokes.length||(protect.checked&&!seg);
    for(const b of [smart,quick,pen,rub,auto,protect])b.disabled=!!job||(protect.checked&&!seg);
    accept.disabled=!patch||!!job;compare.disabled=!patch;
    run.textContent=patch?'继续调整选区':fast?'快速填补':'开始消除';
    if(!job&&!patch)note.textContent=strokes.length
      ? '已涂抹 '+strokes.length+' 笔，确认覆盖物体轮廓后开始。'
      : fast?'涂抹小污点，再点快速填补。':'在原片上涂满物体和边缘，再点开始消除。调色和裁剪会在确认后重新应用。';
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
    if(job||activeStroke||e.button!==0||(protect.checked&&!seg))return;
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
  view.onlostpointercapture=e=>{
    if(activeStroke?.id!==e.pointerId)return;
    strokes.push(activeStroke);activeStroke=null;replay();
    if(auto.checked&&!erase)generate();
  };
  function stop(){worker?.terminate();worker=null;clearTimeout(timeout);job=null}
  function fail(error){
    console.warn('LaMa',error);stop();state();note.textContent='本机消除未完成，请检查模型安装和可用内存。选区已保留，可重试或取消。';
  }
  function generate(){
    if(patch){patch=null;draw();state();return}
    try{job=makeRepairInput(source,mask,protect.checked?seg:null)}catch(e){note.textContent=e.message;return}
    if(fast){
      try{
        patch=packRepair(job,quickRepair(job.rgb,job.mask,512,512));
        note.textContent='快速填补适合小污点。大面积选区建议使用生成式消除。';
      }catch(e){job=null;state();note.textContent=e.message;return}
      job=null;state();draw();return;
    }
    state();note.textContent='LaMa 正在本机重建背景…';
    try{
      worker=takeWorker();
      timeout=setTimeout(()=>fail('timeout'),120000);
      worker.onerror=e=>fail(e.message);
      worker.onmessage=({data})=>{
        if(data.error)return fail(data.error);
        patch=packRepair(job,data.pixels);parkWorker(worker);worker=null;stop();draw();state();
        note.textContent='按住对比查看消除前的原片。确认后可在精修中撤销。';
      };
      worker.postMessage({rgb:job.rgb,mask:job.mask},[job.rgb.buffer,job.mask.buffer]);
    }catch(e){fail(e)}
  }
  d.addEventListener('close',()=>{stop();watcher.disconnect();for(const c of [view,mask,source])c.width=c.height=1});
  state();resize();draw();
  if(pointMode){zoomed=true;zoomButton.textContent='适合';resize();stage.scrollTo((stage.scrollWidth-stage.clientWidth)/2,(stage.scrollHeight-stage.clientHeight)/2)}
}
eraseButton.onclick=()=>openRepair();
eraseButton.title='智能消除 · 本机 LaMa';
searchEntries.push(['智能消除 去路人 去杂物 LaMa',()=>openRepair()]);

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
  const p=$('panel'),card=p.querySelector('.pro-panel');
  if(!card)return;
  card.open=true;proOpen=true;
  p.scrollTop+=card.getBoundingClientRect().top-p.getBoundingClientRect().top-(p.querySelector('.portrait-sticky')?.offsetHeight||0)-6;
  portraitMarkNav(p,'一键精修');
});
quickRetouch.className='gy-pro-jump';
searchEntries.push(['一键精修 自然原生 清透写真 商业质感 Coser',()=>{setRail('portrait');quickRetouch.click()}]);
