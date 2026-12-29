// Preset recipes edit the same per-person fields as manual controls.
function studioFaceValues(blemish,smooth,shape,texture=55){
  return {'祛斑祛痘':blemish,'质感保留':texture,'高低频磨皮（脸部）':smooth,
    '瘦脸':shape,'V脸':Math.round(shape*.55),'面部轮廓平滑':Math.min(100,Math.round(shape*1.35))};
}
function studioFaceFields(values,subjects){
  const fields={};
  for(const n of subjects)for(const d of [...fineGroups[G1],...fineGroups[G2],...fineGroups[G3]]){
    const value=values[d.name.replace(/[左右]$/,'')];
    if(value!=null)fields[n+':'+d.id]={value,rx:d.rx,ry:d.ry};
  }
  return fields;
}
async function studioSubjects(i,all=fineAllPeople){
  if(!i)return [];
  const s=i.settings;
  await aiAnalyze(i);
  if(i!==current()||s!==i.settings)return [];
  const out=(s.aiFaces||[]).map((f,n)=>f?.face?n:-1).filter(n=>n>=0&&(all||n===(s.personIndex||0)));
  if(!out.length||aiEditedSegment(s)?.key!==aiGeometry(s)){toast('未识别到当前人物，请检查人物定位或重新分析');return []}
  return out;
}
async function aiStudioRetouch(){
  const i=current(),subjects=await studioSubjects(i);
  if(!subjects.length)return;
  const s=i.settings;
  const amounts=({男:[80,51,22,74],儿童:[46,32,0,77],长辈女:[65,54,17,72],长辈男:[58,42,12,80],女:[89,75,38,48]})[s.portraitProfile]||[85,68,32,56];
  snapshot(i);clearPreset(i);
  s.fine={...s.fine,...studioFaceFields(studioFaceValues(...amounts),subjects)};
  mode='edit';portraitOpenGroups.add(G1);setRail('portrait');refresh();portraitNavigate(G1);
  toast('已精修 '+subjects.length+' 人 · 祛瑕疵 '+amounts[0]+'  磨皮 '+amounts[1]+'  脸型 '+amounts[2]);
}
async function launchStudioFace(){
  const i=current();
  if((await studioSubjects(i,true)).length&&i===current())openPortraitAI(i);
}
// Local preview has its own semantic mask. Map cropped, rotated image
// coordinates to the analysis grid once, never paint into the source.
function studioTileState(f,area,seg){
  const local=proLocalFace(f,area);
  local.outline=f.outline?.map(p=>({x:(p.x-area.x)/area.w,y:(p.y-area.y)/area.h}));
  const s={aiFaces:[local]},labels=new Uint8Array(512*512);
  s.aiGeometry=aiGeometry(s);
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const u=Math.floor((area.x+(x+.5)*area.w/512)*seg.w),v=Math.floor((area.y+(y+.5)*area.h/512)*seg.h);
    if(u>=0&&v>=0&&u<seg.w&&v<seg.h)labels[y*512+x]=seg.labels[v*seg.w+u];
  }
  aiImageCache.set(s,{key:s.aiGeometry,w:512,h:512,labels});
  return s;
}

// Strength is always computed from the pre-preset state. A color selection
// can be layered over a portrait recipe without resetting face adjustments.
const studioRecipes=[];
function studioRecipe(group,name,portrait,color={}){
  studioRecipes.push({group,name,portrait:portrait&&studioFaceValues(...portrait),color,
    category:portrait?(Object.keys(color).length?'组合':'人像'):'色彩',id:'studio-'+studioRecipes.length});
}
studioRecipe('肤质肤色','质感肌',[88,63,24,78]);
studioRecipe('肤质肤色','奶油肌',[93,85,30,28],{glow:12,brightness:5,contrast:-7});
studioRecipe('肤质肤色','原生肌',[72,45,12,88]);
studioRecipe('肤质肤色','肤色-中性',null,{warmth:-2,tint:3,orangeSat:-8,orangeLum:6});
studioRecipe('肤质肤色','肤色-清冷',null,{warmth:-14,tint:5,orangeLum:9,redSat:-6});
studioRecipe('婚纱','柔白缎面',[82,70,29,57],{highlights:-18,shadows:12,brightness:6,fade:6});
studioRecipe('婚纱','法式暖白',[77,65,21,61],{warmth:12,tint:5,fade:9,saturation:-8});
studioRecipe('婚礼跟拍','烛光晚宴',[72,49,14,69],{warmth:14,shadows:17,highlights:-20,vivid:7});
studioRecipe('婚礼跟拍','自然纪实',[67,38,8,86],{contrast:8,shadows:14,saturation:-6});
studioRecipe('儿童','柔光童年',[45,32,0,80],{brightness:7,vivid:9,shadows:8});
studioRecipe('胶片','柯达暖金',null,{warmth:19,fade:16,highlights:-17,contrast:10});
studioRecipe('胶片','青灰电影',null,{warmth:-13,fade:11,saturation:-23,contrast:14,tint:-3});
studioRecipe('新生儿','奶白柔光',[31,28,0,86],{warmth:5,fade:8,brightness:8,redSat:-7});
studioRecipe('旅拍','海岛晴空',null,{vivid:18,blueSat:16,shadows:11,contrast:8,highlights:-16});
studioRecipe('旅拍','落日橘光',null,{warmth:21,orangeSat:12,fade:7,shadows:9});
studioRecipe('孕妇','柔粉暖调',[73,60,12,66],{warmth:9,tint:9,glow:7});
studioRecipe('全家福','明亮合影',[62,46,0,72],{brightness:5,shadows:10,highlights:-9});
studioRecipe('写真','清透人像',[86,72,36,52],{brightness:7,orangeLum:6,warmth:-5});
studioRecipe('写真','黑白肖像',[79,51,19,89],{saturation:-100,contrast:21,shadows:6});
studioRecipe('毕业 / 证件照','自然证件',[82,52,0,77],{brightness:4,contrast:4});
studioRecipe('毕业 / 证件照','青春毕业季',[65,45,0,73],{vivid:12,shadows:10,brightness:6});
function studioBlend(i){
  const b=i.base._studio,t=i.strength/100;
  for(const [key,to] of Object.entries(b.color))i.settings[key]=Math.round(b.before[key]+(to-b.before[key])*t);
  if(Object.keys(b.faces).length){
    const fine=i.settings.fine??={};
    for(const [key,entry] of Object.entries(b.faces)){
      const from=b.original[key];
      if(t===0){if(from)fine[key]=from;else delete fine[key];continue}
      fine[key]={...entry,value:Math.round((from?.value||0)*(1-t)+entry.value*t)};
    }
  }
}
const blendBeforeStudio=blendPreset;
blendPreset=function(i){
  if(i.base?._studio){studioBlend(i);return}
  blendBeforeStudio(i);
  const b=i.base?._savedShape;
  if(b)i.settings.shape=i.strength?{...b.shape,amount:Math.round(b.shape.amount*i.strength/100)}:b.original;
};
async function studioPick(p){
  const i=current();if(!i)return;
  const subjects=p.portrait?await studioSubjects(i,fineAllPeople||p.group==='全家福'):[];
  if(current()!==i||p.portrait&&!subjects.length)return;
  snapshot(i);
  const prev=i.base?._studio;
  if(prev&&prev.category===p.category&&JSON.stringify(prev.subjects)===JSON.stringify(subjects)){i.strength=0;studioBlend(i)}
  const faces=p.portrait?studioFaceFields(p.portrait,subjects):{};
  const original={},before={};
  for(const key of Object.keys(faces))if(i.settings.fine?.[key])original[key]={...i.settings.fine[key]};
  for(const key of Object.keys(p.color))before[key]=i.settings[key]||0;
  i.base={_studio:{category:p.category,subjects,original,faces,before,color:p.color}};
  i.presetId=p.id;i.strength=100;studioBlend(i);mode='edit';refresh();
}
const studioDock=el($('drop'),'aside','gy-presets');
studioDock.setAttribute('aria-label','预设面板');
for(const event of ['pointerdown','mousedown','wheel','dblclick','keydown'])studioDock.addEventListener(event,e=>e.stopPropagation());
const studioTop=el(studioDock,'header');el(studioTop,'strong','','预设');
const studioIcon=(p,name,glyph,fn)=>{const b=button(p,glyph,fn);b.title=name;b.setAttribute('aria-label',name);return b};
studioIcon(studioTop,'预设说明','?',()=>toast('点击预设应用，滑动强度预览。可叠加人像与色彩，点 ＋ 保存当前调整。'));
el(studioTop,'span');
action(studioTop,'搜索',()=>{studioSearch.hidden=!studioSearch.hidden;if(!studioSearch.hidden)studioSearch.focus();else{studioSearch.value='';studioListDraw()}},'search');
studioIcon(studioTop,'新建预设','＋',()=>$('savePreset').click());
studioIcon(studioTop,'关闭预设','×',()=>studioDock.hidden=true);
const studioSearch=el(studioDock,'input');studioSearch.placeholder='搜索预设名称';studioSearch.hidden=true;studioSearch.oninput=()=>studioListDraw();
let studioPersonal=false;
const studioTabs=el(studioDock,'nav');
for(const name of ['推荐','我的'])button(studioTabs,name,()=>{studioPersonal=name==='我的';studioListDraw()});
const studioFilters=el(studioDock,'header'),studioFilter=el(studioFilters,'select');
studioFilter.setAttribute('aria-label','筛选预设');
for(const name of ['全部预设','人像','色彩','组合','Coser'])studioFilter.add(new Option(name,name));
studioFilter.onchange=()=>studioListDraw();
studioIcon(studioFilters,'刷新预设','↻',()=>{studioFilter.selectedIndex=0;studioSearch.value='';studioListDraw()});
const studioList=el(studioDock,'div','gy-pre-list'),studioMix=el(studioDock,'div','gy-pre-mix');
bindPreviewSliders(studioMix);
const studioFooter=el(studioDock,'footer');
button(studioFooter,'导入',()=>$('importPreset').click());
const studioLibrary=openLibrary;
button(studioFooter,'预设管理',()=>{source=studioPersonal?'mine':'recommended';category='全部';studioLibrary()});
button(studioFooter,'同步',()=>$('sync').click());
const studioExpanded=new Set(['肤质肤色','我的预设']);
function studioListDraw(){
  const offset=studioList.scrollTop;
  studioList.replaceChildren();studioMix.replaceChildren();
  [...studioTabs.children].forEach((b,n)=>b.classList.toggle('active',!!n===studioPersonal));
  const i=current();
  const none=button(studioList,'无效果',()=>{
    const photo=current();if(!photo?.base)return;
    snapshot(photo);photo.strength=0;blendPreset(photo);clearPreset(photo);mode='edit';refresh();
  },!i?.presetId);
  none.disabled=!i?.base;
  const q=studioSearch.value.trim().toLowerCase(),groups=new Map();
  for(const p of studioPersonal?personal:[...studioRecipes,...builtins]){
    const name=p.group||(studioPersonal?'我的预设':p.category);
    if(studioFilter.selectedIndex&&p.category!==studioFilter.value)continue;
    if(q&&!(name+p.name).toLowerCase().includes(q))continue;
    if(!groups.has(name))groups.set(name,[]);groups.get(name).push(p);
  }
  for(const [name,items] of groups){
    const box=el(studioList,'details');box.open=!!q||studioExpanded.has(name)||items.some(p=>p.id===i?.presetId);
    box.ontoggle=()=>{if(!q&&box.isConnected)box.open?studioExpanded.add(name):studioExpanded.delete(name)};
    el(box,'summary','',name);
    for(const p of items)button(box,p.name,()=>p.group?studioPick(p):applyPreset(p),p.id===i?.presetId);
  }
  if(!groups.size)el(studioList,'p','',studioPersonal&&!q?'点 ＋ 保存第一份预设':'未找到匹配预设');
  studioList.scrollTop=offset;
  studioMix.hidden=!i?.base;
  if(i?.base){
    const label=el(studioMix,'header','','预设强度'),value=el(label,'output','',i.strength+'%');
    const r=el(studioMix,'input');r.type='range';r.value=i.strength;r.setAttribute('aria-label','预设强度');
    let changing=false;
    r.oninput=()=>{if(!changing)snapshot(i);changing=true;i.strength=+r.value;value.value=r.value+'%';blendPreset(i);schedule()};
    r.onchange=()=>{changing=false;renderPanel();renderFilm()};
  }
}
const studioOldPresets=renderPresets;
renderPresets=function(rebuild){studioOldPresets(rebuild);studioListDraw()};
openLibrary=function(){if(compact.matches)return studioLibrary();studioDock.hidden=false;studioListDraw()};
$('presetOpen').onclick=()=>{if(!compact.matches&&!studioDock.hidden)studioDock.hidden=true;else openLibrary()};
studioDock.hidden=innerWidth<1120;
studioListDraw();
const studioMore=action(toolbar,'更多工具',showTools,'grid');
toolbar.insertBefore(studioMore,studioTools[2]);
searchEntries.push(['AI 精修 磨皮 脸型修正',launchStudioFace]);
for(const [id,name] of Object.entries(editModes))searchEntries.push([name,()=>openRepair(false,id)]);

// A saved look transfers the face style, never the source person's landmarks.
const studioSaveOriginal=$('presetForm').onsubmit;
$('presetForm').onsubmit=e=>{
  const count=personal.length,shape=safeShape(current()?.settings.shape);
  studioSaveOriginal(e);
  if(personal.length>count){
    if(shape){personal.at(-1).extra.shape={...shape,person:-1};persist()}
    studioPersonal=true;studioFilter.selectedIndex=0;studioSearch.value='';studioListDraw();
  }
};
const studioApplyOriginal=applyPreset;
applyPreset=function(p){
  const photo=current(),original=safeShape(photo?.settings.shape);
  studioApplyOriginal(p);
  const shape=safeShape(p.extra?.shape);
  if(!photo?.base||!shape)return;
  photo.base._savedShape={original,shape:{...shape,person:fineAllPeople?-1:photo.settings.personIndex||0}};
  blendPreset(photo);renderPanel();schedule();
};
