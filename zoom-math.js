// Shared gesture scaling. Distances are in CSS pixels.
const previewGestureGain=1.22;
function previewPinchScale(scale,previousDistance,distance){
  if(previousDistance<1||distance<1)return scale;
  return scale*Math.pow(distance/previousDistance,previewGestureGain);
}
function previewWheelDelta(delta,mode,pageHeight){
  return delta*(mode===1?16:mode===2?pageHeight:1);
}
// Zoom is a display transform. It must never inflate the processing canvas.
function previewLongEdge(w,h,mobile,quality=3000){
  const cap=mobile?1800:[2000,3000,4000].includes(quality)?quality:3000;
  return Math.max(1,Math.min(Math.max(w,h),cap));
}
if(typeof module!=='undefined'&&module.exports)module.exports={previewLongEdge,previewPinchScale,previewWheelDelta};
// Discrete sizes keep the geometry and portrait caches reusable between frames.
function adaptivePreview(){
  const edges=[480,640,800,1024,1280];
  let level=2,quick=0,slow=0;
  return {
    edge:(limit,portrait)=>Math.min(limit,edges[Math.min(level,portrait?4:3)]),
    sample(ms){
      if(ms>42){
        quick=0;
        if(++slow>=2||ms>85){level=Math.max(0,level-1);slow=0}
      }else if(ms<17){
        slow=0;
        if(++quick>=8){level=Math.min(4,level+1);quick=0}
      }else{quick=0;slow=0}
    }
  };
}
if(typeof module!=='undefined'&&module.exports)module.exports.adaptivePreview=adaptivePreview;
