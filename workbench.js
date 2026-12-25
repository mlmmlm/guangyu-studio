// Inspector layout: scope buttons, paired sliders, face-shape presets.
const shapeLooks=[['无',null,44],['经典',{slim:.4,vchin:.35},40],['幼态',{short:.7,slim:.2,eyes:.35},36],
  ['英气',{jaw:-.45,vchin:.35},34],['少年',{jaw:-.7,slim:.2},30],['圆脸适用',{slim:.65,vchin:.5,cheek:.3},46],
  ['长脸适用',{short:1,cheek:-.35},32],['方脸适用',{jaw:.85,vchin:.35},42]];
const shapeNames=['瘦脸','V脸','短脸','下巴长短','下颌','颧骨','尖下巴'];
function safeShape(v){
  if(!v||!shapeLooks.some(l=>l[1]&&l[0]===v.name))return null;
  return {name:v.name,amount:Math.max(0,Math.min(100,Number(v.amount)||0)),person:Number.isInteger(v.person)?Math.max(-1,Math.min(11,v.person)):-1};
}
const partTests={'脸型':n=>!/鼻|额|发际|人中|中庭|下庭|提拉/.test(n),'额头':n=>/额|发际/.test(n),'中下庭':n=>/人中|中庭|下庭|提拉/.test(n),'鼻子':n=>/鼻/.test(n)};
let facePart='脸型',fineOpen=true;proOpen=false;
function pickShape(name){
  const i=current();if(!i)return;snapshot();
  // Clear values written by the earlier slider-based presets.
  for(const [key,e] of Object.entries(i.settings.fine||{})){const d=fineById[key.split(':')[1]];if(d?.group===G3&&shapeNames.includes(d.name.replace(/[左右]$/,'')))e.value=0}
  if(name==='无')delete i.settings.shape;
  else i.settings.shape={name,amount:i.settings.shape?.amount||70,person:fineAllPeople?-1:i.settings.personIndex||0};
  clearPreset(i);mode='edit';renderPanel();schedule();
}
function shapeGrid(){
  const i=current(),grid=document.createElement('div');grid.className='shape-grid';
  for(const [name,,chin] of shapeLooks){
    const b=document.createElement('button');
    b.innerHTML='<svg viewBox="0 0 40 52" aria-hidden="true"><path d="M5 6C6 30 12 '+chin+' 20 '+chin+'S34 30 35 6"/><path d="M17 26q3 2 6 0"/></svg>';
    b.append(name);if((i?.settings.shape?.name||'无')===name)b.className='active';
    b.onclick=()=>pickShape(name);grid.append(b);
  }
  return grid;
}
const panelBeforeWorkbench=renderPanel;
renderPanel=function(){
  panelBeforeWorkbench();
  const panel=$('panel');if(rail!=='portrait')return;
  const scope=document.createElement('div');scope.className='scope';
  for(const [name,all] of [['单人',false],['所有人',true]]){
    const b=document.createElement('button');b.textContent=name;b.className=fineAllPeople===all?'active':'';
    b.onclick=()=>{fineAllPeople=all;renderPanel()};scope.append(b);
  }
  const nav=panel.querySelector('.portrait-nav'),card=panel.querySelector('.fine-card');if(!nav||!card)return;
  panel.prepend(scope,nav);
  // Sliders come first; the automatic tools sit below them.
  nav.after(...[panel.querySelector('.fine-region'),card].filter(Boolean));
  const body=card.querySelector('.feature-body'),inner=document.createElement('div');inner.className='fine-inner';
  body.querySelector(':scope>.hint')?.remove();
  const title=card.querySelector('h3');title.tabIndex=0;title.textContent=(fineOpen?'▾ ':'▸ ')+fineGroup;body.hidden=!fineOpen;
  title.onclick=title.onkeydown=e=>{if(e.type==='keydown'&&e.key!=='Enter')return;fineOpen=!fineOpen;renderPanel()};
  let defs=fineGroups[fineGroup];const rows=[...body.querySelectorAll(':scope>.fine-row')];
  if(fineGroup===G3){
    const chips=document.createElement('div');chips.className='part-chips';
    for(const part of Object.keys(partTests)){const b=document.createElement('button');b.textContent=part;b.className=part===facePart?'active':'';b.onclick=()=>{facePart=part;renderPanel()};chips.append(b)}
    const label=document.createElement('div');label.className='pair-title';label.textContent='脸型预设';inner.append(label,shapeGrid());
    const now=current()?.settings.shape;
    if(now)control(inner,'shape-amount','预设强度',0,100,now.amount,v=>{const s=current().settings;s.shape={...s.shape,amount:v};mode='edit'});
    inner.append(chips);
  }
  for(let n=0;n<defs.length;n++){
    const d=defs[n],row=rows[n];if(!row)continue;
    if(fineGroup===G3&&!partTests[facePart](d.name)){row.remove();continue}
    if(d.side==='左'&&defs[n+1]?.pair===d.pair){
      const label=document.createElement('div');label.className='pair-title';label.textContent=d.name.slice(0,-1);
      const pair=document.createElement('div');pair.className='fine-pair';
      for(const [r,side] of [[row,'左'],[rows[n+1],'右']]){r.querySelector('.fine-head span').textContent=side;pair.append(r)}
      inner.append(label,pair);n++;
    }else inner.append(row);
  }
  body.append(inner);
};
const renderBeforeShape=renderImage;
renderImage=function(c,img,s,limit=0,raw=false){
  renderBeforeShape(c,img,s,limit,raw);
  const v=safeShape(s.shape);if(raw||!v?.amount||s.aiGeometry!==aiGeometry(s))return;
  const faces=(s.aiFaces||[]).filter((f,n)=>f?.face&&(v.person<0||v.person===n));if(!faces.length)return;
  const values=shapeLooks.find(l=>l[0]===v.name)[1],o={};
  for(const k in values)o[k]=values[k]*v.amount/100;
  const ctx=c.getContext('2d',{willReadFrequently:true}),im=ctx.getImageData(0,0,c.width,c.height);
  for(const f of faces)proWarp(im.data,c.width,c.height,f,{slim:0,vchin:0,eyes:0,nose:0,...o});
  ctx.putImageData(im,0,0);
};
const safeBeforeShape=safeSettings;
safeSettings=function(s){const out=safeBeforeShape(s),v=safeShape(s?.shape);if(v)out.shape=v;return out};
const pngBeforeShape=png;
png=async function(i){if(i.settings.shape)await aiAnalyze(i);return pngBeforeShape(i)};
const syncBeforeShape=$('sync').onclick;
$('sync').onclick=()=>{
  const src=current();if(!src)return;const v=safeShape(src.settings.shape);syncBeforeShape();
  for(const n of selected){const i=items[n];if(!i||i===src)continue;if(v)i.settings.shape={...v};else delete i.settings.shape}
  schedule();
};
renderPanel();schedule();
