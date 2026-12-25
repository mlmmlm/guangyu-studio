// Colour workspace, calibration, matching and style previews.
const cpRenderBase=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){
  cpRenderBase(c,img,s,limit,raw);
  if(!raw&&c===$('canvas')&&rail==='color'&&(cpMaskPreview||cpPickMode==='editor')){
    cpEditorInput=c.getContext('2d').getImageData(0,0,c.width,c.height);
    if(s.develop)Develop.transform(cpEditorInput.data,c.width,c.height,Develop.safe(s.develop));
  }
  if(!raw&&s.colorEditor?.some(e=>e.dh||e.ds||e.dl||e.uniformH||e.uniformS||e.uniformL)){
    const x=c.getContext('2d',{willReadFrequently:true}),im=x.getImageData(0,0,c.width,c.height);
    cpApplyEditors(im.data,s.colorEditor);x.putImageData(im,0,0);
  }
};
const cpSafeBase=safeSettings;
safeSettings=function(s){const out=cpSafeBase(s);out.colorEditor=cpSafeEditors(s?.colorEditor);return out};
const cpSyncBase=$('sync').onclick;
$('sync').onclick=()=>{const src=current();cpSyncBase();if(src)for(const n of selected)if(items[n]&&items[n]!==src)items[n].settings.colorEditor=cpSafeEditors(src.settings.colorEditor);schedule()};
const cpGroups=['AI色彩','配置文件','滤镜','白平衡','影调','色阶','曲线','HSL','色彩编辑器','颜色分级','可选颜色','细节','颗粒','镜头调整','透视矫正','校准','创意色彩'];
const cpOpen=new Set(['白平衡']);
let cpGroup='白平衡',cpScroll=0,cpListener=null,cpHslMode='Hue',cpGrade='all',cpEditIndex=0;
const cpFields=[['brightness','亮度',-50,50],['contrast','对比度',-50,50],['highlights','高光',-50,50],['shadows','阴影',-50,50],['saturation','饱和度',-100,50],['vivid','鲜艳度',0,100],['fade','褪色',0,100]];
function cpSet(key,v){const i=current();if(!i)return;studioColor(i)[key]=v;clearPreset(i);mode='edit'}
function cpGlobal(b,fields){
  for(const [k,l,min,max] of fields)control(b,'cp-'+k,l,min,max,studioColor()[k]??0,v=>cpSet(k,v));
}
function cpWork(b,key,label,min,max){
  control(b,'cp-work-'+key,label,min,max,safeColorWork(studioColor().colorWork)[key],v=>{
    const i=current();if(i){studioColor(i).colorWork={...safeColorWork(studioColor(i).colorWork),[key]:v};clearPreset(i);mode='edit'}
  });
}
function cpAction(b,label,fn){return button(b,label,fn)}
function cpRow(b,cls='cp-row'){const r=document.createElement('div');r.className=cls;b.append(r);return r}
function cpNote(b,t){sectionNote(b,t)}
function cpPreview(i,settings=i?.settings,size=320,raw=false){
  const c=document.createElement('canvas');if(i)renderImage(c,i.img,settings,size,raw);return c;
}
function cpModal(title){
  const d=document.createElement('dialog');d.className='cp-dialog';
  const h=cpRow(d,'cp-dialog-head');const t=document.createElement('h2');t.textContent=title;h.append(t);
  cpAction(h,'×',()=>d.close()).setAttribute('aria-label','关闭');
  const body=cpRow(d,'cp-dialog-body');document.body.append(d);
  d.onclose=()=>d.remove();d.showModal();return {d,body};
}
function cpCompare(body,i,settings){
  const row=cpRow(body,'cp-compare');
  for(const [label,s] of [['原图',i.settings],['效果图',settings]]){
    const cell=cpRow(row,'cp-compare-cell');const c=cpPreview(i,s,300);cell.append(c);
    const t=document.createElement('span');t.textContent=label;cell.append(t);
  }
  return row;
}
function cpCalibrate(){
  const i=current();if(!i){toast('请先导入照片');return}
  const sample=cpPreview(i,i.settings,320),delta=cpAnalyze(smallPixels(sample));
  const {d,body}=cpModal('AI 校准');
  cpNote(body,'根据当前照片的中性色与明暗分布计算校准建议。所有处理在本机完成。');
  const preview=cpRow(body,'cp-preview-holder');let amount=75;
  function result(){const s={...i.settings};for(const k of Object.keys(delta)){const [a,b]=ranges[k];s[k]=Math.round(cpClamp(s[k]+delta[k]*amount/100,a,b))}return s}
  function draw(){preview.replaceChildren();cpCompare(preview,i,result())}
  control(body,'cp-cal-strength','校准强度',0,100,amount,v=>{amount=v;draw()},false);
  const actions=cpRow(body);cpAction(actions,'取消',()=>d.close());cpAction(actions,'应用校准',()=>{
    if(!items.includes(i))return;const s=result();snapshot(i);for(const k of Object.keys(delta))i.settings[k]=s[k];
    clearPreset(i);mode='edit';d.close();renderPanel();schedule();toast('已应用校准');
  });draw();
}
function cpUnify(){
  const i=current();if(!i){toast('请先导入照片');return}
  const {d,body}=cpModal('多图色彩统一');
  cpNote(body,'选择参考照片，将色调和色彩分布应用到选中的其他照片。');
  const refLabel=document.createElement('label');refLabel.textContent='参考照片';body.append(refLabel);
  const select=document.createElement('select');items.forEach((it,n)=>{const o=document.createElement('option');o.value=n;o.textContent=it.name;select.append(o)});select.value=active;body.append(select);
  let amount=75,skin=true;
  control(body,'cp-match-strength','统一强度',0,100,amount,v=>amount=v,false);
  const checkLabel=document.createElement('label');checkLabel.className='cp-check';const check=document.createElement('input');check.type='checkbox';check.checked=true;check.onchange=()=>skin=check.checked;checkLabel.append(check,'保护肤色');body.append(checkLabel);
  const targets=cpRow(body,'cp-targets');const checks=[];
  function targetList(){
    targets.replaceChildren();checks.length=0;
    items.forEach((it,n)=>{if(n===Number(select.value))return;
      const l=document.createElement('label');l.className='cp-check';const c=document.createElement('input');c.type='checkbox';c.checked=selected.has(n);checks.push([n,c]);l.append(c,it.name);targets.append(l);
    });
  }
  select.onchange=targetList;targetList();
  const actions=cpRow(body);cpAction(actions,'取消',()=>d.close());cpAction(actions,'统一所选照片',()=>{
    const ref=items[Number(select.value)],ids=checks.filter(([,c])=>c.checked).map(([n])=>n);
    if(!ref||!ids.length){toast('请勾选至少一张目标照片');return}
    const stats=matchStats(smallPixels(cpPreview(ref,ref.settings,320)));
    for(const n of ids){const it=items[n];if(!it)continue;snapshot(it);it.settings.match={stats:clone(stats),amount,skin};clearPreset(it)}
    mode='edit';d.close();renderPanel();schedule();toast('已统一 '+ids.length+' 张照片');
  });
  if(items.length<2)cpNote(body,'目前只有一张照片，请先在图库导入更多照片。');
}
const cpStyles=[
  {name:'港风影调',desc:'暖绿阴影与复古对比',v:{warmth:13,tint:-10,contrast:18,saturation:5,shadows:-5,fade:8},w:{shadowHue:145,shadowSat:16,highHue:42,highSat:10}},
  {name:'古风逆光',desc:'柔和金色与暖调高光',v:{warmth:25,highlights:-12,shadows:14,fade:12,contrast:4},w:{highHue:42,highSat:20}},
  {name:'梦幻轮廓光',desc:'淡粉高光与柔雾层次',v:{brightness:6,tint:8,fade:23,contrast:-10,saturation:-6},w:{highHue:330,highSat:12}},
  {name:'日式清新胶片',desc:'清亮肤色与轻冷阴影',v:{brightness:10,warmth:-7,shadows:14,highlights:-10,fade:12,saturation:-8},w:{shadowHue:190,shadowSat:10,highHue:55,highSat:7}},
  {name:'青橙电影',desc:'冷暖分离与深邃阴影',v:{contrast:16,orangeSat:14,greenSat:-20,shadows:5},w:{shadowHue:190,shadowSat:24,highHue:32,highSat:13}},
  {name:'黑白银盐',desc:'清晰层次与黑白反差',v:{saturation:-100,contrast:22,shadows:7,fade:5},w:{}}
];
function cpStyleSettings(base,style,amount){
  const s=clone(base),a=amount/100;
  for(const [k,v] of Object.entries(style.v)){const [min,max]=ranges[k]||[-100,100];s[k]=Math.round(cpClamp((base[k]||0)+v*a,min,max))}
  s.colorWork=safeColorWork(base.colorWork);
  for(const [k,v] of Object.entries(style.w)){
    if(k.endsWith('Hue'))s.colorWork[k]=v;else s.colorWork[k]=cpClamp(s.colorWork[k]+v*a,0,100);
  }
  return s;
}
function cpMaster(){
  const i=current();if(!i){toast('请先导入照片');return}
  const {d,body}=cpModal('大师级色彩');d.classList.add('cp-master-dialog');
  const hero=cpRow(body,'cp-hero');const h=document.createElement('strong');h.textContent='大师级色彩';hero.append(h);
  const sub=document.createElement('span');sub.textContent='选择风格，预览并调整色彩强度';hero.append(sub);
  let amount=100,chosen=0;
  const grid=cpRow(body,'cp-style-grid'),preview=cpRow(body,'cp-preview-holder');
  const cards=[];
  function drawPreview(){preview.replaceChildren();cpCompare(preview,i,cpStyleSettings(i.settings,cpStyles[chosen],amount))}
  cpStyles.forEach((style,n)=>{
    const card=cpRow(grid,'cp-style-card');cards.push(card);
    const pair=cpRow(card,'cp-mini-pair');pair.append(cpPreview(i,i.settings,130),cpPreview(i,cpStyleSettings(i.settings,style,100),130));
    const title=document.createElement('strong');title.textContent=style.name;card.append(title);
    const desc=document.createElement('span');desc.textContent=style.desc;card.append(desc);
    cpAction(card,'预览同款',()=>{chosen=n;cards.forEach((c,j)=>c.classList.toggle('active',n===j));drawPreview()});
    card.classList.toggle('active',n===0);
  });
  control(body,'cp-style-strength','效果强度',0,100,amount,v=>{amount=v;drawPreview()},false);
  const actions=cpRow(body);cpAction(actions,'取消',()=>d.close());cpAction(actions,'应用所选风格',()=>{
    if(!items.includes(i))return;snapshot(i);i.settings=cpStyleSettings(i.settings,cpStyles[chosen],amount);
    clearPreset(i);mode='edit';d.close();renderPanel();schedule();toast('已应用 '+cpStyles[chosen].name);
  });drawPreview();
}
function cpWheel(parent,hue,sat,onChange,range=0){
  const wheel=document.createElement('div');wheel.className='cp-wheel';wheel.tabIndex=0;wheel.setAttribute('aria-label','色相与饱和度色轮');
  let wedge=null;
  if(range){
    wedge=document.createElementNS('http://www.w3.org/2000/svg','svg');wedge.setAttribute('viewBox','0 0 100 100');wedge.classList.add('cp-wheel-wedge');wheel.append(wedge);
  }
  const dot=document.createElement('span');dot.className='cp-wheel-dot';wheel.append(dot);parent.append(wheel);
  function paint(h,s){
    const a=h*Math.PI/180,r=s*.42;dot.style.left=(50+Math.cos(a)*r)+'%';dot.style.top=(50-Math.sin(a)*r)+'%';dot.style.background='hsl('+h+' '+s+'% 55%)';
    if(wedge){
      const point=(angle)=>[50+42*Math.cos(angle),50-42*Math.sin(angle)];
      const lo=point(a-range*Math.PI/180),hi=point(a+range*Math.PI/180);
      wedge.innerHTML='<path d="M50 50 L'+lo.join(' ')+' A42 42 0 '+(range>90?1:0)+' 0 '+hi.join(' ')+' Z" fill="hsla('+h+',75%,60%,.22)" stroke="hsl('+h+',80%,70%)" stroke-width="1.2"/>';
    }
  }
  paint(hue,sat);let dragging=false;
  function move(e){
    const r=wheel.getBoundingClientRect(),x=(e.clientX-r.left-r.width/2)/(r.width*.42),y=(r.top+r.height/2-e.clientY)/(r.height*.42);
    const h=(Math.atan2(y,x)*180/Math.PI+360)%360,s=cpClamp(Math.hypot(x,y)*100,0,100);
    paint(h,s);onChange(Math.round(h),Math.round(s),dragging==='start');dragging=true;
  }
  wheel.onpointerdown=e=>{dragging='start';wheel.setPointerCapture(e.pointerId);move(e)};
  wheel.onpointermove=e=>{if(dragging)move(e)};
  wheel.onpointerup=wheel.onpointercancel=()=>dragging=false;
  return wheel;
}
function cpGradePanel(b){
  toolButtons(b,[['全部',()=>{cpGrade='all';renderPanel()},cpGrade==='all'],...['shadow','mid','high','global'].map((k,n)=>[['阴影','中间调','高光','全局'][n],()=>{cpGrade=k;renderPanel()},cpGrade===k])]);
  const keys=cpGrade==='all'?['mid','shadow','high']:[cpGrade];
  const grid=cpRow(b,'cp-grade-grid');
  for(const key of keys){
    const cell=cpRow(grid,'cp-grade-cell'),title=document.createElement('strong');title.textContent=({shadow:'阴影',mid:'中间调',high:'高光',global:'全局'})[key];cell.append(title);
    const s=safeColorWork(current()?.settings.colorWork);
    cpWheel(cell,s[key+'Hue'],s[key+'Sat'],(h,v,start)=>{
      const i=current();if(!i)return;if(start)snapshot(i);
      i.settings.colorWork={...safeColorWork(i.settings.colorWork),[key+'Hue']:h,[key+'Sat']:v};clearPreset(i);mode='edit';
      for(const [k,n] of [[key+'Hue',h],[key+'Sat',v]]){
        const input=cell.querySelector('#range-cp-work-'+k);if(input){input.value=n;input.closest('.control').querySelector('.value').textContent=n}
      }schedule();
    });
    cpWork(cell,key+'Hue','色相',0,360);cpWork(cell,key+'Sat','饱和度',0,100);
  }
  cpWork(b,'mix','混合',0,100);cpWork(b,'balance','平衡',-100,100);
}
function cpEditorPanel(b){
  const i=current();if(!i){cpNote(b,'请先导入照片。');return}
  let list=cpSafeEditors(i.settings.colorEditor);
  if(!list.length)list=[{hue:20,sat:75,width:35,smooth:50,lumCenter:50,lumWidth:50,dh:0,ds:0,dl:0}];
  cpEditIndex=Math.min(cpEditIndex,list.length-1);
  const cur=()=>cpSafeEditors(current()?.settings.colorEditor).at(cpEditIndex)||list[cpEditIndex];
  function put(p,start=false){const it=current();if(!it)return;if(start)snapshot(it);
    const arr=cpSafeEditors(it.settings.colorEditor);if(!arr.length)arr.push(...list);
    arr[cpEditIndex]={...arr[cpEditIndex],...p};it.settings.colorEditor=arr;clearPreset(it);mode='edit';schedule();
  }
  const row=cpRow(b);
  cpAction(row,'＋ 添加颜色',()=>{
    if(list.length>=12){toast('最多添加 12 个颜色');return}
    snapshot(i);const arr=cpSafeEditors(i.settings.colorEditor);if(!arr.length)arr.push(...list);
    arr.push({...arr.at(-1),hue:(arr.at(-1).hue+45)%360,dh:0,ds:0,dl:0});i.settings.colorEditor=arr;cpEditIndex=arr.length-1;renderPanel();schedule();
  });
  cpAction(row,'删除颜色',()=>{snapshot(i);const arr=cpSafeEditors(i.settings.colorEditor);if(arr.length)arr.splice(cpEditIndex,1);i.settings.colorEditor=arr;cpEditIndex=Math.max(0,cpEditIndex-1);renderPanel();schedule()});
  const swatches=cpRow(b,'cp-swatches');
  list.forEach((e,n)=>{const el=cpAction(swatches,'',()=>{cpEditIndex=n;renderPanel()});el.title='颜色 '+(n+1);el.style.background='hsl('+e.hue+' 75% 55%)';el.classList.toggle('active',n===cpEditIndex)});
  const e=cur();
  const wheelArea=cpRow(b,'cp-editor-wheel');
  cpWheel(wheelArea,e.hue,e.sat,(h,s,start)=>{put({hue:h,sat:s},start);swatch.style.background='hsl('+h+' '+s+'% '+e.lumCenter+'%)'},e.width);
  const swatch=document.createElement('div');swatch.className='cp-color-sample';swatch.style.background='hsl('+e.hue+' '+e.sat+'% '+e.lumCenter+'%)';b.append(swatch);
  const fields=[['width','色彩范围',5,180],['smooth','色彩平滑',1,100],['lumCenter','亮度中心',0,100],['lumWidth','亮度范围',5,100],['dh','色相偏移',-180,180],['ds','饱和度',-100,100],['dl','明亮度',-100,100]];
  for(const [k,l,min,max] of fields)control(b,'cp-editor-'+k,l,min,max,e[k],v=>put({[k]:v}),true);
  cpAction(b,'从照片取色',()=>{
    toast('请在预览照片上点击要选择的颜色');
    const canvas=$('canvas');
    const pick=ev=>{
      const rect=canvas.getBoundingClientRect(),x=cpClamp(Math.floor((ev.clientX-rect.left)/rect.width*canvas.width),0,canvas.width-1),y=cpClamp(Math.floor((ev.clientY-rect.top)/rect.height*canvas.height),0,canvas.height-1);
      const rgb=canvas.getContext('2d').getImageData(x,y,1,1).data,[h,s,l]=cpRgbHsl(...rgb);
      ev.preventDefault();ev.stopImmediatePropagation();put({hue:Math.round(h),sat:Math.round(s*100),lumCenter:Math.round(l*100)},true);
      canvas.removeEventListener('pointerdown',pick,true);renderPanel();toast('已选取颜色');
    };
    canvas.addEventListener('pointerdown',pick,true);setTimeout(()=>canvas.removeEventListener('pointerdown',pick,true),15000);
  });
}
function cpWhiteBalancePanel(b){
  const row=cpRow(b),label=document.createElement('label');label.textContent='白平衡';row.append(label);
  const select=document.createElement('select');select.setAttribute('aria-label','白平衡预设');
  const presets=[['原照设置',0,0],['日光',5,0],['阴天',15,2],['阴影',24,3],['钨丝灯',-25,4],['荧光灯',-12,12]];
  for(const [name] of presets){const opt=document.createElement('option');opt.textContent=name;select.append(opt)}
  select.selectedIndex=studioColor().warmth||studioColor().tint?-1:0;
  select.onchange=()=>{if(!current())return;const [,w,t]=presets[select.selectedIndex];snapshot();cpSet('warmth',w);cpSet('tint',t);renderPanel();schedule()};
  row.append(select);
  cpAction(row,'吸管取色',()=>{
    toast('请在预览中点击应为中性灰或白色的位置');
    const canvas=$('canvas');
    const pick=e=>{
      const r=canvas.getBoundingClientRect(),x=cpClamp(Math.floor((e.clientX-r.left)/r.width*canvas.width),0,canvas.width-1),y=cpClamp(Math.floor((e.clientY-r.top)/r.height*canvas.height),0,canvas.height-1);
      const [R,G,B]=canvas.getContext('2d').getImageData(x,y,1,1).data;
      e.preventDefault();e.stopImmediatePropagation();canvas.removeEventListener('pointerdown',pick,true);
      const i=current();if(!i)return;snapshot(i);
      cpSet('warmth',Math.round(cpClamp(studioColor(i).warmth+(B-R)/.96,-50,50)));
      cpSet('tint',Math.round(cpClamp(studioColor(i).tint+(G-(R+B)/2)/.7,-50,50)));
      renderPanel();schedule();toast('已按取样点调整白平衡');
    };
    canvas.addEventListener('pointerdown',pick,true);setTimeout(()=>canvas.removeEventListener('pointerdown',pick,true),15000);
  });
  cpGlobal(b,[['warmth','色温',-50,50],['tint','色调',-50,50]]);
  if(rail==='color')cpAction(b,'自动校准',cpCalibrate);
}
function cpHslPanel(b){
  toolButtons(b,[['色相','Hue'],['饱和度','Sat'],['明亮度','Lum']].map(([label,k])=>[label,()=>{cpHslMode=k;renderPanel()},cpHslMode===k]));
  const names=['红色','橙色','黄色','绿色','浅绿色','蓝色','紫色','洋红色'];
  hues.forEach(([k,,angle],n)=>{
    const key=k+cpHslMode;
    control(b,'cp-hsl-'+key,names[n],-100,100,studioColor()[key]||0,v=>cpSet(key,v));
    const input=b.querySelector('#range-cp-hsl-'+key);input.classList.add('cp-hsl-range');input.style.setProperty('--h',angle);
  });
}
function cpFilterPanel(b){
  const grid=cpRow(b,'cp-filter-grid');
  const presets=builtins.filter(p=>p.category==='色彩');
  for(const p of presets){
    const card=cpRow(grid,'cp-filter-card'),i=current();
    if(i){const s={...i.settings,...p.values};card.append(cpPreview(i,s,100))}
    cpAction(card,p.name,()=>{applyPreset(p);renderPanel()});
  }
}
function cpNavigate(name){
  const p=$('panel'),card=[...p.querySelectorAll('.cp-card')].find(c=>c.dataset.group===name);if(!card)return;
  cpGroup=name;card.open=true;card.dispatchEvent(new Event('toggle'));
  p.scrollTop+=card.getBoundingClientRect().top-p.getBoundingClientRect().top-p.querySelector('.cp-sticky').offsetHeight-7;
  cpMark();
}
function cpMark(){
  const p=$('panel');p.querySelectorAll('.cp-nav button').forEach(b=>b.classList.toggle('active',b.dataset.group===cpGroup));
  const b=p.querySelector('.cp-nav .active');
  if(b){const nav=b.parentElement,x=b.getBoundingClientRect().left-nav.getBoundingClientRect().left;
    if(x<0||x+b.offsetWidth>nav.clientWidth)nav.scrollLeft+=x+(b.offsetWidth-nav.clientWidth)/2}
}
function cpScrollUpdate(){
  const p=$('panel'),head=p.querySelector('.cp-sticky');if(!head)return;
  const y=p.getBoundingClientRect().top+head.offsetHeight+10;let activeCard;
  for(const c of p.querySelectorAll('.cp-card')){if(!activeCard||c.getBoundingClientRect().top<=y)activeCard=c;else break}
  if(activeCard){cpGroup=activeCard.dataset.group;cpMark()}cpScroll=p.scrollTop;
}
const cpPanelBase=renderPanel;
renderPanel=function(){
  const p=$('panel');
  if(cpListener){p.removeEventListener('scroll',cpListener);cpListener=null}
  if(colorListener){p.removeEventListener('scroll',colorListener);colorListener=null}
  if(!['color','finish'].includes(rail)){cpPanelBase();return}
  const groups=rail==='finish'?cpGroups.filter(v=>!['AI色彩','滤镜','镜头调整','透视矫正'].includes(v)):cpGroups;
  document.querySelectorAll('[data-rail]').forEach(b=>b.classList.toggle('active',b.dataset.rail===rail));
  p.replaceChildren();
  const sticky=cpRow(p,'portrait-sticky cp-sticky'),wrap=cpRow(sticky,'portrait-nav-wrap');
  const nav=cpRow(wrap,'portrait-nav cp-nav');
  const prev=document.createElement('button');prev.textContent='‹';prev.setAttribute('aria-label','上一组');wrap.prepend(prev);
  const next=document.createElement('button');next.textContent='›';next.setAttribute('aria-label','下一组');wrap.append(next);
  prev.onclick=()=>nav.scrollBy({left:-150,behavior:'smooth'});next.onclick=()=>nav.scrollBy({left:150,behavior:'smooth'});
  for(const name of groups){const el=cpAction(nav,name,()=>cpNavigate(name));el.dataset.group=name}
  const fills={
    'AI色彩':b=>{cpAction(b,'AI 校准',cpCalibrate);cpAction(b,'多图色彩统一',cpUnify);cpAction(b,'大师级色彩',cpMaster)},
    '配置文件':b=>{cpNote(b,'配置文件以本地色彩风格应用到当前照片。');cpFilterPanel(b)},
    '滤镜':cpFilterPanel,
    '白平衡':cpWhiteBalancePanel,
    '影调':b=>cpGlobal(b,cpFields),
    '色阶':b=>{cpWork(b,'black','黑场',0,99);cpWork(b,'white','白场',1,100);cpWork(b,'gamma','中间调',0,100)},
    '曲线':b=>curvePanel(b,studioColor),
    'HSL':cpHslPanel,'色彩编辑器':cpEditorPanel,'颜色分级':cpGradePanel,
    '细节':b=>control(b,'cp-sharp','锐化',0,100,safeFx(studioColor().fx).sharp,v=>{const i=current();if(i){studioColor(i).fx={...safeFx(studioColor(i).fx),sharp:v};clearPreset(i);mode='edit'}}),
    '颗粒':b=>control(b,'cp-grain','颗粒强度',0,100,safeFx(studioColor().fx).grain,v=>{const i=current();if(i){studioColor(i).fx={...safeFx(studioColor(i).fx),grain:v};clearPreset(i);mode='edit'}})
  };
  Object.assign(fills,developSections(fills));
  for(const name of groups){
    const d=document.createElement('details');d.className='portrait-group-card cp-card';d.dataset.group=name;d.open=cpOpen.has(name);
    const s=document.createElement('summary');s.textContent=name;d.append(s);const b=cpRow(d,'portrait-group-body');
    const init=()=>{if(!b.childElementCount)fills[name](b)};if(d.open)init();
    d.ontoggle=()=>{if(d.open){cpOpen.add(name);init()}else cpOpen.delete(name)};p.append(d);
  }
  cpListener=cpScrollUpdate;p.addEventListener('scroll',cpListener,{passive:true});p.scrollTop=cpScroll;cpMark();
};
function cpReadExif(bytes){
  const v=new DataView(bytes);const out={};
  try{
    if(v.getUint16(0)!==0xffd8)return out;
    let p=2;
    while(p+4<v.byteLength){
      const marker=v.getUint16(p),len=v.getUint16(p+2);
      if(marker===0xffda||marker===0xffd9||len<2)break;
      if(marker===0xffe1&&v.getUint32(p+4)===0x45786966&&v.getUint16(p+8)===0){
        const start=p+10,le=v.getUint16(start)===0x4949;
        const u16=o=>v.getUint16(o,le),u32=o=>v.getUint32(o,le);
        const read=offset=>{
          const map={},pos=start+offset,num=Math.min(256,u16(pos));
          for(let n=0;n<num;n++){
            const e=pos+2+n*12,tag=u16(e),type=u16(e+2),count=u32(e+4);
            if(count!==1)continue;
            if(type===3)map[tag]=u16(e+8);
            else if(type===4)map[tag]=u32(e+8);
            else if(type===5){const a=start+u32(e+8),den=u32(a+4);if(den)map[tag]=u32(a)/den}
          }return map;
        };
        const root=read(u32(start+4)),ex=root[0x8769]?read(root[0x8769]):root;
        if(ex[0x8827])out.iso=ex[0x8827];if(ex[0x829d])out.aperture=ex[0x829d];
        if(ex[0x920a])out.focal=ex[0x920a];if(ex[0x829a])out.exposure=ex[0x829a];return out;
      }
      p+=2+len;
    }
  }catch{}return out;
}
const cpExifCache=new WeakMap();let cpMetaItem=null;
const cpHistogramBase=histogram;
histogram=function(c){
  const h=$('histogram'),ctx=h.getContext('2d'),tmp=document.createElement('canvas');tmp.width=160;tmp.height=100;
  const t=tmp.getContext('2d',{willReadFrequently:true});t.drawImage(c,0,0,160,100);
  const data=t.getImageData(0,0,160,100).data,bins=Array.from({length:3},()=>new Array(128).fill(0));
  for(let n=0;n<data.length;n+=4)for(let k=0;k<3;k++)bins[k][data[n+k]>>1]++;
  const max=Math.max(1,...bins.flat().slice().sort((a,b)=>b-a).slice(4,5));
  ctx.clearRect(0,0,h.width,h.height);ctx.fillStyle='#0b0b0b';ctx.fillRect(0,0,h.width,h.height);
  ['rgba(244,62,71,.47)','rgba(30,192,105,.43)','rgba(50,112,255,.5)'].forEach((col,k)=>{
    ctx.beginPath();ctx.moveTo(0,h.height);
    bins[k].forEach((v,n)=>ctx.lineTo(n*h.width/127,h.height-2-Math.min(1,Math.sqrt(v/max))*(h.height-4)));
    ctx.lineTo(h.width,h.height);ctx.closePath();ctx.fillStyle=col;ctx.fill();
    ctx.strokeStyle=col.replace(/,[.\d]+\)$/,',.9)');ctx.lineWidth=1;ctx.stroke();
  });
  const i=current();if(i&&i!==cpMetaItem){cpMetaItem=i;cpUpdateMeta(i)}
};
function cpUpdateMeta(i){
  const line=$('cpMeta');if(!line)return;
  const ext=/\.[a-z0-9]{2,5}$/i.test(i.name)?i.name.split('.').pop().toUpperCase():'示例';
  function show(m){
    if(cpMetaItem!==i)return;
    const parts=[];if(m.iso)parts.push('ISO '+m.iso);if(m.focal)parts.push(Math.round(m.focal)+'mm');
    if(m.aperture)parts.push('F/'+Number(m.aperture.toFixed(1)));
    if(m.exposure)parts.push(m.exposure<1?'1/'+Math.round(1/m.exposure)+'秒':m.exposure+'秒');
    line.textContent=parts.length?parts.join('  ·  ') : i.img.naturalWidth+' × '+i.img.naturalHeight;
    $('cpExt').textContent=ext;
  }
  show({});if(cpExifCache.has(i)){show(cpExifCache.get(i));return}
  if(!/^(JPG|JPEG)$/.test(ext))return;
  fetch(i.src).then(r=>r.blob()).then(b=>b.slice(0,262144).arrayBuffer()).then(buf=>{const m=cpReadExif(buf);cpExifCache.set(i,m);show(m)}).catch(()=>{});
}
const cpHead=document.querySelector('.inspector-head'),cpMasterButton=cpAction(cpHead,'✧ 大师级色彩',cpMaster);
cpMasterButton.className='cp-master-button';
const cpHist=document.querySelector('.histogram');cpHist.replaceChildren();cpHist.classList.add('cp-hist');
const cpHistCanvas=document.createElement('canvas');cpHistCanvas.id='histogram';cpHistCanvas.width=512;cpHistCanvas.height=145;cpHist.append(cpHistCanvas);
const cpMetaRow=cpRow(cpHist,'cp-meta-row');const cpMeta=document.createElement('span');cpMeta.id='cpMeta';cpMetaRow.append(cpMeta);
const cpExt=document.createElement('small');cpExt.id='cpExt';cpMetaRow.append(cpExt);
const cpHistActions=cpRow(cpHist,'cp-hist-actions');cpAction(cpHistActions,'✧ AI 校准',cpCalibrate);cpAction(cpHistActions,'▧ 多图色彩统一',cpUnify);
histogram($('canvas').width?$('canvas'):cpHistCanvas);
renderPanel();
// Include the colour tools in personal presets and their strength control.
function cpAngleBlend(a,b,t){return (a+(((b-a+540)%360)-180)*t+360)%360}
const cpBlendBase=blendPreset;
blendPreset=function(i){
  cpBlendBase(i);
  const p=[...builtins,...personal].find(v=>v.id===i.presetId),base=i.base?._cp;
  if(!p?.extra?.colorWork&&!p?.extra?.colorEditor||!base)return;
  const t=i.strength/100;
  if(p.extra.colorWork){
    const a=safeColorWork(base.work),b=safeColorWork(p.extra.colorWork),out={};
    for(const k of Object.keys(a))out[k]=k.endsWith('Hue')?cpAngleBlend(a[k],b[k],t):a[k]+(b[k]-a[k])*t;
    i.settings.colorWork=safeColorWork(out);
  }
  if(p.extra.colorEditor){
    const a=cpSafeEditors(base.editor),b=cpSafeEditors(p.extra.colorEditor);
    const out=[];
    for(let n=0;n<Math.max(a.length,b.length);n++){
      const from=a[n]||{...b[n],dh:0,ds:0,dl:0},to=b[n]||{...a[n],dh:0,ds:0,dl:0},v={};
      for(const k of Object.keys(from))v[k]=k==='invert'?(t<.5?from[k]:to[k]):k==='hue'?cpAngleBlend(from[k],to[k],t):from[k]+(to[k]-from[k])*t;
      out.push(v);
    }
    i.settings.colorEditor=cpSafeEditors(t===0?a:out);
  }
};
const cpApplyBase=applyPreset;
applyPreset=function(p){
  const i=current();if(!i)return;
  const base=clone({work:i.settings.colorWork||colorDefaults(),editor:i.settings.colorEditor||[]});
  cpApplyBase(p);
  if(i.base){i.base._cp=base;blendPreset(i);schedule()}
};
const cpSaveBase=$('presetForm').onsubmit;
$('presetForm').onsubmit=e=>{
  const n=personal.length,i=current(),extra=i?clone({colorWork:safeColorWork(i.settings.colorWork),colorEditor:cpSafeEditors(i.settings.colorEditor)}):null;
  cpSaveBase(e);
  if(extra&&personal.length>n){const p=personal.at(-1);p.extra={...(p.extra||{}),...extra};persist()}
};
