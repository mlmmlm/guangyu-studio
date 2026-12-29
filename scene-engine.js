// Same-pixel-size detail recovery and person isolation for the editor and exports.
const SceneAI=(()=>{
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const val=(v,base)=>Number.isFinite(v)?clamp(Math.round(v),0,100):base;
  function settings(o={}){
    const pair=v=>({face:val(v?.face,80),body:val(v?.body,80)});
    return {amount:val(o.amount,100),sharp:val(o.sharp,0),background:val(o.background,0),
      ...pair(o),people:Array.from({length:Math.min(12,Array.isArray(o.people)?o.people.length:0)},(_,k)=>o.people[k]?pair(o.people[k]):null)};
  }
  // One expert per contrast, edge direction and coherence class. The regressor
  // predicts luminance residuals only. No RGB patches or hallucinated features.
  function analyse(data,w,h,weights){
    const n=w*h,Y=new Uint8Array(n),delta=new Int8Array(n),detail=new Int8Array(n);
    for(let j=0;j<n;j++)Y[j]=(77*data[j*4]+150*data[j*4+1]+29*data[j*4+2]+128)>>8;
    for(let y=2;y<h-2;y++)for(let i=y*w+2;i<(y+1)*w-2;i++){
      const c=Y[i],l=Y[i-1],r=Y[i+1],t=Y[i-w],b=Y[i+w];
      const a=Math.abs(l-r),v=Math.abs(t-b),d=Math.abs(Y[i+w+1]-Y[i-w-1])*.707,e=Math.abs(Y[i+w-1]-Y[i-w+1])*.707;
      const g=Math.max(a,v,d,e),str=Math.abs(c-l)+Math.abs(c-r)+Math.abs(c-t)+Math.abs(c-b);
      const level=str<5?0:str<11?1:str<22?2:str<46?3:str<95?4:5;
      const f=weights[level*8+(1.7*g>str?4:0)+(a===g?0:v===g?1:d===g?2:3)];
      let s=0;
      for(let u=i-2*w-2,k=0;k<25;k+=5,u+=w)
        s+=(Y[u]-c)*f[k]+(Y[u+1]-c)*f[k+1]+(Y[u+2]-c)*f[k+2]+(Y[u+3]-c)*f[k+3]+(Y[u+4]-c)*f[k+4];
      // Suppress ringing and retain texture on low-contrast skin.
      const cap=Math.min(20,2+.42*str);
      delta[i]=Math.round(clamp(s,-cap,cap)*4);
      detail[i]=clamp(4*c-l-r-t-b,-64,64);
    }
    return {delta,detail};
  }
  function blend(dst,src,maps,matte,opts){
    const mix=opts.amount/100,sharp=opts.sharp/100;
    for(let i=0,j=0;i<maps.delta.length;i++,j+=4){
      const k=mix*(maps.delta[i]*matte[j]/1020+maps.detail[i]*sharp*.21);
      dst[j]=src[j]+k;dst[j+1]=src[j+1]+k;dst[j+2]=src[j+2]+k;dst[j+3]=src[j+3];
    }
  }
  // Resolve each body against visible pose joints, falling back to the nearest
  // face. Background and face pixels are assigned independent strengths.
  function strengths(seg,faces,bodies,opts){
    const {w,h,labels}=seg,out=new Uint8ClampedArray(w*h*4);
    const anchors=faces.map((f,n)=>{
      const pts=(bodies?.[n]?.pose||[]).filter((q,j)=>q.v>.5&&j>=11);
      return [f.face,...pts].filter(Boolean).map(q=>[q.x*w,q.y*h]);
    });
    const custom=anchors.length>1&&opts.people.some(Boolean);
    for(let i=0;i<labels.length;i++){
      const label=labels[i];let conf=opts.background;
      if(label){
        let p=anchors.length===1&&opts.people[0]||opts,owner=-1;
        if(custom&&anchors.length){
          const x=i%w,y=i/w|0;let best=Infinity;
          for(let n=0;n<anchors.length;n++){
            const pts=anchors[n],limit=label===3||label===1?Math.min(1,pts.length):pts.length;
            for(let j=0;j<limit;j++){
              const d=(pts[j][0]-x)**2+(pts[j][1]-y)**2;
              if(d<best){best=d;owner=n}
            }
          }
          p=opts.people[owner]||opts;
        }
        conf=label===1||label===3?p.face:p.body;
      }
      out[i*4]=Math.round(conf*2.55);out[i*4+3]=255;
    }
    return out;
  }
  // Assign each pixel to a single person. Pose silhouettes separate touching
  // people, while a face seed can recover somebody not detected by pose.
  function people(seg,faces=[],poses=[]){
    const {w,h,labels}=seg,n=w*h,ids=new Uint16Array(n),seeds=[],queue=new Int32Array(n);
    for(const p of poses){
      const head=p.points[0],shoulders=p.points[11];
      if(!head||!p.mask||(!shoulders&&head.v<.3))continue;
      const x=head.x*w,y=head.y*h;
      if(seeds.some(q=>Math.hypot(q.x-x,q.y-y)<Math.min(w,h)*.025))continue;
      seeds.push({x,y,mask:p.mask});
    }
    for(const f of faces){
      const box=f.face||f;if(!box)continue;
      const x=box.x*w,y=box.y*h;
      const close=seeds.find(a=>Math.hypot(a.x-x,a.y-y)<Math.max(5,box.rx*w*1.5,box.ry*h*1.45));
      if(close)close.face=box;else seeds.push({x,y,face:box});
    }
    let end=0;
    for(let i=0;i<n;i++){
      let id=0,m=.32;
      for(let j=0;j<seeds.length;j++){
        const score=seeds[j].mask?.[i];
        if(score>m){id=j+1;m=score}
      }
      if(id){ids[i]=id;queue[end++]=i}
    }
    // Re-anchor at every face, even when a neighbour's polygon overlaps it.
    for(let j=0;j<seeds.length;j++){
      const b=seeds[j].face;if(!b)continue;
      const rx=Math.max(2,b.rx*w),ry=Math.max(2,b.ry*h),x=b.x*w,y=b.y*h;
      for(let r=Math.max(0,Math.floor(y-ry));r<Math.min(h,y+ry);r++)for(let c=Math.max(0,Math.floor(x-rx));c<Math.min(w,x+rx);c++){
        const k=r*w+c;
        if(((c-x)/rx)**2+((r-y)/ry)**2>1)continue;
        if(!ids[k])queue[end++]=k;ids[k]=j+1;
      }
    }
    function flood(start){
      for(let p=start;p<end;p++){
        const k=queue[p],id=ids[k],col=k%w;
        function add(t){if(labels[t]&&!ids[t]){ids[t]=id;queue[end++]=t}}
        if(col)add(k-1);if(col<w-1)add(k+1);add(k-w);add(k+w);
      }
    }
    flood(0);
    // Disconnected fragments are only credible if they have skin and
    // clothing or hair, and occupy enough of the frame.
    for(let i=0;i<n;i++)if(labels[i]&&!ids[i]){
      const start=end;ids[i]=seeds.length+1;queue[end++]=i;flood(start);
      let skin=0,clothes=0;
      for(let j=start;j<end;j++){
        const c=labels[queue[j]];
        if(c===2||c===3)skin++;if(c===1||c===4)clothes++;
      }
      if(end-start>=n*.002&&skin>=8&&clothes>=10&&seeds.length<24)seeds.push({fragment:true});
      else for(let j=start;j<end;j++)ids[queue[j]]=65535;
    }
    const people=seeds.map((q,i)=>({id:i+1,count:0,x0:w,x1:-1,y0:h,y1:-1,face:q.face,fragment:!!q.fragment}));
    for(let i=0;i<n;i++){
      const p=people[ids[i]-1];if(!p){ids[i]=0;continue}
      const x=i%w,y=i/w|0;p.count++;p.x0=Math.min(p.x0,x);p.x1=Math.max(p.x1,x);p.y0=Math.min(p.y0,y);p.y1=Math.max(p.y1,y);
    }
    const score=p=>p.count*(1-.6*Math.abs((p.x1+p.x0)/2/w-.5));
    const persons=people.filter(p=>p.count>6).sort((a,b)=>score(b)-score(a));
    return {ids,w,h,persons};
  }
  // Keep the largest connected silhouette, discarding isolated confidence specks.
  function personIsland(encoded,n){
    const raw=atob(encoded);
    if(raw.length!==n*n)return null;
    const active=Uint8Array.from(raw,v=>v.charCodeAt(0)>=100);
    const queue=new Int32Array(active.length);
    let best=0,start=0,end=0;
    function visit(k){if(active[k]){active[k]=0;queue[end++]=k}}
    for(let i=0;i<active.length;i++)if(active[i]){
      const first=end;
      visit(i);
      for(let j=first;j<end;j++){
        const k=queue[j];
        if(k%n)visit(k-1);if(k%n<n-1)visit(k+1);
        visit(k-n);visit(k+n);
      }
      if(end-first>best){best=end-first;start=first}
    }
    if(best<n*n*.0015)return null;
    let l=n,t=n,r=0,b=0;
    for(let j=start;j<start+best;j++){
      const k=queue[j],x=k%n,y=k/n|0;
      active[k]=1;
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    }
    return {active,l,t,r,b,best};
  }
  // Reproject instance masks onto the editor grid. Tiles alone must agree
  // across independent views. Never overwrite pixels assigned by the editor.
  function recoverPeople(map,batch){
    if(!batch?.tiles?.length)return map;
    const {ids,w,h,persons}=map,{grid:n}=batch,groups=[];
    const owner=new Uint16Array(ids.length);
    const sx=w/batch.w,sy=h/batch.h;
    for(const tile of batch.tiles){
      const full=tile.w===batch.w&&tile.h===batch.h;
      const dx=tile.w*sx/n,dy=tile.h*sy/n,u=tile.x*sx,v=tile.y*sy;
      for(const encoded of tile.masks){
        const island=personIsland(encoded,n);
        if(!island)continue;
        const {l,t,r,b,active,best}=island;
        const ratio=(r-l+1)*dx/((b-t+1)*dy);
        if(!full&&(t<n*.012||b>=n*.98||b-t<n*.16||best<n*n*.012||ratio<.2||ratio>2.4))continue;
        const pixels=[],votes=new Map();
        const x0=Math.round(u+l*dx),x1=Math.min(w,Math.round(u+(r+1)*dx));
        const y0=Math.round(v+t*dy),y1=Math.min(h,Math.round(v+(b+1)*dy));
        for(let y=y0;y<y1;y++){
          const row=Math.floor((y+.5-v)/dy)*n;
          for(let x=x0;x<x1;x++)if(active[row+Math.floor((x+.5-u)/dx)]){
            const k=y*w+x,g=groups[owner[k]-1];
            pixels.push(k);
            if(g&&g.last!==tile)votes.set(g,(votes.get(g)||0)+1);
          }
        }
        if(pixels.length<w*h*.0006)continue;
        let group,score=.32;
        for(const [g,count] of votes){
          const overlap=count/Math.min(g.pixels.length,pixels.length);
          if(overlap>score){group=g;score=overlap}
        }
        if(!group){
          group={index:groups.length+1,pixels:[],views:0,full};
          groups.push(group);
        }
        // A chair or arm cut by the same side of every crop is unreliable.
        group.leftSeen ||= l>0;
        group.rightSeen ||= r<n-1;
        group.views++;group.last=tile;
        for(const k of pixels)if(!owner[k]){
          owner[k]=group.index;group.pixels.push(k);
        }
      }
    }
    let next=0;
    for(const id of ids)if(id>next)next=id;
    for(const g of groups.sort((a,b)=>b.pixels.length-a.pixels.length)){
      if((!g.full&&(g.views<2||!g.leftSeen||!g.rightSeen))||!g.pixels.length)continue;
      const counts=new Map();
      for(const k of g.pixels)if(ids[k])counts.set(ids[k],(counts.get(ids[k])||0)+1);
      const [id,overlap]=[...counts].sort((a,b)=>b[1]-a[1])[0]||[0,0];
      let p=persons.find(o=>o.id===id);
      if(p&&overlap>.32*Math.min(p.count,g.pixels.length)){
        if(p===persons[0]||!p.fragment)continue;
        p.fragment=false;
      }else{
        if(persons.length>=24)break;
        p={id:++next,x0:w,y0:h,x1:-1,y1:-1,count:0,fragment:false};
        persons.push(p);
      }
      for(const k of g.pixels)if(!ids[k]){
        ids[k]=p.id;p.count++;
        const x=k%w,y=k/w|0;
        p.x0=Math.min(p.x0,x);p.x1=Math.max(p.x1,x);
        p.y0=Math.min(p.y0,y);p.y1=Math.max(p.y1,y);
      }
    }
    return map;
  }
  function selection(map,selected,expand=0){
    const {w,h,ids}=map,keep=new Uint8Array(w*h),remove=new Uint8Array(w*h);
    for(let i=0;i<ids.length;i++)if(ids[i]){
      if(selected.has(ids[i]))remove[i]=1;else keep[i]=1;
    }
    // Include a fringe for hair and clothing. Hard protection wins wherever
    // two silhouettes meet, including the subsequent inpainting feather.
    function grow(a,r){
      // Two passes of Manhattan distance avoid recomputing each radius.
      const dist=new Uint16Array(a.length);
      for(let i=0;i<a.length;i++)dist[i]=a[i]?0:1+Math.min(i%w?dist[i-1]:r,i>=w?dist[i-w]:r);
      for(let i=a.length-1;i>=0;i--){
        dist[i]=Math.min(dist[i],1+Math.min(i%w<w-1?dist[i+1]:r,i+w<a.length?dist[i+w]:r));
        if(dist[i]<=r)a[i]=1;
      }
    }
    grow(keep,1);grow(remove,Math.max(2,Math.round(Math.min(w,h)*.009))+clamp(expand,0,50));
    for(let i=0;i<keep.length;i++)if(keep[i])remove[i]=0;
    return {w,h,labels:keep,remove};
  }
  // Continue truncated hands from the silhouette, stopping at edges and at
  // other people's masks. Compare to both the previous pixel and the seed.
  function completeLimbs(map,rgba){
    const {w,h,ids,persons}=map;
    const queue=new Int32Array(ids.length),origin=new Int32Array(ids.length);
    const skin=p=>{
      const r=rgba[p*4],g=rgba[p*4+1],b=rgba[p*4+2];
      return r>58&&r-g>9&&g-b>2&&r-g<85&&r-b>22&&r-b<119&&g>b;
    };
    const diff=(i,j)=>Math.max(Math.abs(rgba[i*4]-rgba[j*4]),Math.abs(rgba[i*4+1]-rgba[j*4+1]),Math.abs(rgba[i*4+2]-rgba[j*4+2]));
    for(const {id,face:f,count} of persons){
      if(!f||count>w*h*.4)continue;
      const distance=Math.min(48,Math.round(Math.max(f.rx*w,f.ry*h)*1.5));
      let end=0;
      for(let p=Math.floor((f.y+f.ry)*h)*w;p<ids.length;p++)if(ids[p]===id&&skin(p)&&
        (!ids[p-w]||!ids[p+w]||!ids[p-1]||!ids[p+1])){
        queue[end++]=p;origin[p]=p;
      }
      const start=end;
      let head=0;
      for(let step=0;step<distance&&head<end&&end-start<count*.18;step++){
        const last=end;
        for(;head<last;head++){
          const p=queue[head],seed=origin[p];
          for(const j of [p-w,p+w,p-1,p+1]){
            if(j<0||j>=ids.length||ids[j]||Math.abs(j%w-p%w)>1||!skin(j)||diff(p,j)>16||diff(seed,j)>36)continue;
            ids[j]=id;queue[end++]=j;origin[j]=seed;
          }
        }
      }
    }
    return map;
  }
  // Distance to the nearest unselected pixel. Feather only toward the
  // interior so a protected bystander never acquires partial edit coverage.
  function maskDistance(alpha,w,h){
    const dist=new Uint16Array(w*h);
    for(let p=0;p<dist.length;p++)if(alpha[p])dist[p]=1+Math.min(p%w?dist[p-1]:0,p>=w?dist[p-w]:0);
    for(let p=dist.length-1;p>=0;p--)if(dist[p])dist[p]=Math.min(dist[p],1+Math.min(p%w<w-1?dist[p+1]:0,p+w<dist.length?dist[p+w]:0));
    return dist;
  }
  function featherMask(alpha,dist,radius){
    if(!radius)return alpha;
    return alpha.map((value,p)=>{
      const t=Math.min(1,dist[p]/(radius+1));
      return Math.round(value*t*t*(3-2*t));
    });
  }
  // Reject automatic blur over a large subject. The tile is square in
  // original coordinates, so convert its coverage back to photo area.
  function largeRemoval(job,w,h){
    const fraction=job.mask.reduce((a,v)=>a+(v?1:0),0)/job.mask.length;
    return fraction*(job.rect.side*Math.max(w,h))**2>w*h*.035;
  }
  return {largeRemoval,maskDistance,featherMask,people,completeLimbs,recoverPeople,selection,settings,analyse,blend,strengths};
})();
if(typeof module!=='undefined')module.exports=SceneAI;
