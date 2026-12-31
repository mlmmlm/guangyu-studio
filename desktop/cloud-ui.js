const $=id=>document.getElementById(id);
const names={local:'本机 MLX',loopback:'本机 NVIDIA',cloud:'Cloudflare',server:'自建服务器',off:'未启用'};
const tabs=[...document.querySelectorAll('nav button[data-tab]')];
let state,mode,busy=false;
function notice(msg,error=false){
  $('notice').textContent=msg||'';$('notice').className=error?'bad':'';
}
function update(){
  if(!state)return;
  const cf=mode==='cloud',server=mode==='server',native=mode==='local',loop=mode==='loopback';
  const changed=!!$('token').value||cf&&!!$('account').value||server&&$('url').value.trim()!==state.server.url;
  const saved=cf?state.cloud:state[mode]?.saved;
  const retest=saved&&!changed&&state.mode===mode;
  $('apply').textContent=native?(state.mode===mode&&state.ready?'本机运行中':'启用本机运行'):
    retest?'重新测试连接':saved&&!changed?'使用已保存的配置':'测试并启用';
  $('apply').disabled=busy||(native?(!state.local||state.mode===mode):(!loop&&!$('consent').checked));
  $('apply').dataset.op=native||saved&&!changed&&!retest?'choose':'connect';
  $('device').querySelector('[value=local]').disabled=!state.apple;
}
function display(){
  const s=state,cf=mode==='cloud',server=mode==='server',native=mode==='local',loop=mode==='loopback';
  const saved=cf?s.cloud:s[mode]?.saved,locked=cf?s.locked:s[mode]?.locked;
  for(const t of tabs)t.setAttribute('aria-pressed',String(t.dataset.tab===(loop?'local':mode)));
  $('status').textContent=s.ready?'当前 · '+names[s.mode]:'生成未启用';
  $('dashboard').hidden=!cf;$('device').hidden=cf||server;
  if(loop||native)$('device').value=mode;
  $('title').textContent=cf?'Workers AI · Klein 4B':server?'光屿 FLUX.2 服务':'离线生成';
  $('desc').textContent=cf?'本机今日还可请求 '+s.remaining+' / '+s.limit+' 次，早上 8 点（北京时间）重置。账户额度由多台设备共享。':
    server?'填写部署地址和本设备专用密钥。仅支持 HTTPS，测试会调用一次 GPU。请勿粘贴 Cloudflare 令牌。':
    loop?'请先在这台电脑启动光屿 NVIDIA 服务，地址固定为 http://127.0.0.1:8765。':'使用这台 Mac 上的 FLUX.2 Klein 4B。生成时照片和提示词都留在本机。';
  $('native').hidden=!native;$('credentials').hidden=native;
  $('bundle').classList.toggle('bad',!s.bundled.ok);
  $('bundleState').textContent=s.bundled.ok?'已内置 5 项识别模型':'识别文件缺失';
  $('bundleDetail').textContent=s.bundled.ok?'人脸 · 人物分割 · 头发 · 姿态 · 手部　可离线使用':'请重新安装完整的光屿修图。';
  $('folder').hidden=!(native||loop);
  const path=native?s.folder:s.gpu;
  $('folderPath').textContent=path||(native?'请重新选择模型目录':'默认 · 使用服务环境配置');
  $('folderPath').title=path||'';
  $('installed').textContent=s.local?'模型和运行环境已就绪':s.custom?'目录不可用，请检查磁盘或重新选择':'尚未找到本机生成模型';
  $('installed').classList.toggle('missing',!s.local);
  $('hint').textContent=loop?'请选择 Diffusers 模型目录。需使用新版 serve.py --desktop 重启本机服务，之后再测试。':
    '请选择可信的 GuangyuAI-v8 或 klein 文件夹。生成时会运行其中的 Python。'+(s.local?'':'仅有权重时还需要原 MLX 环境。');
  $('refresh').hidden=!native;$('resetFolder').hidden=native?!s.custom:!s.gpu;
  $('openTrash').hidden=!native||s.local||s.custom;
  $('accountLabel').hidden=!cf;$('urlLabel').hidden=!server;
  $('account').placeholder=s.cloud?'已保存，留空复用':'32 位 Account ID';
  $('keyLabel').textContent=cf?'Workers AI API 令牌':'设备密钥';
  $('token').placeholder=saved?'已加密保存，修改时重新填写':cf?'仅授权 Workers AI 读取和编辑':'服务器分配的设备密钥';
  $('consentLabel').hidden=native||loop;
  $('consentText').textContent='允许将生成区域和提示词发送至'+(cf?' Cloudflare。':'指定服务器。')+'部分功能会发送整图预览。';
  $('disconnect').hidden=native||(!saved&&!locked);
  $('disconnect').textContent=s.mode===mode?'断开并清除凭据':'清除此配置';
  $('trash').hidden=!(cf&&s.mode==='cloud'&&s.verified&&s.local&&!s.custom);
  $('foot').textContent='识别仍在本机完成。连接失败不会切换到其他服务。测试仅使用内置图形。';
  notice(s.error||s.notice||(locked?'无法解密，请重新配置。':s.mode===mode&&s.ready?'当前已使用'+names[mode]+'。':''),!!s.error||!!locked);
  update();
}
function select(m){
  mode=m==='local'&&!state.apple?'loopback':m;
  $('account').value='';$('token').value='';$('url').value=state.server.url;
  $('consent').checked=false;display();
}
async function run(op){
  if(busy)return;
  if(op==='disconnect'&&!confirm('清除本设备保存的'+names[mode]+'凭据？其他配置保留。'))return;
  busy=true;
  for(const el of $('aiSettings').querySelectorAll('button,input,select'))el.disabled=true;
  try{
    const params={mode};
    if(op==='connect'){
      if(mode==='cloud')params.account=$('account').value.trim();
      if(mode==='server')params.url=$('url').value.trim();
      params.token=$('token').value.trim();$('token').value='';
      notice('正在用内置图形验证生成，首次加载模型需要一些时间…');
    }
    const s=await window.cloud.invoke(op,params);state=s;
    if(s.error)display();
    else if(!mode)select(s.mode==='off'?'cloud':s.mode);
    else if(['connect','disconnect','choose'].includes(op)){
      select(mode);
      notice(op==='disconnect'?'此配置已清除。':(op==='connect'?'出图测试成功，':'')+'已启用'+names[mode]+'。');
    }else display();
  }catch{notice('无法完成设置，请重新打开。',true)}
  finally{
    busy=false;
    for(const el of $('aiSettings').querySelectorAll('button,input,select'))el.disabled=false;
    update();
  }
}
for(const tab of tabs)tab.onclick=()=>select(tab.dataset.tab==='local'&&state.mode==='loopback'?'loopback':tab.dataset.tab);
$('device').onchange=()=>select($('device').value);
for(const id of ['account','url','token','consent'])$(id).oninput=update;
for(const id of ['disconnect','dashboard','trash','openTrash','pickFolder','resetFolder'])$(id).onclick=()=>run(id);
$('apply').onclick=()=>run($('apply').dataset.op);
$('close').onclick=()=>window.close();$('refresh').onclick=()=>run('status');

