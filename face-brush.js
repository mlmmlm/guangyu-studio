// Resolution-independent inverse displacement mesh. Each stroke edits the
// mesh, never a previously resampled photo. Frozen cells retain their vectors.
const FaceBrush=(()=>{
 const modes=['变形','重建','平滑','旋转','褶皱','膨胀','左推','冻结','解冻'];
 const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
 function safe(list){
   if(!Array.isArray(list))return [];
   let budget=8000;
   return list.slice(0,160).flatMap(s=>{
     if(!modes.includes(s?.mode)||!Array.isArray(s.pts)||![s.r,s.p,s.d].every(Number.isFinite))return [];
     const pts=s.pts.slice(0,Math.min(500,budget)).filter(t=>Array.isArray(t)&&Number.isFinite(t[0])&&Number.isFinite(t[1])).map(t=>[clamp(t[0]),clamp(t[1])]);
     budget-=pts.length;
     if(!pts.length)return [];
     const f=s.face,face=f&&[f.x,f.y,f.rx,f.ry].every(Number.isFinite)?{x:clamp(f.x),y:clamp(f.y),rx:clamp(f.rx,.005,1),ry:clamp(f.ry,.005,1)}:null;
     return [{mode:s.mode,r:clamp(s.r,.003,.33),p:clamp(s.p),d:clamp(s.d),pin:!!s.pin,face,pts}];
   });
 }
 function mesh(width,height){
   const scale=768/Math.max(width,height),W=Math.max(2,Math.round(width*scale)),H=Math.max(2,Math.round(height*scale)),stride=W+1,N=stride*(H+1);
   const X=new Float32Array(N),Y=new Float32Array(N),F=new Float32Array(N);
   let l=W,r=0,t=H,b=0;
   function stamp(s,x,y,dx,dy,gain){
     const rad=Math.max(2,s.r*768),mx=x*W,my=y*H;
     const a=Math.max(0,Math.floor(mx-rad)),c=Math.min(W,Math.ceil(mx+rad));
     const u=Math.max(0,Math.floor(my-rad)),v=Math.min(H,Math.ceil(my+rad));
     l=Math.min(l,a);r=Math.max(r,c);t=Math.min(t,u);b=Math.max(b,v);
     const kind=modes.indexOf(s.mode),face=s.face;
     for(let j=u;j<=v;j++)for(let i=a;i<=c;i++){
       const x=i-mx,y=j-my,q=(x*x+y*y)/(rad*rad);if(q>=1)continue;
       const n=j*stride+i,z=clamp((1-Math.sqrt(q))/(1-.64*s.d)),fall=z*z*(3-2*z);
       if(kind===7){F[n]=Math.max(F[n],fall);continue}
       if(kind===8){F[n]*=1-fall;continue}
       let f=fall*s.p*(1-F[n]);
       if(s.pin)f*=clamp(Math.min(i,j,W-i,H-j)/(.35*rad));
       if(face)f*=clamp((1.45-Math.hypot((i/W-face.x)/face.rx,(j/H-face.y)/face.ry))/.4);
       if(!f)continue;
       let ax=X[n],ay=Y[n];
       if(kind===0){ax-=dx*f;ay-=dy*f}
       if(kind===6){ax-=dy*f;ay+=dx*f}
       if(kind===1){const k=1-clamp(f*gain*2);ax*=k;ay*=k}
       if(kind===2&&i>0&&j>0&&i<W&&j<H){
         const h=Math.max(1,Math.min(i,j,W-i,H-j,Math.round(rad*.2))),z=h*stride;
         const avg=m=>(m[n-h]+m[n+h]+m[n-z]+m[n+z])*.25;
         const k=clamp(f*gain*2);ax+=(avg(X)-ax)*k;ay+=(avg(Y)-ay)*k;
       }
       if(kind===3){ax+=y*f*gain*.43;ay-=x*f*gain*.43}
       if(kind===4||kind===5){const k=(kind===4?1:-1)*f*gain*.40;ax+=x*k;ay+=y*k}
       X[n]=clamp(ax,Math.max(-i,-W*.18),Math.min(W-i,W*.18));
       Y[n]=clamp(ay,Math.max(-j,-H*.18),Math.min(H-j,H*.18));
     }
   }
   function step(s,k){
     const [x,y]=s.pts[k];
     if(!k){if(s.mode!=='变形'&&s.mode!=='左推')stamp(s,x,y,0,0,1);return}
     const [px,py]=s.pts[k-1],dx=(x-px)*W,dy=(y-py)*H,dist=Math.hypot(dx,dy);
     if(dist<.001)return;
     const count=Math.min(96,Math.ceil(dist/Math.max(1,s.r*768*.19)));
     for(let j=1;j<=count;j++)stamp(s,px+(x-px)*j/count,py+(y-py)*j/count,dx/count,dy/count,dist/(s.r*768*count));
   }
   function bounds(w,h){
     const x=Math.max(0,Math.floor((l-2)*w/W)),y=Math.max(0,Math.floor((t-2)*h/H));
     return {x,y,w:Math.min(w,Math.ceil((r+2)*w/W))-x,h:Math.min(h,Math.ceil((b+2)*h/H))-y};
   }
   function paint(ctx,source,show=false){
     const {width:w,height:h}=ctx.canvas,box=bounds(w,h);
     if(box.w<=0||box.h<=0)return;
     const {x:left,y:top,w:bw,h:bh}=box;
     const im=ctx.createImageData(bw,bh),out=im.data,src=source.data;
     for(let y=top,n=0;y<top+bh;y++)for(let x=left;x<left+bw;x++,n+=4){
       const gx=x*W/w,gy=y*H/h,i=gx|0,j=gy|0,tx=gx-i,ty=gy-j,k=i+j*stride;
       const mix=m=>(m[k]*(1-tx)+m[k+1]*tx)*(1-ty)+(m[k+stride]*(1-tx)+m[k+stride+1]*tx)*ty;
       const sx=clamp(x+mix(X)*w/W,0,w-1),sy=clamp(y+mix(Y)*h/H,0,h-1);
       const a=sx|0,b=sy|0,fx=sx-a,fy=sy-b,p=(b*w+a)*4,q=a<w-1?p+4:p,off=b<h-1?w*4:0;
       const m=show?mix(F)*.55:0;
       for(let ch=0;ch<4;ch++){
         const u=p+ch,v=q+ch;
         const color=(src[u]*(1-fx)+src[v]*fx)*(1-fy)+(src[u+off]*(1-fx)+src[v+off]*fx)*fy;
         out[n+ch]=m&&ch<3?color*(1-m)+(ch?46:255)*m:color;
       }
     }
     ctx.putImageData(im,left,top);
   }
   const replay=list=>{for(const s of list)for(let k=0;k<s.pts.length;k++)step(s,k)};
   return {step,replay,paint,bounds,X,Y,F,W,H};
 }
 return {mesh,safe,modes};
})();
if(typeof module!=='undefined')module.exports=FaceBrush;

if(typeof document!=='undefined'){
 const priorImage=renderImage;
 renderImage=function(c,img,s,limit=0,raw=false){
   priorImage(c,img,s,limit,raw);
   if(raw||!s.faceBrush?.length)return;
   const mesh=FaceBrush.mesh(c.width,c.height),ctx=c.getContext('2d',{willReadFrequently:true});
   mesh.replay(s.faceBrush);mesh.paint(ctx,ctx.getImageData(0,0,c.width,c.height));
 };
 const priorSafe=safeSettings;
 safeSettings=function(s){
   const out=priorSafe(s),list=FaceBrush.safe(s?.faceBrush);
   if(list.length)out.faceBrush=list;
   return out;
 };
 document.querySelector('[data-tool="warp"]').onclick=()=>openFaceBrush(false);
 searchEntries.push(['液化 手动推脸 变形 冻结 解冻',()=>openFaceBrush(true)]);
}

async function openFaceBrush(focus=true){
 const i=current();if(!i){toast('请先打开照片');return}
 const s=i.settings;
 if(focus&&(!s.aiFaces?.length||s.aiGeometry!==aiGeometry(s))){
   await aiAnalyze(i);if(current()!==i||i.settings!==s)return;
 }
 if(document.querySelector('dialog[open]'))return;
 const face=s.aiGeometry===aiGeometry(s)?s.aiFaces?.[s.personIndex||0]?.face:null;
 const {d,body}=cpModal(focus?'手动推脸':'液化');d.classList.add('repair-dialog','gy-liquify');
 const area=el(body,'div','repair-stage'),wrap=el(area,'div','gy-brush-wrap');
 const src=newCanvas(1,1),base={...s,faceBrush:[]};
 if(aiImageCache.has(s))aiImageCache.set(base,aiImageCache.get(s));
 renderImage(src,i.img,base,1920);
 const w=src.width,h=src.height,view=newCanvas(w,h);wrap.append(view);
 const ctx=view.getContext('2d',{willReadFrequently:true}),pixels=src.getContext('2d').getImageData(0,0,w,h);
 const circle=el(wrap,'div','gy-brush-circle');circle.hidden=true;
 const side=el(body,'aside','repair-settings'),bar=el(side,'div','repair-tools');
 const prop=el(side,'section','repair-card'),history=el(side,'section','repair-card');
 function page(hist){prop.hidden=hist;history.hidden=!hist;props.classList.toggle('active',!hist);histBtn.classList.toggle('active',hist)}
 const props=button(bar,'属性',()=>page(false)),histBtn=button(bar,'历史',()=>page(true));page(false);
 const title=el(prop,'strong','','液化属性'),grid=el(prop,'div','gy-brush-options');
 let method='变形',list=FaceBrush.safe(s.faceBrush),redo=[],mesh=FaceBrush.mesh(w,h),stroke=null,raf=0,id,comparing=false;
 const full=Math.max(...Object.values(geometrySize(i.img,s))),sizeMax=Math.max(1,Math.floor(full*.66)),sizeMin=Math.max(1,Math.ceil(full*.006));
 for(const name of FaceBrush.modes){
   const b=button(grid,name,()=>{
     method=name;for(const child of grid.children)child.classList.toggle('active',child===b);
     if(name==='冻结'||name==='解冻'){show.checked=true;redraw()}
   },name===method);
   b.setAttribute('aria-label',name);
 }
 function slider(name,min,max,val){
   const group=el(prop,'div','gy-brush-range');el(group,'span','',name);
   const num=el(group,'input'),r=el(group,'input');
   num.type='number';r.type='range';
   for(const a of [num,r]){a.min=min;a.max=max;a.value=val;a.setAttribute('aria-label',name+(a===num?'数值':''))}
   r.oninput=()=>num.value=r.value;num.onchange=()=>{r.value=num.value;num.value=r.value};
   return r;
 }
 const size=slider('大小',sizeMin,sizeMax,Math.min(sizeMax,focus&&face?Math.round(face.rx*w*full/Math.max(w,h)*.7):700));
 const density=slider('密度',0,100,25),pressure=slider('压力',1,100,25);
 const pin=cpCheck(prop,'固定边缘',true,()=>{}),show=cpCheck(prop,'显示蒙版',true,()=>redraw());
 cpCheck(prop,'显示参考线',false,v=>wrap.classList.toggle('guides-on',v));
 const lock=cpCheck(prop,'AI 限定当前人脸',!!(face&&focus),()=>{});lock.disabled=!face;
 const zoomBar=el(side,'div','repair-tools');
 let zoomed=focus&&!!face;
 button(zoomBar,'适合',()=>{zoomed=false;resize()});
 button(zoomBar,face?'定位人脸':'放大',()=>{zoomed=true;resize()});
 function resize(){
   const W=area.clientWidth,H=area.clientHeight,scale=Math.min(W/w,H/h);
   const a=zoomed?Math.max(scale,face?Math.min(W/(face.rx*w*2.95),H/(face.ry*h*2.8)):scale*2):scale;
   wrap.style.width=w*a+'px';wrap.style.height=h*a+'px';
   area.scrollTo((face?.x??.5)*w*a-W/2,(face?.y??.5)*h*a-H/2);
 }
 const ro=new ResizeObserver(resize);ro.observe(area);
 const info=el(side,'p','repair-note',face?'拖动轮廓推脸。冻结区显示为红色。按住 ～ 对比，Esc 取消。':'未定位到人脸，可自由液化。红色区域已冻结。');
 const ops=el(side,'div','repair-tools');
 const undo=button(ops,'撤销',()=>{if(list.length&&!stroke){redo.push(list.pop());replay()}});
 const again=button(ops,'重做',()=>{if(redo.length&&!stroke){list.push(redo.pop());replay()}});
 button(ops,'全部重建',()=>{if(!stroke){redo=list.slice().reverse();list=[];replay()}});
 const compare=button(ops,'按住对比',()=>{});
 const before=v=>{comparing=v;redraw(true)};
 compare.onpointerdown=e=>{compare.setPointerCapture(e.pointerId);before(true)};
 compare.onpointerup=compare.onlostpointercapture=compare.onpointercancel=()=>before(false);
 const end=el(side,'div','repair-tools');button(end,'取消',()=>d.close());
 button(end,'确定',()=>{
   if(current()!==i||i.settings!==s||stroke)return;
   const result=FaceBrush.safe(list);
   if(JSON.stringify(result)!==JSON.stringify(FaceBrush.safe(s.faceBrush))){
     snapshot(i);if(result.length)s.faceBrush=result;else delete s.faceBrush;
     clearPreset(i);mode='edit';tool='hand';d.close();refresh();
   }else d.close();
 },false).className='primary';
 function redraw(reset=false){
   cancelAnimationFrame(raf);raf=0;
   if(reset||comparing)ctx.drawImage(src,0,0);
   if(!comparing)mesh.paint(ctx,pixels,show.checked);
 }
 function update(){
   undo.disabled=!list.length;again.disabled=!redo.length;
   history.replaceChildren();el(history,'strong','','液化历史 · '+list.length);
   if(!list.length)el(history,'span','','暂无笔触');
   list.forEach((v,n)=>button(history,(n+1)+'   '+v.mode+'    '+Math.round(v.r*2*full)+' px',()=>{
     if(stroke)return;while(list.length>n+1)redo.push(list.pop());replay();
   }));
 }
 function replay(){mesh=FaceBrush.mesh(w,h);mesh.replay(list);redraw(true);update()}
 function mark(e){
   const r=view.getBoundingClientRect();if(!r.width||!r.height)return;
   const x=proClamp((e.clientX-r.left)/r.width),y=proClamp((e.clientY-r.top)/r.height);
   const diam=+size.value/full*Math.max(r.width,r.height);
   Object.assign(circle.style,{left:x*100+'%',top:y*100+'%',width:diam+'px',height:diam+'px'});circle.hidden=false;
   if(!stroke||id!==e.pointerId||stroke.pts.length>=500)return;
   const p=stroke.pts.at(-1);if(p&&Math.hypot((p[0]-x)*w,(p[1]-y)*h)<.55)return;
   stroke.pts.push([x,y]);mesh.step(stroke,stroke.pts.length-1);
   if(!raf)raf=requestAnimationFrame(()=>redraw());
 }
 view.onpointerdown=e=>{
   if(e.button!==0||stroke||comparing)return;
   if(list.length>=160||list.reduce((a,v)=>a+v.pts.length,0)>7500){info.textContent='已达笔触上限，请撤销部分笔触后再试';return}
   id=e.pointerId;view.setPointerCapture(id);
   stroke={mode:method,r:+size.value/(2*full),p:+pressure.value/100,d:+density.value/100,pin:pin.checked,face:lock.checked?face:null,pts:[]};mark(e);
 };
 view.onpointermove=mark;view.onpointerleave=()=>circle.hidden=true;
 view.onpointerup=e=>{
   if(!stroke||id!==e.pointerId)return;mark(e);
   if(stroke.pts.length>1||!['变形','左推'].includes(stroke.mode)){list.push(stroke);redo=[]}
   stroke=null;redraw();update();
 };
 view.onlostpointercapture=view.onpointercancel=e=>{if(stroke&&id===e.pointerId){stroke=null;replay()}};
 d.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.code==='Backquote')before(true);
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?again:undo).click()}
   if(e.key==='['||e.key===']'){size.value=+size.value*(e.key==='['?.9:1.1);size.oninput()}
 });
 d.addEventListener('keyup',e=>{if(e.code==='Backquote')before(false)});
 d.addEventListener('close',()=>{ro.disconnect();cancelAnimationFrame(raf);src.width=view.width=1});
 replay();resize();
}
