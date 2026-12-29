// Shared gesture scaling. Distances are in CSS pixels.
const previewGestureGain=1.22;
function previewPinchScale(scale,previousDistance,distance){
  if(previousDistance<1||distance<1)return scale;
  return scale*Math.pow(distance/previousDistance,previewGestureGain);
}
function previewWheelDelta(delta,mode,pageHeight){
  return delta*(mode===1?16:mode===2?pageHeight:1);
}
// Zoom only changes the canvas display size, never the preview buffer budget.
function previewLongEdge(width,height,mobile,quality=3000){
  const desktopLimit=[2000,3000,4000].includes(quality)?quality:3000;
  return Math.min(Math.max(width,height),mobile?1800:desktopLimit);
}
if(typeof module!=='undefined'&&module.exports)module.exports={previewPinchScale,previewWheelDelta,previewLongEdge};
