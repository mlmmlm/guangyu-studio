// Shared gesture scaling. Distances are in CSS pixels.
const previewGestureGain=1.22;
function previewPinchScale(scale,previousDistance,distance){
  if(previousDistance<1||distance<1)return scale;
  return scale*Math.pow(distance/previousDistance,previewGestureGain);
}
function previewWheelDelta(delta,mode,pageHeight){
  return delta*(mode===1?16:mode===2?pageHeight:1);
}
if(typeof module!=='undefined'&&module.exports)module.exports={previewPinchScale,previewWheelDelta};
