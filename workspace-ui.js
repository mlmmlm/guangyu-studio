// Desktop workspace with a scrollable set of portrait groups.
const portraitOpenGroups=new Set([G1]);
let studioShapeTab='脸型',studioBlemishDetails=false,studioFrequencyDetails=false;
function studioShapeGroup(name){
  if(/3D|立体|苹果肌|脸颊提拉|全脸提拉/.test(name))return '3D塑颜';
  if(/眉/.test(name))return '眉毛';
  if(/眼/.test(name))return '眼睛';
  if(/鼻/.test(name))return '鼻子';
  if(/嘴|唇/.test(name))return '嘴巴';
  return '脸型';
}
let portraitNavGroup=G1,portraitPanelScroll=0,portraitScrollListener=null;
const portraitProfiles=['自然','女','男','儿童','长辈女','长辈男'];
function safePortraitProfile(v){return portraitProfiles.includes(v)?v:'自然'}
const proSetBeforeProfile=proSet;
proSet=function(i,values){
  const profile=safePortraitProfile(i.settings.portraitProfile);
  if(profile!=='自然'&&proLooks.some(([,v])=>v===values)){
    const scales={女:{},男:{smooth:.7,blemish:.85,slim:.75,eyes:.55},儿童:{smooth:.45,blemish:.45,slim:0,vchin:0,eyes:0,nose:0},
      长辈女:{smooth:.65,texture:1,slim:.7,eyes:.7},长辈男:{smooth:.55,texture:1,slim:.6,eyes:.5}}[profile]||{};
    values=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Math.round(v*(scales[k]??1))]));
  }
  proSetBeforeProfile(i,values);
};
const safeBeforePortraitProfile=safeSettings;
safeSettings=function(s){const out=safeBeforePortraitProfile(s);out.portraitProfile=safePortraitProfile(s?.portraitProfile);return out};
const syncBeforePortraitProfile=$('sync').onclick;
$('sync').onclick=()=>{const src=current();syncBeforePortraitProfile();if(src)for(const n of selected)if(items[n]&&items[n]!==src)items[n].settings.portraitProfile=safePortraitProfile(src.settings.portraitProfile)};
const workspaceRenderBase=renderPanel;
proOpen=false;
const portraitGroupHeadings={
  [G1]:[['面部祛瑕疵','祛斑祛痘'],['面部祛纹','祛抬头纹'],['身体祛瑕疵','身体祛瑕疵']],
  [G2]:[['磨皮质感','中性灰平整'],['面部丰盈','全脸丰盈'],['局部调整','光泽度']],
  [G3]:[['脸型调整','瘦脸左'],['鼻部调整','鼻宽']],
  [G4]:[['笑容调整','微笑嘴角左']],
  [G5]:[['牙齿美化','牙齿祛瑕疵']],
  [G6]:[['眼部调整','大小左'],['眼部细节','亮眼左']],
  [G7]:[['妆容调整','高光立体']],
  [G8]:[['头发调整','发缝填充']],
  [G9]:[['手部调整','手部中性灰']],
  [G10]:[['脚部调整','脚部中性灰']],
  [G11]:[['全身调整','整体塑形']]
};
function portraitResetGroup(group){
  const i=current();if(!i)return;snapshot();
  for(const d of fineGroups[group])for(const key of Object.keys(i.settings.fine||{}))
    if(key.split(':')[1]===d.id&&(fineAllPeople||key===fineKey(d)))delete i.settings.fine[key];
  if(group===G2)delete i.settings.skinTarget;
  if(group===G3){delete i.settings.shape;delete i.settings.faceBrush}
  if(group===G11)delete i.settings.bodyAmounts;
  clearPreset(i);renderPanel();schedule();
}
const portraitGenerators={[G1]:['eye', 'neck', 'skin', 'folds', 'tattoo', 'bodyHair'],[G2]:['oil'],[G5]:['teeth'],[G6]:['openEyes', 'gaze', 'glasses'],[G4]:['smile'],[G8]:['bangs'],[G7]:['makeup'],[G9]:['hand'],[G10]:['feet'],[G11]:['arms', 'repairBG']};
function portraitFillGroup(body,group){
  const i=current(),defs=fineGroups[group];
  if(group===G1||group===G2){
    const flags=document.createElement('div');flags.className='portrait-flags';body.append(flags);
    for(const [key,label] of [['hair','胡型保护'],['makeup','妆容保护']]){
      const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.checked=!!i?.settings.fineProtect?.[key];
      c.onchange=()=>{const v=current();if(!v)return;snapshot();v.settings.fineProtect={...v.settings.fineProtect,[key]:c.checked};clearPreset(v);schedule()};
      l.append(c,label);flags.append(l);
    }
  }
  if(defs.some(d=>d.pair)){
    const l=document.createElement('label'),c=document.createElement('input');l.className='fine-link';c.type='checkbox';c.checked=!unlinkedFine.has(group);
    c.onchange=()=>{for(const d of defs)if(d.pair)c.checked?unlinkedFine.delete(d.pair):unlinkedFine.add(d.pair);
      c.checked?unlinkedFine.delete(group):unlinkedFine.add(group)};
    l.append(c,'左右联动');body.append(l);
  }
  if(group===G1)toolButtons(body,[['AI 精修',()=>launchStudioFace()],['AI 祛双下巴',()=>openRepair(false,'chin')]]);
  if(group===G8)toolButtons(body,[['AI 补缺发',()=>openRepair(false,'hair')],['头发反重力',()=>openRepair(false,'volume')],['祛碎发',()=>openRepair(false,'stray')]]);
  if(portraitGenerators[group]&&typeof editModes!=='undefined'){
    const local=el(body,'div','gy-generators');
    toolButtons(local,portraitGenerators[group].map(k=>[editModes[k],()=>openRepair(false,k)]));
    localModelReady().then(ok=>{if(!ok&&local.isConnected)local.hidden=true});
  }
  if(group===G4){
    el(body,'div','portrait-subheading','笑容管理');
    toolButtons(body,[['露齿笑',()=>openRedraw('grin')],['抿嘴笑',()=>openRedraw('closedSmile')],['闭合嘴巴',()=>openRedraw('closeLips')]]);
  }
  if(group===G1&&matchMedia('(max-width:700px)').matches)toolButtons(body,[['污点修复画笔',()=>{tool='spot';mode='edit';updateButtons()}]]);
  if(group===G3){
    toolButtons(body,[['手动推脸',()=>openFaceBrush(true)],['液化',()=>openFaceBrush(false)]]);
    const label=document.createElement('div');label.className='portrait-subheading';label.textContent='脸型选择';body.append(label,shapeGrid());
    const shape=i?.settings.shape;
    if(shape)control(body,'shape-amount','预设强度',0,100,shape.amount,v=>{if(current()?.settings.shape){current().settings.shape.amount=v;mode='edit'}});
  }
  if(group===G3){
    const tabs=document.createElement('div');tabs.className='gy-shape-tabs';body.append(tabs);
    for(const tab of ['脸型','3D塑颜','眉毛','眼睛','鼻子','嘴巴'])button(tabs,tab,()=>{
      studioShapeTab=tab;body.replaceChildren();portraitFillGroup(body,group);
    },tab===studioShapeTab);
  }
  if(group===G11&&i){
    control(body,'body-reshape','整体塑形强度',0,100,i.settings.bodyAmounts?.[i.settings.personIndex||0]||0,v=>{
      const cur=current();if(!cur)return;const n=cur.settings.personIndex||0;
      if(!cur.settings.bodyAmounts)cur.settings.bodyAmounts=[];cur.settings.bodyAmounts[n]=v;
      for(const d of defs.filter(d=>/^(瘦身|瘦腰|瘦肩|瘦手臂|瘦大腿|瘦小腿)/.test(d.name))){
        fineEntry(cur,d).value=Math.round(v*.4);
        const r=$('fine-'+d.id),num=$('fine-num-'+d.id);if(r)r.value=Math.round(v*.4);if(num)num.value=Math.round(v*.4);
      }clearPreset(cur);mode='edit';
    });
  }
  let blemish;
  const headings=new Map((portraitGroupHeadings[group]||[]).map(([label,name])=>[name,label]));
  for(let n=0;n<defs.length;n++){
    const d=defs[n];
    if(group===G3&&studioShapeGroup(d.name)!==studioShapeTab)continue;
    if(headings.has(d.name)){const h=document.createElement('div');h.className='portrait-subheading';h.textContent=headings.get(d.name);body.append(h)}
    if(d.side==='左'&&defs[n+1]?.pair===d.pair){
      const title=document.createElement('div');title.className='portrait-pair-title';const base=d.name.slice(0,-1);
      title.textContent=group===G3?({'眉毛高度':'位置','眉毛粗细':'粗细','眉毛形状':'形状','眉毛倾斜':'倾斜','眼睛大小':'整体大小','眼睛倾斜':'倾斜','嘴部露龈调整':'露龈调整'})[base]||base:base;body.append(title);
      const pair=document.createElement('div');pair.className='fine-pair';body.append(pair);
      for(const v of [d,defs[++n]]){
        fineRow(pair,v);const row=pair.lastElementChild;row.querySelector('.fine-head span').textContent=v.side;
        row.querySelector('.fine-locate').onclick=()=>{fineSelected=v.id;fineGroup=group;renderPanel();$('panel').querySelector('.fine-region')?.scrollIntoView({block:'nearest'})};
      }
    }else{
      let target=body;
      const master=d.name==='祛斑祛痘'||d.name==='高低频磨皮（脸部）';
      const child=(group===G1&&n>0&&n<4)||d===frequencyHigh||d===frequencyLow;
      if(master){
        blemish=document.createElement('section');
        const expanded=group===G1?studioBlemishDetails:studioFrequencyDetails;
        blemish.className=expanded?'gy-blemish':'gy-blemish compact';
        body.append(blemish);
      }
      if(master||child)target=blemish;
      if(group===G1&&d.name==='祛痣'){
        const toggle=document.createElement('label'),check=document.createElement('input');toggle.className='gy-mole';
        check.type='checkbox';check.checked=!!i?.settings.fine?.[fineKey(d)]?.value;
        check.onchange=()=>{if(i){snapshot(i);updateFineValue(i,d,check.checked?100:0)}};
        toggle.append('祛痣',check);target.append(toggle);continue;
      }
      fineRow(target,d);
      if(child){
        const first=target.querySelector('input[type=range]');
        target.lastElementChild.querySelectorAll('input').forEach(el=>el.disabled=!Number(first.value));
      }
      if(master){
        const more=button(target.querySelector('.fine-head'),target.classList.contains('compact')?'▸':'▾',()=>{
          const collapsed=target.classList.toggle('compact');
          if(group===G1)studioBlemishDetails=!collapsed;else studioFrequencyDetails=!collapsed;
          more.textContent=collapsed?'▸':'▾';more.setAttribute('aria-expanded',String(!collapsed));
        });
        more.setAttribute('aria-label',d.name+'细分');more.setAttribute('aria-expanded',String(!target.classList.contains('compact')));
      }
      target.lastElementChild.querySelector('.fine-locate').onclick=()=>{
        fineSelected=d.id;fineGroup=group;renderPanel();$('panel').querySelector('.fine-region')?.scrollIntoView({block:'nearest'});
      };
    }
  }
  if(group===G1||group===G2){
    let part;
    for(const node of [...body.children]){
      if(node.classList.contains('portrait-subheading')){
        part=document.createElement('section');part.className='gy-skin-part';node.before(part);
      }
      if(part)part.append(node);
    }
    const first=body.querySelector('.gy-skin-part');
    if(first)first.append(body.querySelector('.portrait-flags'));
    if(group===G2){
      const stack=el(body,'div','rd-links');
      button(stack,'AI 全身肤色统一 · 吸管',()=>openTone());
      for(const [id,name] of [['light','AI 补光'],['deShadow','祛除面部阴影'],['softShadow','柔化阴影'],['redraw','AI 面部重绘']]){
        const b=button(stack,name,()=>openRedraw(id));
        const thumb=el(b,'canvas');thumb.width=112;thumb.height=56;b.prepend(thumb);
        const f=i?.settings.aiFaces?.[i.settings.personIndex||0]?.face;
        if(!i||!f){thumb.hidden=true;continue}
        const src=$('canvas'),w=src.width,h=src.height,side=2.3*Math.max(f.rx*w,f.ry*h);
        if(!side||!w||!h)continue;
        const ctx=thumb.getContext('2d');
        ctx.drawImage(src,f.x*w-side/2,f.y*h-side/2,side,side,0,0,56,56);
        const glyph={light:'☀',deShadow:'◐',softShadow:'◑',redraw:'✧'}[id];
        ctx.fillStyle='#29292c';ctx.fillRect(56,0,56,56);
        ctx.font='32px sans-serif';ctx.fillStyle='#ffdc52';ctx.textAlign='center';ctx.fillText(glyph,84,39);
      }
    }
  }
}
function portraitGroupCard(group){
  const box=document.createElement('details');box.className='portrait-group-card';box.dataset.group=group;box.open=portraitOpenGroups.has(group);
  const summary=document.createElement('summary'),label=document.createElement('span');label.textContent=group;summary.append(label);
  const reset=document.createElement('button');reset.textContent='↺';reset.title='重置'+group;reset.setAttribute('aria-label',reset.title);
  reset.onclick=e=>{e.preventDefault();e.stopPropagation();portraitResetGroup(group)};summary.append(reset);box.append(summary);
  const body=document.createElement('div');body.className='portrait-group-body';box.append(body);
  const fill=()=>{if(!body.childElementCount)portraitFillGroup(body,group)};
  if(box.open)fill();
  box.ontoggle=()=>{
    if(box.open){portraitOpenGroups.add(group);fill()}else portraitOpenGroups.delete(group);
  };
  return box;
}
function portraitNavigate(group){
  const p=$('panel'),card=[...p.querySelectorAll('.portrait-group-card')].find(c=>c.dataset.group===group);
  if(!card)return;portraitNavGroup=fineGroup=group;portraitOpenGroups.add(group);card.open=true;
  if(!card.querySelector('.portrait-group-body').childElementCount)portraitFillGroup(card.querySelector('.portrait-group-body'),group);
  const header=p.querySelector('.portrait-sticky');
  p.scrollTop+=card.getBoundingClientRect().top-p.getBoundingClientRect().top-header.offsetHeight-8;
  portraitMarkNav(p,group);
}
function portraitMarkNav(p,group){
  const nav=p.querySelector('.portrait-nav');if(!nav)return;
  nav.querySelectorAll('button').forEach(b=>{
    const active=b.dataset.group===group;b.classList.toggle('active',active);
    if(active){const a=b.getBoundingClientRect(),r=nav.getBoundingClientRect();
      if(a.left<r.left)nav.scrollLeft-=r.left-a.left;
      else if(a.right>r.right)nav.scrollLeft+=a.right-r.right;
    }
  });
}
function portraitScroll(){
  const p=$('panel'),header=p.querySelector('.portrait-sticky');if(!header)return;
  const top=p.getBoundingClientRect().top+header.offsetHeight+10;
  const cards=[...p.querySelectorAll('.portrait-group-card,.pro-panel,.ai-panel')];
  let active=cards[0];for(const c of cards){if(c.getBoundingClientRect().top<=top+3)active=c;else break}
  if(active){portraitNavGroup=active.dataset.group;portraitMarkNav(p,portraitNavGroup)}
  portraitPanelScroll=p.scrollTop;
}
renderPanel=function(){
  const p=$('panel'),oldScroll=p.scrollTop;
  if(rail!=='portrait'){document.querySelector('.portrait-focus')?.remove();if(portraitScrollListener){p.removeEventListener('scroll',portraitScrollListener);portraitScrollListener=null}workspaceRenderBase();p.scrollTop=0;return}
  // Retain the existing AI controls and manual positioning panel.
  workspaceRenderBase();
  const ai=p.querySelector('.ai-panel'),pro=p.querySelector('.pro-panel'),region=p.querySelector('.fine-region');
  p.replaceChildren();
  const sticky=document.createElement('div');sticky.className='portrait-sticky';p.append(sticky);
  const profiles=document.createElement('div');profiles.className='scope portrait-scope portrait-profiles';sticky.append(profiles);
  for(const name of portraitProfiles.slice(1)){
    const selected=safePortraitProfile(current()?.settings.portraitProfile)===name;
    const b=button(profiles,name,()=>{const i=current();if(!i)return;snapshot();i.settings.portraitProfile=selected?'自然':name;renderPanel()},selected);
    b.title='手动选择一键精修风格';b.setAttribute('aria-pressed',String(selected));
  }
  for(const [name,all] of [['单人',false],['所有人',true]]){
    const b=button(profiles,name,()=>{fineAllPeople=all;renderPanel()},fineAllPeople===all);
    b.setAttribute('aria-pressed',String(fineAllPeople===all));
  }
  const linked=button(profiles,'⇄',()=>{
    const on=unlinkedFine.has(G3);
    for(const [g,list] of Object.entries(fineGroups))for(const key of [g,...list.filter(d=>d.pair).map(d=>d.pair)])on?unlinkedFine.delete(key):unlinkedFine.add(key);
    renderPanel();
  },!unlinkedFine.has(G3));linked.title='左右联动';linked.setAttribute('aria-label','所有分类左右联动');
  const scope=document.createElement('div');scope.className='portrait-person-controls';
  const peopleBox=document.createElement('details');peopleBox.className='portrait-person-menu';
  const focus=button(document.querySelector('.inspector-head'),'⌖',()=>{peopleBox.open=!peopleBox.open});
  const prevFocus=focus.parentElement.querySelector('.portrait-focus');prevFocus?.remove();
  focus.className='portrait-focus';focus.setAttribute('aria-label','人物定位');focus.title='人物定位';
  const peopleTitle=document.createElement('summary');peopleTitle.textContent='人物定位';peopleBox.append(peopleTitle,scope);sticky.append(peopleBox);
  const i=current(),people=i?.settings.people?.length?i.settings.people:[{name:'人物 1'}];
  people.forEach((person,n)=>button(scope,person.name,()=>{fineAllPeople=false;selectPerson(n)},!fineAllPeople&&n===(i?.settings.personIndex||0)));
  const add=button(scope,'＋人物',()=>{if(!current())return;fineAllPeople=false;tool='personAdd';maskPreview=false;updateButtons();toast('点击画布中人物的面部中心')});
  add.title='手动添加人物';
  const place=button(scope,'定位',()=>{if(!current())return;tool='personPlace';maskPreview=false;updateButtons();toast('点击人物面部中心')});
  place.title='定位当前人物';
  const wrap=document.createElement('div');wrap.className='portrait-nav-wrap';sticky.append(wrap);
  const nav=document.createElement('div');nav.className='portrait-nav';nav.setAttribute('aria-label','人像分类');
  const prev=button(wrap,'‹',()=>nav.scrollBy({left:-nav.clientWidth*.75,behavior:'smooth'}));prev.setAttribute('aria-label','向左滚动分类');
  wrap.append(nav);
  const next=button(wrap,'›',()=>nav.scrollBy({left:nav.clientWidth*.75,behavior:'smooth'}));next.setAttribute('aria-label','向右滚动分类');
  const updateArrows=()=>{prev.disabled=nav.scrollLeft<1;next.disabled=nav.scrollLeft+nav.clientWidth>=nav.scrollWidth-1};
  nav.addEventListener('scroll',updateArrows,{passive:true});requestAnimationFrame(updateArrows);
  for(const group of Object.keys(fineGroups)){
    const b=button(nav,group,()=>portraitNavigate(group),group===portraitNavGroup);b.dataset.group=group;
  }
  if(region)p.append(region);
  for(const group of Object.keys(fineGroups))p.append(portraitGroupCard(group));
  for(const card of [pro,ai]){
    if(!card)continue;
    const name=card===pro?'一键精修':'AI 自动精修';
    card.dataset.group=name;
    const entry=button(nav,name,()=>{
      card.open=true;
      p.scrollTop+=card.getBoundingClientRect().top-p.getBoundingClientRect().top-sticky.offsetHeight-8;
      portraitMarkNav(p,name);
    },portraitNavGroup===name);
    entry.dataset.group=name;p.append(card);
  }
  if(!portraitScrollListener){portraitScrollListener=portraitScroll;p.addEventListener('scroll',portraitScrollListener,{passive:true})}
  p.scrollTop=oldScroll||portraitPanelScroll||0;
};
