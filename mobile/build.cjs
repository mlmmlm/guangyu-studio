const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const dest=path.join(root,'www');
fs.mkdirSync(dest,{recursive:true});
for(const name of ['index.html','style.css','skin-detail.js','crop.js','patch-math.js','hair-candidates.js','visual-analysis.js','app.js','studio.js','advanced.js','portrait-warp.js','zoom-math.js','zoom-gestures.js','portrait-detail.js','local-vision.js','ai-retouch.js','retouch-engine.js','pro-retouch.js','formats.js','color-match.js','workbench.js','erase-engine.js','extras.js','repair.js','portrait-studio.js','face-brush.js','detail-weights.js','scene-engine.js','scene-tools.js','redraw-engine.js','redraw.js','workspace-ui.js','workspace-tools.js','workspace-color.js','color-pro-engine.js','color-pro-ui.js','color-interaction.js','color-pro.css','develop.js','studio-plus.js','studio-plus.css','library.js','capture.js','library.css','ui.css','sample.js','manifest.webmanifest','sw.js','assets']){
  fs.cpSync(path.join(root,name),path.join(dest,name),{recursive:true});
}
require('esbuild').buildSync({entryPoints:[path.join(__dirname,'entry.js')],bundle:true,format:'iife',platform:'browser',outfile:path.join(dest,'native.js')});
const html=fs.readFileSync(path.join(dest,'index.html'),'utf8');
fs.writeFileSync(path.join(dest,'index.html'),html.replace('<script defer src="./sample.js">','<script defer src="./native.js"></script>\n  <script defer src="./sample.js">'));
console.log('移动端资源已生成：'+dest);
