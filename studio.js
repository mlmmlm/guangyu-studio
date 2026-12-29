const iconPaths={
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 6-6 3 3 3-4 5 6"/>',
  sliders:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="16" cy="12" r="2" fill="currentColor"/><circle cx="8" cy="18" r="2" fill="currentColor"/>',
  spark:'<path d="m12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z"/>',
  undo:'<path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12"/>',
  redo:'<path d="m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12"/>',
  fit:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
  hand:'<path d="M7 12V7a2 2 0 0 1 4 0v5-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v7-3a2 2 0 0 1 4 0v6c0 4-3 7-7 7h-3c-3 0-5-2-7-5l-3-5c-1-3 2-4 4-1z"/>',
  grid:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>',
  crop:'<path d="M6 2v16h16M2 6h16v16"/>',
  warp:'<path d="M3 6c7-7 11 7 18 0M3 12c7-7 11 7 18 0M3 18c7-7 11 7 18 0"/>',
  bandage:'<path d="m3 15 12-12a3 3 0 0 1 4 0l2 2a3 3 0 0 1 0 4L9 21a3 3 0 0 1-4 0l-2-2a3 3 0 0 1 0-4zM8 10l6 6m-3-8 6 6"/><path d="M11 11h.1m3 2h.1"/>',
  stamp:'<path d="M5 17h14v4H5zM8 17v-3c0-3 3-4 3-7a3 3 0 1 1 6 0c0 3-3 4-3 7v3"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
  reset:'<path d="M4 9a9 9 0 1 1 1 9M4 3v6h6"/>',
  cube:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10"/>',
  portrait:'<circle cx="12" cy="12" r="9"/><path d="M9 10h.1m6 0h.1m-6 5q3 3 6 0"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18c3 0 4-2 3-4s1-3 3-3c5 0 4-11-6-11z"/><circle cx="8" cy="9" r="1"/><circle cx="13" cy="7" r="1"/><circle cx="17" cy="10" r="1"/>',
  shirt:'<path d="m8 3-6 4 3 5 3-2v11h8V10l3 2 3-5-6-4c-2 3-6 3-8 0z"/>',
  history:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/>',
  plus:'<path d="M12 4v16M4 12h16"/>'
};
function paintIcons(root=document){
  root.querySelectorAll('[data-icon]').forEach(el=>{const path=iconPaths[el.dataset.icon];if(!path)return;el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>'});
}
paintIcons();
let rail='portrait',guide=false,zoneKey='skin',cloneSource=null,pan=null,warpStart=null;
const railNames={portrait:'人像美化',color:'色彩调整',local:'局部调整',image:'图像调整',clothes:'衣物美化',cos:'Coser 专区',crop:'裁剪与旋转',history:'编辑历史',presets:'预设库'};
const zoneDefs={
  skin:['皮肤调整',.5,.43,.22,[['smooth','柔肤',0,100],['bright','提亮',-50,50]]],
  face:['面部重塑',.5,.43,.22,[['shape','收缩 / 扩张',-50,50]]],
  eyes:['眼睛增强',.5,.37,.14,[['sharp','清晰度',0,100],['bright','提亮',-50,50],['sat','饱和度',-50,50]]],
  teeth:['牙齿美化',.5,.54,.06,[['white','去黄提白',0,100]]],
  makeup:['妆容调整',.5,.47,.15,[['tint','妆面色调',-50,50],['sat','饱和度',-50,50]]],
  hair:['头发调整',.5,.2,.24,[['hue','发色',-100,100],['sat','饱和度',-50,50],['bright','亮度',-50,50]]],
  hands:['手部美化',.5,.72,.16,[['smooth','柔肤',0,100],['bright','提亮',-50,50]]],
  fabric:['衣物质感',.5,.82,.25,[['smooth','平滑',0,100],['sharp','纹理',0,100],['sat','饱和度',-50,50]]],
  background:['背景局部',.15,.3,.24,[['smooth','柔化',0,100],['bright','亮度',-50,50],['sat','饱和度',-50,50]]]
};
function zone(i,key,create=false){
  if(!i)return null;
  if(create&&!i.settings.zones)i.settings.zones={};
  if(create&&!i.settings.zones[key]){const [,x,y,r]=zoneDefs[key];i.settings.zones[key]={x,y,r}}
  return i.settings.zones?.[key]||null;
}
function sanitizeZones(input){
  const out={};if(!input||typeof input!=='object')return out;
  for(const [key,def] of Object.entries(zoneDefs)){
    const z=input[key];if(!z||typeof z!=='object')continue;
    const [,x,y,r,fields]=def;
    const limit=(v,lo,hi,fallback)=>typeof v==='number'&&Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):fallback;
    const safe={x:limit(z.x,0,1,x),y:limit(z.y,0,1,y),r:limit(z.r,.03,.5,r)};
    for(const [field,,min,max] of fields)safe[field]=limit(z[field],min,max,0);
    out[key]=safe;
  }
  return out;
}
function blendLocalPreset(i,p){
  const target=sanitizeZones(p.zones),base=i.base?._zones||{},amount=i.strength/100;
  const result=clone(base);
  for(const [key,z] of Object.entries(target)){
    const def=zoneDefs[key],from=base[key]||{},out={...z,x:from.x??z.x,y:from.y??z.y,r:from.r??z.r};
    for(const [field] of def[4])out[field]=Math.round((from[field]||0)+((z[field]||0)-(from[field]||0))*amount);
    result[key]=out;
  }
  i.settings.zones=result;
}
function sectionNote(parent,text){const p=document.createElement('p');p.className='hint';p.textContent=text;parent.append(p)}
function button(parent,text,action,active=false){const b=document.createElement('button');b.textContent=text;b.classList.toggle('active',active);b.onclick=action;parent.append(b);return b}
function zoneSection(parent,key){
  const [name,x,y,r,fields]=zoneDefs[key];const d=document.createElement('details');d.className='feature-card';
  const s=document.createElement('summary');s.textContent=name;d.append(s);
  const body=document.createElement('div');body.className='feature-body';
  const row=document.createElement('div');row.className='tool-buttons';
  button(row,'定位区域',()=>{zoneKey=key;tool='zone';mode='edit';updateButtons();toast('点击画布定位：'+name)});
  button(row,'清除',()=>{const i=current();if(!i)return;snapshot();if(i.settings.zones)delete i.settings.zones[key];clearPreset(i);renderPanel();schedule()});
  body.append(row);
  const z=zone(current(),key);
  control(body,'radius-'+key,'区域大小',3,50,Math.round((z?.r??r)*100),v=>{
    const i=current();if(!i)return;zone(i,key,true).r=v/100;clearPreset(i);mode='edit';
  });
  for(const [field,label,min,max] of fields){
    control(body,key+'-'+field,label,min,max,z?.[field]??0,v=>{
      const i=current();if(!i)return;zone(i,key,true)[field]=v;clearPreset(i);mode='edit';
    });
  }
  d.append(body);parent.append(d);
}
function globalCard(parent,title,fields,open=false){
  const d=document.createElement('details');d.className='feature-card';d.open=open;
  const s=document.createElement('summary');s.textContent=title;d.append(s);
  const body=document.createElement('div');body.className='feature-body';
  for(const [k,label,min,max] of fields)control(body,k,label,min,max,current()?.settings[k]??0,v=>{
    const i=current();if(!i)return;i.settings[k]=v;clearPreset(i);mode='edit';renderPresets(false);
  });
  d.append(body);parent.append(d);
}
function openLibrary(){renderPresets(true);if(!$('libraryDialog').open)$('libraryDialog').showModal()}
function setRail(key){
  if(key==='presets'){openLibrary();return}
  rail=key;document.body.dataset.rail=key;tab=key==='cos'?'cos':key==='crop'||key==='local'?'tools':'edit';
  $('panelTitle').textContent=railNames[key];tool='none';renderPanel();updateButtons();
}
renderPanel=function(){
  const p=$('panel');p.replaceChildren();
  document.querySelectorAll('[data-rail]').forEach(b=>b.classList.toggle('active',b.dataset.rail===rail));
  if(rail==='portrait'){
    for(const key of ['skin','face','eyes','teeth','makeup','hair','hands'])zoneSection(p,key);
    globalCard(p,'整体光影',sections['皮肤与光影']);
  }else if(rail==='cos'){
    sectionNote(p,'定位妆面、眼睛和假发区域后调整效果。');
    button(p,'打开 Coser 预设',()=>{source='recommended';category='Coser';openLibrary()});
    for(const key of ['makeup','eyes','hair','fabric','skin'])zoneSection(p,key);
    globalCard(p,'角色氛围',sections['Coser 妆面与氛围']);
  }else if(rail==='color'||rail==='image'){
    globalCard(p,'基础色彩',sections['色彩调整'],true);
    globalCard(p,'光线',[['brightness','亮度',-50,50],['highlights','高光',-50,50],['shadows','阴影',-50,50]]);
    hueSection(p);
    if(rail==='image')zoneSection(p,'background');
  }else if(rail==='clothes'){zoneSection(p,'fabric')}
  else if(rail==='crop'){
    const i=current(),sel=document.createElement('select');
    button(p,'自由裁剪',openFreeCrop,i?.settings.crop==='free').classList.add('crop-open');
    sectionNote(p,'拖动边角改变大小，拖动框内移动选区。重新构图会清除局部调整和手动画笔，可撤销。智能消除保留。');
    sel.setAttribute('aria-label','裁剪比例');
    for(const v of ['original','free','1:1','3:4','4:3','9:16','16:9','2:3']){const o=document.createElement('option');o.value=v;o.textContent=v==='original'?'原始比例':v==='free'?'自由裁剪':v;sel.append(o)}
    sel.value=i?.settings.crop||'original';sel.onchange=()=>{if(sel.value==='free'){sel.value=i?.settings.crop||'original';openFreeCrop()}else changeCrop(i,sel.value)};p.append(sel);
    toolButtons(p,[['左旋 90°',()=>rotate(-1)],['右旋 90°',()=>rotate(1)]]);
  }else if(rail==='local'){
    sectionNote(p,'选择工具后点击或拖动画布。仿制图章先按住 Alt 点击选取来源。');
    toolButtons(p,[['局部中心',()=>{tool='local';updateButtons()}],['污点修复',()=>{tool='spot';updateButtons()}],['液化',()=>openFaceBrush(false)],['仿制图章',()=>{tool='clone';cloneSource=null;updateButtons()}]]);
    button(p,'选择仿制来源',()=>{tool='cloneSource';cloneSource=null;updateButtons();toast('点击画布选择来源')});
    control(p,'brush-local','画笔大小',1,15,brush,v=>{brush=v},false);
    for(const key of ['skin','background'])zoneSection(p,key);
    button(p,'清除画笔记录',()=>{const i=current();if(!i)return;snapshot();i.settings.spots=[];i.settings.warps=[];schedule()});
  }else if(rail==='history'){
    const i=current();sectionNote(p,'选择一步恢复当时的调整。');
    if(!i)return;
    button(p,'当前调整',()=>{});
    i.past.slice().reverse().forEach((s,n)=>button(p,'调整记录 '+(i.past.length-n),()=>{
      const index=i.past.length-1-n;const target=i.past[index];
      i.future.push(state(i));restore(i,target);i.past=i.past.slice(0,index);mode='edit';refresh();
    }));
  }
};
document.querySelectorAll('[data-rail]').forEach(b=>b.onclick=()=>setRail(b.dataset.rail));
const baseRender=renderImage;
function deform(canvas,x,y,r,dx,dy,scale=0,scaleY=scale){
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=canvas.width,h=canvas.height;
  const cx=x*w,cy=y*h,rad=Math.max(3,r*Math.min(w,h));
  const left=Math.max(0,Math.floor(cx-rad)),top=Math.max(0,Math.floor(cy-rad));
  const right=Math.min(w,Math.ceil(cx+rad)),bottom=Math.min(h,Math.ceil(cy+rad));
  if(right<=left||bottom<=top)return;
  const bw=right-left,bh=bottom-top,src=ctx.getImageData(0,0,w,h).data;
  const patch=ctx.createImageData(bw,bh),out=patch.data;
  for(let py=0;py<bh;py++)for(let px=0;px<bw;px++){
    const ax=left+px,ay=top+py,rx=(ax-cx)/rad,ry=(ay-cy)/rad;
    const fall=Math.max(0,1-rx*rx-ry*ry);const f=fall*fall;
    const sx=Math.max(0,Math.min(w-1,Math.round(ax-dx*w*f+(ax-cx)*scale*f)));
    const sy=Math.max(0,Math.min(h-1,Math.round(ay-dy*h*f+(ay-cy)*scaleY*f)));
    const a=(sy*w+sx)*4,b=(py*bw+px)*4;
    for(let k=0;k<4;k++)out[b+k]=src[a+k];
  }
  ctx.putImageData(patch,left,top);
}
function applyZones(canvas,s){
  if(!s.zones&&!s.warps)return;
  for(const p of s.warps||[])deform(canvas,p.x,p.y,p.r,p.dx,p.dy);
  const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=canvas.width,h=canvas.height;
  for(const [key,z] of Object.entries(s.zones||{})){
    if(!zoneDefs[key])continue;
    if(z.shape)deform(canvas,z.x,z.y,z.r,0,0,z.shape/100);
    if(z.shapeX||z.shapeY)deform(canvas,z.x,z.y,z.r,0,0,(z.shapeX||0)/100,(z.shapeY||0)/100);
    if(!z.smooth&&!z.bright&&!z.sat&&!z.tint&&!z.hue&&!z.white&&!z.sharp&&!z.shine)continue;
    const cx=z.x*w,cy=z.y*h,r=Math.max(3,z.r*Math.min(w,h));
    const l=Math.max(0,Math.floor(cx-r)),t=Math.max(0,Math.floor(cy-r)),rw=Math.min(w,Math.ceil(cx+r))-l,rh=Math.min(h,Math.ceil(cy+r))-t;
    if(rw<=0||rh<=0)continue;
    let blurred=null;
    if(z.smooth||z.sharp){
      const tmp=document.createElement('canvas');tmp.width=rw;tmp.height=rh;
      const b=tmp.getContext('2d',{willReadFrequently:true});b.filter='blur('+Math.max(1,r*.025)+'px)';b.drawImage(canvas,-l,-t);blurred=b.getImageData(0,0,rw,rh).data;
    }
    const data=ctx.getImageData(l,t,rw,rh),d=data.data;
    const angle=(z.hue||0)*Math.PI/100,co=Math.cos(angle),si=Math.sin(angle);
    for(let y=0,n=0;y<rh;y++)for(let x=0;x<rw;x++,n+=4){
      const q=1-((l+x-cx)/r)**2-((t+y-cy)/r)**2;if(q<=0)continue;
      const f=q*q;let red=d[n],green=d[n+1],blue=d[n+2];
      if(blurred){const a=f*((z.sharp||0)/45-(z.smooth||0)/125);red+=(red-blurred[n])*a;green+=(green-blurred[n+1])*a;blue+=(blue-blurred[n+2])*a}
      if(z.hue){
        const a=co+(1-co)/3,b=(1-co)/3-si/Math.sqrt(3),c=(1-co)/3+si/Math.sqrt(3);
        const nr=a*red+b*green+c*blue,ng=c*red+a*green+b*blue,nb=b*red+c*green+a*blue;
        red+=(nr-red)*f;green+=(ng-green)*f;blue+=(nb-blue)*f;
      }
      const lum=.2126*red+.7152*green+.0722*blue,sat=1+(z.sat||0)*f/100;
      red=lum+(red-lum)*sat;green=lum+(green-lum)*sat;blue=lum+(blue-lum)*sat;
      const white=(z.white||0)*f,bright=(z.bright||0)*f*.65,tint=(z.tint||0)*f*.4;
      const shine=(z.shine||0)*f*Math.max(0,(lum-155)/100)*.55;
      d[n]=red+bright+tint+white*.24-shine;
      d[n+1]=green+bright-tint+white*.18-shine;
      d[n+2]=blue+bright+tint+white*.42-shine;
    }
    ctx.putImageData(data,l,t);
  }
}
renderImage=function(target,img,s,limit=0,raw=false){
  baseRender(target,img,s,limit,raw);
  if(!raw)applyZones(target,s);
};
const oldUpdate=updateButtons;
updateButtons=function(){
  oldUpdate();
  const names={hand:'抓手',warp:'液化',spot:'污点修复',clone:'仿制图章',zone:'定位区域',local:'局部中心'};
  if(names[tool])$('modeBadge').textContent=names[tool]+(tool==='clone'?' · Alt 点击选取来源':'');
  $('brushControl').hidden=!['warp','spot','clone','cloneSource'].includes(tool);
  $('brushSize').value=brush;$('brushValue').textContent=brush;
  const i=current();$('quickStrength').hidden=!i?.presetId;
  if(i?.presetId){$('quickValue').textContent=i.strength+'%';if(document.activeElement!==$('quickRange'))$('quickRange').value=i.strength}
  document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool||(b.dataset.tool==='guide'&&guide)));
  $('canvas').style.cursor=tool==='hand'?'grab':'crosshair';
};
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{
  const key=b.dataset.tool;
  if(key==='fit'){zoom='fit';$('zoom').value='fit';fitCanvas();refineZoom();return}
  if(key==='guide'){guide=!guide;updateGuides();updateButtons();return}
  if(key==='crop'){setRail('crop');return}
  tool=key;mode='edit';cloneSource=null;updateButtons();schedule();
});
function updateGuides(){
  const g=$('guides');g.hidden=!guide;if(!guide)return;
  const a=$('canvas').getBoundingClientRect(),b=$('drop').getBoundingClientRect();
  Object.assign(g.style,{left:a.left-b.left+'px',top:a.top-b.top+'px',width:a.width+'px',height:a.height+'px'});
}
const oldFit=fitCanvas;
fitCanvas=function(){oldFit();updateGuides()};
$('canvasArea').addEventListener('scroll',updateGuides);
const canvasEl=$('canvas');
function point(e){
  const r=canvasEl.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  const input=current()?.settings.develop;
  if(input&&mode!=='original')return Develop.projectPoint(canvasEl.width,canvasEl.height,x,y,input);
  return {x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))};
}
canvasEl.onclick=null;
canvasEl.style.touchAction='none';
canvasEl.addEventListener('pointerdown',e=>{
  const i=current();if(!i||mode==='original')return;
  const p=point(e);
  if(tool==='hand'){
    pan={id:e.pointerId,x:e.clientX,y:e.clientY,left:$('canvasArea').scrollLeft,top:$('canvasArea').scrollTop};canvasEl.setPointerCapture(e.pointerId);return;
  }
  if(tool==='warp'){
    warpStart={...p,id:e.pointerId};canvasEl.setPointerCapture(e.pointerId);return;
  }
  if(tool==='cloneSource'||(tool==='clone'&&e.altKey)){cloneSource=p;tool='clone';updateButtons();toast('已选择仿制来源');return}
  if(!['zone','local','spot','clone'].includes(tool))return;
  if(tool==='clone'&&!cloneSource){toast('请先按住 Alt 点击来源');return}
  if((tool==='spot'||tool==='clone')&&i.settings.spots.length>=100){toast('画笔记录已达到上限');return}
  snapshot();
  if(tool==='zone'){const z=zone(i,zoneKey,true);Object.assign(z,p);clearPreset(i);tool='none';renderPanel()}
  else if(tool==='local'){i.settings.cx=p.x;i.settings.cy=p.y;clearPreset(i);tool='none'}
  else if(tool==='spot')i.settings.spots.push({...p,r:brush/100,hardness:spotHardness});
  else if(tool==='clone')i.settings.spots.push({...p,r:brush/100,sx:cloneSource.x,sy:cloneSource.y});
  mode='edit';schedule();updateButtons();
});
canvasEl.addEventListener('pointermove',e=>{
  if(pan&&pan.id===e.pointerId){$('canvasArea').scrollLeft=pan.left+pan.x-e.clientX;$('canvasArea').scrollTop=pan.top+pan.y-e.clientY;updateGuides()}
});
function endPointer(e){
  if(pan?.id===e.pointerId)pan=null;
  if(warpStart?.id===e.pointerId){
    const p=point(e),start=warpStart;warpStart=null;const i=current();if(!i||e.type==='pointercancel')return;
    const dx=p.x-start.x,dy=p.y-start.y;if(Math.abs(dx)+Math.abs(dy)<.001)return;
    snapshot();if(!i.settings.warps)i.settings.warps=[];
    i.settings.warps.push({x:start.x,y:start.y,r:Math.max(.03,brush/100),dx,dy});mode='edit';schedule();
  }
}
canvasEl.addEventListener('pointerup',endPointer);canvasEl.addEventListener('pointercancel',endPointer);
$('presetOpen').onclick=openLibrary;$('creativeOpen').onclick=openLibrary;$('closeLibrary').onclick=()=>$('libraryDialog').close();
$('syncFooter').onclick=()=>$('sync').click();
$('retouchNav').onclick=()=>{if($('galleryDialog').open)$('galleryDialog').close();setRail('portrait')};
function openGallery(){
  const list=$('galleryList');list.replaceChildren();
  items.forEach((i,n)=>{const b=document.createElement('button');const img=document.createElement('img');img.src=i.src;img.alt='';const label=document.createElement('span');label.textContent=i.name;b.append(img,label);b.onclick=()=>{active=n;mode='edit';refresh(true);$('galleryDialog').close()};list.append(b)});
  $('galleryDialog').showModal();
}
$('galleryOpen').onclick=openGallery;$('closeGallery').onclick=()=>$('galleryDialog').close();$('galleryImport').onclick=()=>{$('galleryDialog').close();$('file').click()};
const searchEntries=[
  ['人像美化',()=>setRail('portrait')],['皮肤 柔肤 美白',()=>setRail('portrait')],['面部重塑 眼睛 牙齿 妆容 头发',()=>setRail('portrait')],
  ['Coser 假发 角色',()=>setRail('cos')],['色彩 HSL 调色',()=>setRail('color')],['衣物 服装',()=>setRail('clothes')],
  ['背景 图像',()=>setRail('image')],['局部 污点修复 液化 仿制图章',()=>setRail('local')],
  ['裁剪 旋转',()=>setRail('crop')],['历史 撤销',()=>setRail('history')],['预设 保存 导入',openLibrary]
];
function searchResults(){
  const q=$('searchInput').value.trim().toLowerCase(),p=$('searchResults');p.replaceChildren();
  for(const [name,action] of searchEntries)if(!q||name.toLowerCase().includes(q))button(p,name,()=>{$('searchDialog').close();action()});
}
function openSearch(){searchResults();$('searchDialog').showModal();$('searchInput').focus()}
$('searchTools').onclick=openSearch;$('closeSearch').onclick=()=>$('searchDialog').close();$('searchInput').oninput=searchResults;
const originalApplyPreset=applyPreset;
applyPreset=function(p){originalApplyPreset(p);if($('libraryDialog').open)$('libraryDialog').close()};
let strengthEditing=false;
$('quickRange').oninput=()=>{
  const i=current();if(!i?.presetId)return;
  if(!strengthEditing){snapshot();strengthEditing=true}
  i.strength=Number($('quickRange').value);$('quickValue').textContent=i.strength+'%';blendPreset(i);schedule();
};
$('quickRange').onchange=()=>{strengthEditing=false;renderPanel()};
$('quickRange').onblur=()=>strengthEditing=false;
$('brushSize').oninput=()=>{brush=Number($('brushSize').value);$('brushValue').textContent=brush};
document.body.dataset.rail='portrait';
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!$('searchDialog').open)openSearch()}});
tool='hand';renderPanel();updateButtons();
