const $=id=>document.getElementById(id);
const hues=[['red','红',0],['orange','橙',30],['yellow','黄',60],['green','绿',120],['cyan','青',180],['blue','蓝',240],['purple','紫',275],['magenta','洋红',315]];
const hslKeys=hues.flatMap(([key])=>['Hue','Sat','Lum'].map(type=>key+type));
const effects=['smooth','glow','brightness','contrast','saturation','warmth','fade','vivid','highlights','shadows','tint',...hslKeys];
const defaults=()=>({...Object.fromEntries(effects.map(k=>[k,0])),cx:.5,cy:.43,crop:'original',rotation:0,spots:[]});
const makePreset=(id,name,category,values)=>({id,name,category,values});
const builtins=[
  makePreset('p1','自然柔肤','人像',{smooth:38,glow:15,brightness:4}),
  makePreset('p2','清透写真','人像',{smooth:26,glow:22,brightness:9,warmth:-5,saturation:4}),
  makePreset('p3','暖调胶片','色彩',{warmth:23,fade:24,contrast:8,saturation:-8}),
  makePreset('p4','电影冷调','色彩',{warmth:-20,tint:8,contrast:18,shadows:10,saturation:-12}),
  makePreset('p5','明亮日系','组合',{brightness:12,highlights:-12,shadows:12,fade:14,smooth:16}),
  makePreset('p6','清冷月光','Coser',{warmth:-28,saturation:9,contrast:12,vivid:24,glow:12}),
  makePreset('p7','古风暖绸','Coser',{warmth:28,saturation:12,fade:12,glow:8}),
  makePreset('p8','赛博霓虹','Coser',{warmth:-12,tint:18,saturation:24,contrast:25,vivid:32}),
  makePreset('p9','柔雾梦境','Coser',{fade:25,brightness:8,smooth:25,glow:20}),
  makePreset('p10','黑白质感','色彩',{saturation:-100,contrast:22,shadows:8})
];
const sections={
  '皮肤与光影':[['smooth','局部柔肤',0,100],['glow','局部提亮',0,100],['brightness','亮度',-50,50],['highlights','高光',-50,50],['shadows','阴影',-50,50]],
  '色彩调整':[['contrast','对比度',-50,50],['saturation','饱和度',-100,50],['warmth','色温',-50,50],['tint','色调',-50,50],['fade','褪色',0,100]],
  'Coser 妆面与氛围':[['smooth','局部柔肤',0,100],['glow','妆面提亮',0,100],['vivid','色彩强化',0,100],['warmth','发色氛围冷暖',-50,50],['tint','色调',-50,50],['contrast','对比度',-50,50]]
};
let items=[],active=0,selected=new Set(),tab='edit',source='recommended',category='全部',mode='edit',zoom='fit',tool='none',brush=2,hueChannel='red',personal=[],pending=false,toastTimer;
const clone=x=>structuredClone(x);
const current=()=>items[active];
function toast(msg){$('toast').textContent=msg;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',2500)}
try{personal=JSON.parse(localStorage.getItem('luma-presets-v1')||'[]');if(!Array.isArray(personal))personal=[]}catch{}
function persist(){try{localStorage.setItem('luma-presets-v1',JSON.stringify(personal));return true}catch{toast('本机存储不可用，请导出预设文件');return false}}
// Accepted image patches are immutable. Share them across history entries
// instead of cloning up to 28 MB of base64 strings for each slider drag.
function state(i){
  const {repairs,...settings}=i.settings;
  const result=clone({settings,presetId:i.presetId,base:i.base,strength:i.strength});
  if(repairs)result.settings.repairs=repairs.slice();
  return result;
}
function snapshot(i=current()){if(!i)return;i.past.push(state(i));if(i.past.length>60)i.past.shift();i.future=[];if(i===current()){$('undo').disabled=false;$('redo').disabled=true}}
function restore(i,s){Object.assign(i,state(s))}
function clearPreset(i){i.presetId=null;i.base=null;i.strength=100}
function addImage(img,src,name){const i={img,src,name,settings:defaults(),past:[],future:[],presetId:null,base:null,strength:100};items.push(i);active=items.length-1;selected.add(active);mode='edit'}
function loadImage(src){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=src})}
function refresh(rebuildCards=false){renderFilm();renderPanel();renderPresets(rebuildCards);updateButtons();schedule()}
function updateButtons(){
  const i=current();$('undo').disabled=!i?.past.length;$('redo').disabled=!i?.future.length;
  for(const id of ['export','reset','savePreset','compare','split'])$(id).disabled=!i;
  $('exportBatch').disabled=!selected.size;$('sync').disabled=!i||!selected.size;
  $('compare').classList.toggle('active',mode==='original');$('split').classList.toggle('active',mode==='split');
  $('modeBadge').textContent=tool==='spot'?'修复画笔 · 点击照片':tool==='local'?'局部中心 · 点击照片':mode==='original'?'原图':mode==='split'?'左原图 / 右编辑':'编辑预览';
}
function renderFilm(){
  $('count').textContent=items.length+' 张';const p=$('photos');p.replaceChildren();
  items.forEach((i,n)=>{
    const card=document.createElement('div');card.className='photo-card'+(n===active?' current':'');card.tabIndex=0;card.setAttribute('role','button');card.title=i.name;
    const img=document.createElement('img');img.loading='lazy';img.decoding='async';img.src=i.src;img.alt='';
    const name=document.createElement('span');name.textContent=i.name;
    const check=document.createElement('input');check.type='checkbox';check.checked=selected.has(n);check.setAttribute('aria-label','选择 '+i.name);
    check.onclick=e=>e.stopPropagation();check.onchange=()=>{check.checked?selected.add(n):selected.delete(n);updateButtons();$('selectAll').textContent=selected.size===items.length?'取消全选':'全选'};
    const choose=()=>{active=n;mode='edit';tool='none';refresh(true)};
    card.onclick=choose;card.onkeydown=e=>{if(e.target===card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();choose()}};
    card.append(img,name,check);p.append(card);
  });
  $('selectAll').textContent=items.length&&selected.size===items.length?'取消全选':'全选';
}
// Draw directly at the output scale. Fine crops retain the available original pixels.
function orientPhoto(ctx,img,s,box){
  const {x,y,W,H,width,height}=box;
  ctx.scale(ctx.canvas.width/width,ctx.canvas.height/height);
  ctx.translate(W/2-x,H/2-y);ctx.rotate((s.rotation||0)*Math.PI/2);
  ctx.translate(-img.naturalWidth/2,-img.naturalHeight/2);
}
const previewBases=new Map();
let previewPhoto;
function geometry(img,s,limit=0,cache=false){
  const box=CropMath.pixels(img,s);
  const scale=limit?Math.min(1,limit/Math.max(box.width,box.height)):1;
  const w=Math.max(1,Math.round(box.width*scale)),h=Math.max(1,Math.round(box.height*scale));
  const key=[s.rotation,box.x,box.y,box.width,box.height,w,h].join('/');
  if(cache){
    if(previewPhoto!==img){previewBases.clear();previewPhoto=img}
    if(previewBases.has(key))return previewBases.get(key);
  }
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  const parent=cache&&limit<=1600&&[...previewBases.entries()].find(([id,a])=>id.startsWith(key.split('/').slice(0,5).join('/')+'/')&&a.width>w)?.[1];
  ctx.save();ctx.imageSmoothingQuality=parent?'medium':'high';
  if(parent)ctx.drawImage(parent,0,0,w,h);
  else{orientPhoto(ctx,img,s,box);ctx.drawImage(img,0,0)}
  ctx.restore();
  if(cache&&w*h<=16000000){
    if(previewBases.size>=2){
      // While dragging, replace the previous draft first and retain the settled base.
      const draft=[...previewBases].find(([,a])=>Math.max(a.width,a.height)<=1280);
      previewBases.delete(draft?.[0]??previewBases.keys().next().value);
    }
    previewBases.set(key,c);
  }
  return c;
}
function spotDonor(ctx,w,h,x,y,r){
  const l=Math.max(0,Math.floor(x-4*r)),t=Math.max(0,Math.floor(y-4*r));
  const width=Math.min(w-l,Math.ceil(8*r)+2),height=Math.min(h-t,Math.ceil(8*r)+2);
  const src=ctx.getImageData(l,t,width,height).data;
  const at=(a,b)=>4*(Math.floor(b-t)*width+Math.floor(a-l));
  const inside=(a,b)=>a>=l&&b>=t&&a<l+width&&b<t+height;
  let best=Infinity,donor=[x,y];
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,u=x+Math.cos(a)*r*2.2,v=y+Math.sin(a)*r*2.2;
    if(u<r||v<r||u+r>=w||v+r>=h)continue;
    let err=0,count=0;
    for(let j=0;j<32;j++){
      const dx=Math.cos(j*Math.PI/16)*r*.88,dy=Math.sin(j*Math.PI/16)*r*.88;
      if(!inside(x+dx,y+dy)||!inside(u+dx,v+dy))continue;
      const p=at(x+dx,y+dy),q=at(u+dx,v+dy);
      for(let k=0;k<3;k++)err+=(src[p+k]-src[q+k])**2;
      count++;
    }
    if(count&&err/count<best){best=err/count;donor=[u,v]}
  }
  return donor;
}
function heal(ctx,w,h,spots){
  for(const p of spots){
    const x=p.x*w,y=p.y*h,r=Math.max(3,p.r*Math.min(w,h));
    const patch=document.createElement('canvas');patch.width=patch.height=Math.ceil(r*2);const pc=patch.getContext('2d');
    // For automatic healing, choose a donor whose perimeter matches the target.
    const donor=p.sx==null?spotDonor(ctx,w,h,x,y,r):[p.sx*w,p.sy*h];
    const sx=Math.max(0,Math.min(w-2*r,donor[0]-r)),sy=Math.max(0,Math.min(h-2*r,donor[1]-r));
    pc.drawImage(ctx.canvas,sx,sy,Math.min(2*r,w),Math.min(2*r,h),0,0,patch.width,patch.height);
    pc.globalCompositeOperation='destination-in';const g=pc.createRadialGradient(r,r,0,r,r,r);g.addColorStop(0,'#000');g.addColorStop(p.hardness==null?.55:p.hardness*.009,'#000e');g.addColorStop(1,'#0000');pc.fillStyle=g;pc.fillRect(0,0,patch.width,patch.height);
    ctx.drawImage(patch,x-r,y-r,2*r,2*r);
  }
}
function adjustHue(r,g,b,channels){
  r=Math.max(0,Math.min(255,r))/255;g=Math.max(0,Math.min(255,g))/255;b=Math.max(0,Math.min(255,b))/255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
  if(delta<.008)return [r*255,g*255,b*255];
  let h=max===r?((g-b)/delta)%6:max===g?(b-r)/delta+2:(r-g)/delta+4;
  h=(h*60+360)%360;let l=(max+min)/2,s=delta/(1-Math.abs(2*l-1));
  let dh=0,ds=0,dl=0;
  for(const c of channels){
    const distance=Math.abs(((h-c.h+540)%360)-180),weight=Math.max(0,1-distance/60);
    dh+=c.hue*weight*.9;ds+=c.sat*weight/100;dl+=c.lum*weight/350;
  }
  h=(h+dh+360)%360;s=Math.max(0,Math.min(1,s*(1+ds)));l=Math.max(0,Math.min(1,l+dl));
  const chroma=(1-Math.abs(2*l-1))*s,x=chroma*(1-Math.abs((h/60)%2-1)),m=l-chroma/2;
  const rgb=h<60?[chroma,x,0]:h<120?[x,chroma,0]:h<180?[0,chroma,x]:h<240?[0,x,chroma]:h<300?[x,0,chroma]:[chroma,0,x];
  return rgb.map(v=>(v+m)*255);
}
function renderImage(target,img,s,limit=0,raw=false){
  const base=geometry(img,s,limit,target===$('canvas')&&limit>0);
  const w=base.width,h=base.height;
  if(target.width!==w)target.width=w;
  if(target.height!==h)target.height=h;
  const ctx=target.getContext('2d',{willReadFrequently:true});
  if(ctx.reset)ctx.reset();else target.width=w;
  ctx.drawImage(base,0,0,w,h);
  if(raw)return;
  if(s.repairs?.length){
    ctx.save();orientPhoto(ctx,img,s,CropMath.pixels(img,s));
    paintRepairs(ctx,s.repairs,img.naturalWidth,img.naturalHeight);ctx.restore();
  }
  heal(ctx,w,h,s.spots);
  if(!effects.some(k=>s[k]))return;
  const data=ctx.getImageData(0,0,w,h),d=data.data;
  if(s.smooth){
    const features=(s.aiFaces||[]).flatMap(f=>[...(f.eyes||[]),...(f.brows||[]),f.lips].filter(Boolean));
    const faceWidth=s.aiFaces?.[0]?.face?.rx*2*w||w*.35;
    const segment=typeof aiEditedSegment==='function'?aiEditedSegment(s):null;
    const skinSegment=segment&&typeof aiGeometry==='function'&&segment.key===aiGeometry(s)?segment:null;
    skinRetouchImageData(data,s.smooth/100,0,(x,y)=>{
      const nx=x/w,ny=y/h,dx=(nx-s.cx)/.23,dy=(ny-s.cy)/.27;
      let weight=Math.max(0,1-dx*dx-dy*dy);
      if(skinSegment){
        const mx=Math.min(skinSegment.w-1,Math.floor(nx*skinSegment.w));
        const my=Math.min(skinSegment.h-1,Math.floor(ny*skinSegment.h));
        const label=skinSegment.labels[my*skinSegment.w+mx];
        if(label!==2&&label!==3)return 0;
      }
      for(const f of features){
        const dist=((nx-f.x)/f.rx)**2+((ny-f.y)/f.ry)**2;
        weight*=skinRamp(1.2,2.6,dist);
      }
      return weight;
    },faceWidth);
  }
  applyTonePixels(d,w,h,s);
  ctx.putImageData(data,0,0);
}
function applyTonePixels(d,w,h,s){
  const bright=s.brightness*1.5,contrast=259*(s.contrast*1.7+255)/(255*(259-s.contrast*1.7));
  const sat=1+s.saturation/100+s.vivid/130,fade=s.fade/100*.22,warm=s.warmth*.48,tint=s.tint*.35;
  const channels=hues.map(([key,,h])=>({h,hue:s[key+'Hue'],sat:s[key+'Sat'],lum:s[key+'Lum']})).filter(c=>c.hue||c.sat||c.lum);
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
    const dx=(x/w-s.cx)/.23,dy=(y/h-s.cy)/.27,mask=Math.max(0,1-dx*dx-dy*dy);
    let r=d[i],g=d[i+1],b=d[i+2];
    if(channels.length){const rgb=adjustHue(r,g,b,channels);r=rgb[0];g=rgb[1];b=rgb[2]}
    const lum=(r+g+b)/3, tone=s.shadows*.45*Math.max(0,1-lum/150)+s.highlights*.45*Math.max(0,(lum-100)/155),glow=mask*s.glow*.28;
    r=(r-128)*contrast+128+bright+warm+tint+tone+glow;
    g=(g-128)*contrast+128+bright-tint+tone+glow;
    b=(b-128)*contrast+128+bright-warm+tint+tone+glow;
    const l=.2126*r+.7152*g+.0722*b;
    d[i]=(l+(r-l)*sat)*(1-fade)+190*fade;
    d[i+1]=(l+(g-l)*sat)*(1-fade)+180*fade;
    d[i+2]=(l+(b-l)*sat)*(1-fade)+200*fade;
  }
}
function schedule(){
  if(pending)return;
  pending=true;
  requestAnimationFrame(()=>{
    pending=false;
    if(document.body.dataset.screen&&document.body.dataset.screen!=='editor')return;
    const start=performance.now();
    renderPreview();
    if(draggingTone)liveBudget.sample(performance.now()-start);
  });
}
let previewQuality=3000;
try{previewQuality=Number(localStorage.getItem('gy-preview-edge'))||3000}catch{}
function previewLimit(img){
  const {width:w,height:h}=geometrySize(img,current().settings);
  return previewLongEdge(w,h,matchMedia('(max-width:700px)').matches,previewQuality);
}
function renderPreview(){
  const i=current();if(!i)return;const canvas=$('canvas'),limit=previewLimit(i.img);
  renderImage(canvas,i.img,i.settings,limit,mode==='original');
  if(mode==='split'){
    const raw=geometry(i.img,i.settings,limit,true);
    const ctx=canvas.getContext('2d');ctx.drawImage(raw,0,0,raw.width/2,raw.height,0,0,raw.width/2,raw.height);
    ctx.fillStyle='#fff';ctx.fillRect(canvas.width/2-1,0,2,canvas.height);
  }
  $('filename').textContent=i.name;const size=geometrySize(i.img,i.settings);
  $('size').textContent=size.width+' × '+size.height;
  if(!draggingTone||canvas.dataset.live!=='yes'){
    fitCanvas();updateButtons();
  }
  canvas.dataset.live=draggingTone?'yes':'no';
  if(!draggingTone)histogram(canvas);
  if(mode==='edit'&&tool==='hand')$('modeBadge').textContent=(draggingTone?'实时预览 · ':'')+Math.max(canvas.width,canvas.height)+'px'+(draggingTone?'':' 预览');
}
function fitCanvas(){
  const c=$('canvas'),area=$('canvasArea');if(!c.width||!area.clientWidth)return;
  const i=current();const full=i?geometrySize(i.img,i.settings):{width:c.width,height:c.height};
  const scale=zoom==='fit'?Math.min((area.clientWidth-24)/full.width,(area.clientHeight-24)/full.height,1):Number(zoom);
  c.style.width=Math.max(1,full.width*scale)+'px';c.style.height=Math.max(1,full.height*scale)+'px';
}
function geometrySize(img,s){const {width,height}=CropMath.pixels(img,s);return {width,height}}
function histogram(c){
  const h=$('histogram'),ctx=h.getContext('2d'),tmp=document.createElement('canvas');tmp.width=128;tmp.height=64;
  const t=tmp.getContext('2d');t.drawImage(c,0,0,128,64);const d=t.getImageData(0,0,128,64).data,bins=new Array(64).fill(0);
  for(let n=0;n<d.length;n+=4)bins[Math.min(63,Math.floor((.2126*d[n]+.7152*d[n+1]+.0722*d[n+2])/4))]++;
  const max=Math.max(...bins,1);ctx.clearRect(0,0,h.width,h.height);ctx.fillStyle='#9d91e7';ctx.beginPath();ctx.moveTo(0,55);
  bins.forEach((v,n)=>ctx.lineTo(n*4,53-v/max*49));ctx.lineTo(256,55);ctx.fill();
}
const ranges={smooth:[0,100],glow:[0,100],brightness:[-50,50],contrast:[-50,50],saturation:[-100,50],warmth:[-50,50],fade:[0,100],vivid:[0,100],highlights:[-50,50],shadows:[-50,50],tint:[-50,50]};
for(const key of hslKeys)ranges[key]=[-100,100];
function sanitizedValues(obj){
  const out={};if(!obj||typeof obj!=='object')return out;
  for(const k of effects)if(typeof obj[k]==='number'&&Number.isFinite(obj[k]))out[k]=Math.max(ranges[k][0],Math.min(ranges[k][1],obj[k]));
  return out;
}
const allPresets=()=>source==='recommended'?builtins:personal;
const categories=['人像','色彩','Coser','组合'];
let thumbCache=new Map();
function renderPresets(rebuild=false){
  document.querySelectorAll('[data-source]').forEach(b=>b.classList.toggle('active',b.dataset.source===source));
  const sel=$('category');sel.replaceChildren();
  for(const c of ['全部',...categories]){const o=document.createElement('option');o.value=c;o.textContent=c;sel.append(o)}sel.value=category;
  const list=$('presetList');
  if(rebuild){list.replaceChildren();const entries=allPresets().filter(p=>category==='全部'||p.category===category);
    if(!entries.length){const e=document.createElement('p');e.className='empty';e.textContent='暂无预设。调整照片后点击上方 ＋ 保存。';list.append(e)}
    for(const p of entries){
      const wrap=document.createElement('div');const b=document.createElement('button');b.className='preset-card';b.dataset.preset=p.id;
      const im=document.createElement('img');im.alt='';const i=current();
      if(i){const key=active+':'+p.id+':'+JSON.stringify([p.values,p.zones,p.extra]);let src=thumbCache.get(key);
        if(!src){try{const c=document.createElement('canvas');renderImage(c,i.img,{...defaults(),...p.values,zones:p.zones,fine:p.extra?.fine,fineProtect:p.extra?.fineProtect,colorWork:p.extra?.colorWork,colorEditor:p.extra?.colorEditor,develop:p.extra?.develop,post:p.extra?.post,fx:p.extra?.fx,colorProEnabled:p.extra?.colorProEnabled},120);src=c.toDataURL('image/jpeg',.75);thumbCache.set(key,src)}catch{src=i.src}}
        im.src=src;
      }
      const label=document.createElement('span');label.textContent=p.name;b.append(im,label);b.onclick=()=>applyPreset(p);wrap.append(b);
      if(source==='mine'){
        const actions=document.createElement('div');actions.className='preset-manage';
        const save=document.createElement('button');save.textContent='分享';save.onclick=()=>download(new Blob([JSON.stringify({format:'luma-preset',version:1,presets:[p]},null,2)],{type:'application/json'}),p.name+'.json');
        const del=document.createElement('button');del.textContent='删除';del.onclick=()=>{if(!confirm('删除预设「'+p.name+'」？'))return;personal=personal.filter(v=>v.id!==p.id);persist();renderPresets(true)};
        actions.append(save,del);wrap.append(actions);
      }
      list.append(wrap);
    }
  }
  list.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('active',b.dataset.preset===current()?.presetId));
  let strengthBox=$('strengthBox');
  if(!strengthBox){strengthBox=document.createElement('div');strengthBox.id='strengthBox';strengthBox.className='control';list.before(strengthBox)}
  strengthBox.replaceChildren();const i=current();
  if(i?.presetId){
    const label=document.createElement('label');label.textContent='预设强度';const v=document.createElement('span');v.className='value';v.textContent=i.strength+'%';label.append(v);
    const r=document.createElement('input');r.type='range';r.min=0;r.max=100;r.value=i.strength;let editing=false;
    r.oninput=()=>{if(!editing){snapshot();editing=true}i.strength=Number(r.value);v.textContent=r.value+'%';blendPreset(i);schedule()};
    r.onchange=()=>editing=false;r.onblur=()=>editing=false;strengthBox.append(label,r);
  }
}
function blendPreset(i){
  if(!i.base)return;
  const p=[...builtins,...personal].find(p=>p.id===i.presetId);if(!p)return;
  for(const k of effects){const from=i.base[k]??0,to=p.values[k]??0;i.settings[k]=Math.round(from+(to-from)*i.strength/100)}
  if(p.zones&&typeof blendLocalPreset==='function')blendLocalPreset(i,p);
}
function applyPreset(p){
  const i=current();if(!i)return;snapshot();i.base=Object.fromEntries(effects.map(k=>[k,i.settings[k]]));i.base._zones=clone(i.settings.zones||{});i.presetId=p.id;i.strength=100;blendPreset(i);
  mode='edit';renderPanel();renderPresets(false);schedule();toast('已应用 '+p.name);
}
document.querySelectorAll('[data-source]').forEach(b=>b.onclick=()=>{source=b.dataset.source;category='全部';renderPresets(true)});
$('category').onchange=e=>{category=e.target.value;renderPresets(true)};
$('savePreset').onclick=()=>{if(!current())return;$('presetName').value='';$('presetCategory').value=tab==='cos'?'Coser':'组合';$('presetDialog').showModal()};
$('cancelPreset').onclick=()=>$('presetDialog').close();
$('presetForm').onsubmit=e=>{
  e.preventDefault();if(!current())return;const name=$('presetName').value.trim();if(!name)return;
  const values=Object.fromEntries(effects.map(k=>[k,current().settings[k]]));
  const p=makePreset('u'+Date.now()+Math.random().toString(36).slice(2,7),name,$('presetCategory').value,values);
  if(current().settings.zones)p.zones=clone(current().settings.zones);
  personal.push(p);
  persist();source='mine';category='全部';$('presetDialog').close();renderPresets(true);toast('个人预设已保存');
};
$('importPreset').onclick=()=>$('presetFile').click();
$('presetFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>1000000)throw Error();
    const doc=JSON.parse(await file.text());if(doc.format!=='luma-preset'||doc.version!==1||!Array.isArray(doc.presets)||doc.presets.length>100)throw Error();
    const incoming=doc.presets.filter(p=>p&&typeof p.name==='string'&&categories.includes(p.category)&&p.values).map((p,n)=>{
      const item=makePreset('u'+Date.now()+'-'+n,p.name.trim().slice(0,30)||'导入预设',p.category,sanitizedValues(p.values));
      if(p.zones&&typeof sanitizeZones==='function')item.zones=sanitizeZones(p.zones);
      if(p.extra&&typeof safeCurves==='function')item.extra={curves:safeCurves(p.extra.curves),masks:safeMasks(p.extra.masks)};
      if(p.extra&&typeof safeFine==='function')item.extra.fine=safeFine(p.extra.fine);
      if(p.extra?.shape)item.extra.shape=safeShape(p.extra.shape);
      if(p.extra?.pro)item.extra.pro=safePro(p.extra.pro);
      if(p.extra?.aiAdjust)item.extra.aiAdjust=safeAIAdjust(p.extra.aiAdjust);
      if(p.extra?.fineProtect)item.extra.fineProtect={hair:!!p.extra.fineProtect.hair,makeup:!!p.extra.fineProtect.makeup};
      if(p.extra?.colorWork&&typeof safeColorWork==='function')item.extra.colorWork=safeColorWork(p.extra.colorWork);
      if(Array.isArray(p.extra?.colorEditor)&&typeof cpSafeEditors==='function')item.extra.colorEditor=cpSafeEditors(p.extra.colorEditor);
      if(p.extra?.develop)item.extra.develop=Develop.safe(p.extra.develop);
      if(p.extra?.post)item.extra.post=studioPostSafe(p.extra.post);
      if(p.extra?.fx)item.extra.fx=safeFx(p.extra.fx);
      if(p.extra?.regions)item.extra.regions=safeRegions(p.extra.regions);
      if(p.extra?.colorProEnabled)item.extra.colorProEnabled=Object.fromEntries(['hsl','editor','grade'].map(k=>[k,p.extra.colorProEnabled[k]!==false]));
      return item;
    });
    if(!incoming.length)throw Error();personal.push(...incoming);persist();source='mine';category='全部';renderPresets(true);toast('已导入 '+incoming.length+' 个预设');
  }catch{toast('无法读取此预设文件')}
};
function control(parent,key,label,min,max,value,onChange,record=true){
  const box=document.createElement('div');box.className='control';const l=document.createElement('label');l.htmlFor='range-'+key;
  const name=document.createElement('span');name.textContent=label;const v=document.createElement('span');v.className='value';v.textContent=value;l.append(name,v);
  const r=document.createElement('input');r.type='range';r.id='range-'+key;r.min=min;r.max=max;r.value=value;let editing=false;
  r.oninput=()=>{if(!editing){if(record)snapshot();editing=true}v.textContent=r.value;onChange(Number(r.value));schedule()};
  r.onchange=()=>editing=false;r.onblur=()=>editing=false;
  if(key.startsWith('pro-')||key.startsWith('ai-')){
    r.ondblclick=()=>{r.value=key==='pro-texture'?60:0;r.oninput();r.onchange()};
    r.title='双击重置';
  }
  box.append(l,r);parent.append(box);
}
function section(parent,name,fields,open=true){
  const d=document.createElement('details');d.className='tool-section';d.open=open;const s=document.createElement('summary');s.textContent=name;d.append(s);
  for(const [key,label,min,max] of fields)control(d,key,label,min,max,current()?.settings[key]??0,v=>{if(!current())return;current().settings[key]=v;clearPreset(current());mode='edit';renderPresets(false)});
  parent.append(d);
}
function toolButtons(parent,entries){
  const row=document.createElement('div');row.className='tool-buttons';
  for(const [name,action,active] of entries){const b=document.createElement('button');b.textContent=name;b.classList.toggle('active',!!active);b.onclick=action;row.append(b)}parent.append(row);
}
function hueSection(parent){
  const d=document.createElement('details');d.className='tool-section';
  const title=document.createElement('summary');title.textContent='颜色混合 HSL';d.append(title);
  const select=document.createElement('select');select.setAttribute('aria-label','选择颜色');
  for(const [key,name] of hues){const o=document.createElement('option');o.value=key;o.textContent=name;select.append(o)}
  select.value=hueChannel;const sliders=document.createElement('div');
  function draw(){
    sliders.replaceChildren();
    for(const [suffix,label] of [['Hue','色相'],['Sat','饱和度'],['Lum','明亮度']]){
      const key=hueChannel+suffix;
      control(sliders,key,label,-100,100,current()?.settings[key]??0,v=>{
        const i=current();if(!i)return;i.settings[key]=v;clearPreset(i);mode='edit';renderPresets(false);
      });
    }
  }
  select.onchange=()=>{hueChannel=select.value;draw()};d.append(select,sliders);draw();parent.append(d);
}
function renderPanel(){
  const p=$('panel');p.replaceChildren();document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  if(tab==='edit'){
    section(p,'皮肤与光影',sections['皮肤与光影']);
    section(p,'色彩调整',sections['色彩调整']);
    hueSection(p);
    const hint=document.createElement('p');hint.className='hint';hint.textContent='在工具中选择局部中心，可移动柔肤与提亮区域。';p.append(hint);
  }else if(tab==='cos'){
    section(p,'妆面与氛围',sections['Coser 妆面与氛围']);
    hueSection(p);
    const hint=document.createElement('p');hint.className='hint';hint.textContent='在预设库选择 Coser 分类，快速套用角色氛围。';p.append(hint);
    toolButtons(p,[['查看 Coser 预设',()=>{source='recommended';category='Coser';renderPresets(true)}]]);
  }else{
    const i=current();const h=document.createElement('h3');h.textContent='局部工具';p.append(h);
    toolButtons(p,[['局部中心',()=>{tool=tool==='local'?'none':'local';mode='edit';renderPanel();updateButtons()},tool==='local'],['修复画笔',()=>{tool=tool==='spot'?'none':'spot';mode='edit';renderPanel();updateButtons()},tool==='spot']]);
    const hint=document.createElement('p');hint.className='hint';hint.textContent='选择工具后点击画布。修复画笔从附近复制纹理，可用于小范围杂点。';p.append(hint);
    if(tool==='spot')control(p,'brush','画笔大小',1,8,brush,v=>{brush=v},false);
    const h2=document.createElement('h3');h2.textContent='裁剪与旋转';p.append(h2);
    const crop=document.createElement('select');crop.setAttribute('aria-label','裁剪比例');for(const v of ['original','1:1','3:4','4:3','9:16','16:9','2:3']){const o=document.createElement('option');o.value=v;o.textContent=v==='original'?'原始比例':v;crop.append(o)}crop.value=i?.settings.crop||'original';
    crop.onchange=()=>{if(!i)return;snapshot();i.settings.crop=crop.value;i.settings.spots=[];mode='edit';schedule()};p.append(crop);
    toolButtons(p,[['↶ 向左旋转',()=>rotate(-1)],['↷ 向右旋转',()=>rotate(1)]]);
    toolButtons(p,[['清除修复点',()=>{if(!i)return;snapshot();i.settings.spots=[];schedule()}]]);
  }
}
function rotate(n){
  const i=current();if(!i)return;
  snapshot(i);
  const s=i.settings;
  if(s.crop==='free')s.cropBox=CropMath.rotate(CropMath.snap(i.img,s),n);
  s.rotation=(s.rotation+n+4)%4;
  resetGeometryEdits(s);clearPreset(i);mode='edit';refresh();
}
$('import').onclick=()=>$('file').click();
async function importFiles(files){
  let added=0;
  for(const f of files){
    if(!f.type.startsWith('image/'))continue;
    const src=URL.createObjectURL(f);
    try{const img=await loadImage(src);if(img.naturalWidth*img.naturalHeight>60000000)throw Error();addImage(img,src,f.name);added++}
    catch{URL.revokeObjectURL(src);toast('图片无法读取或超过 6000 万像素')}
  }
  if(added){
    if(!receiving)refresh(true);
    toast('已导入 '+added+' 张照片');
  }
}
$('file').onchange=e=>{const files=Array.from(e.target.files);e.target.value='';importFiles(files)};
for(const event of ['dragover','drop'])$('drop').addEventListener(event,e=>{e.preventDefault();if(event==='drop')importFiles(e.dataTransfer.files)});
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;tool='none';renderPanel();updateButtons()});
$('canvas').onclick=e=>{
  const i=current();if(!i||mode==='original'||tool==='none')return;
  const r=e.target.getBoundingClientRect(),x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
  snapshot();
  if(tool==='local'){i.settings.cx=x;i.settings.cy=y;clearPreset(i)}
  if(tool==='spot'){if(i.settings.spots.length>=100){toast('修复点已达到上限');return}i.settings.spots.push({x,y,r:brush/100})}
  mode='edit';refresh();toast(tool==='spot'?'已修复局部区域':'已移动局部中心');
};
function undo(){const i=current();if(!i?.past.length)return;i.future.push(state(i));restore(i,i.past.pop());mode='edit';refresh()}
function redo(){const i=current();if(!i?.future.length)return;i.past.push(state(i));restore(i,i.future.pop());mode='edit';refresh()}
$('undo').onclick=undo;$('redo').onclick=redo;
$('reset').onclick=()=>{const i=current();if(!i)return;snapshot();i.settings=defaults();clearPreset(i);mode='edit';tool='none';refresh();toast('已重置当前照片')};
$('compare').onclick=()=>{mode=mode==='original'?'edit':'original';schedule();updateButtons()};
$('split').onclick=()=>{mode=mode==='split'?'edit':'split';schedule();updateButtons()};
$('zoom').onchange=e=>{zoom=e.target.value;fitCanvas();refineZoom()};
const zoomSteps=['fit','0.5','1','2'];
function stepZoom(n){
  const index=zoomSteps.indexOf(zoom);
  if(index>=0)zoom=zoomSteps[Math.max(0,Math.min(zoomSteps.length-1,index+n))];
  else{
    const value=Number(zoom),steps=['0.5','1','2'];
    zoom=n>0?(steps.find(v=>Number(v)>value)||'2'):(steps.reverse().find(v=>Number(v)<value)||'fit');
  }
  $('zoom').value=zoom;fitCanvas();refineZoom();
}
$('zoomIn').onclick=()=>stepZoom(1);$('zoomOut').onclick=()=>stepZoom(-1);
new ResizeObserver(()=>fitCanvas()).observe($('canvasArea'));
$('selectAll').onclick=()=>{if(selected.size===items.length)selected.clear();else selected=new Set(items.map((_,n)=>n));renderFilm();updateButtons()};
$('sync').onclick=()=>{
  const src=current();if(!src||!selected.size)return;
  let count=0;for(const n of selected){const i=items[n];if(!i||i===src)continue;snapshot(i);for(const k of effects)i.settings[k]=src.settings[k];clearPreset(i);count++}
  refresh();toast('已同步到 '+count+' 张照片');
};
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,select,textarea')||$('presetDialog').open)return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='o'){e.preventDefault();$('file').click()}
});
function download(blob,name){
  if(window.saveNativeImage){window.saveNativeImage(blob,name).catch(()=>toast('分享已取消或失败'));return}
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function png(i){
  return new Promise((resolve,reject)=>{try{const c=document.createElement('canvas');renderImage(c,i.img,i.settings,studioEncoding.limit);c.toBlob(b=>b?resolve(b):reject(Error()),studioEncoding.type,studioEncoding.quality)}catch(e){reject(e)}});
}
function outputName(name){return name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|]/g,'_')+'-光屿.png'}
$('export').onclick=async()=>{
  const i=current();if(!i)return;
  $('export').disabled=true;try{download(await png(i),outputName(i.name));toast('图片已生成')}catch{toast('导出失败，请尝试较小图片')}finally{updateButtons()}
};
// PNG already uses compression. Store each image in a standard ZIP archive.
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function zipHeader(size){const bytes=new Uint8Array(size),v=new DataView(bytes.buffer);return {bytes,u16:(o,n)=>v.setUint16(o,n,true),u32:(o,n)=>v.setUint32(o,n,true)}}
async function zipFiles(files){
  const local=[],central=[];let offset=0,centralSize=0;const enc=new TextEncoder();
  for(const f of files){
    const name=enc.encode(f.name),data=new Uint8Array(await f.blob.arrayBuffer()),crc=crc32(data);
    const l=zipHeader(30);l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u32(14,crc);l.u32(18,data.length);l.u32(22,data.length);l.u16(26,name.length);
    local.push(l.bytes,name,data);
    const c=zipHeader(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u32(16,crc);c.u32(20,data.length);c.u32(24,data.length);c.u16(28,name.length);c.u32(42,offset);
    central.push(c.bytes,name);centralSize+=46+name.length;offset+=30+name.length+data.length;
    if(offset>0xffffffff)throw Error('ZIP too large');
  }
  const end=zipHeader(22);end.u32(0,0x06054b50);end.u16(8,files.length);end.u16(10,files.length);end.u32(12,centralSize);end.u32(16,offset);
  return new Blob([...local,...central,end.bytes],{type:'application/zip'});
}
$('exportBatch').onclick=async()=>{
  if(!selected.size)return;const indices=[...selected];$('exportBatch').disabled=true;
  try{
    const files=[];for(const n of indices){const i=items[n];if(!i)continue;files.push({name:String(n+1).padStart(3,'0')+'-'+outputName(i.name),blob:await png(i)})}
    download(await zipFiles(files),'光屿批量导出.zip');toast('批量压缩包已生成');
  }catch{toast('批量导出失败，请减少照片数量')}finally{updateButtons()}
};
renderPresets(true);updateButtons();

if(!window.localAI&&'serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
