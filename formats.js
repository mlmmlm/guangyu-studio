// TIFF, HEIF and camera RAW import. RAW uses the camera's embedded JPEG preview.
const RAW_EXT=/\.(cr2|cr3|nef|nrw|arw|sr2|dng|orf|rw2|raf|pef|srw)$/i;
const vendorJobs={};
function loadVendor(name){
  return vendorJobs[name]||(vendorJobs[name]=new Promise((ok,fail)=>{
    const s=document.createElement('script');s.src='./assets/vendor/'+name;s.onload=ok;
    s.onerror=()=>{delete vendorJobs[name];fail(Error(name))};document.head.append(s);
  }));
}
// Embedded JPEGs with their pixel size, largest first. Lossless sensor data is skipped.
function rawPreviews(b){
  const found=[];
  for(let i=0;i<b.length-4;i++){
    if(b[i]!==255||b[i+1]!==216||b[i+2]!==255)continue;
    let p=i+2,exif=false;
    while(p+9<b.length&&b[p]===255){
      const m=b[p+1],len=b[p+2]*256+b[p+3];
      if(m===225&&b[p+4]===69&&b[p+5]===120)exif=true;
      if(m>=192&&m<=194){found.push({at:i,exif,h:b[p+5]*256+b[p+6],w:b[p+7]*256+b[p+8]});break}
      if(m===195||m===218||len<2)break;
      p+=2+len;
    }
  }
  return found.sort((a,c)=>c.w*c.h-a.w*a.h);
}
function tiffOrientation(b){
  if(b.length<8||(b[0]!==73&&b[0]!==77))return 1;
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),le=b[0]===73,off=v.getUint32(4,le);
  if(off+2>b.length)return 1;
  for(let n=0,c=v.getUint16(off,le);n<c;n++){const at=off+2+n*12;if(at+12>b.length)break;if(v.getUint16(at,le)===274)return v.getUint16(at+8,le)}
  return 1;
}
function canvasFile(c,name){
  return new Promise((ok,fail)=>c.toBlob(x=>x?ok(new File([x],name,{type:'image/jpeg'})):fail(Error('encode')),'image/jpeg',.95));
}
function pixelsCanvas(data,w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  c.getContext('2d').putImageData(new ImageData(data,w,h),0,0);return c;
}
async function convertRaw(f){
  const bytes=new Uint8Array(await f.arrayBuffer());
  for(const p of rawPreviews(bytes)){
    let img;const url=URL.createObjectURL(new Blob([bytes.subarray(p.at)],{type:'image/jpeg'}));
    try{img=await loadImage(url)}catch{continue}finally{URL.revokeObjectURL(url)}
    const turn=p.exif?0:({3:2,6:1,8:3}[tiffOrientation(bytes)]||0);
    const c=document.createElement('canvas'),w=img.naturalWidth,h=img.naturalHeight;
    c.width=turn%2?h:w;c.height=turn%2?w:h;
    const x=c.getContext('2d');x.translate(c.width/2,c.height/2);x.rotate(turn*Math.PI/2);x.drawImage(img,-w/2,-h/2);
    if(Math.max(w,h)<3000)toast(f.name+' 只含 '+w+'×'+h+' 预览图');
    return canvasFile(c,f.name);
  }
  throw Error('no preview');
}
async function convertTiff(f){
  await loadVendor('pako_inflate.min.js');await loadVendor('UTIF.js');
  const buf=await f.arrayBuffer(),pages=UTIF.decode(buf);
  const page=pages.sort((a,b)=>(b.t256?.[0]||0)-(a.t256?.[0]||0))[0];
  if(!page||page.t256[0]*page.t257[0]>60000000)throw Error('size');
  UTIF.decodeImage(buf,page);
  const c=pixelsCanvas(new Uint8ClampedArray(UTIF.toRGBA8(page).buffer),page.width,page.height);
  return canvasFile(c,f.name);
}
async function convertHeif(f){
  // Safari decodes HEIF natively; other engines use the bundled libheif.
  const url=URL.createObjectURL(f);
  try{await loadImage(url);return new File([f],f.name,{type:'image/heic'})}catch{}finally{URL.revokeObjectURL(url)}
  await loadVendor('libheif-bundle.js');
  const lib=await window.libheif(),image=new lib.HeifDecoder().decode(new Uint8Array(await f.arrayBuffer()))[0];
  if(!image)throw Error('decode');
  const w=image.get_width(),h=image.get_height();
  if(w*h>60000000)throw Error('size');
  const out=await new Promise((ok,fail)=>image.display(new ImageData(w,h),d=>d?ok(d):fail(Error('decode'))));
  return canvasFile(pixelsCanvas(out.data,w,h),f.name);
}
const importBeforeFormats=importFiles;
importFiles=async function(files){
  const ready=[];
  for(const f of Array.from(files)){
    const convert=RAW_EXT.test(f.name)?convertRaw:/\.tiff?$/i.test(f.name)?convertTiff:/\.(heic|heif|hif)$/i.test(f.name)?convertHeif:null;
    if(!convert){ready.push(f);continue}
    toast('正在读取 '+f.name);
    try{ready.push(await convert(f))}catch(e){console.error(e);toast('无法读取 '+f.name)}
  }
  return importBeforeFormats(ready);
};
$('file').accept='image/*,.heic,.heif,.hif,.tif,.tiff,.cr2,.cr3,.nef,.nrw,.arw,.sr2,.dng,.orf,.rw2,.raf,.pef,.srw';
