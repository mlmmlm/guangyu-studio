// Local masks and tone curves share the same normalized coordinates in preview and export.
const curveChannels=['rgb','red','green','blue'];
const linearCurve=()=>[[0,0],[1,1]];
let curveChannel='rgb',maskId=null,maskPreview=false,maskGesture=null,curveDrag=null;
function curveData(s){return s.curves||{}}
function curveLut(points){
  const p=(points||linearCurve()).slice().sort((a,b)=>a[0]-b[0]),lut=new Uint8ClampedArray(256);
  let j=0;
  for(let i=0;i<256;i++){
    const x=i/255;while(j<p.length-2&&x>p[j+1][0])j++;
    const a=p[j],b=p[j+1],t=Math.max(0,Math.min(1,(x-a[0])/(b[0]-a[0]||1)));
    lut[i]=255*(a[1]+(b[1]-a[1])*t);
  }
  return lut;
}
function applyCurves(c,s){
  const curves=curveData(s);if(!Object.keys(curves).length)return;
  const ctx=c.getContext('2d',{willReadFrequently:true}),im=ctx.getImageData(0,0,c.width,c.height),d=im.data;
  const rgb=curveLut(curves.rgb),r=curveLut(curves.red),g=curveLut(curves.green),b=curveLut(curves.blue);
  for(let n=0;n<d.length;n+=4){d[n]=r[rgb[d[n]]];d[n+1]=g[rgb[d[n+1]]];d[n+2]=b[rgb[d[n+2]]]}
  ctx.putImageData(im,0,0);
}
function maskWeight(m,x,y,w,h,r,g,b){
  let v=0;
  if(m.type==='radial'){
    const dx=(x-m.x)*w,dy=(y-m.y)*h,rad=Math.max(1,m.radius*Math.min(w,h));
    v=Math.max(0,1-(dx*dx+dy*dy)/(rad*rad));v=v*v*(3-2*v);
  }else if(m.type==='linear'){
    const dx=(m.x2-m.x)*w,dy=(m.y2-m.y)*h;
    v=Math.max(0,Math.min(1,1-(((x-m.x)*w*dx+(y-m.y)*h*dy)/(dx*dx+dy*dy||1))));
  }else if(m.type==='luma'){
    const l=(.2126*r+.7152*g+.0722*b)/255,soft=.08;
    v=Math.max(0,Math.min(1,(l-m.low)/soft+1,(m.high-l)/soft+1));
  }else if(m.type==='color'){
    const a=m.sample||[128,128,128],distance=Math.hypot(r-a[0],g-a[1],b-a[2])/441.7;
    v=Math.max(0,1-distance/Math.max(.01,m.tolerance));
  }else if(m.type==='brush'){
    for(const p of m.strokes||[]){
      const rad=Math.max(1,p.r*Math.min(w,h)),dx=(x-p.x)*w,dy=(y-p.y)*h;
      const q=Math.max(0,1-(dx*dx+dy*dy)/(rad*rad));v=p.erase?v*(1-q):Math.max(v,q);
    }
  }
  return m.invert?1-v:v;
}
function applyMasks(c,s){
  const masks=(s.masks||[]).filter(m=>m.enabled);if(!masks.length)return;
  const ctx=c.getContext('2d',{willReadFrequently:true}),w=c.width,h=c.height,im=ctx.getImageData(0,0,w,h),d=im.data;
  for(const m of masks){
    const raster=m.type==='brush'?brushRaster(m,w,h):null;
    const e=m.adjust||{},contrast=(259*(255+(e.contrast||0)*1.7))/(255*(259-(e.contrast||0)*1.7));
    for(let y=0,n=0;y<h;y++)for(let x=0;x<w;x++,n+=4){
      const r=d[n],g=d[n+1],b=d[n+2];
      const weight=raster?(m.invert?1-raster[n+3]/255:raster[n+3]/255):maskWeight(m,x/w,y/h,w,h,r,g,b);
      const v=weight*m.opacity/100;if(v<=0)continue;
      const lum=.2126*r+.7152*g+.0722*b,sat=1+(e.saturation||0)/100,light=(e.brightness||0)*1.5,warm=(e.warmth||0)*.48;
      const nr=(lum+(r-lum)*sat-128)*contrast+128+light+warm;
      const ng=(lum+(g-lum)*sat-128)*contrast+128+light;
      const nb=(lum+(b-lum)*sat-128)*contrast+128+light-warm;
      d[n]=r+(nr-r)*v;d[n+1]=g+(ng-g)*v;d[n+2]=b+(nb-b)*v;
    }
  }
  ctx.putImageData(im,0,0);
}
const advancedBaseRender=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){
  advancedBaseRender(c,img,s,limit,raw);
  if(!raw){
    for(const [n,p] of (s.people||[]).entries())if(n!==s.personIndex)applyZones(c,{zones:p.zones});
    applyCurves(c,s);applyMasks(c,s);
  }
};
function selectedMask(){return current()?.settings.masks?.find(m=>m.id===maskId)}
function addMask(type){
  const i=current();if(!i)return;if((i.settings.masks||[]).length>=20){toast('最多添加 20 个蒙版');return}snapshot();clearPreset(i);
  if(!i.settings.masks)i.settings.masks=[];
  const m={id:Date.now()+Math.random(),type,enabled:true,invert:false,opacity:100,x:.5,y:.5,x2:.5,y2:.8,radius:.3,low:.2,high:.8,tolerance:.25,sample:[128,128,128],strokes:[],adjust:{}};
  i.settings.masks.push(m);maskId=m.id;maskPreview=true;tool=type==='brush'?'maskBrush':'maskPlace';mode='edit';renderPanel();schedule();updateButtons();
}
function maskOverlay(){
  if(!maskPreview||rail!=='local'||mode!=='edit')return;
  const m=selectedMask(),c=$('canvas');if(!m||!c.width)return;
  const ctx=c.getContext('2d',{willReadFrequently:true}),im=ctx.getImageData(0,0,c.width,c.height),d=im.data,w=c.width,h=c.height;
  const raster=m.type==='brush'?brushRaster(m,w,h):null;
  for(let y=0,n=0;y<h;y++)for(let x=0;x<w;x++,n+=4){
    const weight=raster?(m.invert?1-raster[n+3]/255:raster[n+3]/255):maskWeight(m,x/w,y/h,w,h,d[n],d[n+1],d[n+2]);
    const a=.48*weight;d[n]=d[n]*(1-a)+255*a;d[n+1]*=1-a;d[n+2]*=1-a;
  }
  ctx.putImageData(im,0,0);
}
const advancedPreview=renderPreview;
renderPreview=function(){advancedPreview();maskOverlay()};
function maskPanel(parent){
  const box=document.createElement('section');box.className='feature-card advanced-card';parent.prepend(box);
  const h=document.createElement('h3');h.textContent='局部蒙版';box.append(h);
  toolButtons(box,[['画笔',()=>addMask('brush')],['线性渐变',()=>addMask('linear')],['径向渐变',()=>addMask('radial')],['亮度范围',()=>addMask('luma')],['颜色范围',()=>addMask('color')]]);
  const i=current(),m=selectedMask(),names={brush:'画笔',linear:'线性渐变',radial:'径向渐变',luma:'亮度范围',color:'颜色范围'};
  (i?.settings.masks||[]).forEach((v,n)=>button(box,(v.enabled?'◉ ':'○ ')+(n+1)+' · '+names[v.type],()=>{maskId=v.id;maskPreview=true;tool='none';renderPanel();schedule()},v===m));
  if(!m)return;
  toolButtons(box,[
    [maskPreview?'隐藏蒙版':'显示蒙版',()=>{maskPreview=!maskPreview;renderPanel();schedule()}],
    ['启用 / 禁用',()=>{snapshot();m.enabled=!m.enabled;renderPanel();schedule()}],
    ['反转',()=>{snapshot();m.invert=!m.invert;renderPanel();schedule()}],
    ['删除',()=>{snapshot();i.settings.masks=i.settings.masks.filter(v=>v!==m);maskId=null;tool='none';maskPreview=false;renderPanel();schedule()}]
  ]);
  if(['brush','linear','radial','color'].includes(m.type)){
    toolButtons(box,[['定位 / 绘制',()=>{tool=m.type==='brush'?'maskBrush':'maskPlace';maskPreview=true;updateButtons()}]]);
  }
  if(m.type==='brush')toolButtons(box,[['擦除画笔',()=>{tool='maskErase';updateButtons()}]]);
  const edit=(key,v)=>{if(key==='opacity')m.opacity=v;else if(key==='radius'||key==='low'||key==='high'||key==='tolerance')m[key]=v/100;else{if(!m.adjust)m.adjust={};m.adjust[key]=v}clearPreset(i)};
  control(box,'mask-opacity','不透明度',0,100,m.opacity,v=>edit('opacity',v));
  if(m.type==='radial')control(box,'mask-radius','范围',3,70,Math.round(m.radius*100),v=>edit('radius',v));
  if(m.type==='luma'){
    control(box,'mask-low','最低亮度',0,100,Math.round(m.low*100),v=>{edit('low',v);if(m.low>m.high)m.high=m.low});
    control(box,'mask-high','最高亮度',0,100,Math.round(m.high*100),v=>{edit('high',v);if(m.high<m.low)m.low=m.high});
  }
  if(m.type==='color')control(box,'mask-tolerance','颜色范围',1,100,Math.round(m.tolerance*100),v=>edit('tolerance',v));
  for(const [key,label] of [['brightness','亮度'],['contrast','对比度'],['saturation','饱和度'],['warmth','色温']])
    control(box,'mask-'+key,label,-50,50,m.adjust?.[key]||0,v=>edit(key,v));
  sectionNote(box,'画笔直接涂抹。线性渐变拖动设置方向，径向渐变点击定位，颜色范围点击取色。');
}
const advancedPanel=renderPanel;
renderPanel=function(){advancedPanel();if(rail==='local')maskPanel($('panel'));if(rail==='color'||rail==='image')curvePanel($('panel'))};
function brushRaster(m,w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true});
  for(const p of m.strokes||[]){
    const r=Math.max(1,p.r*Math.min(w,h)),x=p.x*w,y=p.y*h;
    ctx.globalCompositeOperation=p.erase?'destination-out':'source-over';
    const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#fff');g.addColorStop(.55,'#ffffffbb');g.addColorStop(1,'#ffffff00');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  return ctx.getImageData(0,0,w,h).data;
}
function maskGesturePoint(e){return point(e)}
canvasEl.addEventListener('pointerdown',e=>{
  const i=current(),m=selectedMask();if(!i||!m||!['maskBrush','maskErase','maskPlace'].includes(tool))return;
  const p=maskGesturePoint(e);snapshot();clearPreset(i);
  if(tool==='maskBrush'||tool==='maskErase'){
    if(!m.strokes)m.strokes=[];m.strokes.push({...p,r:brush/100,erase:tool==='maskErase'});
    maskGesture={id:e.pointerId,last:p,kind:tool};
  }else if(m.type==='color'){
    const c=document.createElement('canvas');renderImage(c,i.img,{...i.settings,masks:[]},1400);
    const ctx=c.getContext('2d'),d=ctx.getImageData(Math.min(c.width-1,Math.floor(p.x*c.width)),Math.min(c.height-1,Math.floor(p.y*c.height)),1,1).data;
    m.sample=[d[0],d[1],d[2]];tool='none';
  }else{
    m.x=p.x;m.y=p.y;
    if(m.type==='linear'){m.x2=p.x;m.y2=p.y+.01;maskGesture={id:e.pointerId,last:p,kind:'linear'}}
    else tool='none';
  }
  if(maskGesture)canvasEl.setPointerCapture(e.pointerId);
  maskPreview=true;schedule();updateButtons();
});
canvasEl.addEventListener('pointermove',e=>{
  if(!maskGesture||maskGesture.id!==e.pointerId)return;
  const p=maskGesturePoint(e),m=selectedMask();if(!m)return;
  if(maskGesture.kind==='linear'){m.x2=p.x;m.y2=p.y}
  else{
    const last=maskGesture.last,dist=Math.hypot(p.x-last.x,p.y-last.y),steps=Math.min(100,Math.ceil(dist/Math.max(.001,brush/200)));
    for(let j=1;j<=steps;j++)m.strokes.push({x:last.x+(p.x-last.x)*j/steps,y:last.y+(p.y-last.y)*j/steps,r:brush/100,erase:maskGesture.kind==='maskErase'});
  }
  maskGesture.last=p;schedule();
});
function finishMask(e){if(maskGesture?.id===e.pointerId){maskGesture=null;schedule()} }
canvasEl.addEventListener('pointerup',finishMask);canvasEl.addEventListener('pointercancel',finishMask);
const oldAdvancedUpdate=updateButtons;
updateButtons=function(){
  oldAdvancedUpdate();
  if(['maskBrush','maskErase'].includes(tool)){$('brushControl').hidden=false;$('modeBadge').textContent=tool==='maskErase'?'蒙版擦除':'蒙版画笔'}
  if(tool==='maskPlace')$('modeBadge').textContent='蒙版定位';
};
function curvePanel(parent,settings=()=>current()?.settings){
  const d=document.createElement('details');d.className='feature-card';d.open=true;
  const title=document.createElement('summary');title.textContent='色调曲线';d.append(title);
  const body=document.createElement('div');body.className='feature-body';d.append(body);parent.prepend(d);
  toolButtons(body,curveChannels.map(ch=>[({rgb:'复合',red:'红',green:'绿',blue:'蓝'})[ch],()=>{curveChannel=ch;renderPanel()},curveChannel===ch]));
  const c=document.createElement('canvas');c.width=256;c.height=256;c.className='curve-chart';body.append(c);
  const ctx=c.getContext('2d');
  const points=()=>settings()?.curves?.[curveChannel]||linearCurve();
  function draw(){
    ctx.fillStyle='#202020';ctx.fillRect(0,0,c.width,c.height);
    const source=$('canvas');
    if(current()&&source.width&&source.height){
      const tmp=document.createElement('canvas');tmp.width=96;tmp.height=64;
      const tx=tmp.getContext('2d',{willReadFrequently:true});tx.drawImage(source,0,0,96,64);
      const pixels=tx.getImageData(0,0,96,64).data,bins=new Array(64).fill(0);
      for(let k=0;k<pixels.length;k+=4){
        const l=curveChannel==='red'?pixels[k]:curveChannel==='green'?pixels[k+1]:curveChannel==='blue'?pixels[k+2]:.2126*pixels[k]+.7152*pixels[k+1]+.0722*pixels[k+2];
        bins[Math.min(63,Math.floor(l/4))]++;
      }
      const max=Math.max(...bins,1);ctx.fillStyle='#ffffff20';ctx.beginPath();ctx.moveTo(0,c.height);
      bins.forEach((v,n)=>ctx.lineTo(n*c.width/63,c.height-Math.sqrt(v/max)*(c.height-4)));
      ctx.lineTo(c.width,c.height);ctx.closePath();ctx.fill();
    }
    ctx.strokeStyle='#444';ctx.lineWidth=1;
    for(let n=1;n<4;n++){ctx.beginPath();ctx.moveTo(n*c.width/4,0);ctx.lineTo(n*c.width/4,c.height);ctx.moveTo(0,n*c.height/4);ctx.lineTo(c.width,n*c.height/4);ctx.stroke()}
    ctx.strokeStyle='#777';ctx.beginPath();ctx.moveTo(0,c.height);ctx.lineTo(c.width,0);ctx.stroke();
    ctx.strokeStyle=({rgb:'#eee',red:'#ff6b6b',green:'#7fe092',blue:'#78a9ff'})[curveChannel];ctx.lineWidth=2;ctx.beginPath();
    points().forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](x*c.width,(1-y)*c.height));ctx.stroke();
    for(const [x,y] of points()){ctx.beginPath();ctx.arc(x*c.width,(1-y)*c.height,4,0,Math.PI*2);ctx.fillStyle='#eee';ctx.fill()}
  }
  function pos(e){const r=c.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,1-(e.clientY-r.top)/r.height))]}
  function writable(){const i=current();if(!i)return null;if(!settings().curves)settings().curves={};if(!settings().curves[curveChannel])settings().curves[curveChannel]=linearCurve();return settings().curves[curveChannel]}
  c.onpointerdown=e=>{
    if(!current())return;const [x,y]=pos(e);snapshot();clearPreset(current());const p=writable();
    let n=p.findIndex(([a,b])=>Math.hypot(a-x,b-y)<.07);
    if(n<0&&p.length<16){p.push([x,y]);p.sort((a,b)=>a[0]-b[0]);n=p.findIndex(v=>v[0]===x&&v[1]===y)}
    if(n<0)return;curveDrag={n,id:e.pointerId};c.setPointerCapture(e.pointerId);draw();schedule();
  };
  c.onpointermove=e=>{
    if(!curveDrag||curveDrag.id!==e.pointerId)return;const p=writable(),n=curveDrag.n,[x,y]=pos(e);
    p[n]=[n===0?0:n===p.length-1?1:Math.max(p[n-1][0]+.005,Math.min(p[n+1][0]-.005,x)),y];draw();schedule();
  };
  c.onpointerup=c.onpointercancel=()=>curveDrag=null;
  c.ondblclick=e=>{const p=writable();if(!p)return;const [x,y]=pos(e),n=p.findIndex(([a,b])=>Math.hypot(a-x,b-y)<.07);if(n>0&&n<p.length-1){snapshot();p.splice(n,1);draw();schedule()}};
  button(body,'重置此曲线',()=>{if(!current())return;snapshot();if(settings().curves)delete settings().curves[curveChannel];draw();schedule()});
  sectionNote(body,'点击曲线区域添加控制点，拖动调整，双击中间控制点删除。');draw();
}
let photoFilter='all',photoSort='order';
function photoMeta(i){if(!i.meta)i.meta={rating:0,flag:'none',label:'none'};return i.meta}
const oldFilm=renderFilm;
renderFilm=function(){
  oldFilm();const cards=Array.from($('photos').children);
  cards.forEach((card,n)=>{
    const i=items[n],m=photoMeta(i);
    card.style.display=(photoFilter==='all'||(photoFilter==='rated'&&m.rating>0)||m.flag===photoFilter)?'':'none';
    card.style.order=photoSort==='name'?items.slice().sort((a,b)=>a.name.localeCompare(b.name)).indexOf(i):n;
    if(m.rating||m.flag!=='none'||m.label!=='none'){
      const badge=document.createElement('small');badge.className='photo-meta';badge.textContent=(m.flag==='keep'?'⚑ ':m.flag==='reject'?'× ':'')+(m.rating?'★'+m.rating:'');
      if(m.label!=='none')badge.style.borderBottom='3px solid '+m.label;card.append(badge);
    }
  });
  updateMetaBar();
};
function updateMetaBar(){
  const i=current(),m=i?photoMeta(i):{rating:0,flag:'none',label:'none'};
  document.querySelectorAll('[data-rating]').forEach(b=>b.classList.toggle('rated',Number(b.dataset.rating)<=m.rating));
  $('flagKeep').classList.toggle('active',m.flag==='keep');$('flagReject').classList.toggle('active',m.flag==='reject');$('photoLabel').value=m.label;
}
const filmHead=document.querySelector('.film-head');
const metaBar=document.createElement('div');metaBar.className='meta-bar';
const keep=button(metaBar,'⚑ 留用',()=>setFlag('keep'));keep.id='flagKeep';
const reject=button(metaBar,'× 排除',()=>setFlag('reject'));reject.id='flagReject';
for(let n=1;n<=5;n++){const b=button(metaBar,'★',()=>{if(current()){const m=photoMeta(current());m.rating=m.rating===n?0:n;renderFilm()}});b.dataset.rating=n;b.title=n+' 星'}
const label=document.createElement('select');label.id='photoLabel';label.setAttribute('aria-label','照片色标');
for(const [v,t] of [['none','无色标'],['#e55','红'],['#eab43a','黄'],['#4b9','绿'],['#58a7f0','蓝'],['#b77cf0','紫']]){const o=document.createElement('option');o.value=v;o.textContent=t;label.append(o)}
label.onchange=()=>{if(current()){photoMeta(current()).label=label.value;renderFilm()}};metaBar.append(label);
const filter=document.createElement('select');filter.setAttribute('aria-label','筛选照片');
for(const [v,t] of [['all','全部照片'],['keep','留用'],['reject','排除'],['rated','已评分']]){const o=document.createElement('option');o.value=v;o.textContent=t;filter.append(o)}
filter.onchange=()=>{photoFilter=filter.value;renderFilm()};metaBar.append(filter);
const sort=document.createElement('select');sort.setAttribute('aria-label','照片排序');
for(const [v,t] of [['order','导入顺序'],['name','文件名']]){const o=document.createElement('option');o.value=v;o.textContent=t;sort.append(o)}
sort.onchange=()=>{photoSort=sort.value;renderFilm()};metaBar.append(sort);filmHead.after(metaBar);
function setFlag(flag){if(!current())return;const m=photoMeta(current());m.flag=m.flag===flag?'none':flag;renderFilm()}
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,select,textarea')||document.querySelector('dialog[open]')||e.metaKey||e.ctrlKey)return;
  if(/^[0-5]$/.test(e.key)&&current()){photoMeta(current()).rating=Number(e.key);renderFilm()}
  if(e.key.toLowerCase()==='p')setFlag('keep');
  if(e.key.toLowerCase()==='x')setFlag('reject');
});
async function sourceData(src){
  const response=await fetch(src);if(!response.ok&&response.status!==0)throw Error();
  const blob=await response.blob();
  return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)});
}
async function saveProject(){
  const b=$('saveProject');b.disabled=true;
  try{
    const photos=[];for(const i of items)photos.push({name:i.name,src:await sourceData(i.src),settings:i.settings,meta:photoMeta(i)});
    const doc={format:'luma-project',version:1,active,photos};
    download(new Blob([JSON.stringify(doc)],{type:'application/json'}),'光屿项目.luma.json');toast('项目文件已生成');
  }catch{toast('项目保存失败，请减少照片数量')}finally{b.disabled=false}
}
function safeCurves(input){
  const out={};for(const ch of curveChannels){
    const p=input?.[ch];if(!Array.isArray(p)||p.length<2||p.length>16)continue;
    if(!p.every(v=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1)))continue;
    const q=p.map(v=>v.slice()).sort((a,b)=>a[0]-b[0]);q[0][0]=0;q[q.length-1][0]=1;out[ch]=q;
  }return out;
}
function safeMasks(input){
  if(!Array.isArray(input))return [];
  const clamp=(v,a,b,f)=>Number.isFinite(v)?Math.max(a,Math.min(b,v)):f;
  return input.slice(0,20).filter(m=>m&&['brush','linear','radial','luma','color'].includes(m.type)).map((m,n)=>({
    id:Date.now()+n,type:m.type,enabled:m.enabled!==false,invert:!!m.invert,opacity:clamp(m.opacity,0,100,100),
    x:clamp(m.x,0,1,.5),y:clamp(m.y,0,1,.5),x2:clamp(m.x2,0,1,.5),y2:clamp(m.y2,0,1,.8),
    radius:clamp(m.radius,.03,.7,.3),low:clamp(m.low,0,1,.2),high:clamp(m.high,0,1,.8),tolerance:clamp(m.tolerance,.01,1,.25),
    sample:Array.isArray(m.sample)?[0,1,2].map(k=>clamp(m.sample[k],0,255,128)):[128,128,128],
    strokes:Array.isArray(m.strokes)?m.strokes.slice(0,10000).filter(p=>p&&typeof p==='object').map(p=>({x:clamp(p.x,0,1,.5),y:clamp(p.y,0,1,.5),r:clamp(p.r,.001,.3,.02),erase:!!p.erase})):[],
    adjust:Object.fromEntries(['brightness','contrast','saturation','warmth'].map(k=>[k,clamp(m.adjust?.[k],-50,50,0)]))
  }));
}
function safeSettings(s){
  const out={...defaults(),...sanitizedValues(s)};
  const unit=(v,f)=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):f;
  out.cx=unit(s?.cx,.5);out.cy=unit(s?.cy,.43);
  out.crop=['original','1:1','3:4','4:3','9:16','16:9','2:3'].includes(s?.crop)?s.crop:'original';
  if(s?.crop==='free'&&CropMath.safe(s.cropBox)){out.crop='free';out.cropBox=CropMath.safe(s.cropBox)}
  out.rotation=[0,1,2,3].includes(s?.rotation)?s.rotation:0;
  out.zones=sanitizeZones(s?.zones);out.curves=safeCurves(s?.curves);out.masks=safeMasks(s?.masks);
  if(Array.isArray(s?.people)){
    out.people=s.people.slice(0,12).filter(p=>p&&typeof p==='object').map(p=>({name:String(p.name||'人物').slice(0,20),zones:sanitizeZones(p.zones),x:unit(p.x,.5),y:unit(p.y,.43)}));
    out.personIndex=Math.max(0,Math.min(out.people.length-1,Math.floor(Number(s.personIndex)||0)));
    if(out.people.length)out.people[out.personIndex].zones=out.zones;
  }
  out.spots=Array.isArray(s?.spots)?s.spots.slice(0,100).filter(p=>p&&typeof p==='object').map(p=>({x:unit(p.x,.5),y:unit(p.y,.5),r:Math.max(.01,Math.min(.15,Number(p.r)||.02)),...(Number.isFinite(p.hardness)?{hardness:Math.max(0,Math.min(100,p.hardness))}:{}),...(Number.isFinite(p.sx)&&Number.isFinite(p.sy)?{sx:unit(p.sx,.5),sy:unit(p.sy,.5)}:{})})):[];
  out.warps=Array.isArray(s?.warps)?s.warps.slice(0,100).filter(p=>p&&typeof p==='object').map(p=>({x:unit(p.x,.5),y:unit(p.y,.5),r:Math.max(.01,Math.min(.15,Number(p.r)||.03)),dx:Math.max(-1,Math.min(1,Number(p.dx)||0)),dy:Math.max(-1,Math.min(1,Number(p.dy)||0))})):[];
  return out;
}
async function openProject(file){
  if(!file)return;
  try{
    const doc=JSON.parse(await file.text());if(doc.format!=='luma-project'||doc.version!==1||!Array.isArray(doc.photos)||doc.photos.length>300)throw Error();
    const loaded=[];
    for(const p of doc.photos){
      if(!p||typeof p.src!=='string'||!/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/i.test(p.src))continue;
      const img=await loadImage(p.src);if(img.naturalWidth*img.naturalHeight>60000000)continue;
      loaded.push({img,src:p.src,name:String(p.name||'照片').slice(0,200),settings:safeSettings(p.settings),past:[],future:[],presetId:null,base:null,strength:100,
        meta:{tags:Array.isArray(p.meta?.tags)?p.meta.tags.filter(v=>typeof v==="string").slice(0,30):[],rating:Math.max(0,Math.min(5,Math.round(Number(p.meta?.rating)||0))),flag:['keep','reject'].includes(p.meta?.flag)?p.meta.flag:'none',label:['#e55','#eab43a','#4b9','#58a7f0','#b77cf0'].includes(p.meta?.label)?p.meta.label:'none'}});
    }
    if(!loaded.length)throw Error();
    const start=items.length;items.push(...loaded);active=start+Math.max(0,Math.min(loaded.length-1,Number(doc.active)||0));selected=new Set(loaded.map((_,n)=>start+n));mode='edit';tool='hand';maskId=null;maskPreview=false;refresh(true);toast('已打开 '+loaded.length+' 张照片');
  }catch{toast('无法读取项目文件')}
}
$('projectOpen').onclick=()=>$('projectDialog').showModal();
$('closeProject').onclick=()=>$('projectDialog').close();
$('saveProject').onclick=saveProject;
$('loadProject').onclick=()=>$('projectFile').click();
$('projectFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f){$('projectDialog').close();openProject(f)}};
const blendBasic=blendPreset;
blendPreset=function(i){
  blendBasic(i);
  const p=[...builtins,...personal].find(v=>v.id===i.presetId);
  if(!p?.extra||!i.base)return;
  const base=i.base._advanced||{},amount=i.strength/100,extra=p.extra;
  if(extra.curves){
    if(amount===0)i.settings.curves=clone(base.curves||{});
    else{
      const curves={};
      for(const ch of curveChannels){
        const a=curveLut(base.curves?.[ch]),b=curveLut(extra.curves[ch]);
        curves[ch]=Array.from({length:17},(_,n)=>{const x=n/16,k=Math.round(x*255);return [x,(a[k]+(b[k]-a[k])*amount)/255]});
      }
      i.settings.curves=curves;
    }
  }
  if(Array.isArray(extra.masks)){
    i.settings.masks=clone(base.masks||[]);
    if(amount>0)for(const m of safeMasks(extra.masks)){m.opacity*=amount;i.settings.masks.push(m)}
  }
};
const applyBeforeAdvanced=applyPreset;
applyPreset=function(p){
  const i=current();if(!i)return;
  const extra=clone({curves:i.settings.curves||{},masks:i.settings.masks||[]});
  applyBeforeAdvanced(p);
  if(i.base){i.base._advanced=extra;blendPreset(i);renderPanel();schedule()}
};
const saveForm=$('presetForm').onsubmit;
$('presetForm').onsubmit=e=>{
  const before=personal.length,i=current(),extra=i?clone({curves:i.settings.curves||{},masks:i.settings.masks||[]}):null;
  saveForm(e);
  if(extra&&personal.length>before){personal[personal.length-1].extra=extra;persist()}
};
// Group the built-in recipes by the kind of photograph they suit.
const sceneNames={
  p1:'肤质肤色',p2:'写真',p3:'胶片',p4:'电影',p5:'写真',
  p6:'Coser',p7:'Coser',p8:'Coser',p9:'Coser',p10:'胶片'
};
const sceneRecipes=[
  ['婚纱柔白','人像','婚纱',{smooth:24,glow:12,brightness:8,saturation:-7,highlights:-9}],
  ['婚礼暖光','色彩','婚礼跟拍',{warmth:15,contrast:8,shadows:10}],
  ['户外旅拍','组合','旅拍',{contrast:10,saturation:12,shadows:8}],
  ['柔和亲子','人像','儿童',{smooth:18,glow:8,fade:8}],
  ['全家自然光','组合','全家福',{brightness:5,shadows:12,saturation:4}],
  ['清晰证件','组合','毕业与证件',{contrast:6,brightness:4,smooth:14}],
  ['霓虹蓝紫','Coser','Coser',{blueSat:25,purpleSat:20,tint:12,contrast:15}]
];
sceneRecipes.forEach(([name,cat,scene,values],n)=>{const id='scene'+n;builtins.push(makePreset(id,name,cat,values));sceneNames[id]=scene});
let presetQuery='';
const oldPresetList=renderPresets;
renderPresets=function(rebuild=false){
  oldPresetList(rebuild);
  if(!rebuild)return;
  const list=$('presetList'),children=Array.from(list.children),groups=new Map();
  list.replaceChildren();
  for(const child of children){
    const card=child.querySelector('[data-preset]');if(!card){list.append(child);continue}
    const p=allPresets().find(v=>v.id===card.dataset.preset);if(!p)continue;
    const group=source==='recommended'?(sceneNames[p.id]||p.category):p.category;
    if(presetQuery&&!p.name.toLowerCase().includes(presetQuery)&&!group.toLowerCase().includes(presetQuery))continue;
    if(!groups.has(group)){
      const d=document.createElement('details');d.className='preset-group';d.open=!!presetQuery||category!=='全部'||source==='mine'||groups.size===0;
      const s=document.createElement('summary');s.textContent=group;const grid=document.createElement('div');grid.className='preset-group-grid';d.append(s,grid);list.append(d);groups.set(group,grid);
    }
    groups.get(group).append(child);
  }
};
$('presetSearch').oninput=e=>{presetQuery=e.target.value.trim().toLowerCase();renderPresets(true)};
function ensurePeople(i){
  const s=i.settings;
  if(!s.people?.length){s.people=[{name:'人物 1',x:.5,y:.43,zones:s.zones||{}}];s.personIndex=0}
  s.people[s.personIndex].zones=s.zones||{};
  return s.people;
}
function selectPerson(n){
  const i=current();if(!i)return;const s=i.settings,people=ensurePeople(i);
  if(!people[n])return;s.personIndex=n;s.zones=people[n].zones;tool='none';maskPreview=false;renderPanel();schedule();
}
const oldZone=zone;
zone=function(i,key,create=false){
  const exists=i?.settings.zones?.[key],z=oldZone(i,key,create);
  if(create&&!exists&&z&&i.settings.people?.length){
    const p=i.settings.people[i.settings.personIndex||0];if(p){z.x=Math.max(0,Math.min(1,z.x+p.x-.5));z.y=Math.max(0,Math.min(1,z.y+p.y-.43));p.zones=i.settings.zones}
  }
  return z;
};
function peoplePanel(parent){
  const i=current();if(!i)return;
  const box=document.createElement('section');box.className='people-panel';parent.prepend(box);
  const people=i.settings.people?.length?i.settings.people:[{name:'人物 1'}];
  const row=document.createElement('div');row.className='tool-buttons';box.append(row);
  people.forEach((p,n)=>button(row,p.name,()=>selectPerson(n),n===(i.settings.personIndex||0)));
  button(row,'＋ 人物',()=>{if((i.settings.people?.length||1)>=12){toast('最多添加 12 个区域人物');return}tool='personAdd';maskPreview=false;toast('点击画布中人物的面部中心');updateButtons()});
  button(row,'定位人物',()=>{tool='personPlace';maskPreview=false;toast('点击人物面部中心');updateButtons()});
  sectionNote(box,'手动定位每个人物，分别调整其局部效果。');
}
const peoplePanelBase=renderPanel;
renderPanel=function(){peoplePanelBase();if(rail==='portrait')peoplePanel($('panel'))};
canvasEl.addEventListener('pointerdown',e=>{
  const i=current();if(!i||!['personAdd','personPlace'].includes(tool))return;
  const p=point(e);snapshot();clearPreset(i);const s=i.settings,people=ensurePeople(i);
  if(tool==='personAdd'){
    const n=people.length;people.push({name:'人物 '+(n+1),x:p.x,y:p.y,zones:{}});s.personIndex=n;s.zones=people[n].zones;
  }else{
    const person=people[s.personIndex||0],dx=p.x-person.x,dy=p.y-person.y;
    for(const z of Object.values(s.zones||{})){z.x=Math.max(0,Math.min(1,z.x+dx));z.y=Math.max(0,Math.min(1,z.y+dy))}
    for(const [key,z] of Object.entries(s.fine||{}))if(Number(key.split(':')[0])===(s.personIndex||0)&&Number.isFinite(z.x)&&Number.isFinite(z.y)){
      z.x=Math.max(0,Math.min(1,z.x+dx));z.y=Math.max(0,Math.min(1,z.y+dy));
    }
    person.x=p.x;person.y=p.y;person.zones=s.zones;
  }
  tool='none';mode='edit';renderPanel();schedule();updateButtons();
});
Object.assign(zoneDefs,{
  blemish:['瑕疵区域',.5,.43,.12,[['smooth','细节柔化',0,100],['bright','暗处提亮',-50,50]]],
  eyeArea:['眼周调整',.5,.39,.12,[['bright','眼周提亮',-50,50],['smooth','纹路柔化',0,100]]],
  jaw:['下颌轮廓',.5,.54,.15,[['shapeX','宽度',-50,50],['sharp','轮廓清晰度',0,100]]],
  nose:['鼻部调整',.5,.46,.08,[['shapeX','宽度',-50,50],['shapeY','长度',-50,50]]],
  lips:['唇部与表情',.5,.53,.09,[['shapeX','嘴部宽度',-50,50],['shapeY','唇部厚度',-50,50],['sat','唇色浓度',-50,50]]],
  feet:['脚部美化',.5,.85,.13,[['smooth','柔肤',0,100],['bright','提亮',-50,50]]],
  body:['身体轮廓',.5,.7,.28,[['shapeX','横向轮廓',-50,50],['shapeY','纵向轮廓',-50,50]]]
});
zoneDefs.skin[4].push(['shine','高光控油',0,100],['sharp','纹理清晰度',0,100],['sat','肤色饱和度',-50,50]);
const portraitGroups=[
  ['祛除瑕疵',['blemish','eyeArea']],
  ['皮肤调整',['skin']],
  ['面部重塑',['face','jaw','nose']],
  ['表情管理',['lips']],
  ['牙齿美化',['teeth']],
  ['眼睛增强',['eyes','eyeArea']],
  ['妆容调整',['makeup']],
  ['头发调整',['hair']],
  ['手脚美化',['hands','feet']],
  ['全身美型',['body']]
];
let portraitGroup=0;
const detailedPanelBase=renderPanel;
renderPanel=function(){
  if(rail!=='portrait'){detailedPanelBase();return}
  const p=$('panel');p.replaceChildren();peoplePanel(p);
  const nav=document.createElement('div');nav.className='portrait-nav';p.append(nav);
  portraitGroups.forEach(([name],n)=>button(nav,name,()=>{portraitGroup=n;tool='none';renderPanel();updateButtons()},n===portraitGroup));
  const [title,keys]=portraitGroups[portraitGroup];
  if(portraitGroup===0){
    const box=document.createElement('section');box.className='feature-card advanced-card';p.append(box);
    const h=document.createElement('h3');h.textContent=title;box.append(h);
    sectionNote(box,'使用画笔点击斑点或痘印。调整画笔大小可控制修复范围。');
    toolButtons(box,[['污点修复',()=>{tool='spot';maskPreview=false;mode='edit';updateButtons()}],['仿制来源',()=>{tool='cloneSource';maskPreview=false;mode='edit';updateButtons()}]]);
  }
  for(const key of keys)zoneSection(p,key);
  if(portraitGroup===1)globalCard(p,'整体光影',sections['皮肤与光影']);
};
renderPanel();schedule();
