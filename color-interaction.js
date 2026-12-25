// Interactive colour controls and image sampling.
let cpPickMode='',cpMaskPreview=false,cpMaskDisplay='mask',cpLinked=true,cpUniformOpen=false;
let cpPickDrag=null,cpPickHover=null,cpMaskSource=null;
const cpInitialEditor=()=>({hue:20,sat:25,width:35,smooth:50,lumSmooth:50,lumCenter:50,lumWidth:50,dh:0,ds:0,dl:0,uniformH:0,uniformS:0,uniformL:0,invert:false});
function cpGetEditor(){
  const a=cpSafeEditors(studioColor().colorEditor);
  cpEditIndex=Math.min(cpEditIndex,Math.max(0,a.length-1));
  return a[cpEditIndex]||cpInitialEditor();
}
function cpPutEditor(values,record=false){
  const i=current();if(!i)return;
  if(record)snapshot(i);
  const a=cpSafeEditors(studioColor(i).colorEditor);
  if(!a.length){cpEditIndex=0;a.push(cpInitialEditor())}
  cpEditIndex=Math.min(cpEditIndex,a.length-1);
  a[cpEditIndex]={...a[cpEditIndex],...values};studioColor(i).colorEditor=cpSafeEditors(a);
  clearPreset(i);mode='edit';
  studioSwatch(a[cpEditIndex]);
  schedule();
}
function cpCheck(parent,label,checked,change){
  const l=document.createElement('label');l.className='cp-check';
  const c=document.createElement('input');c.type='checkbox';c.checked=checked;c.onchange=()=>change(c.checked);
  l.append(c,label);parent.append(l);return c;
}
function cpSetPicker(kind){
  cpPickMode=cpPickMode===kind?'':kind;cpPickDrag=null;cpPickHover=null;
  $('canvas').classList.toggle('cp-picking',!!cpPickMode);
  if(!cpPickMode&&current()){cpMetaItem=current();cpUpdateMeta(current())}
  renderPanel();schedule();
}
function cpPointSample(e){
  const c=$('canvas'),r=c.getBoundingClientRect();
  if(!r.width||!r.height||e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)return null;
  const x=cpClamp(Math.floor((e.clientX-r.left)*c.width/r.width),0,c.width-1),y=cpClamp(Math.floor((e.clientY-r.top)*c.height/r.height),0,c.height-1);
  const x0=Math.max(0,x-2),y0=Math.max(0,y-2),w=Math.min(5,c.width-x0),h=Math.min(5,c.height-y0);
  let data;
  if(cpMaskSource&&cpMaskSource.width===c.width&&cpMaskSource.height===c.height){
    data=[];for(let row=y0;row<y0+h;row++)for(let col=x0;col<x0+w;col++){
      const n=(row*c.width+col)*4;data.push(...cpMaskSource.data.slice(n,n+4));
    }
  }else data=c.getContext('2d',{willReadFrequently:true}).getImageData(x0,y0,w,h).data;
  const rgb=[0,0,0];for(let n=0;n<data.length;n+=4)for(let k=0;k<3;k++)rgb[k]+=data[n+k]/(data.length/4);
  return rgb.map(Math.round);
}
function cpSampleLabel(rgb){
  if(!rgb)return;
  const meta=$('cpMeta'),ext=$('cpExt');if(!meta||!ext)return;
  meta.textContent='R  '+rgb[0]+'       G  '+rgb[1]+'       B  '+rgb[2];ext.textContent='';
}
document.addEventListener('pointerdown',e=>{
  if(!cpPickMode||!['color','finish'].includes(rail)||e.target!==$('canvas')||!current())return;
  const rgb=cpPointSample(e);if(!rgb)return;
  e.preventDefault();e.stopImmediatePropagation();
  const [h,s,l]=cpRgbHsl(...rgb);
  cpPickDrag={id:e.pointerId,x:e.clientX,y:e.clientY,h,s,l,changed:false};
  $('canvas').setPointerCapture(e.pointerId);
  if(cpPickMode==='editor'){
    cpPutEditor({hue:Math.round(h),sat:Math.round(s*100),lumCenter:Math.round(l*100)},true);
    cpPickDrag.changed=true;renderPanel();
  }
},true);
document.addEventListener('pointermove',e=>{
  if(!cpPickMode||!['color','finish'].includes(rail))return;
  if(!cpPickDrag&&e.target===$('canvas')){
    const rgb=cpPointSample(e);if(rgb){cpPickHover=rgb;cpSampleLabel(rgb)}return;
  }
  if(!cpPickDrag||cpPickDrag.id!==e.pointerId)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(cpPickMode!=='hsl')return;
  const d=cpPickDrag,delta=(d.y-e.clientY)*.7;
  if(!d.changed&&Math.abs(delta)<2)return;
  const i=current();if(!i)return;
  if(!d.changed){
    snapshot(i);d.changed=true;
    d.channel=hues.reduce((a,b)=>cpDist(a[2],d.h)<=cpDist(b[2],d.h)?a:b)[0];
    d.key=d.channel+cpHslMode;d.base=studioColor(i)[d.key]||0;
  }
  studioColor(i)[d.key]=Math.round(cpClamp(d.base+delta,-100,100));clearPreset(i);mode='edit';
  const input=$('range-cp-hsl-'+d.key);
  if(input){input.value=studioColor(i)[d.key];input.closest('.control').querySelector('.value').textContent=input.value}
  schedule();
},true);
for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>{
  if(!cpPickDrag||cpPickDrag.id!==e.pointerId)return;
  e.preventDefault();e.stopImmediatePropagation();cpPickDrag=null;
},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&cpPickMode)cpSetPicker(cpPickMode)});
function cpPickerButton(b,kind,label){
  const btn=cpAction(b,label,()=>cpSetPicker(kind));btn.classList.toggle('active',cpPickMode===kind);
  btn.setAttribute('aria-pressed',String(cpPickMode===kind));
  btn.innerHTML=kind==='editor'
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 4 6 6m-5-4-9 9-1 5 5-1 9-9m-5-6 3-3 6 6-3 3"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="15" cy="14" r="6"/><path d="M15 10v8m-4-4h8M5 4h3M4 7h3"/></svg>';
  btn.title=kind==='editor'?'在照片中选取颜色':'在照片中拖动调整 HSL';return btn;
}
cpHslPanel=function(b){
  const row=cpRow(b,'cp-hsl-tabs');
  for(const [label,k] of [['色相','Hue'],['饱和度','Sat'],['明亮度','Lum']]){
    const btn=cpAction(row,label,()=>{cpHslMode=k;renderPanel()});btn.classList.toggle('active',cpHslMode===k);
  }
  cpPickerButton(row,'hsl','◎').setAttribute('aria-label','在照片中拖动以调整 HSL');
  const names=['红色','橙色','黄色','绿色','浅绿色','蓝色','紫色','洋红色'];
  hues.forEach(([k,,angle],n)=>{
    const key=k+cpHslMode;
    control(b,'cp-hsl-'+key,names[n],-100,100,studioColor()[key]||0,v=>cpSet(key,v));
    const input=b.querySelector('#range-cp-hsl-'+key);input.classList.add('cp-hsl-range');
    const start=cpHslMode==='Hue'?angle-30:angle;
    input.style.setProperty('--start',start);input.style.setProperty('--end',angle+30);
    input.dataset.mode=cpHslMode;
  });
};
function cpGradeDial(parent,key){
  const i=current(),s=safeColorWork(studioColor(i).colorWork),box=cpRow(parent,'cp-grade-dial');
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 240 180');svg.setAttribute('role','group');svg.setAttribute('aria-label','颜色分级色轮');
  box.append(svg);
  const pt=(x,y)=>x+','+y;
  function arc(cx,cy,r,a,b){
    const pos=t=>[cx+r*Math.cos(t*Math.PI/180),cy+r*Math.sin(t*Math.PI/180)];
    return 'M'+pt(...pos(a))+' A'+r+' '+r+' 0 '+(b-a>180?1:0)+' 1 '+pt(...pos(b));
  }
  const arcPos=(side,t)=>{const a=(side==='left'?135:45)+(side==='left'?1:-1)*t*90;return [120+91*Math.cos(a*Math.PI/180),90+91*Math.sin(a*Math.PI/180)]};
  function draw(){
    const v=safeColorWork(studioColor().colorWork),h=v[key+'Hue'],sat=v[key+'Sat'],lum=v[key+'Lum'];
    const huePoint=[120+63*Math.cos(h*Math.PI/180),90-63*Math.sin(h*Math.PI/180)];
    const p=[120+sat*.55*Math.cos(h*Math.PI/180),90-sat*.55*Math.sin(h*Math.PI/180)];
    const lp=arcPos('left',(lum+100)/200),sp=arcPos('right',sat/100);
    svg.innerHTML='<defs><linearGradient id="cp-ring-'+key+'" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#5942ff"/><stop offset=".3" stop-color="#00cbae"/><stop offset=".55" stop-color="#67d400"/><stop offset=".75" stop-color="#ffce00"/><stop offset="1" stop-color="#ff275d"/></linearGradient></defs>'+
      '<path d="'+arc(120,90,91,135,225)+'" stroke="#777" stroke-width="3" fill="none"/>'+
      '<path d="'+arc(120,90,91,315,405)+'" stroke="hsl('+h+' 65% 55%)" stroke-width="3" fill="none"/>'+
      '<circle cx="120" cy="90" r="63" fill="none" stroke="url(#cp-ring-'+key+')" stroke-width="3"/>'+
      '<circle cx="'+lp[0]+'" cy="'+lp[1]+'" r="5" fill="#777" stroke="#aaa" stroke-width="1.5"/>'+
      '<circle cx="'+sp[0]+'" cy="'+sp[1]+'" r="5" fill="#aaa"/>'+
      '<circle cx="'+p[0]+'" cy="'+p[1]+'" r="5" fill="#aaa" stroke="#ddd"/>'+
      '<circle cx="'+huePoint[0]+'" cy="'+huePoint[1]+'" r="3" fill="hsl('+h+' 90% 55%)"/>';
  }
  function update(field,value,start){
    const i=current();if(!i)return;if(start)snapshot(i);
    studioColor(i).colorWork={...safeColorWork(studioColor(i).colorWork),...field};clearPreset(i);mode='edit';draw();schedule();
    for(const [k,v] of Object.entries(field)){
      const input=document.getElementById('range-cp-work-'+k);
      if(input){input.value=v;input.closest('.control').querySelector('.value').textContent=v}
    }
  }
  let drag=null;
  function move(e,start=false){
    const r=svg.getBoundingClientRect(),x=(e.clientX-r.left)*240/r.width,y=(e.clientY-r.top)*180/r.height,dx=x-120,dy=90-y,dist=Math.hypot(dx,dy);
    if(start)drag=dist<70?'wheel':x<120?'lum':'sat';
    if(drag==='wheel')update({[key+'Hue']:Math.round((Math.atan2(dy,dx)*180/Math.PI+360)%360),[key+'Sat']:Math.round(cpClamp(dist/55*100,0,100))},null,start);
    else{
      const t=cpClamp((135-(Math.atan2(Math.abs(dy),Math.abs(dx))*180/Math.PI))/90,0,1);
      const up=cpClamp((90-y)/64*.5+.5,0,1);
      update({[key+(drag==='lum'?'Lum':'Sat')]:Math.round(drag==='lum'?up*200-100:up*100)},null,start);
    }
  }
  svg.onpointerdown=e=>{e.preventDefault();svg.setPointerCapture(e.pointerId);move(e,true)};
  svg.onpointermove=e=>{if(drag)move(e)};
  svg.onpointerup=svg.onpointercancel=()=>drag=null;
  svg.addEventListener('cpgradeupdate',draw);
  draw();
}
cpGradePanel=function(b){
  const tabs=cpRow(b,'cp-grade-tabs');
  for(const [key,label,icon] of [['all','三向模式','●●'],['shadow','阴影','◉'],['mid','中间调','◉'],['high','高光','◉'],['global','全局','◐']]){
    const btn=cpAction(tabs,icon,()=>{cpGrade=key;renderPanel()});btn.title=label;btn.dataset.grade=key;btn.setAttribute('aria-label',label);btn.classList.toggle('active',cpGrade===key);
  }
  const keys=cpGrade==='all'?['mid','shadow','high']:[cpGrade],grid=cpRow(b,'cp-grade-grid');
  for(const k of keys){
    const cell=cpRow(grid,'cp-grade-cell'),title=document.createElement('strong');title.textContent=({mid:'中间调',shadow:'阴影',high:'高光',global:'全局'})[k];cell.append(title);
    cpGradeDial(cell,k);
    if(cpGrade!=='all'){
      cpWork(cell,k+'Hue','色相',0,360);cpWork(cell,k+'Sat','饱和度',0,100);cpWork(cell,k+'Lum','明亮度',-100,100);
      cell.querySelectorAll('input[type=range]').forEach(r=>r.addEventListener('input',()=>cell.querySelector('svg').dispatchEvent(new Event('cpgradeupdate'))));
    }
  }
  cpWork(b,'mix','混合',0,100);cpWork(b,'balance','平衡',-100,100);
};
function cpEditorWheel(parent,e){
  const area=cpRow(parent,'cp-editor-visual'),wheel=document.createElement('div');wheel.className='cp-editor-ring';
  wheel.setAttribute('aria-label','拖动选择色相范围');area.append(wheel);
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 200 200');wheel.append(svg);
  const bar=document.createElement('div');bar.className='cp-lum-bar';bar.title='拖动调整亮度范围';area.append(bar);
  function point(h,r){return [100+r*Math.cos(h*Math.PI/180),100-r*Math.sin(h*Math.PI/180)]}
  function draw(){
    const v=cpGetEditor(),h=v.hue,r=Math.min(96,26+v.sat*.7),a=point(h-v.width,r),z=point(h+v.width,r),p=point(h,v.sat*.94);
    const edge1=point(h-v.width,99),edge2=point(h+v.width,99);
    svg.innerHTML='<path d="M100 100 L'+a.join(' ')+' A'+r+' '+r+' 0 '+(v.width>90?1:0)+' 0 '+z.join(' ')+' Z" fill="hsla('+h+',65%,60%,.2)" stroke="hsl('+h+',75%,72%)" stroke-width="2"/>'+
      '<path d="M100 100 L'+p.join(' ')+'" stroke="#fff" stroke-width="1"/><circle cx="'+p[0]+'" cy="'+p[1]+'" r="3" fill="#fff"/>'+
      [edge1,edge2].map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="3" fill="hsl('+h+',90%,60%)"/>').join('');
    const low=cpClamp(v.lumCenter-v.lumWidth,0,100),high=cpClamp(v.lumCenter+v.lumWidth,0,100);
    bar.innerHTML='<span class="cp-lum-handle" style="top:'+(100-high)+'%"></span><span class="cp-lum-handle" style="top:'+(100-low)+'%"></span><span class="cp-lum-center" style="top:'+(100-v.lumCenter)+'%"></span>';
  }
  function sync(){
    draw();const v=cpGetEditor();studioSwatch(v,parent);
    for(const k of ['sat','width','lumCenter','lumWidth'])cpSyncRange('cp-e-'+k,v[k]);
  }
  let drag='';
  function move(ev,start){
    const r=wheel.getBoundingClientRect(),x=ev.clientX-r.left-r.width/2,y=r.top+r.height/2-ev.clientY;
    const h=(Math.atan2(y,x)*180/Math.PI+360)%360,v=cpGetEditor();
    if(start){const dist=Math.hypot(x,y)/r.width;drag=dist>.38&&cpDist(h,v.hue)>10?'width':'hue'}
    cpPutEditor(drag==='width'?{width:Math.round(cpClamp(cpDist(h,v.hue),5,180))}:{hue:Math.round(h),sat:Math.round(cpClamp(Math.hypot(x,y)*212/r.width,0,100))},start);sync();
  }
  wheel.onpointerdown=ev=>{ev.preventDefault();wheel.setPointerCapture(ev.pointerId);move(ev,true)};
  wheel.onpointermove=ev=>{if(drag)move(ev,false)};
  wheel.onpointerup=wheel.onpointercancel=()=>drag='';
  let lumDrag='',base=null;
  function lumMove(ev,start){
    const r=bar.getBoundingClientRect(),n=Math.round(cpClamp((1-(ev.clientY-r.top)/r.height)*100,0,100));
    if(start){
      base=cpGetEditor();const lo=cpClamp(base.lumCenter-base.lumWidth,0,100),hi=cpClamp(base.lumCenter+base.lumWidth,0,100);
      lumDrag=Math.abs(n-hi)<8?'high':Math.abs(n-lo)<8?'low':'center';
    }
    let center=base.lumCenter,width=base.lumWidth;
    if(lumDrag==='center')center=n;
    else{
      const other=lumDrag==='high'?cpClamp(base.lumCenter-base.lumWidth,0,100):cpClamp(base.lumCenter+base.lumWidth,0,100);
      center=(n+other)/2;width=Math.max(5,Math.abs(n-other)/2);
    }
    cpPutEditor({lumCenter:center,lumWidth:width},start);sync();
  }
  bar.onpointerdown=ev=>{ev.preventDefault();bar.setPointerCapture(ev.pointerId);lumMove(ev,true)};
  bar.onpointermove=ev=>{if(lumDrag)lumMove(ev,false)};
  bar.onpointerup=bar.onpointercancel=()=>lumDrag='';
  area.addEventListener('cpdraw',draw);draw();return area;
}
function cpEditorReadout(v){return 'H:'+Math.round(v.hue)+'  S:'+Math.round(v.sat)+'  L:'+Math.round(v.lumCenter)}
function cpSyncRange(key,value){
  const r=$('range-'+key);if(r){r.value=value;const v=r.closest('.control')?.querySelector('.value');if(v)v.textContent=value}
}
cpEditorPanel=function(b){
  const v=cpGetEditor(),top=cpRow(b,'cp-editor-top');
  cpPickerButton(top,'editor','⌖ 吸管').setAttribute('aria-label','在照片中选取颜色');
  studioChips(top,v);
  cpEditorWheel(b,v);
  const sample=document.createElement('div');sample.className='cp-color-sample';sample.style.background='hsl('+v.hue+' '+v.sat+'% '+v.lumCenter+'%)';b.append(sample);
  const read=document.createElement('div');read.className='cp-hsl-readout';b.append(read);studioSwatch(v,b);
  function field(parent,k,label,min,max){
    control(parent,'cp-e-'+k,label,min,max,v[k],n=>{
      cpPutEditor({[k]:n});b.querySelector('.cp-editor-visual')?.dispatchEvent(new Event('cpdraw'));
      if(cpLinked&&(k==='smooth'||k==='lumSmooth')){
        const other=k==='smooth'?'lumSmooth':'smooth';cpPutEditor({[other]:n});cpSyncRange('cp-e-'+other,n);
      }
    });
  }
  const smooth=cpRow(b,'cp-smooth-row');field(smooth,'smooth','色彩平滑',0,100);
  const link=cpAction(smooth,'↔',()=>{cpLinked=!cpLinked;link.classList.toggle('active',cpLinked);link.setAttribute('aria-pressed',String(cpLinked))});
  link.title='联动色彩与亮度平滑';link.classList.toggle('active',cpLinked);link.setAttribute('aria-pressed',String(cpLinked));
  field(smooth,'lumSmooth','亮度平滑',0,100);
  for(const [k,label] of [['dh','色相偏移'],['ds','饱和度偏移'],['dl','明亮度偏移']])field(b,k,label,-100,100);
  const detail=document.createElement('details');detail.className='cp-uniform';detail.open=cpUniformOpen;
  const summary=document.createElement('summary');summary.textContent='色彩均匀度';detail.append(summary);b.append(detail);
  for(const [k,label] of [['uniformH','色相'],['uniformS','饱和度'],['uniformL','明亮度']])field(detail,k,label,0,100);
  detail.ontoggle=()=>cpUniformOpen=detail.open;
  const row=cpRow(b,'cp-range-options');
  cpCheck(row,'显示所选色彩范围',cpMaskPreview,on=>{cpMaskPreview=on;schedule()});
  const view=cpAction(row,cpMaskDisplay==='mask'?'◐':'◑',()=>{cpMaskDisplay=cpMaskDisplay==='mask'?'color':'mask';view.textContent=cpMaskDisplay==='mask'?'◐':'◑';cpMaskPreview=true;row.querySelector('input').checked=true;schedule()});
  view.setAttribute('aria-label','切换范围显示方式');
  cpCheck(b,'反转色彩范围',v.invert,on=>{cpPutEditor({invert:on},true);schedule()});
  const range=document.createElement('details');range.className='cp-uniform';const title=document.createElement('summary');title.textContent='色彩范围精调';range.append(title);b.append(range);
  field(range,'sat','饱和度中心',0,100);field(range,'width','色相范围',5,180);field(range,'lumCenter','亮度中心',0,100);field(range,'lumWidth','亮度范围',5,100);
};
const cpPreviewBeforeInteraction=renderPreview;
renderPreview=function(){
  cpEditorInput=null;cpPreviewBeforeInteraction();cpMaskSource=cpPickMode==='editor'?cpEditorInput:null;
  if(!cpMaskPreview||!['color','finish'].includes(rail)||!current()||mode==='original' )return;
  const c=$('canvas'),x=c.getContext('2d',{willReadFrequently:true}),im=x.getImageData(0,0,c.width,c.height),d=im.data,e=cpGetEditor();
  cpMaskSource=cpEditorInput||{width:c.width,height:c.height,data:new Uint8ClampedArray(d)};const source=cpMaskSource.data;
  for(let n=0;n<d.length;n+=4){
    const [h,s,l]=cpRgbHsl(source[n],source[n+1],source[n+2]),w=cpEditorWeight(h,s,l,e);
    if(cpMaskDisplay==='mask'){d[n]=d[n+1]=d[n+2]=Math.round(w*255)}
    else{const gray=.2126*d[n]+.7152*d[n+1]+.0722*d[n+2];for(let k=0;k<3;k++)d[n+k]=gray+(d[n+k]-gray)*w}
  }
  x.putImageData(im,0,0);
};
const cpInteractionPanelBase=renderPanel;
renderPanel=function(){
  if(!['color','finish'].includes(rail)){
    cpPickMode='';cpMaskPreview=false;$('canvas').classList.remove('cp-picking');
  }
  cpInteractionPanelBase();
  if(!['color','finish'].includes(rail))return;
  for(const [group,key] of [['HSL','hsl'],['色彩编辑器','editor'],['颜色分级','grade']]){
    const card=[...$('panel').querySelectorAll('.cp-card')].find(c=>c.dataset.group===group);if(!card)continue;
    const summary=card.querySelector('summary'),enabled=studioColor().colorProEnabled?.[key]!==false;
    const actions=cpRow(summary,'cp-summary-actions');
    const eye=cpAction(actions,enabled?'◉':'○',ev=>{
      ev.preventDefault();ev.stopPropagation();const i=current();if(!i)return;snapshot(i);
      studioColor(i).colorProEnabled={...(studioColor(i).colorProEnabled||{}),[key]:!enabled};clearPreset(i);renderPanel();schedule();
    });eye.setAttribute('aria-label',(enabled?'隐藏':'显示')+group+'调整');eye.title=enabled?'隐藏本模块调整':'显示本模块调整';
    const reset=cpAction(actions,'↺',ev=>{
      ev.preventDefault();ev.stopPropagation();const i=current();if(!i)return;snapshot(i);
      if(key==='hsl')for(const k of hslKeys)studioColor(i)[k]=0;
      if(key==='editor')studioColor(i).colorEditor=[];
      if(key==='grade'){
        const w=safeColorWork(studioColor(i).colorWork),defaults=colorDefaults();
        for(const k of Object.keys(defaults))if(!['black','white','gamma'].includes(k))w[k]=defaults[k];studioColor(i).colorWork=w;
      }
      clearPreset(i);renderPanel();schedule();
    });reset.setAttribute('aria-label','重置'+group);reset.title='重置'+group;
    card.addEventListener('toggle',()=>{if(!card.open){
      if(key==='editor'&&cpMaskPreview){cpMaskPreview=false;schedule()}
      if(cpPickMode===key){cpPickMode='';$('canvas').classList.remove('cp-picking');if(current()){cpMetaItem=current();cpUpdateMeta(current())}}
    }});
  }
};
const cpInteractionRenderBase=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){
  const en=s.colorProEnabled;if(raw||!en||Object.values(en).every(Boolean)){cpInteractionRenderBase(c,img,s,limit,raw);return}
  const copy={...s};if(aiImageCache.has(s))aiImageCache.set(copy,aiImageCache.get(s));
  if(en.hsl===false)for(const k of hslKeys)copy[k]=0;
  if(en.editor===false)copy.colorEditor=[];
  if(en.grade===false){copy.colorWork={...safeColorWork(s.colorWork)};for(const k of Object.keys(copy.colorWork))if(!['black','white','gamma'].includes(k))copy.colorWork[k]=colorDefaults()[k]}
  cpInteractionRenderBase(c,img,copy,limit,raw);
};
const cpInteractionSafeBase=safeSettings;
safeSettings=function(s){
  const out=cpInteractionSafeBase(s),v=s?.colorProEnabled;
  out.develop=Develop.safe(s?.develop);
  out.colorProEnabled={hsl:v?.hsl!==false,editor:v?.editor!==false,grade:v?.grade!==false};return out;
};

const cpNavigateInteractionBase=cpNavigate;
cpNavigate=function(name){
  const kind=name==='HSL'?'hsl':name==='色彩编辑器'?'editor':'';
  if((cpPickMode&&cpPickMode!==kind)||(cpMaskPreview&&name!=='色彩编辑器')){
    cpPickMode='';cpPickDrag=null;cpMaskPreview=false;cpMaskSource=null;
    $('canvas').classList.remove('cp-picking');
    if(current()){cpMetaItem=current();cpUpdateMeta(current())}
    renderPanel();schedule();
  }
  cpNavigateInteractionBase(name);
};
const cpSyncInteractionBase=$('sync').onclick;
$('sync').onclick=()=>{
  const src=current();cpSyncInteractionBase();
  if(src)for(const n of selected)if(items[n]&&items[n]!==src){items[n].settings.colorProEnabled={...(src.settings.colorProEnabled||{})};items[n].settings.develop=Develop.safe(src.settings.develop)}
  schedule();
};
const cpSaveInteractionBase=$('presetForm').onsubmit;
$('presetForm').onsubmit=e=>{
  const n=personal.length,enabled={...(current()?.settings.colorProEnabled||{})};cpSaveInteractionBase(e);
  if(personal.length>n){const p=personal.at(-1);p.extra={...(p.extra||{}),colorProEnabled:enabled,develop:Develop.safe(current()?.settings.develop),fx:safeFx(current()?.settings.fx),regions:safeRegions(current()?.settings.regions),post:current()?.settings.post?studioPostSafe(current().settings.post):null};persist()}
};
const cpBlendInteractionBase=blendPreset;
blendPreset=function(i){
  cpBlendInteractionBase(i);const p=[...builtins,...personal].find(v=>v.id===i.presetId);
  if(p?.extra?.develop&&i.base?._cp?.develop)i.settings.develop=Develop.blend(i.base._cp.develop,p.extra.develop,i.strength/100);
  if(i.base?._cp?.extras&&p?.extra){
    const a=i.base._cp.extras,b=p.extra,t=i.strength/100;
    if(b.fx){
      const f=safeFx(t<.5?a.fx:b.fx);
      for(const [k] of fxNumbers)f[k]=a.fx[k]*(1-t)+safeFx(b.fx)[k]*t;
      i.settings.fx=f;
    }
    if(b.regions){
      const r=safeRegions(b.regions);i.settings.regions={};
      for(const k of new Set([...Object.keys(a.regions),...Object.keys(r)])){
        i.settings.regions[k]=Object.fromEntries(['light','sat','warm'].map(v=>[v,(a.regions[k]?.[v]||0)*(1-t)+(r[k]?.[v]||0)*t]));
      }
    }
    if(b.post){
      const from=studioPostSafe(a.post),to=studioPostSafe(b.post),out=studioPostSafe(t<.5?a.post:b.post);
      for(const k of effects)out[k]=from[k]*(1-t)+to[k]*t;
      for(const k in out.colorWork)out.colorWork[k]=k.endsWith('Hue')?cpAngleBlend(from.colorWork[k],to.colorWork[k],t):from.colorWork[k]*(1-t)+to.colorWork[k]*t;
      out.develop=Develop.blend(from.develop,to.develop,t);
      i.settings.post=out;
    }
  }
  if(p?.extra?.colorProEnabled&&i.base?._cp)i.settings.colorProEnabled={...(i.strength? p.extra.colorProEnabled:i.base._cp.enabled||{})};
};
const cpApplyInteractionBase=applyPreset;
applyPreset=function(p){
  const i=current(),enabled={...(i?.settings.colorProEnabled||{})},develop=Develop.safe(i?.settings.develop),extras={fx:safeFx(i?.settings.fx),regions:safeRegions(i?.settings.regions),post:i?.settings.post};cpApplyInteractionBase(p);
  if(i?.base?._cp){i.base._cp.extras=extras;i.base._cp.enabled=enabled;i.base._cp.develop=develop;blendPreset(i);renderPanel();schedule()}
};
