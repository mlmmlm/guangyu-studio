const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const types={'.mjs':'text/javascript','.onnx':'application/octet-stream','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.task':'application/octet-stream','.tflite':'application/octet-stream'};
function startServer(port=0){
  const server=http.createServer((req,res)=>{
    let pathname;
    try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname)}catch{res.writeHead(400).end();return}
    const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
    if(file.endsWith('.onnx')){
      const stream=fs.createReadStream(file);
      stream.once('error',()=>res.writeHead(404).end());
      stream.once('open',()=>{res.writeHead(200,{'Content-Type':types['.onnx']});stream.pipe(res)});
      res.on('close',()=>stream.destroy());return;
    }
    fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(data)});
  });
  return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>resolve(server))});
}
module.exports={startServer};
if(require.main===module)startServer(Number(process.env.PORT||5173)).then(s=>console.log('光屿工作台 http://127.0.0.1:'+s.address().port));
