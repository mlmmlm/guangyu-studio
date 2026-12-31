const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base=path.join(__dirname,'..','assets','ai');
function inspect(full=false){
  const assets=require('./cloud-models.json'),missing=[];
  for(const {name,size,sha256} of assets){
    try{
      const file=path.join(base,name);
      if(fs.statSync(file).size!==size||full&&crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==sha256)missing.push(name);
    }catch{missing.push(name)}
  }
  return {ok:!missing.length,missing};
}
if(require.main===module){
  const result=inspect(true);
  if(!result.ok)throw Error('缺失或损坏的识别文件 '+result.missing.join(', '));
  console.log('内置识别模型与运行库校验通过');
}
module.exports={inspect};
