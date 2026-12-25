const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const dest=path.join(root,'www');
fs.mkdirSync(dest,{recursive:true});
for(const name of ['index.html','style.css','skin-detail.js','app.js','studio.js','advanced.js','portrait-warp.js','zoom-gestures.js','portrait-detail.js','ai-retouch.js','sample.js','manifest.webmanifest','sw.js','assets']){
  fs.cpSync(path.join(root,name),path.join(dest,name),{recursive:true});
}
require('esbuild').buildSync({entryPoints:[path.join(__dirname,'entry.js')],bundle:true,format:'iife',platform:'browser',outfile:path.join(dest,'native.js')});
const html=fs.readFileSync(path.join(dest,'index.html'),'utf8');
fs.writeFileSync(path.join(dest,'index.html'),html.replace('<script defer src="./sample.js">','<script defer src="./native.js"></script>\n  <script defer src="./sample.js">'));
console.log('移动端资源已生成：'+dest);
