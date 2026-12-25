// Texture-preserving skin processing. All radii are in image pixels.
function skinLuma(d,i){return .2126*d[i]+.7152*d[i+1]+.0722*d[i+2]}
function skinRamp(lo,hi,x){const t=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));return t*t*(3-2*t)}
function skinCanvas(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
// Three separable box passes approximate a Gaussian on canvas implementations
// without a 2D filter (including some mobile WebViews).
function skinBoxBlur(data,w,h,sigma){
  const n=3,ideal=Math.sqrt(12*sigma*sigma/n+1);
  let lower=Math.floor(ideal);if(lower%2===0)lower--;
  lower=Math.max(1,lower);
  const upper=lower+2,m=Math.round((12*sigma*sigma-n*lower*lower-4*n*lower-3*n)/(-4*lower-4));
  let src=new Uint8ClampedArray(data),tmp=new Uint8ClampedArray(data.length);
  function pass(horizontal,radius){
    const lines=horizontal?h:w,length=horizontal?w:h,step=horizontal?4:w*4,diam=radius*2+1;
    for(let line=0;line<lines;line++){
      const start=horizontal?line*w*4:line*4;
      for(let k=0;k<3;k++){
        let sum=0;
        for(let j=-radius;j<=radius;j++)sum+=src[start+Math.max(0,Math.min(length-1,j))*step+k];
        for(let j=0;j<length;j++){
          const at=start+j*step;
          tmp[at+k]=sum/diam;
          sum+=src[start+Math.min(length-1,j+radius+1)*step+k]-src[start+Math.max(0,j-radius)*step+k];
        }
      }
      for(let j=0;j<length;j++)tmp[start+j*step+3]=src[start+j*step+3];
    }
    const swap=src;src=tmp;tmp=swap;
  }
  for(let i=0;i<n;i++){
    const radius=Math.floor(((i<m?lower:upper)-1)/2);
    if(radius){pass(true,radius);pass(false,radius)}
  }
  return src;
}
function skinBands(im,sigma,detailRatio=.40){
  const w=im.width,h=im.height,pad=Math.ceil(sigma*3)+2;
  const base=skinCanvas(w,h),bc=base.getContext('2d',{willReadFrequently:true});
  if(!('filter' in bc))return {fine:skinBoxBlur(im.data,w,h,Math.max(.65,sigma*detailRatio)),
    low:skinBoxBlur(im.data,w,h,sigma),w,h};
  bc.putImageData(im,0,0);
  const padded=skinCanvas(w+pad*2,h+pad*2),pc=padded.getContext('2d');
  // Extend the outermost pixels so blur never samples transparent black.
  const xs=[0,0,w-1],ys=[0,0,h-1],sw=[1,w,1],sh=[1,h,1];
  const dx=[0,pad,pad+w],dy=[0,pad,pad+h],dw=[pad,w,pad],dh=[pad,h,pad];
  for(let y=0;y<3;y++)for(let x=0;x<3;x++)
    pc.drawImage(base,xs[x],ys[y],sw[x],sh[y],dx[x],dy[y],dw[x],dh[y]);
  const blurred=skinCanvas(padded.width,padded.height);
  const cc=blurred.getContext('2d',{willReadFrequently:true});
  function band(radius){
    cc.clearRect(0,0,blurred.width,blurred.height);
    cc.filter='blur('+radius+'px)';cc.drawImage(padded,0,0);cc.filter='none';
    return cc.getImageData(pad,pad,w,h).data;
  }
  return {fine:band(Math.max(.65,sigma*detailRatio)),low:band(sigma),w,h};
}
function skinAdjustPixel(out,i,bands,j,amount,blemish=0,mode='all'){
  const {fine,low,w,h}=bands;
  const r=out[i],g=out[i+1],b=out[i+2];
  const y=Math.floor(j/4/w),x=(j/4)%w;
  const left=x?j-4:j,right=x+1<w?j+4:j,up=y?j-w*4:j,down=y+1<h?j+w*4:j;
  const edge=Math.max(Math.abs(skinLuma(fine,right)-skinLuma(fine,left)),
    Math.abs(skinLuma(fine,down)-skinLuma(fine,up)))*.5;
  const protect=1-.92*skinRamp(5,24,edge);
  const s=Math.max(0,Math.min(1,amount))*protect;
  if(mode==='wrinkle'){
    const darkLine=Math.max(0,skinLuma(low,j)-skinLuma(fine,j));
    const lift=Math.min(12,darkLine)*skinRamp(.4,3.5,darkLine)*Math.max(0,Math.min(1,amount))*(1-.55*skinRamp(5,24,edge))*.75;
    for(let k=0;k<3;k++)out[i+k]+=lift;
    return;
  }
  const red=Math.max(0,(fine[j]-fine[j+1])-(low[j]-low[j+1]),
    .4*((r-g)-(low[j]-low[j+1])));
  const dark=Math.max(0,skinLuma(low,j)-skinLuma(fine,j),
    .4*(skinLuma(low,j)-(.2126*r+.7152*g+.0722*b)));
  const confidence=mode==='redness'?skinRamp(2,12,red):
    mode==='spots'?skinRamp(3,15,dark):Math.max(skinRamp(2,12,red),skinRamp(3,15,dark));
  const fix=Math.max(0,Math.min(1,blemish))*confidence*protect*.72;
  const midStrength=mode==='textureSmooth'?.34:mode==='frequencySmooth'?.55:.42;
  for(let k=0;k<3;k++){
    // Reduce mid-frequency unevenness while retaining almost all fine detail.
    const original=k===0?r:k===1?g:b;
    out[i+k]=original+s*((low[j+k]-fine[j+k])*midStrength+(fine[j+k]-original)*.025)
      +fix*((low[j+k]-fine[j+k])+(fine[j+k]-original)*.65);
  }
}
function skinRetouchImageData(im,amount,blemish,mask,faceWidth){
  if(!amount&&!blemish)return;
  const w=im.width,h=im.height,src=new Uint8ClampedArray(im.data);
  const sigma=Math.max(2,Math.min(64,faceWidth*.024));
  const spotSigma=Math.max(2,Math.min(24,faceWidth*.008));
  const pad=Math.ceil(Math.max(amount?sigma:0,blemish?spotSigma:0)*3)+2,tile=640;
  for(let top=0;top<h;top+=tile)for(let left=0;left<w;left+=tile){
    const tw=Math.min(tile,w-left),th=Math.min(tile,h-top);
    // Avoid allocating filter buffers for tiles outside the selected regions.
    let active=false;
    for(let yy=top;yy<top+th&&!active;yy+=8)
      for(let xx=left;xx<left+tw;xx+=8)if(mask(xx,yy)>0){active=true;break}
    if(!active&&mask(left+tw-1,top+th-1)<=0)continue;
    const x0=Math.max(0,left-pad),y0=Math.max(0,top-pad);
    const x1=Math.min(w,left+tw+pad),y1=Math.min(h,top+th+pad);
    const twp=x1-x0,thp=y1-y0,part=new ImageData(twp,thp);
    for(let y=0;y<thp;y++)part.data.set(src.subarray(((y+y0)*w+x0)*4,((y+y0)*w+x1)*4),y*twp*4);
    const bands=amount?skinBands(part,sigma):null;
    const spotBands=blemish?skinBands(part,spotSigma,.22):null;
    for(let y=top;y<top+th;y++)for(let x=left;x<left+tw;x++){
      const weight=mask(x,y);if(weight<=0)continue;
      const i=(y*w+x)*4,j=((y-y0)*twp+x-x0)*4;
      if(bands)skinAdjustPixel(im.data,i,bands,j,amount*weight,0);
      if(spotBands)skinAdjustPixel(im.data,i,spotBands,j,0,blemish*weight);
    }
  }
}
