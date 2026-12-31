// Shared inference code. Workers and the compatibility path use identical model options.
(()=>{
  const background=typeof document==='undefined';
  if(background)importScripts('./assets/ai/vision.js');
  const asset=name=>new URL('./assets/ai/'+name,background?self.location.href:document.baseURI).href;
  const models=new Map();
  const tasks={
    face:['FaceLandmarker','face_landmarker.task',{numFaces:12,outputFaceBlendshapes:true}],
    scene:['ImageSegmenter','selfie_multiclass.tflite',{outputCategoryMask:true,outputConfidenceMasks:false}],
    hair:['ImageSegmenter','hair_segmenter.tflite',{outputCategoryMask:false,outputConfidenceMasks:true}],
    pose:['PoseLandmarker','pose_landmarker_lite.task',{numPoses:6}],
    hands:['HandLandmarker','hand_landmarker.task',{numHands:8}],
    people:['PoseLandmarker','pose_landmarker_lite.task',{numPoses:10,minPoseDetectionConfidence:.35,outputSegmentationMasks:true}]
  };
  async function model(name){
    if(models.has(name))return models.get(name);
    const [type,file,config]=tasks[name],v=self.LumaVision;
    const files=await v.FilesetResolver.forVisionTasks(asset('wasm'));
    const detector=await v[type].createFromOptions(files,{
      baseOptions:{modelAssetPath:asset(file),delegate:'CPU'},runningMode:'IMAGE',...config
    });
    models.set(name,detector);return detector;
  }
  async function infer(input,kind){
    const out={};
    if(kind!=='segment'){
      const face=(await model('face')).detect(input);
      out.faceLandmarks=face.faceLandmarks||[];
      out.faceBlendshapes=face.faceBlendshapes;
      if(kind==='face')return out;
    }
    const segmentation=(await model('scene')).segment(input);
    try{
      const mask=segmentation.categoryMask;
      if(!mask)throw Error('未返回人物分割');
      out.seg={w:mask.width,h:mask.height,labels:new Uint8Array(mask.getAsUint8Array())};
    }finally{segmentation.close()}
    const {w,h,labels}=out.seg;
    if(kind==='people'){
      let found;
      try{
        found=(await model('people')).detect(input);
        out.poses=(found.segmentationMasks||[]).map((m,j)=>{
          const raw=m.getAsFloat32Array(),mask=new Float32Array(w*h);
          if(m.width===w&&m.height===h)mask.set(raw);
          else for(let y=0;y<h;y++)for(let x=0;x<w;x++)
            mask[y*w+x]=raw[Math.floor(y*m.height/h)*m.width+Math.floor(x*m.width/w)];
          return {points:found.landmarks[j],mask};
        });
      }catch(e){console.warn('使用人脸和人物分割识别',e)}
      finally{found?.close()}
    }
    if(kind!=='portrait')return out;
    if(out.faceLandmarks.length===1){
      let hair;
      try{
        hair=(await model('hair')).segment(input);
        const m=hair.confidenceMasks?.[1];
        if(m){
          const confidence=m.getAsFloat32Array();
          for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const n=y*w+x;
            if((labels[n]===0||labels[n]===5)&&confidence[Math.floor((y+.5)*m.height/h)*m.width+Math.floor((x+.5)*m.width/w)]>.8)labels[n]=1;
          }
        }
      }catch(e){console.warn('头发细分不可用',e)}
      finally{hair?.close()}
    }
    try{
      const pose=(await model('pose')).detect(input);
      try{out.body={poses:pose.landmarks||[],hands:[]}}finally{pose.close?.()}
      out.body.hands=(await model('hands')).detect(input).landmarks||[];
    }catch(e){console.warn('身体或手部识别不可用',e)}
    return out;
  }
  if(background){
    self.onmessage=async({data:{bitmap,kind}})=>{
      try{
        const result=await infer(bitmap,kind);
        const transfers=result.seg?[result.seg.labels.buffer]:[];
        for(const p of result.poses||[])transfers.push(p.mask.buffer);
        self.postMessage({result},transfers);
      }catch(err){self.postMessage({error:String(err)})}
      finally{bitmap.close()}
    };
    return;
  }
  let worker,disabled=false,queue=Promise.resolve();
  async function run(input,kind){
    if(!disabled&&self.Worker&&self.OffscreenCanvas&&self.createImageBitmap){
      let bitmap,timer;
      try{
        worker??=new Worker(new URL('./local-vision.js',document.baseURI),{name:'光屿离线识别'});
        bitmap=await createImageBitmap(input);
        return await new Promise((resolve,reject)=>{
          timer=setTimeout(()=>reject(Error('识别超时')),90000);
          worker.onerror=e=>reject(Error(e.message));
          worker.onmessageerror=()=>reject(Error('识别结果传输失败'));
          worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.result);
          worker.postMessage({kind,bitmap},[bitmap]);
        });
      }catch(err){
        disabled=true;worker?.terminate();bitmap?.close();
        console.warn('后台识别不可用，使用内置兼容模式',err);
      }finally{clearTimeout(timer)}
    }
    await new Promise(resolve=>setTimeout(resolve,0));
    return infer(input,kind);
  }
  // One request at a time bounds temporary bitmap memory during batch import.
  self.localVision=(input,kind='portrait')=>{
    const result=queue.then(()=>run(input,kind));
    queue=result.catch(()=>{});return result;
  };
})();
