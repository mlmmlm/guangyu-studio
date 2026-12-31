// Paint native-size adjustments in bands. getTransform includes crop, rotation
// and scaling for the current preview, export or subsequent generation.
function paintRedraw(ctx,patch,x,y,side,amount){
  const m=ctx.getTransform(),a=m.transformPoint({x,y}),b=m.transformPoint({x:x+side,y:y+side});
  const l=Math.max(0,Math.floor(Math.min(a.x,b.x))),t=Math.max(0,Math.floor(Math.min(a.y,b.y)));
  const w=Math.min(ctx.canvas.width,Math.ceil(Math.max(a.x,b.x)))-l;
  const end=Math.min(ctx.canvas.height,Math.ceil(Math.max(a.y,b.y)));
  if(w<1||end<=t||!amount)return;
  const tile=newCanvas(w,Math.min(384,end-t)),g=tile.getContext('2d',{willReadFrequently:true});
  for(let top=t;top<end;top+=384){
    const h=Math.min(384,end-top);
    g.resetTransform();g.clearRect(0,0,w,h);g.translate(-l,-top);
    g.transform(m.a,m.b,m.c,m.d,m.e,m.f);g.drawImage(patch,x,y,side,side);
    const image=ctx.getImageData(l,top,w,h);
    Redraw.combine(image.data,g.getImageData(0,0,w,h).data,amount);
    ctx.putImageData(image,l,top);
  }
  tile.width=1;
}
function redrawMask(tile,i,index,withNeck=false){
  const local=tile.preview.aiFaces[0],f=local.face;
  const seg=aiEditedSegment(tile.preview),box=CropMath.pixels(i.img,i.settings);
  const protect=new Uint8Array(512*512),shape=new Float32Array(protect.length);
  const nearby=i.settings.aiFaces.filter((v,j)=>v?.face&&j!==index).map(({face:q})=>({
    x:(box.x+q.x*box.width-tile.bounds.x)/tile.bounds.width,y:(box.y+q.y*box.height-tile.bounds.y)/tile.bounds.height,
    rx:q.rx*box.width/tile.bounds.width,ry:q.ry*box.height/tile.bounds.height}));
  // Extend only below the jaw along the face axis, inside exposed body skin.
  const neck=withNeck?Redraw.neckMask(seg.labels,512,local):null;
  for(let p=0;p<shape.length;p++){
    const x=(p%512+.5)/512,y=((p>>9)+.5)/512;
    const dist=((x-f.x)/f.rx)**2+((y-f.y)/f.ry)**2;
    if(((!neck||!neck[p])&&(dist>=1.1||seg.labels[p]!==3))||nearby.some(q=>((x-q.x)/q.rx)**2+((y-q.y)/q.ry)**2<1.17)){
      protect[p]=1;continue;
    }
    if(neck?.[p]){
      shape[p]=1;
      tile.skin[p]=neck[p];
    }else shape[p]=Redraw.ramp((1.1-dist)/.35);
  }
  const faceMask=Redraw.smooth(Redraw.smooth(shape,512,4),512,4);
  for(let j=0;j<shape.length;j++)faceMask[j]=Math.max(0,2*faceMask[j]-1);
  if(neck)for(let p=0;p<shape.length;p++)if(neck[p])faceMask[p]*=neck[p];
  return {faceMask,protect};
}
async function generateRedraw(i,index,level,fast,kind,progress,signal){
  const tile=portraitTile(i,index),local=tile.preview.aiFaces[0];
  const masks=redrawMask(tile,i,index,kind==='redraw');
  const modelKind=kind==='redraw'?'redraw'+level:kind;
  const generated=await runKlein(tile.rgb,modelKind,'',progress,signal,fast?2:4);
  if(signal.aborted)throw Error('已取消');
  const c=newCanvas(512,512);
  c.getContext('2d').putImageData(new ImageData(generated,512,512),0,0);
  const faces=(await localVision(c,'face')).faceLandmarks.map(aiFaceRegions);
  const pairs=faces.map(f=>Redraw.anchors(local,f)).find(Boolean);
  if(!pairs)throw Error('生成面部与原片位置不符，已拦截。请换用标准模式或降低重绘程度重试。');
  if(['grin','closedSmile','closeLips'].includes(kind)){
    const lips=local.lips;
    if(!lips)throw Error('未识别到嘴唇，请换用更清晰的照片');
    // Blend over both lip contours, leaving the eyes, chin and nose untouched.
    const rx=lips.rx*1.55,ry=Math.max(lips.ry*2.2,lips.rx*.78);
    for(let p=0;p<masks.faceMask.length;p++){
      const x=(p%512+.5)/512,y=((p>>9)+.5)/512;
      const distance=((x-lips.x)/rx)**2+((y-lips.y)/ry)**2;
      masks.faceMask[p]*=Redraw.ramp((1-distance)/.4);
    }
  }
  const aligned=Redraw.align(generated,pairs,512);
  const {alpha,pixels}=Redraw.encode({...tile,...masks},aligned,level,kind,PatchMath.originalIndex);
  return {...packRepair({alpha,rect:tile.rect},pixels),kind:['grin','closedSmile','closeLips'].includes(kind)?'expression':'redraw',opacity:1};
}
const redrawNames={grin:'露齿笑',closedSmile:'抿嘴笑',closeLips:'闭合嘴巴',redraw:'AI 面部重绘',light:'AI 补光',deShadow:'祛除面部阴影',softShadow:'柔化阴影'};
async function openRedraw(kind='redraw'){
  const i=current();if(!i)return toast('请先导入照片');
  const s=i.settings;
  if(s.repairs?.length>=20)return toast('已达 20 次局部修复上限');
  if(document.querySelector('.gy-redraw[open]'))return;
  const list=await studioSubjects(i,true);
  if(!list.length||current()!==i||i.settings!==s||document.querySelector('.gy-redraw[open]'))return;
  const title=redrawNames[kind],isFace=kind==='redraw';
  const d=el(document.body,'dialog','gy-redraw');d.setAttribute('aria-label',title);
  d.onclose=()=>{job?.abort();controller.abort();watcher.disconnect();d.remove()};
  d.onkeydown=e=>e.stopPropagation();
  const stage=el(d,'div','rd-stage'),pair=el(stage,'div','rd-pair');
  const before=newCanvas(1,1),after=newCanvas(1,1);
  pair.append(before,after);after.hidden=true;
  const card=el(d,'aside','rd-card'),header=el(card,'header');
  el(header,'strong','',title);el(header,'small','','FLUX.2');
  const close=button(header,'×',()=>d.close());close.setAttribute('aria-label','关闭属性面板');
  const settings=el(card,'section'),heading=el(settings,'div','rd-row');
  el(heading,'span','',isFace?'重绘设置':'选择人物');
  let level=2,fast=false,busy=false,ready=false,patches=[],strength=100;
  const chosen=new Set([list.includes(s.personIndex)?s.personIndex:list[0]]),controller=new AbortController();
  let job,activeResult;
  const results=[];
  const key=()=>[...chosen].sort((a,b)=>a-b).join(',');
  const limit=isFace?5:list.length;
  const multi=cpCheck(heading,'多人重绘',false,onMulti);
  const people=el(settings,'div','rd-people');
  const selectAll=button(heading,'全选',()=>{list.forEach(n=>chosen.add(n));invalidate()});
  selectAll.hidden=true;
  function onMulti(){
    selectAll.hidden=!multi.checked||list.length>limit;
    if(!multi.checked){
      const first=chosen.values().next().value??list[0];chosen.clear();chosen.add(first);
    }else if(list.length<=limit)list.forEach(n=>chosen.add(n));
    invalidate();
  }
  const buttons=list.map(n=>{
    const b=button(people,'',()=>{
      if(!multi.checked)chosen.clear();
      if(!chosen.has(n)&&chosen.size>=limit){status.textContent='每次最多重绘 5 人，请先取消一位';return}
      chosen.has(n)?chosen.delete(n):chosen.add(n);invalidate();
    });
    const thumb=newCanvas(104,104);b.append(thumb);el(b,'span','','人物 '+(n+1));return b;
  });
  const controls=el(settings,'div','rd-level');controls.hidden=!isFace;
  const label=el(controls,'label','rd-row','重绘程度'),help=el(label,'span','rd-help','?');
  help.title=Redraw.descriptions.map((a,k)=>(k+1)+'档 · '+Redraw.titles[k]+'  '+a).join('\n');
  const value=el(label,'output'),slider=el(controls,'input');
  slider.setAttribute('aria-label','重绘程度');slider.type='range';slider.min=1;slider.max=5;slider.step=1;slider.value=level;
  const steps=el(controls,'div','rd-steps');
  Redraw.titles.forEach((text,k)=>button(steps,text,()=>{slider.value=k+1;slider.oninput()}));
  slider.oninput=()=>{level=+slider.value;invalidate()};
  const modes=el(controls,'div','rd-row rd-modes');el(modes,'span','','重绘模式');
  const speed=button(modes,'极速',()=>{fast=true;invalidate()}),normal=button(modes,'标准',()=>{fast=false;invalidate()});
  const hint=el(settings,'div','rd-hint'),icon=el(hint,'div','rd-icon');icon.dataset.icon='portrait';paintIcons(hint);
  const status=el(hint,'p');status.setAttribute('role','status');
  const gallery=el(settings,'div','rd-results');
  gallery.setAttribute('aria-label','生成结果');
  const progress=el(settings,'progress','rd-progress');
  const cancelJob=button(settings,'取消生成',()=>job?.abort());
  const adjust=el(settings,'section','rd-adjust');
  sceneSlider(adjust,'融合强度',100,v=>{strength=v;after.style.opacity=v/100;apply.disabled=!v});
  const exact=newCanvas(1,1);pair.append(exact);exact.hidden=true;
  adjust.querySelector('input').addEventListener('input',()=>{exact.hidden=true;after.hidden=false});
  function renderResult(canvas,list,percent){
    const copy={...s,repairs:[...(s.repairs||[]),...list.map(v=>({...v,opacity:percent/100}))]};
    aiImageCache.set(copy,aiImageCache.get(s));
    renderImage(canvas,i.img,copy,2400);
  }
  adjust.querySelector('input').onchange=()=>{
    if(!patches.length||!valid())return;
    renderResult(exact,patches,strength);
    exact.hidden=false;after.hidden=true;
  };
  const actions=el(card,'footer'),run=button(actions,'加速生成',generate),apply=button(actions,'应用',commit);
  const toolbar=el(d,'div','rd-bar');
  const zoomBtn=button(toolbar,'放大人脸',()=>zoomFace(!zoomed)),compare=button(toolbar,'按住对比',()=>{});
  const showOriginal=v=>{exact.style.visibility=after.style.visibility=v?'hidden':'visible'};
  compare.onpointerdown=e=>{compare.setPointerCapture(e.pointerId);showOriginal(true)};
  compare.onpointerup=compare.onpointercancel=compare.onlostpointercapture=compare.onblur=()=>showOriginal(false);
  compare.onkeydown=e=>{if(e.key===' ')showOriginal(true)};compare.onkeyup=()=>showOriginal(false);
  function sync(){
    for(const b of settings.querySelectorAll('input,button'))b.disabled=busy;
    run.disabled=!ready||busy||!chosen.size;
    cancelJob.hidden=progress.hidden=!busy;cancelJob.disabled=!busy;
    run.textContent=busy?'生成中…':patches.length?'继续生成':'加速生成';
    apply.hidden=adjust.hidden=compare.hidden=!patches.length;
    apply.disabled=busy||!strength;icon.hidden=!!patches.length;
    if(!patches.length)exact.hidden=true;
    after.hidden=!patches.length||!exact.hidden;
    after.style.opacity=strength/100;
    buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(chosen.has(list[k]))));
    for(let k=0;k<5;k++)steps.children[k].classList.toggle('active',k+1===level);
    speed.classList.toggle('active',fast);normal.classList.toggle('active',!fast);
    value.value=level;slider.style.setProperty('--step',(level-1)*25+'%');
    slider.setAttribute('aria-valuetext',level+' · '+Redraw.titles[level-1]);
  }
  function display(result,render=true){
    activeResult=result;patches=result?.patches||[];
    exact.hidden=true;
    if(result&&render)renderResult(after,patches,100);
    if(result&&strength!==100){renderResult(exact,patches,strength);exact.hidden=false}
    for(const r of results){
      r.button.hidden=r.key!==key();
      r.button.setAttribute('aria-pressed',String(result===r));
    }
    gallery.hidden=!result;
    hint.classList.toggle('has-result',!!result);
    sync();
  }
  function remember(next){
    const tag=(fast?'极速':'标准')+(isFace?' · '+level+'档':'');
    const r={patches:next,key:key(),tag};
    renderResult(after,next,100);
    r.button=button(gallery,'',()=>{
      if(busy||!valid())return;
      display(r);status.textContent='当前预览 · '+tag;
    });
    const f=s.aiFaces[chosen.values().next().value].face,w=after.width,h=after.height;
    const size=Math.max(f.rx*w,f.ry*h)*2.08;
    const thumb=newCanvas(220,220);
    thumb.getContext('2d').drawImage(after,f.x*w-size/2,f.y*h-size/2,size,size,0,0,220,220);
    r.button.append(thumb);el(r.button,'span','',tag);
    gallery.prepend(r.button);results.unshift(r);
    // Keep only compact patches and thumbnails, never a full frame per variant.
    let count=results.reduce((total,x)=>total+x.patches.length,0);
    while(results.length>8||count>20){const old=results.pop();count-=old.patches.length;old.button.remove()}
    for(const [j,x] of results.filter(x=>x.key===r.key).entries())x.button.setAttribute('aria-label','生成结果 '+(j+1)+' '+x.tag);
    display(r,false);gallery.scrollTop=0;
  }
  function invalidate(){
    if(activeResult?.key!==key())display(results.find(x=>x.key===key()));else sync();
    if(activeResult){
      status.textContent='当前预览 · '+activeResult.tag+'，继续生成可保留对比';
    }else
    status.textContent=!ready?'请先配置 FLUX.2':!chosen.size?'请先选择人物':
      '已选择'+[...chosen].map(n=>'人物 '+(n+1)).join('、')+'，点击「生成」试试'+(isFace?'\n'+Redraw.descriptions[level-1]:'');
    if(zoomed)zoomFace(true);
  }
  function valid(){return d.open&&!controller.signal.aborted&&current()===i&&i.settings===s}
  async function generate(){
    if(!valid()||busy||!ready||!chosen.size)return;
    if(chosen.size+(s.repairs?.length||0)>20){status.textContent='选中人数超过剩余局部修复次数，请减少人数';return}
    job=new AbortController();progress.max=(fast?2:4)*chosen.size;progress.value=0;
    busy=true;sync();
    try{
      const next=[];
      for(const n of chosen){
        const label='人物 '+(n+1)+' · '+(next.length+1)+' / '+chosen.size;
        status.textContent=label+'\n正在生成…';
        const patch=await generateRedraw(i,n,level,fast,kind,k=>{
          progress.value=next.length*(fast?2:4)+k;
          status.textContent=label+'\n正在生成 '+k+' / '+(fast?2:4);
        },job.signal);
        if(!valid())return;
        if(job.signal.aborted)throw Error('已取消');
        next.push(patch);
      }
      remember(next);
      status.textContent='已生成 '+next.length+' 人，请放大核对五官和肤质';
    }catch(e){status.textContent=(job.signal.aborted?'已取消生成。':e.message)+(patches.length?' 已保留上次结果。':'')}
    finally{job=null;busy=false;sync()}
  }
  function commit(){
    if(!valid()||busy||!patches.length||!strength)return;
    snapshot(i);
    s.repairs=[...(s.repairs||[]),...patches.map(v=>({...v,opacity:strength/100}))];
    clearPreset(i);mode='edit';tool='hand';d.close();refresh(true);
  }
  let zoomed=false,drag,move;
  function zoomFace(v){
    zoomed=v;zoomBtn.textContent=v?'显示全图':'放大人脸';
    const f=s.aiFaces[chosen.values().next().value??list[0]].face;
    const w=before.width,h=before.height,fit=Math.min(stage.clientWidth/w,stage.clientHeight/h);
    const scale=v?Math.max(fit,Math.min(stage.clientWidth/(w*f.rx*3.6),stage.clientHeight/(h*f.ry*3.6),3)):fit;
    pair.style.width=scale*w+'px';pair.style.height=scale*h+'px';
    stage.scrollLeft=pair.clientWidth*f.x-stage.clientWidth/2;stage.scrollTop=pair.clientHeight*f.y-stage.clientHeight/2;
  }
  stage.ondblclick=()=>zoomFace(!zoomed);
  stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);drag=[stage.scrollLeft+e.clientX,stage.scrollTop+e.clientY]};
  stage.onpointermove=e=>{if(drag){stage.scrollLeft=drag[0]-e.clientX;stage.scrollTop=drag[1]-e.clientY}};
  stage.onlostpointercapture=()=>drag=null;
  header.onpointerdown=e=>{
    if(e.target.closest('button')||compact.matches)return;
    const rect=card.getBoundingClientRect();move=[e.clientX-rect.left,e.clientY-rect.top];header.setPointerCapture(e.pointerId);
  };
  header.onpointermove=e=>{
    if(!move)return;
    const r=d.getBoundingClientRect();
    card.style.left=proClamp(e.clientX-r.left-move[0],0,r.width-card.offsetWidth)+'px';
    card.style.top=proClamp(e.clientY-r.top-move[1],0,r.height-card.offsetHeight)+'px';
  };
  header.onlostpointercapture=()=>move=null;
  function layout(){
    const rect=$('canvasArea').getBoundingClientRect();
    if(!compact.matches&&rect.width>520&&rect.height>300){
      Object.assign(d.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
    }else d.removeAttribute('style');
    card.style.top=card.style.left='';zoomFace(zoomed);
  }
  const watcher=new ResizeObserver(layout);
  d.showModal();watcher.observe($('canvasArea'));
  try{
    renderImage(before,i.img,s,2400);
    buttons.forEach((b,k)=>{
      const f=s.aiFaces[list[k]].face,w=before.width,h=before.height,side=Math.max(f.rx*w,f.ry*h)*2.18;
      b.firstChild.getContext('2d').drawImage(before,w*f.x-side/2,h*f.y-side/2,side,side,0,0,104,104);
    });
    layout();sync();status.textContent='检查生成服务…';
    ready=await localModelReady();invalidate();
  }catch(e){status.textContent=e.message;run.disabled=true}
}
for(const [id,name] of Object.entries(redrawNames))searchEntries.unshift([name+' '+name.replace(/ /g,''),()=>openRedraw(id)]);

for(const [id,name] of Object.entries({...garmentTools,...petTools})){
  quickTools.push(localEditTool(name,id));
}
const baseRedrawPanel=renderPanel;
renderPanel=function(){
  baseRedrawPanel();
  if(!current()||!['clothes','pet'].includes(rail))return;
  const pet=rail==='pet',panel=$('panel');
  const body=studioCard(panel,pet?'宠物美化':'衣服调整');
  panel.prepend(body.parentNode);
  const grid=el(body,'div','gy-background');
  for(const [id,name] of Object.entries(pet?petTools:garmentTools))button(grid,name,()=>openRepair(false,id));
  if(pet)cpNote(body,'涂抹需要处理的毛发或眼睛，可分别选择左右眼。');
};

// Use one small semantic map across all export bands. This adjustment lives in
// photo settings so crop changes can recompute the mask without re-sampling RGB.
function toneSource(c,s,seg){
  const n=512,small=newCanvas(n,n),ctx=small.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(c,0,0,n,n);
  const data=ctx.getImageData(0,0,n,n).data;
  const face=proSkinMask(seg,s.aiFaces||[],n,n),body=new Float32Array(n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const idx=Math.floor((y+.5)*seg.h/n)*seg.w+Math.floor((x+.5)*seg.w/n);
    if(seg.labels[idx]===2)body[y*n+x]=1;
  }
  return {data,face,body:Redraw.smooth(body,n,2),n};
}
function applyTone(c,source,opts){
  const {data,face,body,n}=source;
  const layer=newCanvas(n,n),ctx=c.getContext('2d',{willReadFrequently:true});
  layer.getContext('2d').putImageData(new ImageData(Redraw.toneMap(data,face,body,opts,n),n,n),0,0);
  ctx.save();ctx.setTransform(c.width/n,0,0,c.height/n,0,0);
  paintRedraw(ctx,layer,0,0,n,1);ctx.restore();
}
async function openTone(){
  const i=current();if(!i)return toast('请先导入照片');
  const s=i.settings;
  await aiAnalyze(i);
  if(i!==current()||s!==i.settings)return;
  const seg=aiEditedSegment(s);
  if(seg?.key!==aiGeometry(s))return toast('请先重新分析照片');
  const {d,note,card,viewer,footer}=sceneDialog('AI 全身肤色统一');
  const base=newCanvas(1,1);sceneRender(base,i.img,s,2048);
  const source=toneSource(base,s,seg),{n,data,face,body}=source;
  const view=newCanvas(base.width,base.height),ctx=view.getContext('2d',{willReadFrequently:true});
  const opts=Redraw.safeTone(s.skinTarget)||{color:null,face:60,body:60};
  const box=card('肤色吸管'),label=el(box,'div','rd-swatch'),chip=el(label,'span'),val=el(label,'output');
  button(box,'从照片取色',()=>{picking=true;view.style.cursor='crosshair';note.textContent='点选作为参考的脸颊或身体皮肤。'});
  button(box,'自动取色',auto);
  sceneSlider(card('人物'),'AI 肤色统一（脸部）',opts.face,v=>{opts.face=v;update()});
  sceneSlider(box,'AI 肤色统一（身体）',opts.body,v=>{opts.body=v;update()});
  if(s.skinTarget)button(box,'移除肤色统一',()=>commit(null));
  const apply=footer(()=>commit(opts.face||opts.body?opts:null));
  function commit(value){
    if(i!==current()||s!==i.settings)return d.close();
    snapshot(i);if(value)s.skinTarget=Redraw.safeTone(value);else delete s.skinTarget;
    clearPreset(i);mode='edit';d.close();refresh(true);
  }
  let frame,picking=false,before=false;
  function update(){
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(!d.open)return;
      ctx.drawImage(base,0,0);
      if(opts.color&&!before)applyTone(view,source,opts);
    });
  }
  function sample(x,y){
    const colors=[[],[],[]],auto=x==null;
    const hasFace=face.some(v=>v>.65);
    for(let p=0;p<face.length;p++){
      if(auto?((hasFace?face[p]:body[p])<.7):Math.hypot((p%n)-x,(p>>9)-y)>4||Math.max(face[p],body[p])<.52)continue;
      const j=p*4;
      if(data[j+1]<26||data[j+1]>243)continue;
      colors.forEach((a,k)=>a.push(data[j+k]));
    }
    if(colors[0].length<4)return false;
    opts.color=colors.map(a=>a.sort((a,b)=>a-b)[a.length>>1]);
    return true;
  }
  function display(){
    apply.disabled=!opts.color;picking=!opts.color;
    view.style.cursor=picking?'crosshair':'grab';
    chip.style.background=opts.color?'rgb('+opts.color.join(',')+')':'transparent';
    val.value=opts.color?'RGB  '+opts.color.join('  '):'尚未取色';
    note.textContent=opts.color?'当前参考色用于所有已识别人物。可调整脸部和身体的统一程度。':'未识别到足够的皮肤区域，请尝试手动取色。';
    update();
  }
  function auto(){if(!sample())opts.color=null;display()}
  viewer(view,v=>{before=v;update()});
  view.addEventListener('pointerdown',e=>{
    if(!picking)return;
    e.stopImmediatePropagation();
    const r=view.getBoundingClientRect();
    if(!sample((e.clientX-r.left)*n/r.width,(e.clientY-r.top)*n/r.height)){
      note.textContent='请在识别到的皮肤区域内取色，避开五官与高光。';return;
    }
    display();
  },true);
  if(opts.color)display();else auto();
}
searchEntries.unshift(['AI全身肤色统一 肤色吸管 多人肤色统一',openTone]);
