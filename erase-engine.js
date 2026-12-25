// Exemplar-based object removal (small PatchMatch). data: RGBA, hole: 1 = remove.
function eraseFill(data,w,h,hole){
  const todo=[],src=[],R=3;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(hole[y*w+x])todo.push(y*w+x);
  if(!todo.length)return;
  const valid=(x,y)=>{if(x<R||y<R||x>=w-R||y>=h-R)return false;for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++)if(hole[(y+j)*w+x+i])return false;return true};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(valid(x,y))src.push(y*w+x);
  if(!src.length)return;
  // Initial guess: grow inwards from the border.
  const known=Uint8Array.from(hole,v=>v?0:1);let left=todo.slice();
  while(left.length){
    const done=[],rest=[];
    for(const p of left){
      const near=[p-1,p+1,p-w,p+w].filter(n=>n>=0&&n<w*h&&known[n]);
      if(!near.length){rest.push(p);continue}
      for(let k=0;k<3;k++)data[p*4+k]=near.reduce((s,n)=>s+data[n*4+k],0)/near.length;done.push(p);
    }
    if(!done.length)break;for(const p of done)known[p]=1;left=rest;
  }
  let seed=1;const rand=n=>(seed=(seed*48271)%2147483647)%n;
  const match=new Int32Array(w*h),cost=new Float64Array(w*h);
  const dist=(p,q,best)=>{
    let s=0;const px=p%w,py=p/w|0;
    for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){
      const a=(Math.max(0,Math.min(h-1,py+j))*w+Math.max(0,Math.min(w-1,px+i)))*4,b=(q+j*w+i)*4;
      for(let k=0;k<3;k++)s+=(data[a+k]-data[b+k])**2;
      if(s>=best)return s;
    }
    return s;
  };
  for(const p of todo)match[p]=src[rand(src.length)];
  for(let it=0;it<5;it++){
    const order=it%2?todo.slice().reverse():todo,step=it%2?-1:1;
    for(const p of order){
      cost[p]=dist(p,match[p],Infinity);
      const test=q=>{if(q<0||q>=w*h||!valid(q%w,q/w|0))return;const d=dist(p,q,cost[p]);if(d<cost[p]){cost[p]=d;match[p]=q}};
      for(const o of [step,step*w]){const n=p-o;if(n>=0&&n<w*h&&hole[n])test(match[n]+o)}
      for(let r=Math.max(w,h);r>=1;r>>=1)test(match[p]+rand(2*r+1)-r+(rand(2*r+1)-r)*w);
    }
    for(const p of todo)for(let k=0;k<3;k++)data[p*4+k]=data[match[p]*4+k];
  }
}
if(typeof module!=='undefined')module.exports={eraseFill};

// Coarse-to-fine harmonic interpolation for small marks on smooth surfaces.
// Only read known colors when coarsening so the removed object cannot bleed back.
function quickRepair(src,mask,w,h){
  const pixels=new Uint8ClampedArray(3*w*h);
  let known=0;
  for(let i=0;i<w*h;i++)if(!mask[i]){
    known++;
    for(let k=0;k<3;k++)pixels[3*i+k]=src[4*i+k];
  }
  if(!known)throw Error('缺少选区周围的参考像素');
  function solve(data,holes,width,height){
    if(width===1&&height===1)return;
    const cw=Math.ceil(width/2),ch=Math.ceil(height/2);
    const mini=new Float32Array(cw*ch*3),empty=new Uint8Array(cw*ch);
    for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){
      const a=y*cw+x;
      let count=0;
      for(let dy=0;dy<2&&2*y+dy<height;dy++)for(let dx=0;dx<2&&2*x+dx<width;dx++){
        const b=(2*y+dy)*width+2*x+dx;
        if(holes[b])continue;
        for(let k=0;k<3;k++)mini[3*a+k]+=data[3*b+k];
        count++;
      }
      if(count)for(let k=0;k<3;k++)mini[3*a+k]/=count;
      else empty[a]=1;
    }
    solve(mini,empty,cw,ch);
    const todo=[];
    for(let i=0;i<holes.length;i++)if(holes[i]){
      const a=Math.floor(i/width/2)*cw+Math.floor(i%width/2);
      for(let k=0;k<3;k++)data[3*i+k]=mini[3*a+k];
      todo.push(i);
    }
    for(let j=0;j<14;j++)for(const i of todo){
      const x=i%width;
      for(let k=0;k<3;k++){
        const a=3*i+k;
        data[a]=(data[x?a-3:a]+data[x+1<width?a+3:a]+data[i>=width?a-width*3:a]+data[i+width<holes.length?a+width*3:a])*.25;
      }
    }
  }
  const values=Float32Array.from(pixels);
  solve(values,mask,w,h);pixels.set(values);return pixels;
}
if(typeof module!=='undefined')module.exports.quickRepair=quickRepair;
