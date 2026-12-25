const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {scan,watch}=require('../desktop/folder.cjs');
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
test('capture receiver reads only new stable photos and stops on disconnect',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'gy-receive-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const put=(name,text)=>fs.writeFile(path.join(dir,name),text);
  await put('old.JPG','existing');await put('.hidden.jpg','ignored');await put('text.log','ignored');
  assert.deepEqual([...(await scan(dir)).keys()],['old.JPG']);
  const received=[],stop=await watch(dir,x=>received.push(x.name),assert.fail,20);
  t.after(stop);
  await put('new.jpeg','image');await put('empty.png','');
  for(let j=0;j<30&&!received.length;j++)await wait(20);
  stop();await put('stopped.jpg','x');await wait(80);
  assert.deepEqual(received,['new.jpeg']);
});
