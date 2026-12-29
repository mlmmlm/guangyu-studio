// Model outputs are transient. All masks here use the current oriented crop.
const VisualAI=((PatchMath,HairCandidates)=>{
  const objects=['erase','fill','prop'];
  const pets=['petFur','petEye','petIris','petCatch'];
  const fields={
    grass:['grass'],summer:['sky','blue_sky','cloudy','sunset_sunrise'],
    beach:['sand','beach','sand_dune'],tattoo:['tattoo']
  };
  const clothing=['fabric','garment','moire','sweat','lint','skirtVolume','hem','shoes'];
  function mode(kind){
    if(objects.includes(kind))return 'objects';
    if(pets.includes(kind))return 'animals';
    if(Object.hasOwn(fields,kind))return 'regions';
    return 'subjects';
  }
  function unpack(encoded,n){
    const raw=atob(encoded);
    if(raw.length!==n*n)throw Error('AI 选区尺寸不匹配');
    const bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    return bytes;
  }
  function index(x,y,n){
    return Math.min(n-1,Math.max(0,Math.floor(y*n)))*n+Math.min(n-1,Math.max(0,Math.floor(x*n)));
  }
  // Compare attention inside the actual silhouettes. Two people with similar
  // focus are co-subjects; low attention outside a subject is not a vote.
  function roles(map,batch){
    const {persons,ids,w,h}=map;
    if(!persons.length)return map;
    const byID=new Map(persons.map(p=>[p.id,{p,sum:0,peak:0}]));
    if(batch?.attention){
      const n=batch.grid,heat=unpack(batch.attention,n);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const o=byID.get(ids[y*w+x]);if(!o)continue;
        const v=heat[index((x+.5)/w,(y+.5)/h,n)]/255;
        o.sum+=v*v;o.peak=Math.max(o.peak,v);
      }
    }
    const ranks=[...byID.values()].filter(o=>!o.p.fragment);
    for(const o of ranks)o.score=Math.sqrt(o.sum/Math.max(1,o.p.count))*.45+o.peak*.55;
    ranks.sort((a,b)=>b.score-a.score);
    const best=ranks[0],hasFocus=best?.peak>.32&&best.sum>w*h*.0001;
    if(hasFocus){
      const first=persons.indexOf(best.p);
      if(first>0)persons.unshift(...persons.splice(first,1));
    }
    map.focus=!!hasFocus;
    for(const p of persons){
      const o=byID.get(p.id);
      const shared=hasFocus?(o.score>=best.score*.60||o.sum>=best.sum*.45):
        (p.count>=persons[0].count*.6);
      p.keep=p===persons[0]||p.fragment||shared;
    }
    return map;
  }
  function resize(mask,n,w,h){
    const out=new Uint8Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)out[y*w+x]=+(mask[index((x+.5)/w,(y+.5)/h,n)]>=112);
    return out;
  }
  function topic(kind,batch,seg){
    const {w,h,labels}=seg,body=kind==='tattoo';
    const out=new Uint8Array(w*h);
    // Only tiles that the classifier actually associated with the target
    // contribute. Do not turn a missing detection into a fixed half-frame.
    const field=new Float32Array(w*h);
    for(const tile of batch?.regions||[]){
      const score=Math.max(...fields[kind].map(id=>tile.tags[id]||0));
      if(score<.18)continue;
      const rx=tile.w*w/batch.w/2,ry=tile.h*h/batch.h/2;
      const cx=tile.x*w/batch.w+rx,cy=tile.y*h/batch.h+ry;
      for(let y=Math.max(0,Math.floor(cy-ry));y<Math.min(h,cy+ry);y++){
        for(let x=Math.max(0,Math.floor(cx-rx));x<Math.min(w,cx+rx);x++){
          const u=(x+.5-cx)/rx,v=(y+.5-cy)/ry;
          field[y*w+x]+=score*Math.max(0,1-u*u)*Math.max(0,1-v*v);
        }
      }
    }
    for(let p=0;p<out.length;p++)if(field[p]>.12&&labels[p]===(body?2:0))out[p]=1;
    return out;
  }
  function petMasks(kind,batch){
    const n=batch.grid,instances=batch.objects.map(s=>unpack(s,n)),masks=[];
    for(const animal of batch.animals){
      if(kind==='petFur'){
        const best=instances.map(mask=>({mask,votes:animal.points.filter(([x,y])=>mask[index(x,y,n)]>128).length})).sort((a,b)=>b.votes-a.votes)[0];
        if(best&&best.votes>=Math.max(2,animal.points.length*.4))masks.push(best.mask);
        continue;
      }
      const mask=new Uint8Array(n*n);
      for(const eye of animal.eyes){
        const other=animal.eyes.find(e=>e!==eye)||animal.nose;if(!other)continue;
        const size=Math.hypot((eye[0]-other[0])*batch.w,(eye[1]-other[1])*batch.h);
        if(size<3)continue;
        const radius=size*(kind==='petEye'?.29:.18);
        const rx=radius*n/batch.w,ry=radius*n/batch.h;
        for(let y=0;y<n;y++)for(let x=0;x<n;x++)
          if(((x+.5-eye[0]*n)/rx)**2+((y+.5-eye[1]*n)/ry)**2<1)mask[y*n+x]=255;
      }
      if(mask.some(Boolean))masks.push(mask);
    }
    return masks;
  }
  function objectMasks(batch,seg){
    const n=batch.grid,results=[],human=new Uint8Array(n*n);
    for(const encoded of batch.people){
      const person=unpack(encoded,n);
      for(let i=0;i<person.length;i++)if(person[i]>110)human[i]=1;
    }
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const k=Math.floor((y+.5)*seg.h/n)*seg.w+Math.floor((x+.5)*seg.w/n);
      if(seg.labels[k]&&seg.labels[k]!==5)human[y*n+x]=1;
    }
    for(const encoded of batch.objects){
      const m=unpack(encoded,n);
      let count=0,overlap=0;
      for(let i=0;i<m.length;i++)if(m[i]>=112){count++;if(human[i]){overlap++;m[i]=0}}
      if(count<n*n*.001||overlap>count*.32||count>n*n*.72)continue;
      if(results.some(r=>{
        let same=0;
        for(let i=0;i<m.length;i++)if(m[i]>=112&&r.m[i]>=112)same++;
        return same>.6*Math.min(count-overlap,r.area);
      }))continue;
      results.push({m,area:count-overlap});
    }
    return results.sort((a,b)=>b.area-a.area).slice(0,8).map(r=>r.m);
  }
  function personAt(batch,face){
    if(!face||!batch?.people?.length)return null;
    const n=batch.grid;
    let top=null,score=0;
    for(const encoded of batch.people){
      const m=unpack(encoded,n);
      let votes=0;
      for(const dx of [-.5,0,.5])for(const dy of [-.5,0,.5])
        votes+=m[index(face.x+dx*face.rx,face.y+dy*face.ry,n)]/255;
      if(votes>=4&&votes>score){top=m;score=votes}
    }
    return top;
  }
  function suggestions(kind,seg,batch,face,body,multiple=false,rgba=null){
    const {w,h,labels}=seg;
    const route=mode(kind);
    if(kind==='bodyHair'){
      const person=personAt(batch,face?.face);
      if(!rgba||(multiple&&!person))return [];
      return [HairCandidates.detect(rgba,w,h,labels,person?resize(person,batch.grid,w,h):null)];
    }
    if(route==='regions')return [topic(kind,batch,seg)];
    if(route==='objects'||route==='animals'){
      if(!batch)return [];
      const list=route==='objects'?objectMasks(batch,seg):petMasks(kind,batch);
      return list.map(m=>resize(m,batch.grid,w,h));
    }
    const mask=PatchMath.regionMask(kind,seg,face,body);
    if(!batch)return multiple&&clothing.includes(kind)?[]:[mask];
    if(PatchMath.sceneKinds.includes(kind)){
      for(const encoded of [...batch.people,...batch.objects]){
        const protect=resize(unpack(encoded,batch.grid),batch.grid,w,h);
        for(let i=0;i<mask.length;i++)if(protect[i])mask[i]=0;
      }
    }else if(multiple||clothing.includes(kind)){
      const owner=personAt(batch,face?.face);
      if(owner){
        const owned=resize(owner,batch.grid,w,h);
        for(let i=0;i<mask.length;i++)if(labels[i]&&!owned[i])mask[i]=0;
      }else if(multiple&&clothing.includes(kind))return [];
    }
    return [mask];
  }
  return {mode,roles,topic,petMasks,objectMasks,suggestions,personAt,clothing};
})(
  typeof module!=='undefined'?require('./patch-math.js'):PatchMath,
  typeof module!=='undefined'?require('./hair-candidates.js'):HairCandidates
);
if(typeof module!=='undefined')module.exports=VisualAI;
