const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
if(process.platform==='darwin'){
  const bin=path.resolve(__dirname,'../desktop/bin');
  fs.mkdirSync(bin,{recursive:true});
  const target=process.argv[2]||process.arch;
  if(!['x64','arm64'].includes(target))throw Error('Unsupported Mac architecture');
  const arch=target==='x64'?'x86_64':'arm64';
  const output=path.join(bin,'guangyu-people');
  execFileSync('xcrun',['swiftc','-module-cache-path',path.join(bin,'module-cache'),'-O','-target',arch+'-apple-macos13.0',
    path.resolve(__dirname,'../desktop/people.swift'),'-o',output],{stdio:'inherit'});
  execFileSync('/usr/bin/codesign',['--force','--sign','-',output],{stdio:'inherit'});
}
