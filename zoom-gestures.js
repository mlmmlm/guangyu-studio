// Keep the image under the gesture center while zooming the preview.
const previewArea=$('canvasArea'),previewCanvas=$('canvas');
const previewTouches=new Map(),previewSynthetic=new WeakSet();
let previewPinch=null,previewWheelTimer;
function previewFitScale(){
  const i=current();if(!i)return 1;
  const size=geometrySize(i.img,i.settings);
  return Math.max(.0001,Math.min((previewArea.clientWidth-24)/size.width,(previewArea.clientHeight-24)/size.height,1));
}
function previewScale(){
  return zoom==='fit'?previewFitScale():Number(zoom);
}
function previewZoomAt(scale,clientX,clientY,anchor){
  const i=current();if(!i)return;
  const before=previewCanvas.getBoundingClientRect();
  if(!before.width||!before.height)return;
  const a=anchor||{x:(clientX-before.left)/before.width,y:(clientY-before.top)/before.height};
  const fit=previewFitScale(),v=Math.max(fit,Math.min(4,scale));
  zoom=v<=fit*1.001?'fit':String(v);
  const select=$('zoom');let custom=select.querySelector('[data-custom-zoom]');
  if(custom)custom.remove();
  if(zoom!=='fit'&&!['0.5','1','2'].includes(zoom)){
    custom=document.createElement('option');custom.dataset.customZoom='true';custom.value=zoom;
    custom.textContent=Math.round(v*100)+'%';select.append(custom);
  }
  select.value=zoom;fitCanvas();
  const after=previewCanvas.getBoundingClientRect();
  previewArea.scrollLeft+=after.left+a.x*after.width-clientX;
  previewArea.scrollTop+=after.top+a.y*after.height-clientY;
  updateGuides();
}
function previewCenter(){
  const [a,b]=[...previewTouches.values()];
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
}
function previewSend(type,t){
  const ev=new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:t.id,pointerType:'touch',
    isPrimary:true,clientX:t.x,clientY:t.y,button:0,buttons:type==='pointerup'||type==='pointercancel'?0:1});
  previewSynthetic.add(ev);previewCanvas.dispatchEvent(ev);
}
function previewStartPinch(){
  const center=previewCenter(),r=previewCanvas.getBoundingClientRect();
  for(const t of previewTouches.values())if(t.editing){previewSend('pointercancel',t);t.editing=false}
  previewPinch={distance:Math.max(1,center.d),scale:previewScale(),
    anchor:{x:(center.x-r.left)/r.width,y:(center.y-r.top)/r.height}};
}
previewArea.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch'||previewSynthetic.has(e)||!current())return;
  const r=previewCanvas.getBoundingClientRect(),inside=e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
  if(!inside&&!previewTouches.size)return;
  e.preventDefault();e.stopImmediatePropagation();
  const t={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,
    left:previewArea.scrollLeft,top:previewArea.scrollTop,editing:false,
    edit:inside&&!['none','hand'].includes(tool)&&mode!=='original'};
  previewTouches.set(e.pointerId,t);previewArea.setPointerCapture(e.pointerId);
  if(previewTouches.size===2)previewStartPinch();
},true);
previewArea.addEventListener('pointermove',e=>{
  if(e.pointerType!=='touch'||previewSynthetic.has(e))return;
  const t=previewTouches.get(e.pointerId);if(!t)return;
  e.preventDefault();e.stopImmediatePropagation();t.x=e.clientX;t.y=e.clientY;
  if(previewTouches.size>=2&&previewPinch){
    const c=previewCenter();previewZoomAt(previewPinch.scale*c.d/previewPinch.distance,c.x,c.y,previewPinch.anchor);return;
  }
  if(previewPinch)return;
  if(t.edit){
    if(!t.editing&&Math.hypot(t.x-t.startX,t.y-t.startY)>4){
      previewSend('pointerdown',{...t,x:t.startX,y:t.startY});t.editing=true;
    }
    if(t.editing)previewSend('pointermove',t);
  }else{
    previewArea.scrollLeft=t.left+t.startX-t.x;previewArea.scrollTop=t.top+t.startY-t.y;updateGuides();
  }
},true);
function previewTouchEnd(e){
  if(e.pointerType!=='touch'||previewSynthetic.has(e))return;
  const t=previewTouches.get(e.pointerId);if(!t)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(!previewPinch&&t.edit){
    if(!t.editing&&e.type==='pointerup'){previewSend('pointerdown',t);t.editing=true}
    if(t.editing)previewSend(e.type,t);
  }
  previewTouches.delete(e.pointerId);
  if(previewPinch){
    if(previewTouches.size>=2)previewStartPinch();
    else if(!previewTouches.size){previewPinch=null;schedule()}
  }
}
previewArea.addEventListener('pointerup',previewTouchEnd,true);
previewArea.addEventListener('pointercancel',previewTouchEnd,true);
previewArea.addEventListener('wheel',e=>{
  if(!e.ctrlKey&&!e.metaKey||!current())return;
  e.preventDefault();previewZoomAt(previewScale()*Math.exp(-e.deltaY*.002),e.clientX,e.clientY);
  clearTimeout(previewWheelTimer);previewWheelTimer=setTimeout(schedule,180);
},{passive:false});
