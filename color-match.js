// Reference colour matching (tone and chroma statistics) and colour presets.
function matchStats(d){
  const s=[0,0,0],q=[0,0,0];let n=0;
  for(let i=0;i<d.length;i+=4){
    const y=.299*d[i]+.587*d[i+1]+.114*d[i+2],v=[y,(d[i+2]-y)*.564,(d[i]-y)*.713];
    for(let k=0;k<3;k++){s[k]+=v[k];q[k]+=v[k]*v[k]}n++;
  }
  return s.map((t,k)=>[t/n,Math.sqrt(Math.max(0,q[k]/n-(t/n)**2))]);
}
function smallPixels(source){
  const c=document.createElement('canvas');c.width=c.height=128;
  const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(source,0,0,128,128);return x.getImageData(0,0,128,128).data;
}
function safeMatch(m){
  if(!m||!Array.isArray(m.stats)||m.stats.length!==3||!m.stats.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return null;
  return {stats:m.stats,amount:Math.max(0,Math.min(100,Number(m.amount)||0)),skin:m.skin!==false};
}
function applyMatch(c,m){
  const from=matchStats(smallPixels(c)),to=m.stats,a=m.amount/100;
  const gain=from.map((p,k)=>Math.max(.6,Math.min(k?1.8:1.4,to[k][1]/Math.max(1,p[1]))));
  const x=c.getContext('2d',{willReadFrequently:true}),im=x.getImageData(0,0,c.width,c.height),d=im.data;
  for(let i=0;i<d.length;i+=4){
    const r=d[i],g=d[i+1],b=d[i+2],y=.299*r+.587*g+.114*b,u=(b-y)*.564,v=(r-y)*.713;
    // Soft weight for skin chroma so faces do not take on the reference cast.
    const skin=m.skin?Math.max(0,1-Math.hypot((u+22)/28,(v-24)/26)):0,k=a*(1-.65*Math.min(1,skin*2));
    const Y=y+((y-from[0][0])*gain[0]+to[0][0]-y)*a*.8;
    const U=u+((u-from[1][0])*gain[1]+to[1][0]-u)*k,V=v+((v-from[2][0])*gain[2]+to[2][0]-v)*k;
    d[i]=Y+1.403*V;d[i+1]=Y-.344*U-.714*V;d[i+2]=Y+1.773*U;
  }
  x.putImageData(im,0,0);
}
builtins.push(
  makePreset('c1','日系青空','色彩',{brightness:10,contrast:-10,shadows:18,warmth:-10,saturation:-8,blueHue:-18,greenSat:-25,fade:10}),
  makePreset('c2','奶油肌','色彩',{brightness:9,warmth:9,contrast:-8,highlights:-10,orangeLum:22,orangeSat:-12,fade:8}),
  makePreset('c3','森系绿意','色彩',{greenHue:22,greenSat:-18,yellowHue:12,contrast:8,warmth:-4,shadows:10}),
  makePreset('c4','港风复古','色彩',{warmth:14,tint:-6,contrast:18,saturation:8,greenHue:30,redSat:15,fade:14}),
  makePreset('c5','青橙电影','色彩',{contrast:16,blueHue:-35,cyanSat:18,orangeSat:14,greenSat:-35,shadows:6}),
  makePreset('c6','莫兰迪灰','色彩',{saturation:-28,contrast:-12,fade:28,brightness:4}),
  makePreset('c7','落日金辉','色彩',{warmth:34,tint:6,highlights:-8,contrast:10,yellowHue:-15,vivid:14}),
  makePreset('c8','冷白通透','色彩',{warmth:-14,brightness:11,contrast:8,yellowSat:-30,orangeLum:14})
);
const renderBeforeMatch=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){renderBeforeMatch(c,img,s,limit,raw);if(!raw&&s.match?.amount)applyMatch(c,s.match)};
const safeBeforeMatch=safeSettings;
safeSettings=function(s){const out=safeBeforeMatch(s),m=safeMatch(s?.match);if(m)out.match=m;return out};
const matchInput=document.createElement('input');matchInput.type='file';matchInput.hidden=true;document.body.append(matchInput);
matchInput.onchange=async()=>{
  let f=matchInput.files[0];matchInput.value='';const i=current();if(!f||!i)return;
  try{
    if(/\.tiff?$/i.test(f.name))f=await convertTiff(f);else if(/\.(heic|heif|hif)$/i.test(f.name))f=await convertHeif(f);else if(RAW_EXT.test(f.name))f=await convertRaw(f);
    const url=URL.createObjectURL(f),img=await loadImage(url);URL.revokeObjectURL(url);
    snapshot(i);i.settings.match={stats:matchStats(smallPixels(img)),amount:75,skin:true};clearPreset(i);mode='edit';renderPanel();schedule();toast('已追色，可调节强度');
  }catch{toast('参考图无法读取')}
};
const panelBeforeMatch=renderPanel;
renderPanel=function(){
  panelBeforeMatch();if(rail!=='color')return;
  const i=current(),box=document.createElement('details');box.className='feature-card';box.open=true;
  const title=document.createElement('summary');title.textContent='AI 追色与色彩预设';
  const body=document.createElement('div');body.className='feature-body';box.append(title,body);$('panel').prepend(box);
  if(!i){sectionNote(body,'请先导入照片。');return}
  const m=i.settings.match;
  toolButtons(body,[['选择参考图追色',()=>{matchInput.accept=$('file').accept;matchInput.click()}],
    ...(m?[['取消追色',()=>{snapshot();delete i.settings.match;renderPanel();schedule()}]]:[])]);
  if(m){
    control(body,'match-amount','追色强度',0,100,m.amount,v=>{const s=current().settings;s.match={...s.match,amount:v};mode='edit'});
    const l=document.createElement('label');l.className='fine-link';const check=document.createElement('input');check.type='checkbox';check.checked=m.skin;
    check.onchange=()=>{snapshot();i.settings.match={...i.settings.match,skin:check.checked};schedule()};l.append(check,'保护肤色');body.append(l);
  }
  const grid=document.createElement('div');grid.className='color-grid';body.append(grid);
  for(const p of builtins.filter(p=>p.category==='色彩')){
    const b=document.createElement('button');b.textContent=p.name;b.className=i.presetId===p.id?'active':'';b.onclick=()=>{applyPreset(p);renderPanel()};grid.append(b);
  }
};
const syncBeforeMatch=$('sync').onclick;
$('sync').onclick=()=>{
  const src=current();if(!src)return;const m=src.settings.match;syncBeforeMatch();
  for(const n of selected){const i=items[n];if(!i||i===src)continue;if(m)i.settings.match={...m};else delete i.settings.match}
  schedule();
};
renderPresets(true);renderPanel();schedule();
