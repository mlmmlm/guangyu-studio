function device(ua,platform,touch,cpu='',bits=''){
  if(/Android|iPhone|iPad|iPod/i.test(ua)||/Mac/i.test(platform)&&touch>1)return 'mobile';
  if(/Windows|Win32/i.test(platform+' '+ua)){
    if(bits==='32'||/arm/i.test(cpu)||/ARM64|Windows Phone/i.test(ua))return 'other';
    return bits==='64'||/x64|Win64|WOW64/i.test(ua)?'win':'other';
  }
  if(/Mac/i.test(platform+' '+ua)){
    if(/arm/i.test(cpu))return 'arm64';
    if(/x86/i.test(cpu))return 'x64';
    return 'mac';
  }
  return 'other';
}
if(typeof module!=='undefined')module.exports={device};
else{
  const range=document.querySelector('#proof input');
  range.oninput=()=>range.parentNode.style.setProperty('--split',range.value+'%');
  const $=id=>document.getElementById(id);
  (async()=>{
    let hints={};
    try{hints=await navigator.userAgentData?.getHighEntropyValues(['architecture','bitness'])||{}}catch{}
    const id=device(navigator.userAgent,navigator.platform,navigator.maxTouchPoints,hints.architecture,hints.bitness);
    const link=document.querySelector('[data-os="'+id+'"]');
    if(link){
      link.classList.add('selected');$('smart').href=link.href;
      $('smart').querySelector('span').textContent=id==='win'?'下载 Windows 版':'下载 Mac 版';
      $('os').textContent='推荐版本 · '+({arm64:'macOS Apple 芯片',x64:'macOS Intel 芯片',win:'Windows x64'})[id];
    }else{
      $('smart').querySelector('span').textContent=id==='mac'?'选择 Mac 版本':'查看桌面版';
      $('os').textContent=id==='mac'?'已识别 macOS，请按芯片型号选择。':id==='mobile'?'请在 Mac 或 Windows 电脑上安装。':'请选择适合电脑的版本。';
    }
  })();
  fetch('https://api.github.com/repos/mlmmlm/guangyu-studio/releases/latest',{credentials:'omit',referrerPolicy:'no-referrer'})
    .then(r=>r.ok?r.json():null).then(r=>{
      if(r&&!r.draft&&!r.prerelease&&/^v\d+\.\d+\.\d+$/.test(r.tag_name))$('release').textContent='最新正式版 · '+r.tag_name;
    }).catch(()=>{});
}
