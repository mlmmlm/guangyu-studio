'use strict';
// Run on the target OS, with signing keys in that OS's certificate store.
// No uploading to GitHub. Only the Mac notarization archive is sent to Apple.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const pkg = require('../package.json');
process.chdir(path.resolve(__dirname,'..'));
const run = (bin,args) => execFileSync(bin,args,{stdio:'inherit'});
const capture = (bin,args) => execFileSync(bin,args,{encoding:'utf8'});
const profile = 'guangyu-notary';
const windows = process.platform === 'win32';
const thumbprint = (process.env.GUANGYU_SIGN_THUMBPRINT || '').trim().toUpperCase();
const release = name => path.resolve('release',name);

function checkWindows(file) {
  execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',[
    "$ErrorActionPreference = 'Stop'",
    '$sig = Get-AuthenticodeSignature -LiteralPath $env:GUANGYU_VERIFY_FILE',
    "if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Thumbprint -ne $env:GUANGYU_SIGN_THUMBPRINT -or !$sig.TimeStamperCertificate) { throw 'Invalid publisher, signature or timestamp' }"
  ].join('\n')],{stdio:'inherit',env:{...process.env,GUANGYU_VERIFY_FILE:file,GUANGYU_SIGN_THUMBPRINT:thumbprint}});
}

function checkApple(bundle) {
  const helper = path.join(bundle,'Contents/Resources/guangyu-people');
  let team;
  for (const file of [bundle,helper]) {
    run('codesign',['--verify','--strict','--deep',file]);
    // codesign writes its display output to stderr.
    const result = require('node:child_process').spawnSync('codesign',['-dv','--verbose=4',file],{encoding:'utf8'});
    const meta = result.stderr || '';
    const id = /^TeamIdentifier=([A-Z0-9]+)$/m.exec(meta)?.[1];
    if (result.status !== 0 || !id || (team && id !== team) ||
        !/^Authority=Developer ID Application:/m.test(meta) ||
        !/^Timestamp=/m.test(meta) || !/\bruntime\b/.test(meta))
      throw Error('Expected timestamped Developer ID signatures with hardened runtime');
    team = id;
  }
}

async function main() {
  if (!windows && process.platform !== 'darwin') throw Error('Run locally on Windows or macOS');
  if (windows && !/^[A-F0-9]{40}$/.test(thumbprint))
    throw Error('Select a Windows code signing certificate with GUANGYU_SIGN_THUMBPRINT');
  if (!windows) {
    const ids = capture('security',['find-identity','-v','-p','codesigning']);
    if ((ids.match(/"Developer ID Application:/g)||[]).length !== 1)
      throw Error('Select a keychain with one valid Developer ID Application identity');
    capture('xcrun',['notarytool','history','--keychain-profile',profile,'--output-format','json']);
  }
  run(process.execPath,['scripts/check-privacy.cjs']);
  run(process.execPath,['desktop/cloud-bundle.cjs']);
  const {build,Platform,Arch} = require('electron-builder');
  fs.mkdirSync('release',{recursive:true});
  // Finder metadata on synced project folders can invalidate strict bundle checks.
  // Keep uncompressed builds outside the project, including notarization submissions.
  const staging = fs.mkdtempSync(path.join(os.tmpdir(),'guangyu-sign-'));
  try {
    await buildArtifacts(staging,build,Platform,Arch);
  } finally {
    fs.rmSync(staging,{recursive:true,force:true,maxRetries:3});
  }
}

async function buildArtifacts(staging,build,Platform,Arch) {
  const artifacts = [];
  for (const arch of windows ? ['x64'] : ['arm64','x64']) {
    const output = path.join(staging,arch);
    const config = { ...pkg.build, forceCodeSigning:true, directories:{output} };
    if (windows) {
      config.win = {...config.win, signtoolOptions:{certificateSha1:thumbprint,signingHashAlgorithms:['sha256']}};
      await build({targets:Platform.WINDOWS.createTarget('nsis',Arch.x64),config,publish:'never'});
      const setup = path.join(output,'Guangyu-Setup-'+pkg.version+'-x64.exe');
      checkWindows(path.join(output,'win-unpacked',pkg.build.productName+'.exe'));
      checkWindows(setup);
      artifacts.push([setup,'Guangyu-Setup-x64.exe']);
      continue;
    }
    run(process.execPath,['scripts/build-people.cjs',arch]);
    config.mac = {...config.mac, hardenedRuntime:true, notarize:false};
    await build({targets:Platform.MAC.createTarget('dir',Arch[arch]),config,publish:'never'});
    const bundles = fs.readdirSync(output).map(sub=>path.join(output,sub,pkg.build.productName+'.app')).filter(f=>fs.existsSync(f));
    if (bundles.length !== 1) throw Error('Expected one macOS bundle');
    const bundle = bundles[0];
    checkApple(bundle);
    const submit = path.join(output,'submission.zip');
    run('ditto',['-c','-k','--keepParent',bundle,submit]);
    const result = JSON.parse(capture('xcrun',['notarytool','submit',submit,'--keychain-profile',profile,'--wait','--output-format','json']));
    if (result.status !== 'Accepted') throw Error('Notarization rejected. Review the log in notarytool history.');
    run('xcrun',['stapler','staple',bundle]);
    run('xcrun',['stapler','validate',bundle]);
    checkApple(bundle);
    run('spctl',['--assess','--type','execute',bundle]);
    const name = 'Guangyu-mac-'+arch+'.zip';
    const final = path.join(output,name);
    run('ditto',['-c','-k','--keepParent',bundle,final]);
    const verify = path.join(output,'verify');
    run('ditto',['-x','-k',final,verify]);
    const extracted = path.join(verify,path.basename(bundle));
    checkApple(extracted);
    run('xcrun',['stapler','validate',extracted]);
    run('spctl',['--assess','--type','execute',extracted]);
    artifacts.push([final,name]);
  }
  for (const [,name] of artifacts)
    if (fs.existsSync(release(name))) throw Error('Move previous output before signing again: '+name);
  for (const [src,name] of artifacts) fs.copyFileSync(src,release(name),fs.constants.COPYFILE_EXCL);
  console.log('Verified signed output copied to release/. Nothing published.');
}
main().catch(err=>{console.error(err.message);process.exitCode=1});
