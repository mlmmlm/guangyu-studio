// Additional workspace tools and tonal controls.
Object.assign(iconPaths,{
  defringe:'<path d="m5 16 10-13 5 3-8 15H6z"/><path d="m5 16 7 5"/>',
  patch:'<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 2"/><path d="M8 12h8m-4-4v8"/>'
});
const extraTools=document.createElement('div');extraTools.className='workspace-tool-extras';
const defringeBox=document.createElement('div');defringeBox.className='tool-popover';defringeBox.hidden=true;
document.querySelector('.canvas-wrap').append(defringeBox);
function workspaceTool(icon,name,action){
  const b=document.createElement('button');b.title=name;b.innerHTML='<i data-icon="'+icon+'"></i><span>'+name+'</span>';
  b.onclick=action;extraTools.append(b);paintIcons(b);return b;
}
function openDefringe(){
  const i=current();if(!i)return;
  defringeBox.hidden=!defringeBox.hidden;
  if(defringeBox.hidden)return;
  defringeBox.replaceChildren();const title=document.createElement('strong');title.textContent='祛边';defringeBox.append(title);
  control(defringeBox,'defringe','彩边抑制',0,100,i.settings.defringe||0,v=>{
    const cur=current();if(!cur)return;cur.settings.defringe=v;clearPreset(cur);mode='edit';
  });
  button(defringeBox,'关闭',()=>defringeBox.hidden=true);
}
workspaceTool('defringe','祛边',openDefringe);
workspaceTool('patch','修补',()=>{
  if(!current())return;tool='erase';mode='edit';eraseSize=Number($('brushSize').value)/1.5;
  updateButtons();toast('涂抹需要修补的区域，松手后进行局部填补');
});
workspaceTool('spark','AI点修',()=>{
  if(current())openRepair(true);
});
const toolbar=$('toolBar');
toolbar.insertBefore(extraTools,toolbar.querySelector('[data-tool="warp"]'));
toolbar.append(eraseButton);
const renderBeforeDefringe=renderImage;
function suppressFringe(c,amount){
  if(!amount)return;
  const w=c.width,h=c.height;if(w<3||h<3)return;
  const ctx=c.getContext('2d',{willReadFrequently:true}),im=ctx.getImageData(0,0,w,h),d=im.data,src=new Uint8ClampedArray(d);
  const strength=Math.max(0,Math.min(100,amount))/100;
  const lum=n=>.2126*src[n]+.7152*src[n+1]+.0722*src[n+2];
  for(let y=1;y<h-1;y++)for(let x=1,n=(y*w+1)*4;x<w-1;x++,n+=4){
    const r=src[n],g=src[n+1],b=src[n+2],v=lum(n),neighbors=[n-4,n+4,n-w*4,n+w*4];
    const edge=Math.max(...neighbors.map(k=>Math.abs(lum(k)-v)));
    if(edge<18)continue;
    const purple=Math.max(0,(r+b)/2-g-8),green=Math.max(0,g-(r+b)/2-10);
    if(!purple&&!green)continue;
    const near=Math.min(...neighbors.map(k=>Math.abs((src[k]+src[k+2])/2-src[k+1])));
    const excess=Math.max(0,Math.max(purple,green)-near*.65);
    const k=strength*Math.min(1,(edge-18)/45)*Math.min(1,excess/35)*.8;
    d[n]=r+(v-r)*k;d[n+1]=g+(v-g)*k;d[n+2]=b+(v-b)*k;
  }
  ctx.putImageData(im,0,0);
}
renderImage=function(c,img,s,limit=0,raw=false){renderBeforeDefringe(c,img,s,limit,raw);if(!raw)suppressFringe(c,s.defringe)};
const safeBeforeDefringe=safeSettings;
safeSettings=function(s){const out=safeBeforeDefringe(s);out.defringe=Math.max(0,Math.min(100,+s?.defringe||0));return out};
const syncBeforeDefringe=$('sync').onclick;
$('sync').onclick=()=>{const src=current();syncBeforeDefringe();if(src)for(const n of selected)if(items[n]&&items[n]!==src)items[n].settings.defringe=src.settings.defringe||0;schedule()};
const panelBeforeDefringe=renderPanel;
renderPanel=function(){
  panelBeforeDefringe();
  if(rail!=='image')return;
  const box=document.createElement('details');box.className='feature-card';const title=document.createElement('summary');title.textContent='镜头彩边';
  const body=document.createElement('div');body.className='feature-body';box.append(title,body);$('panel').prepend(box);
  control(body,'image-defringe','彩边抑制',0,100,current()?.settings.defringe||0,v=>{const i=current();if(i){i.settings.defringe=v;clearPreset(i);mode='edit'}});
};
const collapseTools=document.createElement('button');collapseTools.className='collapse-tools';collapseTools.title='收起工具栏';
collapseTools.setAttribute('aria-label','收起工具栏');collapseTools.setAttribute('aria-expanded','true');collapseTools.textContent='‹';
const toolsBar=document.querySelector('.canvas-tools');toolsBar.prepend(collapseTools);
collapseTools.onclick=()=>{
  const collapsed=toolsBar.classList.toggle('collapsed');collapseTools.textContent=collapsed?'›':'‹';
  collapseTools.title=collapsed?'展开工具栏':'收起工具栏';collapseTools.setAttribute('aria-label',collapseTools.title);
  collapseTools.setAttribute('aria-expanded',String(!collapsed));fitCanvas();schedule();
};
const buttonsBeforeWorkspaceTools=updateButtons;
updateButtons=function(){
  buttonsBeforeWorkspaceTools();
  if(tool==='erase'){
    $('brushControl').hidden=false;$('modeBadge').textContent='局部填补 · 涂抹区域';
  }
};
$('brushSize').addEventListener('input',()=>{if(tool==='erase')eraseSize=Number($('brushSize').value)});
const fitBeforeWorkspaceTools=fitCanvas;
fitCanvas=function(){
  fitBeforeWorkspaceTools();
  const i=current();if(!i)return;
  const option=$('zoom').querySelector('option[value="fit"]');
  if(option)option.textContent=Math.round(previewFitScale()*100)+'%';
  $('zoom').title=zoom==='fit'?'适应画布':'缩放比例';
};
