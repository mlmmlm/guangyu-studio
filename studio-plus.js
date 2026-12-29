// Post-processing has an independent set of controls, after retouching and layers.
let cpEditorInput=null;
function studioPostSafe(raw){
  const s=defaults();
  for(const k of effects)if(!['smooth','glow'].includes(k)&&Number.isFinite(raw?.[k]))s[k]=cpClamp(raw[k],...ranges[k]);
  s.colorWork=safeColorWork(raw?.colorWork);s.curves=safeCurves(raw?.curves);
  s.colorEditor=cpSafeEditors(raw?.colorEditor);
  s.colorProEnabled=Object.fromEntries(['grade','editor','hsl'].map(k=>[k,raw?.colorProEnabled?.[k]!==false]));
  const f=safeFx(raw?.fx);s.fx=safeFx({sharp:f.sharp,grain:f.grain});
  s.develop=Develop.safe(raw?.develop);
  return s;
}
function studioColor(i=current()){
  if(!i)return defaults();
  return rail==='finish'?(i.settings.post||=studioPostSafe()):i.settings;
}
function studioPost(c,raw){
  const s=studioPostSafe(raw),enabled=s.colorProEnabled,ctx=c.getContext('2d');
  if(!enabled.hsl)for(const k of hslKeys)s[k]=0;
  if(effects.some(k=>s[k])){
    const im=ctx.getImageData(0,0,c.width,c.height);
    applyTonePixels(im.data,c.width,c.height,s);ctx.putImageData(im,0,0);
  }
  applyCurves(c,s);
  const {black,white,gamma}=s.colorWork;
  applyColorWork(c,enabled.grade?s.colorWork:{black,white,gamma});
  if(c===$('canvas')&&rail==='finish'&&(cpMaskPreview||cpPickMode==='editor')){
    cpEditorInput=ctx.getImageData(0,0,c.width,c.height);
  }
  if(enabled.editor&&s.colorEditor.length){
    const im=ctx.getImageData(0,0,c.width,c.height);
    cpApplyEditors(im.data,s.colorEditor);ctx.putImageData(im,0,0);
  }
  if(s.fx.sharp||s.fx.grain)applyFx(c,s,s.fx);
  Develop.apply(c,s.develop);
}
function studioChips(top,v){
  const entries=cpSafeEditors(studioColor().colorEditor);
  if(!entries.length)entries.push(v);
  entries.forEach((color,j)=>{
    const chip=button(top,'',()=>{cpEditIndex=j;renderPanel();schedule()},j===cpEditIndex);
    chip.classList.add('cp-chip');chip.title='色样 '+(j+1);
    chip.setAttribute('aria-label',chip.title);
    chip.style.background='hsl('+color.hue+' '+color.sat+'% '+color.lumCenter+'%)';
  });
  const add=button(top,'＋',()=>{
    if(!current())return;snapshot();cpEditIndex=entries.push(cpInitialEditor())-1;
    studioColor().colorEditor=entries;clearPreset(current());renderPanel();cpSetPickerIfNeeded();schedule();
  });add.title='添加色样';add.disabled=entries.length>=12;
  const remove=button(top,'−',()=>{
    if(!current())return;snapshot();entries.splice(cpEditIndex,1);studioColor().colorEditor=entries;
    cpEditIndex=Math.max(0,cpEditIndex-1);clearPreset(current());renderPanel();schedule();
  });remove.title='删除当前色样';
  function cpSetPickerIfNeeded(){if(cpPickMode!=='editor')cpSetPicker('editor')}
}
function studioSwatch(v,root=document){
  const read=root.querySelector('.cp-hsl-readout'),sample=root.querySelector('.cp-color-sample');if(!read||!sample)return;
  const rgb=new Uint8ClampedArray(cpHslRgb(v.hue,v.sat/100,v.lumCenter/100).concat(255)),before=rgb.slice();
  cpApplyEditors(rgb,[v]);const [h,s,l]=cpRgbHsl(...rgb);
  const after={hue:h,sat:s*100,lumCenter:l*100};
  const col=d=>'rgb('+d.slice(0,3).join(',')+')';
  read.replaceChildren();
  for(const a of [v,after]){const span=document.createElement('span');span.textContent=cpEditorReadout(a);read.append(span)}
  sample.style.background='linear-gradient(90deg,'+col(before)+' 50%,'+col(rgb)+' 50%)';
  const chip=root.querySelector('.cp-chip.active');if(chip)chip.style.background=col(before);
}
// Shared development controls. Keep the source photo and all edit history non-destructive.
const studioEncoding={limit:0,type:'image/png',quality:.95};
let studioChannel=0,studioRange=0,studioLayer=0;
const studioRenderBase=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){
  if(!raw&&!aiImageCache.has(s)){
    const i=items.find(item=>item.img===img),seg=i&&aiCache.get(i);
    if(seg&&seg.key===aiGeometry(s))aiImageCache.set(s,seg);
  }
  studioRenderBase(c,img,s,limit,raw);
  if(!raw){
    applyRegions(c,s);
    Develop.apply(c,s.develop);
    if(s.post)studioPost(c,s.post);
  }
};
function studioSet(change,commit=true){
  const i=current();if(!i)return;
  if(commit)snapshot(i);
  const s=Develop.safe(studioColor(i).develop);change(s);studioColor(i).develop=s;
  clearPreset(i);mode='edit';
  if(commit){renderPanel();schedule()}
}
function studioSelect(p,title,names,index,change){
  const row=cpRow(p,'studio-select'),l=document.createElement('span'),sel=document.createElement('select');
  l.textContent=title;sel.setAttribute('aria-label',title);
  names.forEach(name=>sel.add(new Option(name,name)));sel.selectedIndex=index;
  sel.onchange=()=>change(sel.selectedIndex);row.append(l,sel);return sel;
}
function studioFields(p,entries){
  const s=Develop.safe(studioColor().develop);
  for(const [k,name] of entries){
    const [min=-100,max=100,initial=0]=Develop.limits[k],decimal=k==='angle'||k==='exposure';
    const value=decimal?v=>(v/10).toFixed(1)+(k==='angle'?'°':' EV'):v=>String(Math.round(v));
    control(p,'dev-'+k,name,min,max,Math.round(s[k]),v=>studioSet(o=>o[k]=v,false));
    const row=p.lastElementChild,input=row.querySelector('input[type=range]'),out=row.querySelector('.value');
    const show=()=>{out.textContent=value(+input.value);input.setAttribute('aria-valuetext',out.textContent)};
    show();input.addEventListener('input',show);
    input.ondblclick=()=>studioSet(o=>o[k]=initial);
  }
}
function studioGeometry(b){
  const s=Develop.safe(studioColor().develop);
  toolButtons(b,[['水平翻转',()=>studioSet(d=>d.flipX=1-d.flipX),s.flipX],['垂直翻转',()=>studioSet(d=>d.flipY=1-d.flipY),s.flipY],['辅助线',()=>document.querySelector('[data-tool="guide"]').click(),guide]]);
  studioFields(b,[['vertical','垂直'],['horizontal','水平'],['angle','旋转'],['aspect','长宽比'],['scale','缩放'],['shiftX','水平偏移'],['shiftY','垂直偏移']]);
  cpCheck(b,'锁定裁剪',!!s.lock,v=>studioSet(d=>d.lock=+v));
}
function developSections({细节:detail,曲线:curve,色阶:levels}){
  const s=Develop.safe(studioColor().develop);
  return {
    配置文件:b=>studioSelect(b,'配置文件',['原照设置','鲜艳','人像','黑白','低反差'],s.profile,n=>studioSet(o=>o.profile=n)),
    影调:b=>{
      studioFields(b,[['exposure','曝光']]);cpGlobal(b,[cpFields[1],cpFields[0],...cpFields.slice(2,4)]);
      studioFields(b,[['whites','白色'],['blacks','黑色'],['texture','纹理'],['clarity','清晰度'],['dehaze','祛雾']]);
      cpGlobal(b,[cpFields[5],cpFields[4],cpFields[6]]);
    },
    色阶:b=>{
      toolButtons(b,['RGB',...Develop.channels].map((name,j)=>[name,()=>{studioChannel=j;renderPanel()},j===studioChannel]));
      const k=studioChannel-1;
      if(k<0)levels(b);else studioFields(b,[['lo'+k,'黑场'],['gamma'+k,'中间调'],['hi'+k,'白场']]);
    },
    曲线:b=>{curve(b);studioFields(b,[['peak','高光'],['lights','亮调'],['darks','暗调'],['toe','阴影']])},
    可选颜色:b=>{
      studioSelect(b,'颜色',Develop.ranges,studioRange,n=>{studioRange=n;renderPanel()});
      toolButtons(b,['相对','绝对'].map((v,j)=>[v,()=>studioSet(o=>o.absolute=j),s.absolute===j]));
      studioFields(b,Array.from('cmyk',(k,n)=>[k+studioRange,['青色','洋红','黄色','黑色'][n]]));
    },
    细节:b=>{detail(b);studioFields(b,[['denoise','噪点消除'],['chroma','减少杂色']])},
    镜头调整:b=>{
      studioFields(b,[['distort','畸变矫正']]);
      cpCheck(b,'锁定裁剪',!!s.lock,v=>studioSet(d=>d.lock=+v));
      studioFields(b,[['falloff','暗角调节'],['midpoint','中点']]);
    },
    透视矫正:studioGeometry,
    校准:b=>['red','green','blue'].forEach((k,n)=>studioFields(b,[[k+'H',Develop.channels[n]+'原色 · 色相'],[k+'S',Develop.channels[n]+'原色 · 饱和度']])),
    创意色彩:b=>{
      cpAction(b,'AI 老照片修复',()=>openRestore());cpAction(b,'AI 超清',()=>openClarity());
      studioFields(b,[['daylight','自然光'],['sun','夕阳光'],['glow','发光']]);
      cpAction(b,'添加创意图层',()=>setRail('creative'));studioLayers(b);
    }
  };
}
function studioCard(p,title,open=true){
  const d=document.createElement('details'),h=document.createElement('summary');d.className='portrait-group-card studio-card';
  d.open=open;h.textContent=title;d.append(h);p.append(d);return cpRow(d,'portrait-group-body');
}
function studioLayers(body){
  const layers=Develop.safe(studioColor().develop).layers;
  if(!layers.length){cpNote(body,'背景 · 选择光影效果以添加图层');return}
  studioLayer=Math.min(studioLayer,layers.length-1);
  const idx=studioLayer,layer=layers[idx];
  const change=(fn,record=true)=>studioSet(s=>fn(s.layers[idx]),record);
  const blends=['正常','滤色','正片叠底','柔光'];
  studioSelect(body,'混合模式',blends,blends.indexOf(layer.blend),j=>change(l=>l.blend=blends[j]));
  control(body,'studio-opacity','不透明度',0,100,layer.amount,v=>change(l=>l.amount=v,false));
  const swap=step=>studioSet(s=>{
    const a=s.layers,j=idx+step;[a[idx],a[j]]=[a[j],a[idx]];studioLayer=j;
  });
  const row=cpRow(body);
  button(row,'上移',()=>swap(1)).disabled=idx===layers.length-1;
  button(row,'下移',()=>swap(-1)).disabled=!idx;
  button(row,'删除',()=>studioSet(s=>s.layers.splice(idx,1)));
  for(let j=layers.length-1;j>=0;j--){
    const l=layers[j],r=cpRow(body,'studio-layer');
    cpCheck(r,'',l.enabled,v=>studioSet(s=>s.layers[j].enabled=v)).setAttribute('aria-label','显示'+l.name);
    button(r,l.name+'   '+Math.round(l.amount)+'%',()=>{studioLayer=j;renderPanel()},j===idx);
  }
  cpNote(body,'背景 · 原始照片');
}
function studioCreative(p){
  const i=current();p.replaceChildren();
  if(!i){cpAction(p,'导入照片',()=>$('file').click());return}
  const body=studioCard(p,'光影'),grid=cpRow(body,'studio-looks'),src=cpPreview(i,i.settings,144);
  Develop.looks.forEach(name=>{
    const layer={name,amount:80,blend:'正常',enabled:true};
    const b=button(grid,name,()=>{
      if(i.settings.develop?.layers?.length>=16){toast('已达到 16 个图层');return}
      studioSet(s=>{studioLayer=s.layers.push(layer)-1});
    });
    const c=document.createElement('canvas');c.width=src.width;c.height=src.height;
    c.getContext('2d').drawImage(src,0,0);Develop.apply(c,{layers:[layer]});b.prepend(c);
  });
  studioLayers(studioCard(p,'图层属性'));
}
railNames.creative='创意工具';
$('creativeOpen').onclick=()=>setRail('creative');
$('retouchNav').onclick=()=>setRail('portrait');
function studioFilmStyles(p){
  const i=current(),s=Develop.safe(i.settings.develop);
  const b=studioCard(p,'胶片模拟');
  studioFields(b,[['filmStrength','风格强度']]);
  const grid=cpRow(b,'studio-looks'),src=cpPreview(i,{...i.settings,develop:{...s,film:0}},130);
  Develop.films.forEach((name,j)=>{
    const btn=button(grid,name,()=>studioSet(d=>d.film=j),s.film===j);
    const c=document.createElement('canvas');c.width=src.width;c.height=src.height;
    c.getContext('2d').drawImage(src,0,0);Develop.apply(c,{film:j,filmStrength:s.filmStrength});btn.prepend(c);
  });
  cpNote(b,'光屿本地模拟，色彩效果可微调。');
}
function studioHistory(p){
  const i=current();if(!i)return;
  p.replaceChildren();
  const b=studioCard(p,'历史记录');
  const row=cpRow(b);button(row,'撤销',undo).disabled=!i.past.length;button(row,'重做',redo).disabled=!i.future.length;
  const names={skinTarget:'AI 全身肤色统一',repairs:'智能消除',erase:'局部修补',pro:'一键精修',colorWork:'色阶与颜色分级',colorEditor:'色彩编辑器',develop:'调色与光影',post:'后调色',fx:'细节与质感',regions:'局部区域',fine:'人像美化',zones:'分区调整',curves:'曲线',crop:'裁剪',rotation:'旋转',match:'追色',spots:'修复',faceBrush:'手动推脸',warps:'液化',...Object.fromEntries(cpFields.map(([k,n])=>[k,n]))};
  const history=[...i.past,state(i)];
  for(let j=history.length-1;j>=0;j--){
    const s=history[j].settings,prev=history[j-1]?.settings;
    const k=prev&&[...new Set([...Object.keys(s),...Object.keys(prev)])].find(k=>JSON.stringify(s[k])!==JSON.stringify(prev[k]));
    const patch=k==='repairs'&&s.repairs?.length>(prev.repairs?.length||0)?s.repairs.at(-1):null;
    const effect={redraw:'AI 面部重绘与光影',expression:'笑容管理',portrait:'生成式精修',colorize:'老照片上色',restore:'老照片修复'}[patch?.kind];
    const title=j===0?'起始状态':effect||names[k]||(hslKeys.includes(k)?'HSL':'调整照片');
    const item=button(b,(j===history.length-1?'●  ':'')+j+'   '+title,()=>{
      while(i.past.length>j){i.future.push(state(i));restore(i,i.past.pop())}
      mode='edit';refresh();
    });item.className='studio-history';item.disabled=j===history.length-1;
  }
}
const studioPanelBase=renderPanel;
renderPanel=function(){
  studioPanelBase();
  const p=$('panel'),creative=rail==='creative';
  document.body.dataset.rail=rail;
  $('creativeOpen').classList.toggle('active',creative);
  $('retouchNav').classList.toggle('active',!creative);
  $('savePreset').textContent=creative?'保存新配方':'保存新预设';
  const icon=document.querySelector('.inspector-head i');
  icon.dataset.icon=creative?'spark':document.querySelector('[data-rail="'+rail+'"] i')?.dataset.icon||'sliders';
  paintIcons(icon.parentElement);
  if(creative)studioCreative(p);
  if(rail==='match'&&current())studioFilmStyles(p);
  if(rail==='history')studioHistory(p);
  if(rail==='crop'&&current())studioGeometry(studioCard(p,'透视与翻转'));
  if(['local','clothes','image'].includes(rail)&&current())regionPanel(p);

};

// Local adjustments use the same corrected segmentation as portrait retouching.
const studioRegions=['背景','头发','身体皮肤','面部皮肤','衣物','其他','主体','皮肤'];
let studioRegion=6;
function safeRegions(value){
  const out={};
  studioRegions.forEach((name,k)=>{
    const a=value?.[k];if(!a)return;
    const v=['light','sat','warm'].map(field=>Number.isFinite(a[field])?Math.max(-100,Math.min(100,a[field])):0);
    if(v.some(Boolean))out[k]={light:v[0],sat:v[1],warm:v[2]};
  });
  return out;
}
const studioSafeBase=safeSettings;
safeSettings=function(s){const out=studioSafeBase(s);out.regions=safeRegions(s?.regions);if(s?.post)out.post=studioPostSafe(s.post);return out};
function regionPanel(p){
  const i=current(),idx=rail==='clothes'?4:rail==='image'?0:studioRegion;
  const b=studioCard(p,'局部 · '+studioRegions[idx]);p.prepend(b.parentNode);
  if(rail==='local')toolButtons(b,[6,0,7,3,2,1,4,5].map(n=>[studioRegions[n],()=>{studioRegion=n;renderPanel()},idx===n]));
  if(aiCache.get(i)?.key!==aiGeometry(i.settings)){
    cpNote(b,aiStatus||'等待分析照片');
    cpAction(b,'分析照片',()=>aiAnalyze(i,true));return;
  }
  for(const [key,name] of [['light','亮度'],['sat','饱和度'],['warm','冷暖']]){
    control(b,'region-'+key,name,-100,100,i.settings.regions?.[idx]?.[key]||0,v=>{
      const regions=i.settings.regions||={};(regions[idx]||={})[key]=v;
      clearPreset(i);mode='edit';
    });
  }
  cpAction(b,'重置当前区域',()=>{snapshot(i);if(i.settings.regions)delete i.settings.regions[idx];clearPreset(i);renderPanel();schedule()});
}
function applyRegions(canvas,s){
  if(!s.regions)return;
  const regions=safeRegions(s.regions),seg=aiEditedSegment(s);
  if(!Object.keys(regions).length||!seg||seg.key!==aiGeometry(s))return;
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d'),image=ctx.getImageData(0,0,w,h),d=image.data;
  const adjustments=aiClassNames.map((_,k)=>['light','sat','warm'].map(key=>
    ((regions[k]?.[key]||0)+(k?(regions[6]?.[key]||0):0)+([2,3].includes(k)?(regions[7]?.[key]||0):0))));
  const {w:mw,h:mh,labels}=seg;
  for(let y=0,n=0;y<h;y++){
    const py=Math.max(0,(y+.5)*mh/h-.5),y0=Math.floor(py),a=y0*mw,b=Math.min(y0+1,mh-1)*mw,ty=py-y0;
    for(let x=0;x<w;x++,n+=4){
      const px=Math.max(0,(x+.5)*mw/w-.5),l=Math.floor(px),r=Math.min(l+1,mw-1),tx=px-l;
      const v=adjustments[labels[a+l]],u=adjustments[labels[a+r]],q=adjustments[labels[b+l]],t=adjustments[labels[b+r]];
      const lum=.213*d[n]+.715*d[n+1]+.072*d[n+2];
      for(let k=0;k<3;k++){
        const gain=((1-ty)*(v[k]*(1-tx)+u[k]*tx)+ty*(q[k]*(1-tx)+t[k]*tx));
        if(!gain)continue;
        if(k===0)for(let j=0;j<3;j++)d[n+j]+=gain*.65;
        if(k===1)for(let j=0;j<3;j++)d[n+j]+=(d[n+j]-lum)*gain*.01;
        if(k===2){d[n]+=gain*.45;d[n+2]-=gain*.45}
      }
    }
  }
  ctx.putImageData(image,0,0);
}
const studioPngBase=png;
png=async function(i){
  if(Object.keys(safeRegions(i.settings.regions)).length){
    await aiAnalyze(i);
    if(aiImageCache.get(i.settings)?.key!==aiGeometry(i.settings))throw Error('局部分析未完成，请重新分析照片');
  }
  return studioPngBase(i);
};
function studioExport(batch=false){
  if(!current())return;
  const {d,body}=cpModal('导出至本地');d.classList.add('studio-dialog');
  const formats=['image/png','image/jpeg','image/webp'],sizes=[0,4096,3000,2048,1080];
  const scope=studioSelect(body,'照片',['当前照片','已选 '+selected.size+' 张','全部 '+items.length+' 张'],+batch,()=>{});
  scope.options[1].disabled=!selected.size;
  const fmt=studioSelect(body,'格式',['PNG','JPEG','WebP'],formats.indexOf(studioEncoding.type),n=>quality.hidden=!n);
  const size=studioSelect(body,'长边',['原尺寸',...sizes.slice(1).map(v=>v+' px')],sizes.indexOf(studioEncoding.limit),()=>{});
  const quality=cpRow(body,'studio-quality');quality.hidden=!fmt.selectedIndex;
  control(quality,'export-quality','质量',1,100,Math.round(studioEncoding.quality*100),v=>studioEncoding.quality=v/100,false);
  const status=cpRow(body,'studio-status'),go=button(body,'导出',async()=>{
    const list=scope.selectedIndex===0?[current()]:scope.selectedIndex===1?[...selected].map(n=>items[n]):items.slice();
    if(!list.length)return;
    studioEncoding.limit=sizes[size.selectedIndex];studioEncoding.type=formats[fmt.selectedIndex];
    go.disabled=true;d.oncancel=e=>e.preventDefault();d.querySelector('.cp-dialog-head button').disabled=true;
    try{
      const files=[];
      for(const i of list){
        status.textContent='正在导出 '+(files.length+1)+' / '+list.length;
        await new Promise(r=>setTimeout(r,30));
        const blob=await png(i),extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[blob.type];
        if(blob.type!==studioEncoding.type)throw Error('设备不支持该格式，请选择 PNG');
        const name=(list.length>1?String(files.length+1).padStart(3,'0')+'-':'')+outputName(i.name).replace(/png$/,extension);
        files.push({name,blob});
      }
      if(files.length===1)download(files[0].blob,files[0].name);
      else download(await zipFiles(files),'光屿批量导出.zip');
      d.close();toast('已生成 '+files.length+' 张照片');
    }catch(err){status.textContent=err.message||'导出失败，请尝试减小尺寸'}
    finally{go.disabled=false;d.oncancel=null;d.querySelector('.cp-dialog-head button').disabled=false}
  });go.className='primary';
}
$('export').onclick=()=>studioExport();
$('exportBatch').onclick=()=>studioExport(true);

const studioSyncBase=$('sync').onclick;
$('sync').onclick=()=>{
  const i=current();if(!i||![...selected].some(n=>items[n]!==i)){toast('请勾选要同步的其他照片');return}
  studioSyncBase();
  for(const n of selected)if(items[n]!==i){items[n].settings.regions=safeRegions(i.settings.regions);items[n].settings.post=i.settings.post?studioPostSafe(i.settings.post):undefined}
};
function studioSyncOptions(){
  const i=current();if(!i)return;
  const {d,body}=cpModal('选择同步内容');d.classList.add('studio-dialog');
  const choices=[
    ['基础调色、HSL 和颜色分级',effects.filter(k=>!['smooth','glow'].includes(k)).concat('colorEditor','colorWork','colorProEnabled')],
    ['影调、色阶、镜头和创意图层',['develop']],
    ['锐化、颗粒和图像效果',['fx']],['AI 超清（全部人物和背景）',['clarity']],
    ['一键精修与 AI 人像',['pro','aiAdjust','fineProtect']],['局部区域',['regions']],['后调色',['post']]
  ].map(([name,keys])=>[cpCheck(body,name,true,()=>{}),keys]);
  const note=cpRow(body,'studio-status');
  button(body,'同步到选中图片',()=>{
    const targets=[...selected].map(n=>items[n]).filter(t=>t&&t!==i),keys=choices.flatMap(([c,k])=>c.checked?k:[]);
    if(!targets.length||!keys.length){note.textContent='请选择调整项目并勾选其他照片';return}
    for(const t of targets){
      snapshot(t);
      for(const k of keys)t.settings[k]=structuredClone(i.settings[k]);
      if(keys.includes("clarity")&&t.settings.clarity)t.settings.clarity.people=[];
      if(keys.includes("pro"))delete t.settings.proPerson;
      clearPreset(t);
    }
    d.close();refresh();toast('已同步到 '+targets.length+' 张照片');
  }).className='primary';
}
button(document.querySelector('.inspector-footer'),'⚙',studioSyncOptions).title='选择同步内容';
for(const name of cpGroups)searchEntries.push([name,()=>{setRail('color');cpNavigate(name)}]);
for(const [name,list] of Object.entries(fineGroups))searchEntries.push([[name,...list.map(v=>v.name)].join(' '),()=>{setRail('portrait');portraitNavigate(name)}]);
searchEntries.push(['创意 图层 光影 '+Develop.looks.join(' '),()=>setRail('creative')],['批量导出 JPEG PNG WebP',()=>studioExport(selected.size>0)]);
document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'&&!document.querySelector('dialog[open]')){e.preventDefault();openSearch()}
});

// Keep the same controls, shortcuts and selection state in the two layouts.
const studioFilm=document.querySelector('.filmstrip'),studioFoot=document.querySelector('.stage-foot');
const studioLeft=filmHead.firstElementChild,studioRight=filmHead.lastElementChild;
filter.options[0].textContent='未筛选';
filter.add(new Option('未评分','unrated'));
for(let n=1;n<=5;n++)filter.add(new Option(n+' 星及以上','stars'+n));
for(const o of [...label.options].slice(1))filter.add(new Option(o.text+'色标',o.value));
sort.add(new Option('星级优先','rating'));
const studioChoose=button(studioLeft,'去挑图',()=>openGallery());
studioLeft.insertBefore(filter,$('selectAll'));studioLeft.insertBefore(sort,$('selectAll'));studioLeft.insertBefore(studioChoose,$('selectAll'));
filmHead.insertBefore(metaBar,studioRight);
metaBar.append($('filename'));
studioRight.append($('compare'),$('split'));
$('compare').title='切换原图和编辑效果';$('split').title='左右对比';
$('drop').append($('size'),$('brushControl'));
studioFoot.hidden=true;
for(const [id,title,short] of [['flagKeep','留用 · P','⚑'],['flagReject','排除 · X','⊠']]){$(id).title=title;$(id).textContent=short}
const studioFilmBase=renderFilm,studioButtonBase=updateButtons;
function studioCount(){
  $('count').textContent='已选 '+selected.size+' 张（共'+items.length+'张）';
  $('syncFooter').disabled=!current()||!selected.size;
}
updateButtons=function(){studioButtonBase();studioCount()};
function studioMatches(m){
  if(photoFilter==='all')return true;
  if(photoFilter.startsWith('stars'))return m.rating>=Number(photoFilter.at(-1));
  if(photoFilter==='rated')return !!m.rating;
  if(photoFilter==='unrated')return !m.rating;
  return m.label===photoFilter||m.flag===photoFilter;
}
function studioSorted(){
  const a=items.map((_,n)=>n);
  if(photoSort==='rating')a.sort((x,y)=>photoMeta(items[y]).rating-photoMeta(items[x]).rating);
  if(photoSort==='name')a.sort((x,y)=>items[x].name.localeCompare(items[y].name,undefined,{numeric:true}));
  return a;
}
renderFilm=function(){
  studioFilmBase();studioCount();
  const cards=$('photos').children;
  studioSorted().forEach((n,j)=>{
    const c=cards[n];if(!c)return;
    c.style.order=j;c.style.display=studioMatches(photoMeta(items[n]))?'':'none';
    c.dataset.number=n+1;
  });
  label.style.background=label.value==='none'?'conic-gradient(#ff55c9,#ff0,#8f8,#57f,#ff55c9)':label.value;
};
const studioGrip=cpRow(studioFilm,'studio-grip');
studioGrip.title='拖动调整缩略图大小，双击还原';
studioGrip.onpointerdown=e=>{
  studioGrip.setPointerCapture(e.pointerId);
  const y=e.clientY,h=$('photos').offsetHeight;
  studioGrip.onpointermove=v=>studioFilm.style.setProperty('--tile',Math.min(165,Math.max(42,h+y-v.clientY-4))+'px');
};
studioGrip.onlostpointercapture=()=>studioGrip.onpointermove=null;
studioGrip.ondblclick=()=>studioFilm.style.removeProperty('--tile');
const studioTools=[...extraTools.children];
for(const t of ['fit','hand','guide',studioTools[0],'warp','spot',studioTools[1],'clone',eraseButton,studioTools[2],'crop','local']){
  const b=typeof t==='string'?toolbar.querySelector('[data-tool="'+t+'"]'):t;if(b)toolbar.append(b);
}
$('reset').querySelector('span').textContent='重置效果';
renderFilm();renderPanel();updateButtons();schedule();
if(new URLSearchParams(location.search).has('mac'))document.body.classList.add('studio-mac');
