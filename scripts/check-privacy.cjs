'use strict';
// Node only. Scan a clean checkout or unpacked releases, never a live user profile.
// Do not print matched strings, credentials or arbitrary file names to CI logs.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const privateName = /(?:^|\/)(?:\.env(?:\.(?!example$).*)?|\.dev\.vars.*|\.wrangler|\.guangyu|guangyu-(?:cloud-v1\.bin|cloud-usage\.json|server\.bin|loopback\.bin|mode\.json|mlx\.json)(?:\.new)?|cloud-(?:credentials|secrets)\..*|cloudflare\.local\..*|[^/]+\.(?:pfx|p12|p8|pem|key|keychain(?:-db)?|mobileprovision))(?:\/|$)/i;
const markers = [
  /(?:^|[^a-z0-9_])cf[au]t_[a-z0-9_-]{18,}/i,
  /\bBearer\s+[a-z0-9._-]{20,}/i,
  /(?:\b(?:account(?:_?id)?|token|api_?token|api_?key)|(?:CLOUDFLARE|CF)_(?:ACCOUNT_ID|API_TOKEN|API_KEY))["']?\s*[:=]\s*["']?[a-z0-9._-]{20,}/i,
  /\/accounts\/[a-f0-9]{32}(?:\/|\b)/i,
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/
];
function inspect(name, data) {
  if (privateName.test(name)) throw Error('Device data or signing file detected');
  const source = data.toString('latin1');
  if (markers.some(re => re.test(source))) throw Error('Possible embedded credential');
  if (!name.includes('node_modules/') && !name.includes('assets/vendor/') &&
      /\.(?:c?js|mjs|html|json|py|md|ya?ml|txt|toml)$/i.test(name) &&
      /(?:^|[^a-z0-9_-])[a-f0-9]{32}(?![a-z0-9_-])/i.test(source))
    throw Error('Possible embedded account ID');
}
function scanAsar(bytes) {
  const base = 8 + bytes.readUInt32LE(4);
  const end = 16 + bytes.readUInt32LE(12);
  if (end > base || base > bytes.length) throw Error('Invalid ASAR offsets');
  const root = JSON.parse(bytes.subarray(16,end).toString());
  const seen = new Set();
  function walk(files, prefix) {
    for (const [key, entry] of Object.entries(files)) {
      const name = prefix + key;
      if (privateName.test(name)) throw Error('Private ASAR file');
      if (entry.files) { walk(entry.files, name + '/'); continue; }
      if (entry.unpacked || entry.link) continue; // External files scanned on disk.
      const start = base + Number(entry.offset);
      const stop = start + entry.size;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(stop) ||
          start < base || stop < start || stop > bytes.length) throw Error('Invalid ASAR entry');
      inspect(name, bytes.subarray(start,stop));
      seen.add(name);
    }
  }
  walk(root.files, '');
  for (const name of ['desktop/cloud-ai.cjs','desktop/cloud-settings.cjs','desktop/main.cjs'])
    if (!seen.has(name)) throw Error('Incomplete ASAR inspection');
}
function scanRelease(folder) {
  let archives = 0;
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      const file = path.join(dir, entry.name);
      if (privateName.test(entry.name)) throw Error('Private file in release');
      if (entry.isDirectory()) visit(file);
      if (!entry.isFile()) continue;
      if (entry.name === 'app.asar') { scanAsar(fs.readFileSync(file)); archives++; }
      else if (/\.(?:c?js|mjs|py|html|xml|plist|json|txt|md|toml|ini|conf|ya?ml|sh|ps1)$/i.test(file))
        inspect(file.split(path.sep).join('/'), fs.readFileSync(file));
    }
  }
  visit(folder);
  if (archives !== 3) throw Error('Expected two Mac and one Windows ASAR');
  console.log('Three desktop ASARs and extracted release files checked');
}
function checkout(history) {
  const git = (...args) => execFileSync('git',args,{maxBuffer:128*1024*1024});
  const pkg = JSON.parse(fs.readFileSync('package.json','utf8'));
  const tracked = new Set(git('ls-files','-z').toString().split('\0').filter(Boolean));
  for (const file of pkg.build.files) {
    if (!tracked.has(file) || /[*?{}[\]!]/.test(file) || !fs.lstatSync(file).isFile())
      throw Error('Desktop files must be explicit, tracked regular files');
  }
  for (const file of tracked) {
    if (!fs.lstatSync(file).isFile()) throw Error('Unexpected link or special file');
    inspect(file, fs.readFileSync(file));
  }
  console.log('Tracked files and desktop allowlist checked');
  if (!history) return;
  const blobs = new Set();
  for (const commit of git('rev-list','--all').toString().trim().split('\n')) {
    for (const item of git('ls-tree','-rz',commit).toString().split('\0').filter(Boolean)) {
      const [meta,name] = item.split('\t');
      const id = meta.split(' ')[2];
      if (privateName.test(name)) throw Error('Private file in history');
      if (!blobs.has(id)) inspect(name,git('cat-file','blob',id));
      blobs.add(id);
    }
  }
  console.log('Reachable history checked');
}
if (require.main === module) {
  try {
    if (process.argv[2] === '--release') scanRelease(process.argv[3]);
    else checkout(process.argv[2] === '--history');
  } catch (err) {
    console.error('Privacy check failed. Inspect the checkout or release locally. No matched data logged.');
    process.exitCode = 1;
  }
}
module.exports = {inspect, scanAsar};
