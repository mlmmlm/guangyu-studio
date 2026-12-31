// Home, local projects, culling and mobile navigation share the active editor session.
const compact=matchMedia('(max-width:700px)');
function el(p,tag,cls='',text=''){
  const node=document.createElement(tag);node.className=cls;node.textContent=text;p.append(node);return node;
}
function action(p,name,fn,icon,cls=''){
  const b=button(p,'',fn);b.className=cls;
  if(icon){const i=el(b,'i');i.dataset.icon=icon;paintIcons(b)}
  el(b,'span','',name);b.title=name;b.setAttribute('aria-label',name);return b;
}
Object.assign(iconPaths,{
  home:'<path d="M3 10 12 3l9 7v10H3zM10 20v-6h4v6"/>',
  folder:'<path d="M2 5h8l2 3h10v12H2z"/>',
  camera:'<path d="M2 7h5l2-3h6l2 3h5v13H2z"/><circle cx="12" cy="13" r="4"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  cloud:'<path d="M6 19a5 5 0 0 1-1-10 7 7 0 0 1 14 1 5 5 0 0 1-1 9z"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 10v7m0-11v2"/>',
  user:'<circle cx="12" cy="7" r="4"/><path d="M4 21c0-10 16-10 16 0z"/>',
  back:'<path d="m15 4-8 8 8 8"/>',more:'<circle cx="12" cy="12" r="10"/><path d="M6 12h2m3 0h2m3 0h2"/>',
  sync:'<rect x="2" y="7" width="15" height="13" rx="2"/><path d="M7 6V3h15v13h-4M3 17l6-6 7 7"/>'
});
const homePage=el(document.body,'section','gy-home'),homeAside=el(homePage,'aside','home-aside'),homeMain=el(homePage,'main','home-main');
const homeTitle=el(homeAside,'h1');const homeLogo=el(homeTitle,'img','gy-app-icon');homeLogo.src='./assets/icon.png';homeLogo.alt='';el(homeTitle,'span','','光屿修图');
const projectSearch=el(document.querySelector('.topbar'),'input','home-search');projectSearch.placeholder='⌕   搜索所有项目';
const brand=document.querySelector('.brand');brand.replaceChildren();action(brand,'主页',()=>goHome(),'home');action(brand,'光屿助手',assistantPanel,'spark');
const galleryPage=el(document.body,'section','gy-gallery');
const mobileDock=el(document.body,'nav','phone-dock');
let screenName='home',homeSection='主页',projectId='',projectName='',projectKind='照片',owner='我创建的',projectList=[],recentScope='最近浏览',projectSort='上次打开时间',projectType='所有类型';
let receiving=false,lastStored='',saveTimer,saveQueue=Promise.resolve(),importAction=null,importAsProject=false,libraryReady=false;
const photoBin=[],projectBlobs=new WeakMap();
function setScreen(name){
  screenName=name;document.body.dataset.screen=name;
  if(name!=='editor'&&typeof stopCamera==='function'){stopCamera();if(rail==='camera'){rail='portrait';document.body.dataset.rail=rail}}
  $('galleryOpen').classList.toggle('active',name==='gallery');
  $('retouchNav').classList.toggle('active',name==='editor'&&rail!=='creative');
  $('creativeOpen').classList.toggle('active',name==='editor'&&rail==='creative');
  if(name==='editor'){requestAnimationFrame(()=>{fitCanvas();schedule()})}
  if(name==='gallery')renderGallery();else galleryObserver?.disconnect();
  if(name==='home')drawHome();
  if(compact.matches)window.scrollTo(0,0);
}
function editPhoto(n=active,category){
  if(rail==='camera'&&!category)category='portrait';
  if(!items[n]){choosePhotos(false,()=>editPhoto(active,category));return}
  active=n;mode='edit';tool='hand';zoom='fit';$('zoom').value='fit';
  setScreen('editor');if(category)setRail(category);
  refresh(true);if(compact.matches)phoneTab('预设');
}
function goHome(section='主页'){
  homeSection=section;setScreen('home');saveNow().then(readProjects);
}
const localDB=new Promise((resolve,reject)=>{
  const q=indexedDB.open('guangyu-projects',1);
  q.onupgradeneeded=()=>{for(const name of ['projects','photos'])q.result.createObjectStore(name)};
  q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
});
async function projectQuery(name,key){
  const db=await localDB;return new Promise((ok,bad)=>{
    const store=db.transaction(name).objectStore(name),q=key?store.get(key):store.getAll();
    q.onsuccess=()=>ok(q.result);q.onerror=()=>bad(q.error);
  });
}
async function projectWrite(meta,photos){
  const db=await localDB;
  return new Promise((ok,bad)=>{
    const t=db.transaction(['projects','photos'],'readwrite');
    t.objectStore('projects').put(meta,meta.id);
    if(photos)t.objectStore('photos').put(photos,meta.id);
    t.oncomplete=()=>ok(true);t.onabort=()=>bad(t.error);
  });
}
async function readProjects(){
  try{projectList=await projectQuery('projects');if(screenName==='home')drawHome()}
  catch{toast('本机项目存储不可用，请通过项目菜单导出备份')}
}
function thumb(i,size=250,edited=false){
  if(edited)return cpPreview(i,i.settings,size);
  const c=document.createElement('canvas'),z=Math.min(1,size/Math.max(i.img.naturalWidth,i.img.naturalHeight));
  c.width=Math.max(1,Math.round(i.img.naturalWidth*z));c.height=Math.max(1,Math.round(i.img.naturalHeight*z));
  c.getContext('2d').drawImage(i.img,0,0,c.width,c.height);return c;
}
const coverCache=new WeakMap();
function projectCover(i){
  if(!coverCache.has(i.img))coverCache.set(i.img,thumb(i).toDataURL('image/jpeg',.8));
  return coverCache.get(i.img);
}
function queueSave(){
  if(!libraryReady||!items.length||receiving)return;
  clearTimeout(saveTimer);saveTimer=setTimeout(saveNow,750);
}
function saveNow(){
  clearTimeout(saveTimer);
  if(!items.length||receiving)return saveQueue;
  projectId||=crypto.randomUUID();projectName||=items[0].name.replace(/\.[^.]+$/,'');
  const fingerprint=JSON.stringify([projectId,projectName,active,items.map(i=>[i.src.slice(-48),i.name,i.settings,photoMeta(i)])]);
  if(lastStored===fingerprint)return saveQueue;
  lastStored=fingerprint;
  const list=items.slice(),meta={id:projectId,name:projectName,owner,kind:projectKind,time:Date.now(),active,count:list.length,
    edited:list.filter(i=>i.past.length||i.edited).length,covers:list.slice(0,3).map(projectCover)};
  const records=list.map(i=>({name:i.name,settings:clone(i.settings),meta:clone(photoMeta(i)),edited:!!(i.past.length||i.edited)}));
  saveQueue=saveQueue.then(async()=>{
    for(let j=0;j<list.length;j++){
      const i=list[j];if(!projectBlobs.has(i))projectBlobs.set(i,await (await fetch(i.src)).blob());
      records[j].blob=projectBlobs.get(i);
    }
    return projectWrite(meta,records);
  }).catch(()=>{lastStored='';toast('本机存储不足或不可用，当前照片仍保留，请先导出项目');return false});
  return saveQueue;
}
function releasePhotos(){
  previewPhoto=null;previewBases.clear();portraitFrames.length=0;draggingTone=false;livePointer=null;panelRefreshPending=false;clearTimeout(settlePreview);
  for(const i of items)if(i.src.startsWith('blob:'))URL.revokeObjectURL(i.src);
  items=[];selected.clear();active=0;lastStored='';projectId='';projectName='';projectKind='照片';owner='我创建的';
  mode='edit';tool='hand';zoom='fit';maskPreview=false;maskId=null;photoFilter='all';filter.value='all';
  $('canvas').width=1;$('canvas').height=1;$('size').textContent='';$('filename').textContent='';
}
async function restoreProject(m){
  if(m.id===projectId&&items.length){if(compact.matches)editPhoto();else openGallery();return}
  if(await saveNow()===false)return;
  const loaded=[];
  try{
    const photos=await projectQuery('photos',m.id);
    for(const r of photos){
      const src=URL.createObjectURL(r.blob),img=await loadImage(src);
      const i={name:r.name,src,img,settings:safeSettings(r.settings),meta:r.meta,past:[],future:[],edited:r.edited,presetId:null,base:null,strength:100};
      loaded.push(i);projectBlobs.set(i,r.blob);
    }
    if(!loaded.length)throw Error();
    releasePhotos();items=loaded;active=Math.min(m.active,items.length-1);selected=new Set([active]);
    projectId=m.id;projectName=m.name;projectKind=m.kind;owner=m.owner;refresh(true);if(compact.matches)editPhoto();else openGallery();
  }catch{toast('暂时无法读取此项目')}
}
function choosePhotos(fresh=false,then=null){
  importAsProject=fresh;importAction=then;$('file').click();
}
const libraryImportBase=importFiles;
async function receiveFiles(files,fresh,then){
  if(!files.length)return;
  if(fresh&&await saveNow()===false)return;
  const previous=items.length;
  receiving=true;try{await libraryImportBase(files)}finally{receiving=false}
  if(items.length===previous)return;
  if(fresh){
    const added=items.slice(previous);items=items.slice(0,previous);releasePhotos();
    items=added;active=0;selected=new Set([0]);
  }
  if(then){refresh(true);then()}
  else if(fresh&&items.length>1){openGallery();refresh(true)}
  else editPhoto();
  queueSave();
}
$('file').onchange=async e=>{
  const files=Array.from(e.target.files),fresh=importAsProject||!items.length,then=importAction;
  e.target.value='';importAction=null;importAsProject=false;await receiveFiles(files,fresh,then);
};
$('file').oncancel=()=>{importAsProject=false;importAction=null};
$('import').onclick=()=>choosePhotos();
const baseScheduleLibrary=schedule;
schedule=function(){baseScheduleLibrary();queueSave()};
const baseFilmLibrary=renderFilm;
renderFilm=function(){baseFilmLibrary();queueSave()};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&items.length)saveNow()});
function bindDrop(node,fresh,then){
  node.ondragover=e=>{e.preventDefault();node.classList.add('dropping')};node.ondragleave=()=>node.classList.remove('dropping');
  node.ondrop=e=>{e.preventDefault();node.classList.remove('dropping');receiveFiles([...e.dataTransfer.files],fresh,then)};
}
function selectBox(p,title,options,value,fn){
  const s=el(p,'select');s.setAttribute('aria-label',title);
  for(const v of options)s.add(new Option(v,v));s.value=value;s.onchange=()=>fn(s.value);return s;
}
function askName(title,value,submit){
  const {d,body}=cpModal(title);d.classList.add('studio-dialog');
  const input=el(body,'input','gy-text');input.maxLength=60;input.value=value;input.select();
  const finish=()=>{if(!input.value.trim())return;d.close();submit(input.value.trim())};
  input.onkeydown=e=>{if(e.key==='Enter')finish()};button(body,'确定',finish).className='primary';
}
function assistantPanel(){
  const {d,body}=cpModal('光屿助手');d.classList.add('studio-dialog');
  cpNote(body,'输入想做的调整，在本机查找相应工具。');
  const input=el(body,'input','gy-text');input.placeholder='例如 提亮、修肤、胶片、裁剪';input.focus();
  const list=cpRow(body);
  input.oninput=()=>{
    const q=input.value.trim().replace(/我想|帮我|照片|一下/g,'');list.replaceChildren();
    const entries=[['提亮 补光 自动校准',cpCalibrate],['磨皮 修肤 去痘',()=>{setRail('portrait');portraitNavigate(G2)}],...searchEntries];
    for(const [name,fn] of entries.filter(([s])=>!q||s.includes(q)||s.split(' ').some(t=>t.length>1&&q.includes(t))).slice(0,9)){
      button(list,name.slice(0,20),()=>{d.close();withPhoto(fn)});
    }
    if(!list.children.length)cpNote(list,'没有找到匹配的工具，请试试简短关键词。');
  };input.oninput();
}
function withPhoto(fn){
  const run=()=>{editPhoto();if(compact.matches)document.body.dataset.phone='details';fn()};
  if(current())run();else choosePhotos(true,run);
}
function quickPortrait(group,name){
  setRail('portrait');portraitNavigate(group);
  const target=[...$('panel').querySelectorAll('.fine-row')].find(r=>r.textContent.includes(name));
  target?.scrollIntoView({block:'center'});
}
function collage(){
  if(!items.length){choosePhotos(true,collage);return}
  const list=(selected.size>1?[...selected].map(n=>items[n]):items).slice(0,9);
  const {d,body}=cpModal('拼贴');d.classList.add('studio-dialog');
  const canvas=el(body,'canvas','gy-collage');canvas.width=canvas.height=1440;
  const ctx=canvas.getContext('2d'),sources=list.map(i=>cpPreview(i,i.settings,1440));
  let gap=16,style='方格';
  function draw(){
    ctx.fillStyle=style==='拍立得'?'#faf6ed':'#161616';ctx.fillRect(0,0,1440,1440);
    const n=sources.length,cols=style==='横排'?n:Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/cols);
    sources.forEach((src,j)=>{
      const w=1440/cols-gap,h=1440/rows-gap-(style==='拍立得'?80:0),z=Math.max(w/src.width,h/src.height);
      ctx.drawImage(src,(src.width-w/z)/2,(src.height-h/z)/2,w/z,h/z,(j%cols)*1440/cols+gap/2,Math.floor(j/cols)*1440/rows+gap/2,w,h);
    });
  }
  selectBox(body,'排版',['方格','拍立得','横排'],style,v=>{style=v;draw()});
  control(body,'collage-gap','间距',0,60,gap,v=>{gap=v;draw()},false);draw();
  button(body,'加入图库',()=>canvas.toBlob(blob=>{d.close();receiveFiles([new File([blob],'拼贴.jpg',{type:blob.type})],false,openGallery)},'image/jpeg',.95)).className='primary';
}
const localEditTool=(name,kind,icon='spark')=>[name,icon,()=>withPhoto(()=>openRepair(false,kind))];
const quickTools=[
 ['AI 面部重绘','portrait',()=>withPhoto(()=>openRedraw())],
 ['祛除面部阴影','spark',()=>withPhoto(()=>openRedraw('deShadow'))],['柔化阴影','spark',()=>withPhoto(()=>openRedraw('softShadow'))],
 ['AI 全身肤色统一','portrait',()=>withPhoto(openTone)],['AI 祛路人','spark',()=>withPhoto(openPassers)],['AI 超清','spark',()=>withPhoto(openClarity)],['AI 老照片修复','spark',()=>withPhoto(openRestore)],
 ['极简解构拼贴','grid',collage],localEditTool('圣诞雪景特辑','christmas'),
 localEditTool('AI 补缺发','hair','portrait'),localEditTool('头发反重力','volume','portrait'),
 localEditTool('AI 祛双下巴','chin','portrait'),['AI 补光','spark',()=>withPhoto(()=>openRedraw('light'))],
 localEditTool('冬日雪景','snow'),localEditTool('场景增强','scene'),
 ['AI 点修','bandage',()=>withPhoto(()=>openRepair(true))],localEditTool('创成式填充','fill'),
 ['AI 精修','portrait',()=>withPhoto(launchStudioFace)],['一键精修','portrait',()=>withPhoto(aiStudioRetouch)],
 localEditTool('衣物祛皱','fabric'),localEditTool('AI 祛颈纹','neck'),localEditTool('祛碎发','stray'),
 localEditTool('AI 祛眼袋','eye'),localEditTool('牙齿美化','teeth'),localEditTool('AI 祛痘祛斑','skin'),
 ['画质增强','sliders',()=>withPhoto(openClarity)],['智能消除','bandage',()=>withPhoto(()=>eraseButton.click())],
 localEditTool('闭眼修复','openEyes'),
 localEditTool('直视镜头','gaze'),
 localEditTool('眼镜祛反光','glasses'),
 localEditTool('AI 完美表情','smile'),
 localEditTool('AI 补刘海','bangs'),
 localEditTool('AI 妆容修整','makeup'),
 localEditTool('AI 祛法令纹','folds'),
 localEditTool('AI 祛油光','oil'),
 localEditTool('AI 手部精修','hand'),
 localEditTool('AI 脚部精修','feet'),
 localEditTool('AI 瘦手臂','arms'),
 localEditTool('AI 祛纹身','tattoo'),
 localEditTool('AI 祛体毛','bodyHair'),
 localEditTool('AI 背景修复','repairBG'),
 ...['露齿笑','抿嘴笑','闭合嘴巴'].map((name,n)=>[name,'portrait',()=>withPhoto(()=>openRedraw(['grin','closedSmile','closeLips'][n]))]),
 localEditTool('AI 补草地','grass'),localEditTool('AI 布景','studio'),localEditTool('沙滩美化','beach'),
 localEditTool('智能道具修复','prop'),localEditTool('场景特效','special'),localEditTool('春日樱花','spring'),
 localEditTool('夏日晴空','summer'),localEditTool('秋天落叶','autumn'),
 ['大师级色彩','palette',()=>withPhoto(cpMaster)],['Coser 专区','spark',()=>withPhoto(()=>setRail('cos'))]
];
function showTools(){
  const {body}=cpModal('AI 工具箱');
  const list=cpRow(body,'gy-toolbox');
  for(const [name,icon,fn] of quickTools)action(list,name,()=>{body.closest('dialog').close();fn()},icon);
}
function showDelivery(){
  const {d,body}=cpModal('选片交付');d.classList.add('studio-dialog');
  const keepers=items.map((i,n)=>photoMeta(i).flag==='keep'?n:-1).filter(n=>n>=0);
  cpNote(body,'留用 '+keepers.length+' 张，已选 '+selected.size+' 张。导出为本地文件。');
  button(body,'去挑图',()=>{d.close();openGallery()});
  button(body,'导出留用照片',()=>{selected=new Set(keepers);renderFilm();d.close();studioExport(true)}).disabled=!keepers.length;
  button(body,'导出已选',()=>{d.close();studioExport(true)}).disabled=!selected.size;
}
function projectControls(){
  const {d,body}=cpModal('项目与备份');d.classList.add('studio-dialog');
  cpNote(body,'项目保存在本机。可将项目文件保存到系统云盘，在另一台设备重新打开。');
  button(body,'导出项目文件',()=>{d.close();saveProject()}).disabled=!items.length;
  button(body,'打开项目文件',()=>{d.close();$('projectFile').click()});
  button(body,'我的预设',()=>{d.close();openLibrary()});
}
$('projectFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||await saveNow()===false)return;
  $('projectDialog').close();const old=items.length;await openProject(f);if(items.length===old)return;
  const added=items.slice(old),idx=active-old;items=items.slice(0,old);releasePhotos();
  items=added;active=idx;selected=new Set([active]);owner='我参与的';refresh(true);openGallery();
};
const homeLinks=[['主页','home',()=>goHome()],['AI 工具箱','spark',showTools],['本地项目','folder',()=>goHome('本地项目')],['云空间','cloud',projectControls],['选片交付','sync',showDelivery],['回收站','trash',()=>goHome('回收站')]];
for(const [name,ic,fn] of homeLinks)action(homeAside,name,fn,ic);
if(window.localAI?.cloudSettings){
  const openCloud=()=>window.localAI.cloudSettings();
  const cloudButton=action(homeAside,'FLUX.2 设置',openCloud,'cloud');
  const updateButton=action(homeAside,'软件更新',()=>window.localAI.cloudSettings('updates'),'info');
  window.localAI.onUpdate?.(s=>{
    const title=s.phase==='ready'?'安装更新':s.phase==='downloading'?'下载中 '+s.percent+'%':s.next?'发现新版本':'软件更新';
    updateButton.querySelector('span').textContent=title;
    updateButton.classList.toggle('gy-upgrade',!!s.next);
  });
  searchEntries.push(['设置 软件更新 检查更新 自动更新 官网 版本',()=>window.localAI.cloudSettings('updates')]);
  const quickAI=button(studioRight,'AI 设置',openCloud);
  quickAI.id='gyAISettings';quickAI.title='查看内置识别模型，切换 FLUX.2 生成方式和模型位置';
  const displayCloud=s=>{
    if(!s)return;
    const label={cloud:'云端',server:'服务器',local:'本机',loopback:'本机',off:'设置'}[s.mode]||'设置';
    cloudButton.querySelector('span').textContent='FLUX.2 · '+(s.ready?label:'设置');
    quickAI.title='内置识别 · FLUX.2 '+(s.ready?label:'未配置')+' · 点击修改';
    cloudButton.title=s.mode==='cloud'&&s.ready?'Cloudflare · 本机今日剩余 '+s.remaining+' 次请求':'FLUX.2 设置 · 本机 / Cloudflare / 自建服务器';
  };
  window.localAI.cloudInfo().then(displayCloud);
  window.localAI.onCloud(displayCloud);
  searchEntries.push(['FLUX.2 设置 模型 目录 路径 本机 云端 AI Cloudflare 自建服务器',openCloud]);
}
action(homeAside,'使用指南',()=>{}, 'info','gy-guide').onclick=()=>{
  const {body}=cpModal('光屿修图 · 使用指南');
  for(const t of ['拖入照片建立本机项目。单击选中，双击进入精修，按住 ⌘ 或 Ctrl 多选。','P 留用，X 排除，数字 0–5 评分。AI 挑图仅给出建议，原片保持不变。','联机支持相机预览和接收目录。项目备份可保存到系统云盘。'])cpNote(body,t);
};
function projectCards(p){
  const head=cpRow(p,'gy-recent');
  for(const text of ['最近浏览','我创建的','我参与的'])button(head,text,()=>{recentScope=text;drawHome()},text===recentScope);
  el(head,'div','gy-space');
  button(head,'全部项目 '+projectList.filter(m=>!m.deleted).length,()=>{projectSearch.value='';projectType='所有类型';recentScope='最近浏览';goHome('本地项目')});
  selectBox(head,'项目类型',['所有类型','照片','联机'],projectType,v=>{projectType=v;drawHome()});
  selectBox(head,'排序',['上次打开时间','名称','照片数量'],projectSort,v=>{projectSort=v;drawHome()});
  action(head,'刷新',readProjects,'reset');
  const grid=cpRow(p,'gy-projects');
  const list=projectList.filter(m=>!!m.deleted===(homeSection==='回收站')&&m.name.toLowerCase().includes(projectSearch.value.trim().toLowerCase())&&(recentScope==='最近浏览'||m.owner===recentScope)&&(projectType==='所有类型'||m.kind===projectType));
  list.sort((a,b)=>projectSort==='名称'?a.name.localeCompare(b.name):projectSort==='照片数量'?b.count-a.count:b.time-a.time);
  for(const m of list){
    const card=el(grid,'article',m.id===projectId?'current':''),b=button(card,'',()=>m.deleted?restoreDeleted(m):restoreProject(m));
    const covers=cpRow(b,'gy-covers');for(const img of m.covers)el(covers,'img').src=img;
    el(covers,'small','','已修 '+m.edited+' 张，共 '+m.count+' 张');
    el(b,'strong','',m.name);el(b,'time','','更新于 '+new Date(m.time).toLocaleString('zh-CN',{hour12:false}));
    if(m.deleted){button(card,'恢复',()=>restoreDeleted(m));continue}
    action(card,'项目操作',()=>{
      const {d,body}=cpModal(m.name);d.classList.add('studio-dialog');
      button(body,'重命名',()=>{d.close();askName('项目名称',m.name,async v=>{m.name=v;if(m.id===projectId)projectName=v;await projectWrite(m);readProjects()})});
      button(body,'移入回收站',async()=>{
        d.close();await saveQueue;
        if(projectId===m.id){clearTimeout(saveTimer);releasePhotos();renderFilm();updateButtons()}
        await projectWrite({...m,deleted:true});readProjects();
      });
    },'more','gy-options');
  }
  if(!list.length)el(grid,'p','gy-empty',homeSection==='回收站'?'回收站为空':projectList.length?'没有匹配的项目':'导入照片后，项目会显示在这里');
}
async function restoreDeleted(m){await projectWrite({...m,deleted:false});readProjects()}
function drawHome(){
  homeMain.replaceChildren();
  for(const b of homeAside.querySelectorAll('button'))b.classList.toggle('active',b.title===homeSection);
  if(compact.matches&&homeSection==='主页'){phoneHome();return}
  el(homeMain,'h2','',homeSection);
  if(homeSection==='主页'){
    const cards=cpRow(homeMain,'gy-launch');
    for(const [name,sub,ic,fn] of [['照片导入','拖动或点击导入图片','plus',()=>choosePhotos(true)],['联机拍摄','连接你的相机','camera',enterCapture],['AI工具箱','光影与人像工具','spark',showTools],['光屿助手','描述你的需求','target',assistantPanel]]){
      const b=action(cards,name,fn,ic);el(b,'small','',sub);if(ic==='plus')bindDrop(b,true);
    }
    el(homeMain,'h3','','快捷功能');
    const wrap=cpRow(homeMain,'gy-slide');
    const strip=cpRow(wrap,'gy-shortcuts');
    quickTools.forEach(([name,ic,fn],n)=>{
      const b=action(strip,name,fn,ic);
      const covers=projectList.filter(m=>!m.deleted).flatMap(m=>m.covers);
      const cover=el(b,'img');cover.alt='';cover.loading='lazy';cover.src=covers[n%covers.length]||current()?.src||window.lumaSample;
    });
    const scroll=dir=>strip.scrollBy({left:dir*Math.max(256,Math.floor(strip.clientWidth/256)*256),behavior:'smooth'});
    const prev=button(wrap,'‹',()=>scroll(-1)),next=button(wrap,'›',()=>scroll(1));
    prev.setAttribute('aria-label','上一组快捷功能');next.setAttribute('aria-label','下一组快捷功能');
    strip.onscroll=()=>{prev.hidden=strip.scrollLeft<=1;next.hidden=strip.scrollLeft+strip.clientWidth>=strip.scrollWidth-1};
    requestAnimationFrame(strip.onscroll);
  }
  if(homeSection==='回收站'&&photoBin.length)button(homeMain,'恢复上次移除的照片（'+photoBin.at(-1).length+'）',restoreRemoved);
  projectCards(homeMain);
}
projectSearch.oninput=()=>{if(compact.matches)homeSection='本地项目';drawHome()};

// Local culling. Keep findings independent of user flags and never delete automatically.
const reviews=new WeakMap();
let galleryView='网格视图',galleryPane='AI挑图',gallerySize=215,showEffects=true,showStatus=true,reviewFilter='全部',reviewProgress='',runningReview=false;
const checksEnabled={'曝光异常':true,'虚焦':true,'疑似闭眼':true,'近似重复':true};
async function reviewPhoto(i,previous=[]){
  const src=thumb(i,400),w=src.width,h=src.height,d=src.getContext('2d').getImageData(0,0,w,h).data;
  const lum=new Float32Array(w*h);let avg=0,clip=0,sharp=0;
  for(let j=0;j<lum.length;j++){
    const n=j*4;lum[j]=.2126*d[n]+.7152*d[n+1]+.0722*d[n+2];avg+=lum[j];
    if(lum[j]<6||lum[j]>249)clip++;
  }
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const j=y*w+x;sharp+=(4*lum[j]-lum[j+1]-lum[j-1]-lum[j+w]-lum[j-w])**2;
  }
  avg/=lum.length;sharp/=lum.length;
  const issues=[];
  if(checksEnabled['曝光异常']&&(avg<38||avg>222||clip/lum.length>.4))issues.push('曝光异常');
  if(checksEnabled['虚焦']&&sharp<50)issues.push('虚焦');
  const small=el(document.createDocumentFragment(),'canvas');small.width=9;small.height=8;
  const ctx=small.getContext('2d');ctx.drawImage(src,0,0,9,8);
  const data=ctx.getImageData(0,0,9,8).data,bits=[];
  for(let j=0;j<72;j++)if(j%9!==8)bits.push(data[4*j+1]>data[4*j+5]);
  if(checksEnabled['近似重复']&&previous.some(a=>Math.abs(a.avg-avg)<24&&a.bits.reduce((n,v,k)=>n+(v!==bits[k]),0)<6))issues.push('近似重复');
  let face,faceOK=false;
  if(checksEnabled['疑似闭眼']){
    try{
      const faces=(await localVision(src,'face')).faceLandmarks;faceOK=true;
      for(const points of faces){
        const dist=(a,b)=>Math.hypot((points[a].x-points[b].x)*w,(points[a].y-points[b].y)*h);
        if(dist(159,145)/dist(33,133)<.16&&dist(386,374)/dist(362,263)<.16&&!issues.includes('疑似闭眼'))issues.push('疑似闭眼');
        const f=aiFaceRegions(points).face;if(!face||f.rx>face.rx)face=f;
      }
    }catch{faceOK=false}
  }
  const result={bits,avg,sharp,issues,face,faceOK};reviews.set(i,result);return result;
}
async function startReview(){
  if(runningReview||!items.length)return;
  runningReview=true;const previous=[],list=items.slice();
  try{
    for(const i of list){
      if(!runningReview||!items.includes(i))break;
      reviewProgress='分析中 '+(previous.length+1)+' / '+list.length;
      if($('reviewState')){$('reviewState').textContent=reviewProgress;const text=$('reviewState').nextElementSibling?.querySelector('button span');if(text)text.textContent='停止分析'}
      await new Promise(r=>setTimeout(r,10));previous.push(await reviewPhoto(i,previous));
    }
    reviewProgress='已检查 '+previous.length+' 张，建议复核 '+previous.filter(r=>r.issues.length).length+' 张';
    if(checksEnabled['疑似闭眼']&&previous.some(r=>!r.faceOK))reviewProgress+=' · 部分人脸检测不可用';
  }catch{reviewProgress='部分照片未能分析'}
  finally{runningReview=false;if(screenName==='gallery')renderGallery()}
}
function reviewSettings(){
  const {body}=cpModal('挑图设置');cpNote(body,'曝光、清晰度与相似度使用本机统计，闭眼使用人脸关键点。结果仅供筛选。');
  for(const key in checksEnabled)cpCheck(body,key,checksEnabled[key],v=>checksEnabled[key]=v);
}
function galleryMeta(p,i){
  if(!i)return;
  const info=studioCard(p,'图片信息'),line=cpRow(info,'gy-info');
  el(line,'span','',i.name);button(line,'查看全部 ›',()=>{galleryPane='元数据';renderGallery()});
  const meta=el(info,'div','gy-exif');
  const show=m=>{
    const parts=[m.iso?'ISO '+m.iso:'',m.focal?Math.round(m.focal)+' mm':'',m.aperture?'f/'+Number(m.aperture.toFixed(1)):'',m.exposure?(m.exposure<1?'1/'+Math.round(1/m.exposure):m.exposure)+' s':''];
    meta.textContent=parts.filter(Boolean).join('    ')||i.img.naturalWidth+' × '+i.img.naturalHeight;
    if(galleryPane==='元数据'){
      el(meta,'p','',i.img.naturalWidth+' × '+i.img.naturalHeight+' px');
      el(meta,'p','',i.name.split('.').at(-1).toUpperCase()+' · '+photoMeta(i).rating+' 星');
      const r=reviews.get(i);if(r)el(meta,'p','','平均亮度 '+r.avg.toFixed(1)+' · 清晰度 '+r.sharp.toFixed(1));
    }
  };
  if(cpExifCache.has(i))show(cpExifCache.get(i));
  else fetch(i.src).then(r=>r.blob()).then(b=>b.slice(0,262144).arrayBuffer()).then(buf=>{const m=cpReadExif(buf);cpExifCache.set(i,m);show(m)}).catch(()=>show({}));
  const tags=cpRow(info,'gy-tags');el(tags,'strong','','标签');
  const m=photoMeta(i);m.tags||=[];
  for(const t of m.tags)button(tags,t+' ×',()=>{m.tags=m.tags.filter(v=>v!==t);renderGallery();queueSave()});
  button(tags,'＋ 添加标签',()=>askName('添加标签','',t=>{
    for(const n of selected.size?selected:[active]){const a=photoMeta(items[n]).tags||=[];if(!a.includes(t))a.push(t)}
    renderGallery();queueSave();
  }));
  const preview=studioCard(p,'智能预览'),canvas=el(preview,'canvas','gy-face');canvas.width=canvas.height=450;
  const draw=()=>{
    const f=reviews.get(i)?.face||i.settings.aiFaces?.[0]?.face;
    const w=i.img.naturalWidth,h=i.img.naturalHeight,size=Math.min(w,h,f?Math.max(f.rx*w,f.ry*h)*2.35:Math.min(w,h));
    canvas.getContext('2d').drawImage(i.img,cpClamp((f?.x??.5)*w-size/2,0,w-size),cpClamp((f?.y??.5)*h-size/2,0,h-size),size,size,0,0,450,450);
  };
  draw();if(!reviews.has(i)&&!i.settings.aiFaces?.length&&!runningReview)reviewPhoto(i).then(draw).catch(()=>{});
}
function galleryChoose(n,e){
  if(e.shiftKey){
    const order=galleryVisible(),b=order.indexOf(n),a=order.includes(active)?order.indexOf(active):b;
    for(const j of order.slice(Math.min(a,b),Math.max(a,b)+1))if(studioMatches(photoMeta(items[j])))selected.add(j)
  }
  else if(e.metaKey||e.ctrlKey){if(selected.has(n))selected.delete(n);else selected.add(n)}
  else selected=new Set([n]);
  active=n;mode='edit';refresh();renderGallery();
}
function removePhotos(){
  if(!selected.size)return;
  const {d,body}=cpModal('批量删除');cpNote(body,'从当前项目移除 '+selected.size+' 张照片。原始文件保持不变，本次使用期间可在回收站恢复。');
  button(body,'取消',()=>d.close());button(body,'移入回收站',async()=>{
    d.close();const rows=items.filter((_,n)=>selected.has(n));photoBin.push(rows);
    if(rows.length===items.length&&projectId){
      await saveNow();const m=await projectQuery('projects',projectId);
      if(m){await projectWrite({...m,deleted:true});photoBin.pop()}
    }
    items=items.filter((_,n)=>!selected.has(n));active=0;selected=new Set(items.length?[0]:[]);
    if(!items.length){releasePhotos();goHome('回收站')}else renderGallery();
    refresh();
  });
}
function restoreRemoved(){
  if(!photoBin.length)return;
  const a=photoBin.pop();active=items.length;items.push(...a);selected=new Set(a.map((_,n)=>active+n));refresh(true);openGallery();
}
let lastGalleryClick={},galleryObserver;
function galleryVisible(){return studioSorted().filter(n=>{
    if(!studioMatches(photoMeta(items[n])))return false;
    const r=reviews.get(items[n]);
    return reviewFilter==='全部'||(reviewFilter==='建议复核'?r?.issues.length:reviewFilter==='未发现问题'?r&&!r.issues.length:r?.issues.includes(reviewFilter));
  });
}
function renderGallery(){
  galleryObserver?.disconnect();
  const oldScroll=galleryPage.querySelector('.gy-grid')?.scrollTop||0;
  galleryPage.replaceChildren();
  const left=el(galleryPage,'main','gy-grid-wrap'),head=cpRow(left,'gy-grid-head');
  action(head,'显示状态',()=>{showStatus=!showStatus;renderGallery()},'grid',showStatus?'active':'');
  button(head,showEffects?'全效果模式':'原图模式',()=>{showEffects=!showEffects;renderGallery()},showEffects);
  el(head,'div','gy-space');action(head,'批量删除',removePhotos,'trash').disabled=!selected.size;
  const grid=cpRow(left,'gy-grid');grid.style.setProperty('--grid-size',gallerySize+'px');
  grid.dataset.view=galleryView;bindDrop(grid,false,openGallery);
  const visible=galleryVisible();
  if(galleryView==='单视图'&&visible.length&&!visible.includes(active)){active=visible[0];selected=new Set([active])}
  const shown=galleryView==='单视图'?[visible.includes(active)?active:visible[0]].filter(n=>n!=null):visible;
  const observer=galleryObserver=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting||!target.isConnected)continue;observer.unobserve(target);
      const i=items[Number(target.dataset.index)];if(!i)continue;
      const c=thumb(i,galleryView==='单视图'?1440:Math.max(360,gallerySize*2),showEffects);target.prepend(c);
    }
  },{root:grid});
  for(const n of shown){
    const i=items[n],m=photoMeta(i),r=reviews.get(i);
    const b=button(grid,'',e=>{
      if(compact.matches||(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&lastGalleryClick.i===i&&performance.now()-lastGalleryClick.t<400)){lastGalleryClick={};editPhoto(n);return}
      lastGalleryClick={i,t:performance.now()};galleryChoose(n,e)
    },selected.has(n));b.dataset.index=n;b.title=i.name;
    b.ondblclick=()=>editPhoto(n);
    const tick=el(b,'input');tick.type='checkbox';tick.checked=selected.has(n);tick.setAttribute('aria-label','选择 '+i.name);
    tick.onclick=e=>{e.stopPropagation();galleryChoose(n,{ctrlKey:true})};
    if(showStatus){
      el(b,'small','',[n+1,m.flag==='keep'?'⚑':m.flag==='reject'?'×':'','★'.repeat(m.rating),i.edited||i.past.length?'✎':''].join(' ')).style.borderLeft=m.label==='none'?'none':'4px solid '+m.label;
      if(r?.issues.length)el(b,'em','',r.issues.join(' · '));
    }
    if(galleryView==='筛选视图')el(b,'p','',i.name+'  '+(m.tags||[]).join(' '));
    observer.observe(b);
  }
  if(!shown.length)button(grid,items.length?'清除筛选':'＋ 导入照片',()=>{if(!items.length)choosePhotos(true,openGallery);else{reviewFilter='全部';photoFilter=filter.value='all';renderGallery()}});
  grid.scrollTop=oldScroll;
  const foot=cpRow(left,'gy-grid-foot');button(foot,'＋',()=>choosePhotos(false,openGallery));
  for(const s of [filter,sort]){const node=s.cloneNode(true);foot.append(node);node.value=s.value;node.onchange=()=>{s.value=node.value;s.onchange();renderGallery()}}
  el(foot,'span','','已选 '+selected.size+' 张');
  cpCheck(foot,'全选（共'+visible.length+'张）',visible.length>0&&visible.every(n=>selected.has(n)),v=>{selected=v?new Set(visible):new Set();renderFilm();updateButtons();renderGallery()});
  el(foot,'div','gy-space');const slider=el(foot,'input');slider.type='range';slider.min=100;slider.max=420;slider.value=gallerySize;slider.setAttribute('aria-label','缩略图大小');
  slider.oninput=()=>{gallerySize=+slider.value;grid.style.setProperty('--grid-size',gallerySize+'px')};
  for(const name of ['网格视图','单视图','筛选视图'])button(foot,name,()=>{galleryView=name;renderGallery()},name===galleryView);
  const panel=el(galleryPage,'aside','gy-side inspector');el(panel,'h3','',galleryPane);
  if(galleryPane==='AI挑图'){
    const box=cpRow(panel,'gy-ai');
    el(box,'strong','','开始 AI 挑图');el(box,'p','',reviewProgress||'标记曝光异常、虚焦、疑似闭眼和近似重复的照片，方便快速复核。').id='reviewState';
    const row=cpRow(box,'gy-info');action(row,runningReview?'停止分析':'开始 AI 挑图',()=>{if(runningReview)runningReview=false;else startReview()},'spark');
    button(row,'⚙',reviewSettings).title='挑图设置';
    if(reviewProgress)selectBox(box,'挑图筛选',['全部','建议复核','未发现问题',...Object.keys(checksEnabled)],reviewFilter,v=>{reviewFilter=v;renderGallery()});
  }
  if(galleryPane==='预设'){
    const presets=studioCard(panel,'应用到选中照片');
    for(const p of [...personal,...builtins])button(presets,p.name,()=>{
      const prev=active;for(const n of selected){active=n;applyPreset(p)}active=prev;refresh();renderGallery();
    });
  }
  galleryMeta(panel,current());
  const railBox=el(galleryPage,'nav','rail gy-gallery-nav');
  for(const [name,ic] of [['AI挑图','spark'],['预设','cube'],['元数据','info']])action(railBox,name,()=>{galleryPane=name;renderGallery()},ic,name===galleryPane?'active':'');
  if(compact.matches){
    action(head,'挑图',()=>{startReview();toast('正在本机分析照片')},'spark');
    action(head,'筛选',()=>galleryPage.classList.toggle('phone-info'),'info');
  }
}
openGallery=function(){setScreen('gallery');updateButtons()};
$('galleryOpen').onclick=openGallery;
$('retouchNav').onclick=()=>editPhoto(active,'portrait');
$('creativeOpen').onclick=()=>withPhoto(()=>setRail('creative'));
const galleryUpdate=updateButtons;
updateButtons=function(){
  galleryUpdate();if(screenName==='gallery')$('export').disabled=!items.length;
};
$('export').onclick=()=>studioExport(screenName==='gallery'&&selected.size>1);
document.addEventListener('keydown',e=>{
  if(screenName!=='gallery'||document.querySelector('dialog[open]')||e.target.matches('input,select,textarea'))return;
  if(e.key==='Enter'&&galleryVisible().includes(active))editPhoto();
  if(['ArrowRight','ArrowLeft'].includes(e.key)){
    e.preventDefault();const list=galleryVisible();
    const n=list[list.indexOf(active)+(e.key==='ArrowRight'?1:-1)];if(n!=null)galleryChoose(n,e);
  }
  if(/^[0-5px]$/i.test(e.key)){queueSave();renderGallery()}
});

// Phone workspace uses the editor canvas directly so gestures and history remain shared.
const phoneTop=el(document.body,'div','phone-top');document.querySelector('.workspace').before(phoneTop);
action(phoneTop,'返回',()=>goHome(),'back');el(phoneTop,'div','gy-space');
action(phoneTop,'撤销',undo,'undo');action(phoneTop,'重做',redo,'redo');
action(phoneTop,'更多',()=>{const {d,body}=cpModal('更多');for(const [n,fn] of [['导入照片',()=>choosePhotos()],['图库',openGallery],['导出所选',()=>studioExport(true)],['联机',enterCapture],['项目',projectControls],['重置效果',()=>$('reset').click()]])button(body,n,()=>{d.close();fn()})},'more');
button(phoneTop,'导出',()=>studioExport()).className='primary';
const phoneActions=el($('drop'),'div','phone-actions');
action(phoneActions,'保存预设',()=>$('savePreset').click(),'cube');action(phoneActions,'同步',studioSyncOptions,'sync');action(phoneActions,'对比',()=>$('compare').click(),'sliders');
const phoneCategories=el(document.body,'nav','phone-categories'),phoneTray=el(document.body,'section','phone-tray');
let phoneSection='预设',phoneFilter='热门';
const phoneTabs=['预设','人像','滤镜','调色','构图','AI工具','特效','Coser'];
for(const v of phoneTabs)button(phoneCategories,v,()=>phoneTab(v));
function phoneTab(v){
  if(!compact.matches)return;
  phoneSection=v;document.body.dataset.phone=v;phoneTray.replaceChildren();
  for(const b of phoneCategories.children)b.classList.toggle('active',b.textContent===v);
  if(v==='预设'||v==='滤镜'){
    const head=cpRow(phoneTray,'phone-filter'),cards=cpRow(phoneTray,'phone-options');
    const recipes=[...(typeof studioPick==='function'?studioRecipes:[]),...builtins];
    const list=v==='滤镜'?recipes.filter(p=>p.category==='色彩'):phoneFilter==='我的'?personal:phoneFilter==='最新'?[...personal,...recipes].reverse():recipes.filter(p=>phoneFilter==='热门'||p.category===phoneFilter);
    const i=current();if(!i)return;
    button(head,'⊘',()=>{if(i.base){snapshot(i);i.strength=0;blendPreset(i);clearPreset(i);refresh()}});
    if(v==='预设')for(const f of ['我的','热门','最新','人像','色彩','Coser'])button(head,f,()=>{phoneFilter=f;phoneTab(v)},phoneFilter===f);
    else button(head,'胶片模拟',()=>{document.body.dataset.phone='details';setRail('match')});
    button(head,'＋',()=>$('savePreset').click());button(head,'选库',openLibrary);
    for(const p of list){
      const b=button(cards,p.name,async()=>{if(p.group)await studioPick(p);else applyPreset(p);if(i===current())phoneTab(v)},i.presetId===p.id);
      b.prepend(cpPreview(i,{...i.settings,...p.values,...p.color,develop:p.extra?.develop||i.settings.develop},128));
    }
    if(!list.length)button(cards,'保存当前预设',()=>$('savePreset').click());
  }else{
    setRail(({人像:'portrait',调色:'color',构图:'crop',AI工具:'local',特效:'creative',Coser:'cos'})[v]);
    if(v==='AI工具'){
      const row=el($('panel'),'div','pro-detail-tools');
      button(row,'智能消除',()=>openRepair());button(row,'AI 点修',()=>openRepair(true));button(row,'更多工具',showTools);
      $('panel').prepend(row);
    }
  }
}
function phoneHome(){
  const banner=cpRow(homeMain,'phone-banner');el(banner,'strong','','照片记录');el(banner,'small','','光屿  ·  你的影像手记');
  action(banner,'我的',projectControls,'user');button(banner,'去拼贴',collage);
  const tools=cpRow(homeMain,'phone-quick');
  for(const [name,icon,fn] of [['批量修图','sync',()=>choosePhotos(true,openGallery)],['画质增强','spark',quickTools.find(t=>t[0]==='画质增强')[2]],['朋友圈速拼','grid',collage],['闪光出片','camera',()=>withPhoto(cpCalibrate)],['相机','camera',mobilePhoto]])action(tools,name,fn,icon);
  const start=cpRow(homeMain,'phone-start');action(start,'开始修图',()=>choosePhotos(true),'plus');action(start,'相机',mobilePhoto,'camera');
  button(homeMain,'最近修图    ›',()=>goHome('本地项目')).className='phone-label';
  const recents=cpRow(homeMain,'phone-recent');
  for(const m of projectList.filter(m=>!m.deleted).sort((a,b)=>b.time-a.time))for(const src of m.covers){
    const b=button(recents,'',()=>restoreProject(m));el(b,'img').src=src;b.title=m.name;
  }
  if(!recents.childElementCount)button(recents,'＋ 导入照片',()=>choosePhotos(true));
  el(homeMain,'h3','','✦ 拼贴与光影');
  const featured=cpRow(homeMain,'phone-featured');
  for(const [name,ic,fn] of quickTools){
    const b=action(featured,name,fn,ic);el(b,'img').src=projectList.find(m=>!m.deleted)?.covers[0]||window.lumaSample;
  }
}
for(const [name,ic,fn] of [['首页','home',()=>goHome()],['照片','folder',()=>items.length?openGallery():goHome('本地项目')],['联机','camera',()=>enterCapture()],['我的','user',projectControls]])action(mobileDock,name,fn,ic);
compact.onchange=()=>{setScreen(screenName);if(screenName==='editor')phoneTab(phoneSection)};
function beginLibrary(){
  libraryReady=true;setScreen('home');readProjects();
}

// Fast previews while dragging. The full renderer always runs when the gesture ends.
let fastPreview=true,draggingTone=false,rgbFrame=0,settlePreview,livePointer=null;
try{fastPreview=localStorage.getItem('gy-adaptive-preview')!=='off'}catch{}
const liveBudget=adaptivePreview();
const liveButton=button(studioRight,'智能预览',()=>{
  fastPreview=!fastPreview;
  try{localStorage.setItem('gy-adaptive-preview',fastPreview?'on':'off')}catch{}
  livePointer=null;endInteractive();refreshLiveButton();
  toast(fastPreview?'拖动时加速，停止后自动恢复画质':'始终以所选画质预览');
},fastPreview);
function refreshLiveButton(){
  liveButton.textContent=fastPreview?'智能预览':'全画质';
  liveButton.setAttribute('aria-pressed',String(fastPreview));
  liveButton.classList.toggle('active',fastPreview);
  liveButton.title=fastPreview?'拖动时自动调整清晰度，停止后恢复所选画质。点击关闭。':'始终按所选画质预览。点击开启智能加速。';
}
liveButton.id='gyLive';refreshLiveButton();studioRight.prepend(liveButton);
let panelRefreshPending=false;
function endInteractive(){
  clearTimeout(settlePreview);
  if(!draggingTone)return;
  draggingTone=false;
  if(panelRefreshPending){panelRefreshPending=false;renderPanel()}
  schedule();
}
function finishPreview(){
  clearTimeout(settlePreview);settlePreview=setTimeout(endInteractive,180);
}
function bindPreviewSliders(root){
  root.addEventListener('pointerdown',e=>{
    if(!fastPreview||!e.target.closest('input[type=range],canvas,.cp-editor-ring,.cp-wheel,svg'))return;
    clearTimeout(settlePreview);livePointer=e.pointerId;draggingTone=true;
  },true);
  root.addEventListener('input',e=>{
    if(fastPreview&&e.target.matches('input[type=range]')){
      draggingTone=true;
      if(livePointer===null)finishPreview();
    }
  },true);
}
bindPreviewSliders($('panel'));
for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,e=>{
  if(type==='blur'?e.target!==window:e.pointerId!==livePointer)return;
  livePointer=null;if(draggingTone)finishPreview();
},true);
document.addEventListener('visibilitychange',()=>{if(document.hidden){livePointer=null;endInteractive()}});
const normalLimit=previewLimit;
previewLimit=img=>draggingTone?liveBudget.edge(normalLimit(img),rail==='portrait'):normalLimit(img);
const qualityMenu=el($('drop'),'select','gy-preview-quality');
qualityMenu.setAttribute('aria-label','预览画质');
qualityMenu.title='仅影响预览，导出仍可选原尺寸';
for(const [name,n] of [['流畅',2000],['标准',3000],['高清',4000]])qualityMenu.add(new Option(name+' · '+n+'px',n));
qualityMenu.value=String(previewQuality);
qualityMenu.onchange=()=>{
  previewQuality=+qualityMenu.value;
  try{localStorage.setItem('gy-preview-edge',qualityMenu.value)}catch{}
  previewBases.clear();portraitFrames.length=0;schedule();
};
qualityMenu.onpointerdown=e=>e.stopPropagation();
$('canvas').addEventListener('pointermove',e=>{
  if(cpPickMode||!['color','finish'].includes(rail)||e.buttons||e.pointerType==='touch')return;
  cancelAnimationFrame(rgbFrame);rgbFrame=requestAnimationFrame(()=>cpSampleLabel(cpPointSample(e)));
});
$('canvas').addEventListener('pointerleave',()=>{cancelAnimationFrame(rgbFrame);if(current()&&!cpPickMode)cpUpdateMeta(current())});
