// Object removal, background tools and finishing effects.
function safeErase(list){
  return Array.isArray(list)?list.slice(0,40).map(s=>({r:Math.max(.005,Math.min(.15,+s?.r||.02)),
    pts:(Array.isArray(s?.pts)?s.pts:[]).slice(0,400).filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)).map(p=>({x:p.x,y:p.y}))})).filter(s=>s.pts.length):[];
}
const fxNumbers=[['blur','背景虚化'],['vignette','暗角'],['grain','胶片颗粒'],['sharp','锐化']];
const fxBacks={'原背景':'','白底':'#ffffff','蓝底':'#438edb','红底':'#c9252d','浅灰':'#d9d9d9'};
const fxSkies={'原天空':null,'晴空':['#3f7fd0','#bfdcf5'],'晚霞':['#5b4a86','#f4a76a'],'阴天':['#8d97a3','#d7dbe0']};
function safeFx(f){
  return {...Object.fromEntries(fxNumbers.map(([k])=>[k,Math.max(0,Math.min(100,+f?.[k]||0))])),
    bg:Object.values(fxBacks).includes(f?.bg)?f.bg:'',sky:Object.hasOwn(fxSkies,f?.sky)?f.sky:'原天空'};
}
const newCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
function strokePath(x,s,w,h){
  x.lineCap=x.lineJoin='round';x.lineWidth=s.r*Math.min(w,h)*2;x.beginPath();
  s.pts.forEach((p,n)=>x[n?'lineTo':'moveTo'](p.x*w,p.y*h));x.lineTo(s.pts.at(-1).x*w+.01,s.pts.at(-1).y*h);x.stroke();
}
const eraseCache=new Map();
function applyErase(c,s){
  const w=c.width,h=c.height,ctx=c.getContext('2d',{willReadFrequently:true}),r=s.r*Math.min(w,h);
  const xs=s.pts.map(p=>p.x*w),ys=s.pts.map(p=>p.y*h),pad=Math.max(r*3,30);
  const l=Math.max(0,Math.floor(Math.min(...xs)-pad)),t=Math.max(0,Math.floor(Math.min(...ys)-pad));
  const bw=Math.min(w,Math.ceil(Math.max(...xs)+pad))-l,bh=Math.min(h,Math.ceil(Math.max(...ys)+pad))-t;
  if(bw<8||bh<8)return;
  const k=Math.min(1,320/Math.max(bw,bh)),sw=Math.round(bw*k),sh=Math.round(bh*k);
  const mask=newCanvas(bw,bh),m=mask.getContext('2d');m.translate(-l,-t);strokePath(m,s,w,h);
  const tiny=newCanvas(sw,sh),tx=tiny.getContext('2d',{willReadFrequently:true});tx.drawImage(mask,0,0,sw,sh);
  const hole=Uint8Array.from({length:sw*sh},(_,n)=>0),a=tx.getImageData(0,0,sw,sh).data;
  for(let n=0;n<hole.length;n++)hole[n]=a[n*4+3]>20?1:0;
  tx.clearRect(0,0,sw,sh);tx.drawImage(c,l,t,bw,bh,0,0,sw,sh);
  const im=tx.getImageData(0,0,sw,sh);eraseFill(im.data,sw,sh,hole);tx.putImageData(im,0,0);
  const patch=newCanvas(bw,bh),p=patch.getContext('2d');p.drawImage(tiny,0,0,bw,bh);
  p.globalCompositeOperation='destination-in';p.drawImage(mask,0,0);ctx.drawImage(patch,l,t);
}
// Paint `layer` over the canvas with a per-pixel alpha built at segmentation size.
function composite(c,layer,seg,alphaAt){
  const m=newCanvas(seg.w,seg.h),mx=m.getContext('2d'),im=mx.createImageData(seg.w,seg.h);
  for(let n=0;n<seg.labels.length;n++)im.data[n*4+3]=seg.labels[n]===0?255*alphaAt(n):0;
  mx.putImageData(im,0,0);
  const top=newCanvas(c.width,c.height),x=top.getContext('2d');x.drawImage(layer,0,0,c.width,c.height);
  x.globalCompositeOperation='destination-in';x.drawImage(m,0,0,c.width,c.height);c.getContext('2d').drawImage(top,0,0);
}
function applyFx(c,s,f){
  const w=c.width,h=c.height,ctx=c.getContext('2d',{willReadFrequently:true});
  const seg=s.aiGeometry===aiGeometry(s)?aiEditedSegment(s):null;
  if(seg){
    if(f.bg){const l=newCanvas(2,2),x=l.getContext('2d');x.fillStyle=f.bg;x.fillRect(0,0,2,2);composite(c,l,seg,()=>1)}
    else{
      if(f.sky!=='原天空'){
        const probe=newCanvas(seg.w,seg.h),px=probe.getContext('2d',{willReadFrequently:true});px.drawImage(c,0,0,seg.w,seg.h);
        const d=px.getImageData(0,0,seg.w,seg.h).data,l=newCanvas(2,256),x=l.getContext('2d'),g=x.createLinearGradient(0,0,0,180);
        fxSkies[f.sky].forEach((v,n)=>g.addColorStop(n,v));x.fillStyle=g;x.fillRect(0,0,2,256);
        composite(c,l,seg,n=>{const r=d[n*4],b=d[n*4+2],y=(r+d[n*4+1]+b)/3;return skinRamp(95,160,y)*skinRamp(-25,5,b-r)*(1-skinRamp(.4,.65,(n/seg.w|0)/seg.h))});
      }
      if(f.blur){
        const k=Math.min(1,640/Math.max(w,h)),small=newCanvas(Math.round(w*k),Math.round(h*k)),x=small.getContext('2d',{willReadFrequently:true});
        x.drawImage(c,0,0,small.width,small.height);const im=x.getImageData(0,0,small.width,small.height);
        im.data.set(skinBoxBlur(im.data,small.width,small.height,f.blur*.09));x.putImageData(im,0,0);composite(c,small,seg,()=>1);
      }
    }
  }
  if(f.sharp||f.grain){
    const im=ctx.getImageData(0,0,w,h),d=im.data,soft=f.sharp?skinBoxBlur(d,w,h,1.2):null;
    for(let i=0;i<d.length;i+=4){
      const n=i/4,noise=f.grain?(((Math.imul(n^(n>>>7),2654435761)>>>24)-128)*f.grain*.0025):0;
      for(let k=0;k<3;k++)d[i+k]+=(soft?(d[i+k]-soft[i+k])*f.sharp*.015:0)+noise;
    }
    ctx.putImageData(im,0,0);
  }
  if(f.vignette){
    const R=Math.hypot(w,h)/2,g=ctx.createRadialGradient(w/2,h/2,R*.45,w/2,h/2,R);
    g.addColorStop(0,'#0000');g.addColorStop(1,'rgba(0,0,0,'+f.vignette/130+')');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  }
}
const renderBeforeExtras=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){
  renderBeforeExtras(c,img,s,limit,raw);if(raw)return;
  for(const stroke of s.erase||[]){
    const key=JSON.stringify([img.src.slice(-60),c.width,c.height,stroke,{...s,fx:0}]);
    let done=eraseCache.get(key);
    if(done)c.getContext('2d').drawImage(done,0,0);
    else{applyErase(c,stroke);done=newCanvas(c.width,c.height);done.getContext('2d').drawImage(c,0,0);if(c.width<=1600){eraseCache.set(key,done);if(eraseCache.size>6)eraseCache.delete(eraseCache.keys().next().value)}}
  }
  if(s.fx)applyFx(c,s,safeFx(s.fx));
};
const safeBeforeExtras=safeSettings;
safeSettings=function(s){const out=safeBeforeExtras(s);out.erase=safeErase(s?.erase);if(s?.repairs)out.repairs=safeRepairs(s.repairs);out.fx=safeFx(s?.fx);return out};
const pngBeforeExtras=png;
png=async function(i){const f=safeFx(i.settings.fx);if(f.bg||f.blur||f.sky!=='原天空')await aiAnalyze(i);return pngBeforeExtras(i)};
const syncBeforeExtras=$('sync').onclick;
$('sync').onclick=()=>{
  const src=current();if(!src)return;syncBeforeExtras();
  for(const n of selected){const i=items[n];if(i&&i!==src)i.settings.fx=safeFx(src.settings.fx)}
  schedule();
};
let erasing=null,eraseSize=2.5;
const eraseButton=document.createElement('button');eraseButton.title='涂抹要去掉的物体';eraseButton.innerHTML='<i data-icon="spark"></i><span>智能消除</span>';
$('toolBar').append(eraseButton);paintIcons(eraseButton);
eraseButton.onclick=()=>{if(!current())return;tool='erase';mode='edit';rail='image';$('panelTitle').textContent=railNames.image;renderPanel();updateButtons();toast('涂抹要消除的物体，松手后生效')};
canvasEl.addEventListener('pointerdown',e=>{if(tool!=='erase'||!current()||mode!=='edit')return;erasing={r:eraseSize/100,pts:[point(e)]};canvasEl.setPointerCapture(e.pointerId)});
canvasEl.addEventListener('pointermove',e=>{
  if(!erasing)return;const p=point(e),q=erasing.pts.at(-1);erasing.pts.push(p);
  const x=canvasEl.getContext('2d');x.save();x.strokeStyle='rgba(255,80,80,.45)';strokePath(x,{r:erasing.r,pts:[q,p]},canvasEl.width,canvasEl.height);x.restore();
});
canvasEl.addEventListener('pointerup',()=>{
  if(!erasing)return;const i=current();snapshot();i.settings.erase=[...(i.settings.erase||[]),erasing].slice(-40);erasing=null;clearPreset(i);schedule();updateButtons();
});
canvasEl.addEventListener('pointercancel',()=>{erasing=null;schedule()});
const panelBeforeExtras=renderPanel;
renderPanel=function(){
  panelBeforeExtras();if(rail!=='image')return;
  const i=current(),box=document.createElement('section');box.className='feature-card';
  const body=document.createElement('div');body.className='feature-body';box.append(body);$('panel').prepend(box);
  if(!i){sectionNote(body,'请先导入照片。');return}
  const f=safeFx(i.settings.fx),set=(k,v)=>{const s=current().settings;s.fx={...safeFx(s.fx),[k]:v};mode='edit'};
  const head=t=>{const d=document.createElement('div');d.className='pair-title';d.textContent=t;body.append(d)};
  head('智能消除');toolButtons(body,[['智能消除',()=>openRepair()],['重置消除',()=>{snapshot();i.settings.repairs=i.settings.repairs?.filter(p=>p.kind==='portrait'||p.kind==='redraw'||p.kind==='expression');i.settings.erase=[];schedule()}]]);
  head('局部修补');control(body,'erase-size','画笔大小',1,10,eraseSize,v=>eraseSize=v,false);
  toolButtons(body,[['开始涂抹',()=>{tool='erase';mode='edit';updateButtons()}],['清除修补',()=>{snapshot();i.settings.erase=[];schedule()}]]);
  const choices=(title,key,list)=>{head(title);toolButtons(body,list.map(([name,v])=>[(f[key]===v?'✓ ':'')+name,()=>{snapshot();set(key,v);renderPanel();schedule()}]))};
  choices('换底色','bg',Object.entries(fxBacks));
  choices('换天空','sky',Object.keys(fxSkies).map(n=>[n,n]));
  head('背景与后期');for(const [k,name] of fxNumbers)control(body,'fx-'+k,name,0,100,f[k],v=>set(k,v));
};
renderPanel();
