// Isolated one-shot MLX jobs. Nothing supplied by the renderer is used as a file path.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const {root,folders,relocatedPython}=require('./cloud-local.cjs');
let local;
const configureLocal=dir=>(local=folders(dir));
function localAvailable(){
  if(process.platform!=='darwin'||process.arch!=='arm64')return false;
  try{local.resolve();return true}catch{return false}
}
let job,cloud;
const available=()=>cloud?cloud.enabled():localAvailable();
const busy=()=>!!job||!!cloud?.busy();
function cancel(){if(job)job.kill('SIGTERM');cloud?.cancel()}
async function edit(payload,progress=()=>{}){
  if(!available())throw Error('请先配置 FLUX.2 生成服务');
  if(busy())throw Error('请等待上一张照片处理完成');
  const {kind,image,detail,seed}=payload||{};
  const steps=payload?.steps===2?2:4;
  const edits={
    grin:'Change only the mouth into a genuine gentle smile showing a small natural row of upper teeth. Preserve the lips, cheeks, jaw and eyes.',
    closedSmile:'Make a relaxed closed-lip smile. Raise both corners of the mouth slightly, lips touching with no visible teeth.',
    closeLips:'Naturally close the mouth, putting the upper and lower lips together. No teeth visible. Preserve the exact lip color, shape and natural expression.',
    garment:'Professionally retouch the garment. Remove distracting creases, pilling, lint and stray threads without changing fabric texture, printed lettering, buttons, seams or cut.',
    moire:'Remove rainbow moire interference, false color and aliasing from patterned textile. Keep the weave, color, logos and true geometry of the design.',
    skirtVolume:'Gently expand the skirt below the waist into a flowing, fuller silhouette. Keep its color, material, length, waistband and the legs unchanged.',
    hem:'Straighten the dress hem and even the drape of the lower skirt, maintaining the true length, cut and folds.',
    shoes:'Remove mud, scuffs and dirt from the shoes, preserving the exact design, material, laces and wear highlights.',
    lint:'Clean lint, pilling, stray fibers and tiny dirt spots from clothes. Leave seams, texture and patterns untouched.',
    sweat:'Remove discolored wet perspiration patches from fabric and restore matching dry fabric color and texture.',
    petFur:'Remove only flyaway pet hairs against the background. Preserve the main fur outline, whiskers and natural coat.',
    petEye:'Brighten the pet eyes gently, retaining the real pupil shape, iris color and surrounding fur.',
    petIris:'Refine the natural radial iris detail of the animal eye. Preserve color, pupil shape and gaze.',
    petCatch:'Add a small, realistic photographic catchlight to the animal eye, matching existing light direction and preserving pupil and iris.',

    redraw1:'Clean only isolated pimples and tiny blemishes in the face. Keep pores, freckles, natural texture, nose, lips, eyelids, and shadows exactly as in this photograph.',
    redraw2:'Professionally retouch this portrait. Remove blemishes, even out patchy skin, softly reduce eye bags while retaining natural pores, expression and all facial features.',
    redraw3:'Re-render skin with refined realistic texture, subtle microcontrast and smooth tonal transitions. Lightly refine the eyes and lips without changing expression.',
    redraw4:'Repaint the face as a finely retouched studio portrait. Refine the eyelid contours, nose and lips, even the skin and sculpt soft cheek highlights. Retain the same person, pose and age.',
    redraw5:'Reconstruct this same face with detailed eyes, refined symmetrical features, clear lips and realistic fine luminous skin. Use high-end editorial portrait retouching and preserve the same identity, expression and age.',
    deShadow:'Remove hard cast shadows and dark shadow boundaries across the face. Restore evenly illuminated natural skin while keeping original features and pore detail.',
    softShadow:'Soften the edges and contrast of harsh cast shadows across this face with broad diffused light. Preserve natural three-dimensional modelling.',

    spring:'Decorate the background with subtle blooming pink cherry blossom trees and a few drifting petals.',
    summer:'Bring out a bright clear blue summer sky and delicate white clouds. Preserve the original skyline.',
    autumn:'Add golden autumn foliage and a few falling leaves with realistic perspective and lighting.',
    grass:'Fill bare patches on the ground with natural grass matching adjacent blades, shadows and perspective.',
    studio:'Create a tasteful photographic studio backdrop with seamless floor, soft depth and natural shadows.',
    beach:'Clean the beach sand of litter and footprints and enhance natural sand and water textures.',
    prop:'Repair damage to the existing prop, preserving its shape, material, size and color.',
    special:'Add subtle background light rays, floating dust and out-of-focus highlights consistent with the scene.',
    colorize:'Restore this scanned photograph, remove scratches, colorize naturally with realistic skin and muted faithful colors.',
    restore:'Repair scratches, dust, stains and faded contrast in the original scan. Preserve original tones and texture.',

    openEyes:'Open the closed eyelid naturally, matching the shape, iris colour, lighting and gaze of the other eye. Preserve eyelashes.',
    gaze:'Make both pupils look directly at the camera. Do not resize the eyes, change eyelid shape or alter expression.',
    glasses:'Remove specular glare from the glasses, revealing the original eyes. Keep lens transparency, frames and reflections of natural light.',
    smile:'Make a very subtle natural, relaxed smile by raising the corners of the lips. Preserve mouth opening, lip colour and existing teeth.',
    bangs:'Fill the gaps in the fringe over the forehead using realistic strands matching the hair colour, lighting, direction and focus.',
    makeup:'Refine uneven makeup around the eyebrows and lip edges with matching subtle natural makeup. Preserve face structure and expression.',
    folds:'Subtly soften the dark nasolabial folds near the mouth using natural adjacent skin texture. Do not change the smile.',
    oil:'Reduce specular skin glare and oily hotspots, preserving the original lighting, skin texture and pore detail.',
    hand:'Soften prominent veins and even hand skin tone without changing any fingers, jewellery, nails or hand shape.',
    feet:'Gently even the skin tone of the foot. Keep all toes, joints, edges and footwear unchanged.',
    arms:'Subtly slim the visible upper arms, matching surrounding contours. Preserve clothing, joints and straight background lines.',
    tattoo:'Remove visible tattoo ink and replace only the tattoo with natural skin matching surrounding texture and tone.',
    bodyHair:'Remove coarse body hair from exposed skin while retaining skin pores, anatomy and natural texture.',
    repairBG:'Restore straight background edges, vertical lines and consistent natural textures behind the person. Keep the subject untouched.',

    fill:'Replace the bright magenta region completely with the following photorealistic content. Remove all traces of magenta.',
    skin:'Remove acne, dark spots, small scars and redness from the skin. Preserve natural pores.',
    hair:'Fill the sparse patches along the hairline with natural matching hair strands.',
    volume:'Lift the roots and add volume at the crown of the hair while retaining the hairstyle.',
    chin:'Remove the double chin, smooth the fold under the jaw and define the natural jawline.',
    light:'Add soft diffused photographic fill light. Lift shadows gently, retain highlight detail.',
    snow:'Add delicate realistic snowfall and fresh snow on surfaces in a cool winter scene.',
    christmas:'Create photorealistic falling snow, pine branches and warm Christmas fairy lights in the background.',
    scene:'Enhance the landscape with atmospheric light, natural contrast, crisp details and richer colors.',
    fabric:'Steam out the wrinkles in the fabric while preserving the original seams and cloth texture.',
    stray:'Remove stray flyaway hairs, keeping the main hairstyle and background intact.',
    neck:'Soften horizontal wrinkles on the neck, retain realistic skin texture.',
    teeth:'Clean and gently whiten the existing teeth without changing their shape.',
    eye:'Remove under-eye bags and dark circles while keeping the eyes and expression unchanged.'
  };
  if(typeof kind!=='string'||(!['portrait','erase'].includes(kind)&&!Object.hasOwn(edits,kind))||!(image instanceof Uint8Array)||image.length<32||image.length>8*1024*1024)throw Error('输入无效');
  const png=Buffer.from(image);
  if(png.readUInt32BE(0)!==0x89504e47||png.readUInt32BE(16)!==512||png.readUInt32BE(20)!==512)throw Error('需要 512 像素的方形区域');
  const prompt=Object.hasOwn(edits,kind)?
    edits[kind]+' '+(typeof detail==='string'?detail.trim().slice(0,180):'')+' Keep the original composition, identity, camera angle and all unrelated details unchanged.':
    kind==='portrait'?
    'Subtly retouch this same portrait photograph. Even out patchy skin and remove tiny blemishes and redness on the face. Preserve the original skin tone, natural pores, identity, expression, makeup, eyes, hair, lighting and exact geometry. No beauty filter or plastic skin.':
    'Erase the entire bright magenta painted area. Replace all magenta with a seamless continuation of the existing surrounding background. '+(typeof detail==='string'?detail.trim().slice(0,180):'')+' Match perspective, texture, lighting and depth of field. No new foreground objects. Keep everything else identical.';
  if(cloud&&!cloud.usesNative()){
    const output=await cloud.edit(png,prompt,Number.isInteger(seed)?seed:37);
    progress(steps);
    return output;
  }
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guangyu-edit-'));
  try{
    fs.writeFileSync(path.join(dir,'source.png'),png,{mode:0o600});
    await new Promise((resolve,reject)=>{
      const config=local.resolve(),{cli,model}=config,python=relocatedPython(config,dir);
    const env={...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',TOKENIZERS_PARALLELISM:'false',MPLCONFIGDIR:dir};
      const args=['-I',cli,'--model',model,'--base-model','flux2-klein-4b','--low-ram','--steps',String(steps),'--guidance','1.0','--height','512','--width','512','--image-paths','source.png','--prompt',prompt,'--seed',String(Number.isInteger(seed)?seed>>>0:37),'--no-exif','--output','out.png'];
      const child=job=spawn(python,args,{env,cwd:dir,stdio:['ignore','pipe','pipe']});
      let log='';
      const read=data=>{
        log=(log+String(data)).slice(-1400);
        const m=String(data).match(/([0-4])\s*\/\s*([24])\b/);if(m&&Number(m[2])===steps)progress(Number(m[1]));
      };
      child.stderr.on('data',read);child.stdout.on('data',read);
      const timer=setTimeout(()=>child.kill('SIGKILL'),600000);
      child.once('error',reject);
      child.once('close',(code,signal)=>{
        clearTimeout(timer);
        if(signal)return reject(Error(signal==='SIGTERM'?'已取消生成':'处理超时或内存不足'));
        if(code!==0||!fs.existsSync(path.join(dir,'out.png'))){
          if(process.env.GUANGYU_TEST)console.error(log);
          reject(Error(log.includes('No Metal device')?'无法使用 Metal 图形处理器，请在本机桌面打开光屿':'生成失败，请检查本机模型文件及可用内存'));return;
        }
        resolve();
      });
    });
    return new Uint8Array(fs.readFileSync(path.join(dir,'out.png')));
  }finally{
    job=null;
    for(const n of fs.readdirSync(dir))fs.rmSync(path.join(dir,n),{recursive:true,force:true});
    fs.rmdirSync(dir);
  }
}
module.exports={available,localAvailable,edit,cancel,busy,root,configureLocal,setCloud:value=>{cloud=value}};
