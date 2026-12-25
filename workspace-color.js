// Color workspace controls for levels and tonal color grading.
const colorDefaults=()=>({black:0,white:100,gamma:50,shadowHue:0,shadowSat:0,shadowLum:0,midHue:0,midSat:0,midLum:0,highHue:0,highSat:0,highLum:0,globalHue:0,globalSat:0,globalLum:0,mix:50,balance:0});
function safeColorWork(v){
  const out=colorDefaults();
  for(const k of Object.keys(out))if(Number.isFinite(v?.[k]))out[k]=Math.max((k==='balance'||k.endsWith('Lum'))?-100:0,Math.min(k.endsWith('Hue')?360:100,v[k]));
  return out;
}
function applyColorWork(c,v){
  const s=safeColorWork(v);
  if(s.black===0&&s.white===100&&s.gamma===50&&!s.shadowSat&&!s.midSat&&!s.highSat&&!s.globalSat&&!s.shadowLum&&!s.midLum&&!s.highLum&&!s.globalLum)return;
  const w=c.width,h=c.height,ctx=c.getContext('2d',{willReadFrequently:true}),im=ctx.getImageData(0,0,w,h),d=im.data;
  const low=s.black*2.55,high=Math.max(low+1,s.white*2.55),gamma=Math.pow(2,(50-s.gamma)/50);
  const hue=(angle)=>{const t=(angle%360)/60,x=1-Math.abs(t%2-1);return t<1?[1,x,0]:t<2?[x,1,0]:t<3?[0,1,x]:t<4?[0,x,1]:t<5?[x,0,1]:[1,0,x]};
  const tones=[hue(s.shadowHue),hue(s.midHue),hue(s.highHue)].map(rgb=>{const l=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];return rgb.map(v=>v-l)});
  const amounts=[s.shadowSat,s.midSat,s.highSat].map(v=>v*.55);
  const lumAmounts=[s.shadowLum,s.midLum,s.highLum];
  const global=hue(s.globalHue),gl=.2126*global[0]+.7152*global[1]+.0722*global[2];
  for(let n=0;n<d.length;n+=4){
    let rgb=[d[n],d[n+1],d[n+2]].map(v=>255*Math.pow(Math.max(0,Math.min(1,(v-low)/(high-low))),gamma));
    const l=(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2])/255;
    const shifted=Math.max(0,Math.min(1,l-s.balance/400));
    const spread=.5+s.mix/100;
    const weights=[Math.max(0,1-2*shifted/spread),Math.max(0,1-Math.abs(2*shifted-1)/spread),Math.max(0,1-2*(1-shifted)/spread)];
    for(let k=0;k<3;k++)d[n+k]=rgb[k]+tones.reduce((a,t,j)=>a+t[k]*amounts[j]*weights[j],0)+(global[k]-gl)*s.globalSat*.55+weights.reduce((a,v,j)=>a+v*lumAmounts[j]*.6,0)+s.globalLum*.6;
  }ctx.putImageData(im,0,0);
}
const renderBeforeColorWork=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){renderBeforeColorWork(c,img,s,limit,raw);if(!raw&&s.colorWork)applyColorWork(c,s.colorWork)};
const safeBeforeColorWork=safeSettings;
safeSettings=function(s){const out=safeBeforeColorWork(s);out.colorWork=safeColorWork(s?.colorWork);return out};
const syncBeforeColorWork=$('sync').onclick;
$('sync').onclick=()=>{const src=current();syncBeforeColorWork();if(src)for(const n of selected)if(items[n]&&items[n]!==src)items[n].settings.colorWork=safeColorWork(src.settings.colorWork);schedule()};
const colorGroups=['AI色彩','白平衡','影调','色阶','曲线','HSL','颜色分级','细节','颗粒'];
const colorOpen=new Set(['影调']);
let colorGroup='影调',colorScroll=0,colorListener=null;
function colorControl(body,key,label,min,max){
  const v=safeColorWork(current()?.settings.colorWork)[key];
  control(body,'cw-'+key,label,min,max,v,n=>{const i=current();if(i){i.settings.colorWork={...safeColorWork(i.settings.colorWork),[key]:n};clearPreset(i);mode='edit'}});
}
function colorCard(name,fill){
  const d=document.createElement('details');d.className='portrait-group-card color-work-card';d.dataset.group=name;d.open=colorOpen.has(name);
  const s=document.createElement('summary');const l=document.createElement('span');l.textContent=name;s.append(l);
  const b=document.createElement('div');b.className='portrait-group-body';d.append(s,b);
  const init=()=>{if(!b.childElementCount)fill(b)};if(d.open)init();
  d.ontoggle=()=>{if(d.open){colorOpen.add(name);init()}else colorOpen.delete(name)};
  return d;
}
function colorNavigate(name){
  const p=$('panel'),c=[...p.querySelectorAll('.color-work-card')].find(v=>v.dataset.group===name);if(!c)return;
  colorGroup=name;colorOpen.add(name);c.open=true;
  if(!c.querySelector('.portrait-group-body').childElementCount)c.dispatchEvent(new Event('toggle'));
  p.scrollTop+=c.getBoundingClientRect().top-p.getBoundingClientRect().top-p.querySelector('.portrait-sticky').offsetHeight-8;
  colorMark(p,name);
}
function colorMark(p,name){const n=p.querySelector('.color-nav');if(!n)return;n.querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.group===name)})}
function colorScrollUpdate(){
  const p=$('panel'),head=p.querySelector('.color-sticky');if(!head)return;
  const y=p.getBoundingClientRect().top+head.offsetHeight+10;
  let active;for(const c of p.querySelectorAll('.color-work-card')){if(!active||c.getBoundingClientRect().top<=y+3)active=c;else break}
  if(active){colorGroup=active.dataset.group;colorMark(p,colorGroup)}
  colorScroll=p.scrollTop;
}
const panelBeforeColorWork=renderPanel;
renderPanel=function(){
  if(rail!=='color'){
    if(colorListener){$('panel').removeEventListener('scroll',colorListener);colorListener=null}
    panelBeforeColorWork();return;
  }
  panelBeforeColorWork();
  const p=$('panel'),match=[...p.querySelectorAll('details')].find(d=>d.querySelector(':scope>summary')?.textContent==='AI 追色与色彩预设');
  const curves=[...p.querySelectorAll('details')].find(d=>d.querySelector('.curve-chart'));
  p.replaceChildren();
  const sticky=document.createElement('div');sticky.className='portrait-sticky color-sticky';p.append(sticky);
  const nav=document.createElement('div');nav.className='portrait-nav color-nav';nav.setAttribute('aria-label','调色分类');sticky.append(nav);
  for(const name of colorGroups){const b=button(nav,name,()=>colorNavigate(name),name===colorGroup);b.dataset.group=name}
  const fillers={
    'AI色彩':b=>{if(match){match.open=true;b.append(match)}else sectionNote(b,'选择参考图进行追色。')},
    '白平衡':b=>{globalCard(b,'白平衡调整',[['warmth','色温',-50,50],['tint','色调',-50,50]],true)},
    '影调':b=>{globalCard(b,'影调调整',[['brightness','亮度',-50,50],['contrast','对比度',-50,50],['highlights','高光',-50,50],['shadows','阴影',-50,50],['saturation','饱和度',-100,50],['fade','褪色',0,100]],true)},
    '色阶':b=>{colorControl(b,'black','黑场',0,99);colorControl(b,'white','白场',1,100);colorControl(b,'gamma','中间调',0,100)},
    '曲线':b=>{if(curves){curves.open=true;b.append(curves)}},
    'HSL':b=>{hueSection(b);b.querySelector('details').open=true},
    '颜色分级':b=>{for(const [prefix,label] of [['shadow','阴影'],['mid','中间调'],['high','高光']]){
      const t=document.createElement('div');t.className='portrait-subheading';t.textContent=label;b.append(t);
      colorControl(b,prefix+'Hue','色相',0,360);colorControl(b,prefix+'Sat','饱和度',0,100);
    }},
    '细节':b=>{control(b,'cw-sharp','锐化',0,100,safeFx(current()?.settings.fx).sharp,v=>{const i=current();if(i){i.settings.fx={...safeFx(i.settings.fx),sharp:v};mode='edit'}})},
    '颗粒':b=>{control(b,'cw-grain','颗粒强度',0,100,safeFx(current()?.settings.fx).grain,v=>{const i=current();if(i){i.settings.fx={...safeFx(i.settings.fx),grain:v};mode='edit'}})}
  };
  for(const name of colorGroups)p.append(colorCard(name,fillers[name]));
  if(!colorListener){colorListener=colorScrollUpdate;p.addEventListener('scroll',colorListener,{passive:true})}
  p.scrollTop=colorScroll;
};
Object.assign(railNames,{match:'AI 色彩',pet:'宠物调整',finish:'后调色'});
iconPaths.pet='<path d="M5 10 3 3l7 4m4 0 7-4-2 7M5 10c-3 3-2 8 2 10 3 2 7 2 10 0 4-2 5-7 2-10-3-4-11-4-14 0z"/><path d="M8 13h.1m8 0h.1m-6 4 2 1 2-1"/>';
paintIcons(document.querySelector('.rail'));
zoneDefs.pet=['宠物局部',.5,.48,.24,[['smooth','毛发柔化',0,100],['bright','局部提亮',-50,50],['sat','饱和度',-50,50],['sharp','毛发细节',0,100]]];
const renderBeforeExtraRails=renderPanel;
renderPanel=function(){
  if(!['match','pet','finish'].includes(rail)){renderBeforeExtraRails();return}
  const p=$('panel');
  document.querySelectorAll('[data-rail]').forEach(b=>b.classList.toggle('active',b.dataset.rail===rail));
  if(rail==='match'){
    const selectedRail=rail;rail='color';
    try{panelBeforeColorWork()}finally{rail=selectedRail}
    const match=[...p.querySelectorAll('details')].find(d=>d.querySelector(':scope>summary')?.textContent==='AI 追色与色彩预设');
    p.replaceChildren();if(match){match.open=true;p.append(match)}
  }else{
    p.replaceChildren();
    if(rail==='pet'){
      sectionNote(p,'使用定位区域选择宠物，分别调整毛发和色彩。');
      zoneSection(p,'pet');
    }else{
      const card=document.createElement('details');card.className='feature-card';card.open=true;
      const title=document.createElement('summary');title.textContent='细节与质感';card.append(title);
      const body=document.createElement('div');body.className='feature-body';card.append(body);p.append(card);
      for(const [key,label] of [['sharp','锐化'],['grain','颗粒'],['vignette','暗角']]){
        control(body,'finish-'+key,label,0,100,safeFx(current()?.settings.fx)[key],v=>{
          const i=current();if(i){i.settings.fx={...safeFx(i.settings.fx),[key]:v};clearPreset(i);mode='edit'}
        });
      }
      const colors=document.createElement('details');colors.className='feature-card';const s=document.createElement('summary');s.textContent='色彩预设';colors.append(s);
      const b=document.createElement('div');b.className='feature-body color-grid';colors.append(b);p.append(colors);
      for(const preset of builtins.filter(v=>v.category==='色彩'))button(b,preset.name,()=>{applyPreset(preset);renderPanel()});
    }
  }
  document.querySelectorAll('[data-rail]').forEach(b=>b.classList.toggle('active',b.dataset.rail===rail));
};
