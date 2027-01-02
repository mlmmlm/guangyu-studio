const {test} = require('node:test');
const assert = require('node:assert/strict');
const {inspect, scanAsar} = require('../scripts/check-privacy.cjs');

test('private files and embedded values fail without echoing secrets', () => {
  for (const name of ['app/guangyu-cloud-v1.bin.new','desktop/.env.local','keys/a.p8','key.pfx','guangyu-server.bin'])
    assert.throws(() => inspect(name,''), /Device data/);
  const token = 'x'.repeat(40);
  for (const value of ['Bearer '+token, 'cfut_'+token, 'CF_API_TOKEN='+token, 'a'.repeat(32)]) {
    assert.throws(() => inspect('desktop/main.cjs',value),
      err => err.message.startsWith('Possible embedded') && !err.message.includes(value));
  }
  inspect('desktop/cloud-ai.cjs', "path.join(dir,'guangyu-cloud-v1.bin')");
  inspect('desktop/cloud-models.json','b'.repeat(64));
});

test('ASAR inspection handles padding and checks each file boundary', () => {
  function archive(data) {
    const entries = {
      'main.cjs':{offset:'0',size:1},
      'cloud-ai.cjs':{offset:'1',size:data.length},
      'cloud-settings.cjs':{offset:String(data.length+1),size:1}
    };
    const json = Buffer.from(JSON.stringify({files:{desktop:{files:entries}}}));
    const header = Buffer.alloc(16+json.length+3);
    header.writeUInt32LE(header.length-8,4);
    header.writeUInt32LE(json.length,12);
    json.copy(header,16);
    return Buffer.concat([header,Buffer.from('y'+data+'z')]);
  }
  scanAsar(archive('const account = null'));
  assert.throws(()=>scanAsar(archive('a'.repeat(32))),/account ID/);
  assert.throws(()=>scanAsar(archive('x').subarray(0,-1)),/Invalid ASAR/);
});
