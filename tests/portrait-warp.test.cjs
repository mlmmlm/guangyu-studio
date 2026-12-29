const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({});
vm.runInContext(`
const G3='face',G4='expression',G6='eyes',G9='hands',G10='feet',G11='body';
const aiGeometry=()=> '0/original';
`,ctx);
vm.runInContext(fs.readFileSync(require.resolve('../portrait-warp.js'),'utf8'),ctx);
const spec=vm.runInContext('portraitWarpSpec',ctx),bounds=vm.runInContext('portraitBodyBounds',ctx);
const face={face:{x:.5,y:.3,rx:.1,ry:.15},lips:{x:.5,y:.36,rx:.04,ry:.02},
  eyes:[{x:.46,y:.27,rx:.02,ry:.01},{x:.54,y:.27,rx:.02,ry:.01}]};
const s={aiGeometry:'0/original',aiFaces:[face],aiBody:[{pose:[],hands:[]}]};
test('face width uses the face center as its axis',()=>{
  const z=spec({x:550,y:300,rx:30,ry:50},{group:'face',name:'瘦脸右',side:'右',op:'shrinkX'},s,'0:f1',1000,1000);
  assert.equal(z.kind,'width');assert.equal(z.axisX,500);
});
test('eye resizing and smile use separate anchors',()=>{
  const eye=spec({}, {group:'eyes',name:'大小右',op:'grow'},s,'0:f1',1000,1000);
  const smile=spec({}, {group:'expression',name:'微笑嘴角左',op:'lift'},s,'0:f2',1000,1000);
  assert.equal(eye.x,540);assert.equal(eye.kind,'grow');assert.ok(smile.x<500);assert.equal(smile.kind,'smile');
});
test('missing body landmarks do not place automatic edits on the background',()=>{
  const result=bounds({width:1000,height:1000},s,{group:'hands'},'0:f1',{});
  assert.equal(result.length,0);
});
test('manual placement remains available',()=>{
  assert.equal(bounds({width:1000,height:1000},s,{group:'hands'},'0:f1',{x:.4}),undefined);
});
test('new eye and mouth controls use distinct landmark anchors',()=>{
 const spec=vm.runInContext('landmarkSpec',ctx);
 const eye=spec(face,{name:'内眼角左',side:'左'},1000,1000);
 const outer=spec(face,{name:'外眼角左',side:'左'},1000,1000);
 assert.ok(eye.x>outer.x&&eye.dir===-outer.dir);
 const upper=spec(face,{name:'丰上唇'},1000,1000),lower=spec(face,{name:'丰下唇'},1000,1000);
 assert.ok(upper.y<lower.y&&upper.dir===-lower.dir);
 assert.equal(spec(face,{name:'3D倾斜'},1000,1000).kind,'tilt');
 assert.ok(!spec(face,{name:'眼瞳大小左'},1000,1000));
});
