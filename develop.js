// Local development settings, shared by full resolution output and previews.
const Develop=(()=>{
  const clamp=(n,l=0,h=1)=>Math.min(h,Math.max(l,n));
  const limits={
    exposure:[-50,50],whites:[],blacks:[],texture:[],clarity:[],dehaze:[],
    denoise:[0],chroma:[0],distort:[],falloff:[],midpoint:[0,100,50],
    vertical:[],horizontal:[],angle:[-450,450],aspect:[],scale:[50,200,100],shiftX:[],shiftY:[],
    redH:[],redS:[],greenH:[],greenS:[],blueH:[],blueS:[],
    lights:[],darks:[],peak:[],toe:[],flipX:[0,1],flipY:[0,1],lock:[0,1,1],
    profile:[0,4],film:[0,9],filmStrength:[0,100,80],absolute:[0,1],glow:[0],sun:[0],daylight:[0]
  };
  const ranges=['红色','黄色','绿色','青色','蓝色','洋红色','白色','中间色（灰色）','黑色'];
  const channels=['红','绿','蓝'];
  for(let n=0;n<9;n++)for(const k of 'cmyk')limits[k+n]=[];
  for(let n=0;n<3;n++){
    limits['lo'+n]=[0,254];limits['hi'+n]=[1,255,255];limits['gamma'+n]=[10,190,100];
  }
  const films=['无','富士 NC','富士 NN','富士 CC','富士黑白 R','柯达 5207','哈苏蓝','徕卡 M9','全能 400','理光正负片'];
  const looks=['港风影调','古风逆光','梦幻轮廓光','日式清新胶片','青橙电影','黑白银盐','自然光','夕阳光','发光','冷调月光','舞台霓虹','暖白柔光'];
  function safe(v){
    const s={};
    for(const [k,[min=-100,max=100,d=0]] of Object.entries(limits))s[k]=Number.isFinite(v?.[k])?clamp(v[k],min,max):d;
    for(const k of ["profile","film","absolute","lock","flipX","flipY"])s[k]=Math.round(s[k]);
    s.layers=Array.isArray(v?.layers)?v.layers.filter(l=>l&&looks.includes(l.name)).slice(0,16).map(l=>({
      name:l.name,amount:Number.isFinite(l.amount)?clamp(l.amount,0,100):80,enabled:l.enabled!==false,
      blend:['正常','滤色','正片叠底','柔光'].includes(l.blend)?l.blend:'正常'
    })):[];
    return s;
  }
  const neutral=safe();
  function blend(a,b,t){
    a=safe(a);b=safe(b);if(t<=0)return a;if(t>=1)return b;
    for(const k of Object.keys(limits))b[k]=['absolute','lock','flipX','flipY','profile','film'].includes(k)?(t<.5?a[k]:b[k]):a[k]+(b[k]-a[k])*t;
    b.layers=[...a.layers.map(l=>({...l,amount:l.amount*(1-t)})),...b.layers.map(l=>({...l,amount:l.amount*t}))];
    return b;
  }
  const geometry=['distort','vertical','horizontal','angle','aspect','scale','shiftX','shiftY','flipX','flipY'];
  function projection(w,h,s){
    const a=s.angle*Math.PI/1800,co=Math.cos(a),si=Math.sin(a),ratio=w/h;
    const xs=(s.flipX?-1:1)*100/s.scale/Math.pow(2,s.aspect/150),ys=(s.flipY?-1:1)*100/s.scale;
    function map(x,y,scale){
      x=(x-s.shiftX/100)*xs*scale;y=(y-s.shiftY/100)*ys*scale;
      const u=co*x+si*y/ratio,v=co*y-si*x*ratio;
      const f=(1+s.distort*.0018*(u*u+v*v))/Math.max(.25,1+s.vertical*.003*v+s.horizontal*.003*u);
      return [u*f,v*f];
    }
    let z=1;
    if(s.lock){
      for(let k=0;k<18;k++){
        let max=1;
        for(let t=-1;t<=1;t+=.25)for(const [x,y] of [[-1,t],[1,t],[t,-1],[t,1]]){
          const [u,v]=map(x,y,z);max=Math.max(max,Math.abs(u),Math.abs(v));
        }
        if(max<=1.00001)break;z/=Math.min(max,1.25);
      }
    }
    return (x,y)=>map(x,y,z);
  }
  function projectPoint(w,h,x,y,input){
    const s=safe(input);
    const [u,v]=projection(w,h,s)(2*x-1,2*y-1);
    return {x:clamp((u+1)/2),y:clamp((v+1)/2)};
  }
  function transform(data,w,h,s){
    if(!geometry.some(k=>s[k]!==neutral[k]))return;
    const project=projection(w,h,s);
    const src=data.slice();
    for(let y=0,n=0;y<h;y++)for(let x=0;x<w;x++,n+=4){
      const [u,v]=project((2*x+1)/w-1,(2*y+1)/h-1);
      if(!s.lock&&(Math.abs(u)>1||Math.abs(v)>1)){data.fill(0,n,n+4);continue}
      const px=clamp((u+1)*w/2-.5,0,w-1),py=clamp((v+1)*h/2-.5,0,h-1);
      const l=Math.floor(px),t=Math.floor(py),fx=px-l,fy=py-t;
      const i=(t*w+l)*4,j=l+1<w?4:0,d=t+1<h?w*4:0;
      for(let c=0;c<4;c++)data[n+c]=(src[i+c]*(1-fx)+src[i+j+c]*fx)*(1-fy)+(src[i+d+c]*(1-fx)+src[i+d+j+c]*fx)*fy;
    }
  }
  function detail(d,w,h,s){
    if(!(s.denoise||s.chroma||s.texture||s.clarity||s.glow))return;
    const src=d.slice(),step=Math.max(2,Math.round(Math.min(w,h)/170));
    for(let y=0,n=0;y<h;y++)for(let x=0;x<w;x++,n+=4){
      const wideX=(x>=step&&x+step<w)?step*4:0,wideY=(y>=step&&y+step<h)?step*w*4:0;
      const sx=x>0&&x<w-1?4:0,sy=y>0&&y<h-1?w*4:0;
      let lumDiff=0;
      for(let k=n;k<n+3;k++)lumDiff+=(src[k]-(src[k-sx]+src[k+sx]+src[k-sy]+src[k+sy])/4)/3;
      const smooth=1/(1+lumDiff*lumDiff/100);
      for(let k=n;k<n+3;k++){
        const f=src[k]-(src[k-sx]+src[k+sx]+src[k-sy]+src[k+sy])/4;
        const base=(src[k-wideX]+src[k+wideX]+src[k-wideY]+src[k+wideY])/4;
        d[k]=src[k]+f*s.texture/100+(src[k]-base)*s.clarity/180
          -smooth*(lumDiff*s.denoise+(f-lumDiff)*s.chroma)/100
          +s.glow*.003*base*(1-src[k]/255);
      }
    }
  }
  // Real-time layers use the same pixel operation for thumbnails, canvas and export.
  const recipes=[
    [1.16,1.08,9,8,-13,0], [.95,1.08,19,6,-9,55], [.82,.88,12,4,12,32],
    [.88,.87,7,13,18,12], [1.14,1.12,0,5,5,0], [1.17,0,1,1,1,0],
    [1.03,1,5,5,5,38], [1.02,1.12,16,4,-12,70], [.82,1,13,12,10,28],
    [1.09,.85,-12,1,18,0],[1.18,1.32,16,-8,23,5],[.93,.91,15,11,5,14]
  ];
  // Local film-inspired approximations (contrast, saturation, RGB offsets, light).
  const filmRecipes=[
    [.93,.83,6,6,3,0],[.98,1.05,9,4,-3,0],[1.09,.75,1,4,-5,0],
    [1.22,0,0,0,0,0],[.95,1.12,10,4,-4,0],[1.07,1.10,-7,1,10,0],
    [1.17,1.04,6,1,-3,0],[.94,.89,10,6,0,0],[1.20,1.18,2,5,-6,0]
  ];
  function process(d,w,h,input){
    const s=safe(input);
    transform(d,w,h,s);detail(d,w,h,s);
    const layers=s.layers.filter(l=>l.enabled&&l.amount).map(l=>({...l,r:recipes[looks.indexOf(l.name)]}));
    if(s.film)layers.unshift({amount:s.filmStrength,r:filmRecipes[s.film-1]});
    const chosen=ranges.map((_,i)=>[s['c'+i],s['m'+i],s['y'+i],s['k'+i]].some(Boolean)?i:-1).filter(i=>i>=0);
    const gain=2**(s.exposure/10),profile=[[1,1],[1.08,1.15],[.97,.92],[1.13,0],[.91,1.05]][s.profile];
    const table=channels.map((_,k)=>{
      const low=s['lo'+k],r=Math.max(1,s['hi'+k]-low);
      return Float32Array.from({length:256},(_,x)=>255*clamp((x-low)/r)**(100/s['gamma'+k]));
    });
    const primary=[s.redH,s.greenH,s.blueH],sat=[s.redS,s.greenS,s.blueS];
    const calibrate=primary.some(Boolean)||sat.some(Boolean);
    for(let y=0,n=0;y<h;y++)for(let x=0;x<w;x++,n+=4){
      const v=[table[0][d[n]],table[1][d[n+1]],table[2][d[n+2]]];
      const l=(v[0]*.2126+v[1]*.7152+v[2]*.0722)/255;
      const u=x/w-.5,t=y/h-.5;
      const edge=clamp((Math.sqrt(u*u+t*t)*1.42-s.midpoint*.008)/(1-s.midpoint*.008));
      const light=Math.max(0,1-((u-.34)**2+(t+.38)**2)*1.5)**2;
      const tone=s.whites*l**4*.75+s.blacks*(1-l)**4*.75+s.falloff*edge*edge
        +s.peak*Math.max(0,l*4-3)*.55+s.toe*Math.max(0,1-l*4)*.55
        +s.lights*Math.max(0,1-Math.abs(l-.66)*3)*.55+s.darks*Math.max(0,1-Math.abs(l-.33)*3)*.55;
      if(chosen.length){
        const [r,g,b]=v,hi=Math.max(...v),lo=Math.min(...v);
        const weights=[r-Math.max(g,b),Math.min(r,g)-b,g-Math.max(r,b),Math.min(g,b)-r,b-Math.max(r,g),Math.min(r,b)-g,2*lo-255,255-Math.abs(hi+lo-255)-(hi-lo),255-2*hi];
        for(const j of chosen){
          const weight=Math.max(0,weights[j])/255;
          for(let k=0;k<3;k++){
            const delta=(s['cmy'[k]+j]+s['k'+j])/100;
            v[k]-=weight*delta*(s.absolute?255:delta>=0?v[k]:255-v[k]);
          }
        }
      }
      if(calibrate){
        const tmp=v.slice();
        for(let k=0;k<3;k++){
          const val=(tmp[k]-Math.min(...tmp))/300;
          v[k]+=val*sat[k];v[(k+1)%3]+=val*(primary[k]-sat[k])*.5;v[(k+2)%3]-=val*(primary[k]+sat[k])*.5;
        }
      }
      for(let k=0;k<3;k++){
        const value=l*255+(v[k]-l*255)*profile[1];
        v[k]=((value*gain-128)*profile[0]+128+tone+s.daylight*.32+light*s.sun*(k===0?1:k===1?.56:.12)-128)* (1+s.dehaze*.004)+128;
      }
      for(const layer of layers){
        const r=layer.r,m=(v[0]*.2126+v[1]*.7152+v[2]*.0722),a=layer.amount/100;
        for(let k=0;k<3;k++){
          let q=clamp(((m+(v[k]-m)*r[1]-128)*r[0]+128+r[2+k]+light*r[5]*(k===2?.5:1))/255);
          const p=clamp(v[k]/255);
          if(layer.blend==='滤色')q=1-(1-q)*(1-p);
          if(layer.blend==='正片叠底')q*=p;
          if(layer.blend==='柔光')q=p+(2*q-1)*(q<.5?p*(1-p):Math.sqrt(p)-p);
          v[k]+=(255*q-v[k])*a;
        }
      }
      d[n]=v[0];d[n+1]=v[1];d[n+2]=v[2];
    }
  }
  function apply(canvas,input){
    if(!input)return;
    const s=safe(input);
    if(!s.layers.some(l=>l.amount&&l.enabled)&&!Object.keys(limits).some(k=>s[k]!==neutral[k]))return;
    const c=canvas.getContext('2d',{willReadFrequently:true}),im=c.getImageData(0,0,canvas.width,canvas.height);
    process(im.data,im.width,im.height,s);c.putImageData(im,0,0);
  }
  return {safe,blend,apply,transform,projectPoint,films,process,limits,ranges,channels,looks,neutral};
})();
if(typeof module!=='undefined')module.exports=Develop;
