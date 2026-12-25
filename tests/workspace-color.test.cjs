const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../workspace-color.js'),'utf8');
const ctx=vm.createContext({Math,Number,Uint8ClampedArray});
vm.runInContext(source.slice(0,source.indexOf('const renderBeforeColorWork'))+';this.runColor=applyColorWork;this.safeColor=safeColorWork',ctx);
function canvas(values,w=2,h=1){
 const data=new Uint8ClampedArray(values);
 return {width:w,height:h,getContext:()=>({getImageData:()=>({data}),putImageData:()=>{}}),data};
}
test('default color controls preserve pixels',()=>{
 const c=canvas([80,90,100,255,200,190,180,128]);ctx.runColor(c,{});assert.deepEqual([...c.data],[80,90,100,255,200,190,180,128]);
});
test('levels change tone without changing alpha',()=>{
 const c=canvas([80,90,100,255,200,190,180,128]);ctx.runColor(c,{black:15});assert.notEqual(c.data[0],80);assert.equal(c.data[3],255);assert.equal(c.data[7],128);
});
test('tonal grading changes shadows and respects limits',()=>{
 const c=canvas([35,35,35,255,220,220,220,255]);ctx.runColor(c,{shadowHue:220,shadowSat:80});assert.ok(c.data[2]>c.data[0]);assert.equal(ctx.safeColor({black:500}).black,100);
});
