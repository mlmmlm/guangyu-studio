const test=require('node:test'),assert=require('node:assert/strict');
const AI=require('../scene-engine.js');
function setup(){
  const w=180,h=120,n=60,ids=new Uint16Array(w*h);
  function rect(x,y,a,b){
    return (i,j)=>i>=x&&i<a&&j>=y&&j<b;
  }
  const subject=rect(65,5,112,110),right=rect(110,8,140,34);
  const back=rect(25,10,59,31),chair=rect(1,60,23,94);
  for(let i=0;i<ids.length;i++)if(subject(i%w,i/w|0))ids[i]=7;
  function tile(x,y,w,h,...regions){
    const masks=regions.map(f=>{
      let s='';
      for(let j=0;j<n;j++)for(let i=0;i<n;i++)
        s+=String.fromCharCode(f(x+(i+.5)*w/n,y+(j+.5)*h/n)?255:0);
      return btoa(s);
    });
    return {x,y,w,h,masks};
  }
  const map={ids,w,h,persons:[{id:7,count:47*105,x0:65,y0:5,x1:111,y1:109}]};
  const tiles=[tile(0,0,w,h,subject,right),tile(0,0,60,60,back),tile(36,0,60,60,back),
    tile(99,0,60,60,right),tile(0,50,60,60,chair)];
  return {map,batch:{w,h,grid:n,tiles}};
}
test('independent crops recover a back-facing person, merge repeated views and ignore a chair',()=>{
  const {map,batch}=setup(),before=map.ids.slice();
  AI.recoverPeople(map,batch);
  assert.equal(map.persons.length,3);
  assert.equal(map.persons[0].id,7);
  const get=(x,y)=>map.ids[y*map.w+x];
  assert.ok(get(45,20)&&get(124,20)&&get(45,20)!==get(124,20));
  assert.equal(get(5,80),0);
  for(let i=0;i<before.length;i++)if(before[i])assert.equal(map.ids[i],7);
  AI.recoverPeople(map,batch);
  assert.equal(map.persons.length,3);
});
test('one cropped view cannot trigger automatic removal',()=>{
  const {map,batch}=setup();
  batch.tiles.splice(2,1);
  AI.recoverPeople(map,batch);
  assert.equal(map.persons.length,2);
  assert.equal(map.ids[20*map.w+45],0);
});
test('native fallback preserves original selection when unavailable',()=>{
  const {map}=setup();
  assert.equal(AI.recoverPeople(map,null),map);
  assert.equal(map.persons.length,1);
});
test('full frame fallback keeps the largest subject first without an initial pose',()=>{
  const {map,batch}=setup();map.persons=[];map.ids.fill(0);
  AI.recoverPeople(map,batch);
  assert.equal(map.persons.length,3);
  assert.equal(map.ids[50*map.w+80],map.persons[0].id);
});
test('matching chair fragments cut off on the same edge do not count as a second view',()=>{
  const {map,batch}=setup(),n=batch.grid;
  let raw='';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)raw+=String.fromCharCode(y>=10&&y<44&&x>=24?255:0);
  batch.tiles=[0,12].map(x=>({x,y:50,w:60,h:60,masks:[btoa(raw)]}));
  AI.recoverPeople(map,batch);
  assert.equal(map.persons.length,1);
  assert.equal(map.ids[76*map.w+45],0);
});
test('a confirmed small figure can span two complementary crop edges',()=>{
  const {map,batch}=setup();
  batch.tiles=[0,36].map(x=>{
    let raw='';
    for(let y=0;y<60;y++)for(let i=0;i<60;i++)
      raw+=String.fromCharCode(y>=10&&y<44&&x+i>=25&&x+i<62?255:0);
    return {x,y:0,w:60,h:60,masks:[btoa(raw)]};
  });
  AI.recoverPeople(map,batch);
  assert.equal(map.persons.length,2);
  assert.equal(map.ids[20*map.w+25],map.ids[20*map.w+61]);
  const mask=AI.selection(map,new Set([map.persons[1].id]),20);
  assert.ok(mask.remove[20*map.w+42]);
  assert.ok(!map.ids.some((id,i)=>id===7&&mask.remove[i]));
});
