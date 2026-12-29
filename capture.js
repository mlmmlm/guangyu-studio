// Camera frames are local. Transfer folders are provided by the camera's own utility or FTP receiver.
const liveVideo=document.createElement('video'),guideImage=document.createElement('img');
liveVideo.autoplay=true;liveVideo.muted=true;liveVideo.playsInline=true;
const cameraState={type:'有线联机',effect:'同步上一张',prefix:'光屿',counter:1,autopick:false,latest:true,rename:false,preset:'',show:true,angle:0,scale:100,opacity:50,x:0,y:0};
const watched=new Map();let cameraQueue=Promise.resolve(),captureEpoch=0;
function stopCamera(){
  captureEpoch++;document.querySelector(".gy-empty-camera")?.remove();
  liveVideo.srcObject?.getTracks().forEach(t=>t.stop());liveVideo.srcObject=null;
  for(const slot of watched.keys())window.cameraBridge?.stop(slot);watched.clear();
  liveVideo.remove();guideImage.remove();
}
function captureScreen(){return screenName==='editor'&&rail==='camera'}
async function enterCapture(){
  if(!captureScreen()){
    if(items.length&&await saveNow()===false)return;
    if(items.length&&projectKind!=='联机'){releasePhotos();refresh()}
    projectKind='联机';projectName||='联机拍摄 '+new Date().toLocaleDateString('zh-CN');
  }
  setScreen('editor');document.body.dataset.phone='camera';setRail('camera');renderFilm();updateButtons();
}
function mobilePhoto(){
  const input=document.createElement('input');input.type='file';input.accept='image/*';input.capture='environment';
  input.onchange=()=>{if(input.files[0]){if(captureScreen())enqueueCapture(input.files[0]);else receiveFiles([input.files[0]],true)}};
  input.click();
}
function enqueueCapture(file){
  const epoch=captureEpoch;
  cameraQueue=cameraQueue.then(async()=>{
    if(!captureScreen()||epoch!==captureEpoch)return;
    const prev=current(),last=items.length,from=active;
    await libraryImportBase([file]);if(items.length<=last)return;
    const i=items.at(-1);
    if(cameraState.rename)i.name=cameraState.prefix+'-'+String(cameraState.counter++).padStart(4,'0')+'.'+file.name.split('.').pop();
    if(cameraState.effect==='同步上一张'&&prev){
      const {aiFaces,aiBody,aiGeometry,people,aiMaskStrokes,spots,warps,faceBrush,erase,repairs,masks,...settings}=prev.settings;
      i.settings=safeSettings({...clone(settings),spots:[]});
    }
    if(cameraState.effect==='预设'){
      const p=[...builtins,...personal].find(p=>p.id===cameraState.preset);if(p)applyPreset(p);
    }
    if(cameraState.autopick)await reviewPhoto(i,items.slice(0,-1).map(v=>reviews.get(v)).filter(Boolean));
    if(!cameraState.latest&&prev)active=from;
    selected=new Set([active]);refresh(true);
    toast('已接收 '+i.name+' '+(reviews.get(i)?.issues.join(' · ')||''));
  }).catch(()=>toast('接收失败，请检查照片格式'));
}
window.cameraBridge?.onPhoto(({slot,name,bytes,error})=>{
  if(!captureScreen()||!watched.has(slot))return;
  if(error){toast(error);return}
  const ext=name.split('.').pop().toLowerCase();enqueueCapture(new File([bytes],name,{type:'image/'+(ext==='jpg'?'jpeg':ext)}));
});
async function connectFolder(slot){
  if(!window.cameraBridge){toast('自动接收目录请使用光屿桌面版');return}
  if(watched.has(slot)){window.cameraBridge.stop(slot);watched.delete(slot)}
  else try{
    const name=await window.cameraBridge.folder(slot);if(!name)return;
    if(!captureScreen()){window.cameraBridge.stop(slot);return}watched.set(slot,name);
  }catch{toast('无法打开接收目录')}
  renderPanel();
}
async function connectVideo(deviceId){
  const epoch=captureEpoch;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:3840},height:{ideal:2160},...(deviceId?{deviceId:{exact:deviceId}}:{facingMode:{ideal:'environment'}})}});
    if(epoch!==captureEpoch||!captureScreen()){stream.getTracks().forEach(t=>t.stop());return}
    liveVideo.srcObject?.getTracks().forEach(t=>t.stop());liveVideo.srcObject=stream;renderPanel();await liveVideo.play();
  }catch{toast('没有可用相机或未获相机权限，请检查设备或使用接收目录')}
}
function takeFrame(){
  if(!liveVideo.videoWidth)return;
  const c=document.createElement('canvas');c.width=liveVideo.videoWidth;c.height=liveVideo.videoHeight;
  c.getContext('2d').drawImage(liveVideo,0,0);
  c.toBlob(b=>{if(b)enqueueCapture(new File([b],'IMG_'+Date.now()+'.jpg',{type:'image/jpeg'}))},'image/jpeg',.98);
}
function positionGuide(){
  const s=cameraState;guideImage.hidden=!s.show||!guideImage.src;
  guideImage.style.opacity=s.opacity/100;guideImage.style.transform='translate('+s.x+'%,'+s.y+'%) rotate('+s.angle+'deg) scale('+s.scale/100+')';
}
function capturePanel(p){
  document.querySelector('.gy-empty-camera')?.remove();
  if(!items.length&&!liveVideo.srcObject){
    const blank=cpRow($('drop'),'gy-empty-camera');const icon=el(blank,'div');icon.dataset.icon='camera';paintIcons(blank);
    el(blank,'span','','等待接收照片');el(blank,'small','','连接相机或选择接收目录');
  }
  const s=cameraState;p.replaceChildren();$('drop').append(liveVideo,guideImage);liveVideo.className='gy-video';liveVideo.hidden=!liveVideo.srcObject;guideImage.className='gy-overlay';positionGuide();
  const row=cpRow(p,'gy-camera-tabs');
  for(const name of ['有线联机','无线联机','FTP联机'])button(row,name,()=>{s.type=name;renderPanel()},s.type===name);
  const b=studioCard(p,'联机信息');
  cpNote(b,s.type==='有线联机'?'连接系统可识别的视频相机，或接收相机软件保存的照片。':s.type==='无线联机'?'先在相机无线传输软件中指定保存目录，再在这里选择同一目录。':'请先配置 FTP 接收软件，再选择其照片保存目录。光屿不会开启网络端口。');
  if(s.type==='有线联机'){
    const row=cpRow(b);
    if(liveVideo.srcObject){
      button(row,'拍摄',takeFrame).className='primary';
      button(row,'关闭预览',()=>{liveVideo.srcObject.getTracks().forEach(t=>t.stop());liveVideo.srcObject=null;renderPanel()});
      navigator.mediaDevices.enumerateDevices().then(devices=>{
        const list=devices.filter(d=>d.kind==='videoinput');if(!list.length||!b.isConnected)return;
        const sel=studioSelect(b,'相机',list.map((d,j)=>d.label||'相机 '+(j+1)),Math.max(0,list.findIndex(d=>d.deviceId===liveVideo.srcObject?.getVideoTracks()[0].getSettings().deviceId)),n=>connectVideo(list[n].deviceId));sel.title='选择视频设备';
      }).catch(()=>{});
      cpNote(b,'拍摄保存当前视频帧，分辨率取决于设备的视频输出。');
    }else action(row,'连接相机',()=>connectVideo(),'camera');
  }
  if(window.cameraBridge)for(const slot of [0,1])button(b,watched.has(slot)?'断开 '+watched.get(slot):'选择机位 '+(slot+1)+' 接收目录',()=>connectFolder(slot));
  else cpNote(b,'自动监听接收目录仅桌面客户端提供。可手动导入相机照片。');
  button(b,'导入照片',()=>{
    const input=document.createElement('input');input.type='file';input.multiple=true;input.accept=$('file').accept;
    input.onchange=()=>Array.from(input.files).forEach(enqueueCapture);input.click();
  });
  if(compact.matches)button(b,'系统相机',mobilePhoto);
  const prefs=studioCard(p,'拍摄效果设置');
  cpCheck(prefs,'开启 AI 挑图',s.autopick,v=>s.autopick=v);
  cpCheck(prefs,'定位到最新',s.latest,v=>s.latest=v);
  selectBox(prefs,'下一张照片效果',['同步上一张','预设','无效果'],s.effect,v=>{s.effect=v;renderPanel()});
  if(s.effect==='预设'){
    const all=[...builtins,...personal];s.preset||=all[0].id;
    studioSelect(prefs,'应用预设',all.map(p=>p.name),all.findIndex(p=>p.id===s.preset),j=>s.preset=all[j].id);
  }
  const store=studioCard(p,'拍摄存储位置');cpNote(store,'新增照片保存在本机项目中。相机接收目录里的原件保持不变。');
  button(store,'备份拍摄项目',saveProject).disabled=!items.length;
  const box=studioCard(p,'叠加层设置',!!guideImage.src);
  const file=el(box,'input');file.type='file';file.accept='image/*';
  const load=f=>{if(!f?.type.startsWith('image/'))return;if(guideImage.src)URL.revokeObjectURL(guideImage.src);guideImage.src=URL.createObjectURL(f);s.show=true;renderPanel()};
  file.onchange=()=>load(file.files[0]);box.ondragover=e=>e.preventDefault();box.ondrop=e=>{e.preventDefault();load(e.dataTransfer.files[0])};
  cpCheck(box,'显示叠加层',s.show,v=>{s.show=v;positionGuide()});
  for(const [k,t,min,max] of [['angle','旋转',-180,180],['scale','大小',10,250],['opacity','不透明度',0,100],['x','水平位置',-100,100],['y','垂直位置',-100,100]])
    control(box,'overlay-'+k,t,min,max,s[k],v=>{s[k]=v;positionGuide()},false);
  const names=studioCard(p,'照片命名格式',s.rename);
  cpCheck(names,'自定义名称 · 计数器',s.rename,v=>s.rename=v);
  const prefix=el(names,'input','gy-text');prefix.value=s.prefix;prefix.maxLength=48;prefix.onchange=()=>s.prefix=prefix.value.trim()||'光屿';
  const count=el(names,'input','gy-text');count.type='number';count.min=1;count.value=s.counter;count.onchange=()=>s.counter=Math.max(1,Math.floor(+count.value)||1);
}
railNames.camera='联机拍摄';
const cameraButton=action(document.querySelector('.workspace>.rail'),'联机',enterCapture,'camera');cameraButton.dataset.rail='camera';
const baseCapturePanel=renderPanel;
renderPanel=function(){
  if(rail!=='camera'&&(watched.size||liveVideo.parentNode))stopCamera();
  baseCapturePanel();
  if(rail==='camera'&&screenName==='editor')capturePanel($('panel'));
  if(screenName==='gallery')$('galleryOpen').classList.add('active');
};
beginLibrary();
