(()=>{
  let snapshot;
  function page(updates){
    $('software').hidden=!updates;$('aiSettings').hidden=updates;
    $('updatesTab').setAttribute('aria-pressed',String(updates));
    $('aiTab').setAttribute('aria-pressed',String(!updates));
    if(!updates&&!state&&!busy)run('status');
  }
  function render(s){
    snapshot=s;
    const running=['checking','downloading'].includes(s.phase);
    $('installedVersion').textContent='光屿 '+s.current;
    $('automatic').checked=s.automatic;$('preload').checked=s.preload;$('preload').disabled=!s.automatic;
    $('softwareStatus').classList.toggle('bad',!!s.error);
    $('softwareStatus').textContent=s.error||({
      checking:'正在查询最新正式版…',current:'你使用的是最新正式版。',
      available:'发现新版本 '+s.next,downloading:'正在下载 '+s.next+' · '+s.percent+'%',
      ready:'版本 '+s.next+' 已下载，校验通过。'
    }[s.phase]||'随时检查是否有新版本。');
    $('progress').hidden=s.phase!=='downloading';$('progress').value=s.percent;
    $('check').disabled=running;
    $('perform').hidden=!s.next||s.phase==='checking';
    $('perform').textContent=s.phase==='ready'?'立即更新':s.phase==='downloading'?'取消下载':'下载更新';
    $('checked').textContent=s.last?'上次检查 · '+new Date(s.last).toLocaleString('zh-CN'):'';
    $('installHint').textContent=s.mac?'更新时将打开压缩包，解压后拖入「应用程序」替换旧版。':'更新时将保存项目并启动 Windows 安装程序。';
  }
  async function act(op,params){
    try{
      const s=await window.cloud.invoke('update-'+op,params);
      render(s);if(op==='state')page(s.initialPage==='updates');
    }catch{$('softwareStatus').textContent='无法完成操作，请重试。'}
  }
  window.cloud.onUpdate(render);
  $('updatesTab').onclick=()=>page(true);$('aiTab').onclick=()=>page(false);
  $('automatic').onchange=$('preload').onchange=()=>act('options',{automatic:$('automatic').checked,preload:$('preload').checked});
  $('site').onclick=()=>act('site');$('check').onclick=()=>act('check');
  $('perform').onclick=()=>act(snapshot.phase==='ready'?'install':snapshot.phase==='downloading'?'cancel':'download');
  $('finishUpdates').onclick=()=>window.close();
  act('state');
})();
