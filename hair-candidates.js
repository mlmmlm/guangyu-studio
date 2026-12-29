// Body hair suggestions, evaluated only inside a model-derived skin mask.
// The training script shares the exact same directional feature extractor.
const HairCandidates=(()=>{
  const directions=[[4,0],[4,2],[3,3],[2,4],[0,4],[-2,4],[-3,3],[-4,2]];
  function features(Y,w,p){
    let strongest=-1,features;
    for(const [dx,dy] of directions){
      const step=dy*w+dx,half=Math.round(dy/2)*w+Math.round(dx/2);
      const across=Math.round(dx/2)*w-Math.round(dy/2);
      let total=0,minimum=1e6,uneven=0,variance=0;
      for(const offset of [-step,-half,0,half,step]){
        const k=p+offset,c=Y[k],a=Y[k+across]-c,b=Y[k-across]-c;
        total+=Math.min(a,b);
        minimum=Math.min(minimum,a,b);
        uneven+=Math.abs(a-b);
        variance+=Math.abs(c-Y[p]);
      }
      const strength=total/5;
      if(strength>strongest){
        strongest=strength;
        features=[strength,minimum,uneven/5,variance/5,Math.abs(Y[p+across*2]-Y[p-across*2]),Y[p]];
      }
    }
    return features;
  }
  // Trained by node training/body-hair.cjs
  const weights=[-2.548648,0.5413877,-0.207083,-0.3574797,-0.2359613,-0.0391139,0.0055122];
  function predict(f){
    if(!f)return 0;
    let z=weights[0];
    for(let j=0;j<f.length;j++)z+=weights[j+1]*f[j];
    return 1/(1+Math.exp(-z));
  }
  function detect(rgba,w,h,labels,owner){
    const n=w*h,Y=new Uint8Array(n),hits=new Uint8Array(n),out=new Uint8Array(n);
    for(let p=0;p<n;p++)Y[p]=(77*rgba[4*p]+150*rgba[4*p+1]+29*rgba[4*p+2])>>8;
    const skin=p=>labels[p]===2&&(!owner||owner[p]);
    for(let y=7;y<h-7;y++)for(let x=7;x<w-7;x++){
      const p=y*w+x;
      if(!skin(p)||!skin(p+6)||!skin(p-6)||!skin(p+6*w)||!skin(p-6*w))continue;
      if(Math.max(Y[p-2],Y[p+2],Y[p-2*w],Y[p+2*w])-Y[p]<6)continue;
      if(predict(features(Y,w,p))>.93)hits[p]=1;
    }
    // Isolated pixels are usually sensor noise. Require a cluster and
    // constrain the editing margin to the same person's skin.
    for(let y=7;y<h-7;y++)for(let x=7;x<w-7;x++){
      const p=y*w+x;if(!hits[p])continue;
      let support=0;
      for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++)support+=hits[p+j*w+i];
      if(support<6)continue;
      for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)if(skin(p+j*w+i))out[p+j*w+i]=1;
    }
    return out;
  }
  return {features,predict,detect};
})();
if(typeof module!=='undefined')module.exports=HairCandidates;
