// All rectangles use normalized coordinates in the oriented, uncropped photo.
const CropMath=(()=>{
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const full=()=>({x:0,y:0,w:1,h:1});
  function safe(b){
    if(!b||![b.x,b.y,b.w,b.h].every(Number.isFinite)||b.w<=0||b.h<=0)return null;
    const w=clamp(b.w,.00001,1),h=clamp(b.h,.00001,1);
    return {x:clamp(b.x,0,1-w),y:clamp(b.y,0,1-h),w,h};
  }
  function centered(w,h,ratio){
    if(!ratio)return full();
    const a=Math.min(1,ratio*h/w),b=Math.min(1,w/h/ratio);
    return {x:(1-a)/2,y:(1-b)/2,w:a,h:b};
  }
  function rotate({x,y,w,h},dir){
    return safe(dir>0?{x:1-y-h,y:x,w:h,h:w}:{x:y,y:1-x-w,w:h,h:w});
  }
  function pixels(img,s){
    const odd=s.rotation%2,W=odd?img.naturalHeight:img.naturalWidth,H=odd?img.naturalWidth:img.naturalHeight;
    const [a,b]=String(s.crop).split(':').map(Number);
    const box=(s.crop==='free'&&safe(s.cropBox))||centered(W,H,a/b);
    const width=clamp(Math.round(box.w*W),1,W),height=clamp(Math.round(box.h*H),1,H);
    return {x:clamp(Math.round(box.x*W),0,W-width),y:clamp(Math.round(box.y*H),0,H-height),width,height,W,H};
  }
  function snap(img,s){
    const {x,y,width,height,W,H}=pixels(img,s);
    return {x:x/W,y:y/H,w:width/W,h:height/H};
  }
  function drag(start,handle,dx,dy,minW,minH){
    if(handle==='move')return safe({...start,x:start.x+dx,y:start.y+dy});
    let {x,y,w,h}=start,r=x+w,b=y+h;
    if(handle.includes('w'))x=clamp(x+dx,0,r-minW);
    if(handle.includes('n'))y=clamp(y+dy,0,b-minH);
    if(handle.includes('e'))r=clamp(r+dx,x+minW,1);
    if(handle.includes('s'))b=clamp(b+dy,y+minH,1);
    return safe({x,y,w:r-x,h:b-y});
  }
  return {safe,full,centered,rotate,pixels,snap,drag};
})();
if(typeof module!=='undefined')module.exports=CropMath;

function resetGeometryEdits(s){
  // Local strokes and regions are in the former viewport's coordinate space.
  // Model-generated patches stay in original coordinates and survive a crop.
  for(const key of ['spots','warps','masks','erase'])s[key]=[];
  if(s.clarity)s.clarity.people=[];
  delete s.faceBrush;s.regions={};s.zones={};s.fine={};s.cx=.5;s.cy=.43;
  for(const key of ['people','personIndex','aiFaces','aiBody','aiGeometry','aiMaskStrokes','fineScales','proPerson'])delete s[key];
}
function changeCrop(i,crop,box){
  if(!i||i!==current())return;
  const s=i.settings;
  if(crop==='free')box=CropMath.snap(i.img,{...s,crop,cropBox:box});
  if(crop===s.crop&&(crop!=='free'||JSON.stringify(s.cropBox)===JSON.stringify(box)))return;
  snapshot(i);s.crop=crop;
  if(crop==='free')s.cropBox=CropMath.safe(box);else delete s.cropBox;
  resetGeometryEdits(s);
  clearPreset(i);zoom='fit';$('zoom').value='fit';mode='edit';tool='hand';refresh();
}
function openFreeCrop(){
  const i=current();if(!i)return;
  const {d,body}=cpModal('自由裁剪');d.classList.add('crop-dialog');
  const {W,H}=CropMath.pixels(i.img,i.settings);
  const initial=CropMath.snap(i.img,i.settings);
  let box={...initial},drag=null;
  const stage=el(body,'div','crop-stage'),frame=el(stage,'div','crop-frame');
  const source=newCanvas(1,1);
  // The user can expand beyond an existing crop. Use the whole rotated photo.
  renderImage(source,i.img,{...i.settings,crop:'original',fine:{},spots:[],zones:{},people:[],masks:[],warps:[],faceBrush:[],erase:[],regions:[],aiAdjust:null,pro:null,shape:null,aiFaces:[]},1700);
  frame.append(source);
  const selection=el(frame,'div','crop-selection');selection.dataset.handle='move';
  for(const v of ['nw','n','ne','e','se','s','sw','w']){
    const h=el(selection,'i');h.dataset.handle=v;
    h.style.left=v.includes('w')?'0':v.includes('e')?'100%':'50%';
    h.style.top=v.includes('n')?'0':v.includes('s')?'100%':'50%';
    h.style.cursor=v+'-resize';
  }
  const bottom=el(body,'div','crop-bottom'),out=el(bottom,'output');
  const onSize=()=>{
    const k=Math.max(0,Math.min((stage.clientWidth-32)/W,(stage.clientHeight-32)/H));
    frame.style.width=W*k+'px';frame.style.height=H*k+'px';
  };
  const observer=new ResizeObserver(onSize);observer.observe(stage);
  function draw(){
    Object.assign(selection.style,{left:box.x*100+'%',top:box.y*100+'%',width:box.w*100+'%',height:box.h*100+'%'});
    out.value=Math.round(box.w*W)+' × '+Math.round(box.h*H)+' px';
  }
  const minW=Math.min(1,Math.max(1/W,Math.min(.025,16/W)));
  const minH=Math.min(1,Math.max(1/H,Math.min(.025,16/H)));
  frame.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    e.preventDefault();frame.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:box,handle:e.target.dataset.handle||'new',r:frame.getBoundingClientRect()};
  };
  frame.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const {r,handle,start,x,y}=drag,dx=(e.clientX-x)/r.width,dy=(e.clientY-y)/r.height;
    if(handle==='new'){
      const u=(x-r.left)/r.width,v=(y-r.top)/r.height;
      const a=Math.min(1,Math.max(0,u+dx)),b=Math.min(1,Math.max(0,v+dy));
      if(Math.abs(a-u)<minW||Math.abs(b-v)<minH)return;
      box=CropMath.safe({x:Math.min(a,u),y:Math.min(b,v),w:Math.abs(a-u),h:Math.abs(b-v)});
    }else box=CropMath.drag(start,handle,dx,dy,minW,minH);
    draw();
  };
  frame.onpointerup=frame.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null};
  frame.onpointercancel=()=>{if(drag)box=drag.start;drag=null;draw()};
  button(bottom,'重置',()=>{box=CropMath.full();draw()});
  button(bottom,'取消',()=>d.close());
  const apply=button(bottom,'确定裁剪',()=>{
    box=CropMath.snap(i.img,{...i.settings,crop:'free',cropBox:box});
    const whole=Math.round(box.w*W)===W&&Math.round(box.h*H)===H;
    d.close();if(JSON.stringify(box)!==JSON.stringify(initial))changeCrop(i,whole?'original':'free',box);
  });apply.className='primary';
  d.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();apply.click()}
    if(!e.key.startsWith('Arrow'))return;
    e.preventDefault();const k=e.shiftKey?10:1;
    box=CropMath.drag(box,'move',k*((e.key==='ArrowRight')-(e.key==='ArrowLeft'))/W,k*((e.key==='ArrowDown')-(e.key==='ArrowUp'))/H,minW,minH);draw();
  });
  d.addEventListener('close',()=>{observer.disconnect();source.width=source.height=1});
  onSize();draw();apply.focus();
}
