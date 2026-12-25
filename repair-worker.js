// Private worker, model and input never leave the device.
let session;
async function repair({rgb,mask}){
  if(!session){
    importScripts('./assets/repair/ort.wasm.min.js');
    ort.env.wasm.wasmPaths=new URL('./assets/repair/',self.location.href).href;
    ort.env.wasm.numThreads=1;
    session=await ort.InferenceSession.create('./assets/repair/lama.onnx',{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  }
  const n=512*512,planes=new Float32Array(3*n);
  for(let i=0;i<n;i++)for(let k=0;k<3;k++)planes[k*n+i]=rgb[4*i+k]/255;
  const feeds={image:new ort.Tensor('float32',planes,[1,3,512,512]),mask:new ort.Tensor('float32',Float32Array.from(mask),[1,1,512,512])};
  const result=await session.run(feeds),output=result[session.outputNames[0]];
  if(output.data.length!==3*n)throw Error('图像尺寸异常');
  let max=0;
  for(let i=0;i<3*n;i++)max=Math.max(max,output.data[i]);
  if(!Number.isFinite(max)||max<=0)throw Error('无效图像');
  const out=new Uint8ClampedArray(n*3);
  for(let i=0;i<n;i++)for(let k=0;k<3;k++)out[i*3+k]=output.data[k*n+i]*(max<=1.5?255:1);
  output.dispose();
  return out;
}
self.onmessage=async e=>{
  try{const pixels=await repair(e.data);self.postMessage({pixels},[pixels.buffer])}
  catch(error){self.postMessage({error:String(error.message).slice(0,300)})}
};
