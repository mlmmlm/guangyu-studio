#!/bin/bash
# Use only with a trusted copy of your own GuangyuAI-v8 directory.
set -euo pipefail
fail() { echo "安装中止。$*" >&2; exit 1; }
[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 ]] || fail '请在 Apple 芯片 Mac 上运行。'
src="${1:-$HOME/Downloads/GuangyuAI-v8}"
parent="$HOME/Library/Application Support"
dest="$parent/GuangyuAI-v8"
[[ ! -e "$dest" && ! -L "$dest" ]] || fail '当前账户已有 GuangyuAI-v8，未覆盖任何文件。'
[[ -x "$src/runtime/bin/python" && -f "$src/runtime/bin/mflux-generate-flux2-edit" && -f "$src/runtime/pyvenv.cfg" ]] || fail '请将自己的 GuangyuAI-v8 完整解压到「下载」，保留符号链接。'
for part in python runtime klein; do
  [[ -d "$src/$part" && ! -L "$src/$part" ]] || fail "缺少目录 $part"
done
manifest="$(dirname "$0")/../desktop/klein-manifest.json"
[[ -f "$manifest" ]] || fail '请保留源码中的 desktop/klein-manifest.json 和 scripts 目录结构。'
mkdir -p "$parent"
stage=$(mktemp -d "$parent/.guangyu-ai.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
echo '正在复制本机 AI 环境，请保持光屿关闭。'
for part in python runtime klein; do
  ditto "$src/$part" "$stage/$part"
done
set_home() {
  { printf 'home = %s/python/bin\n' "$1"
    sed '/^home[[:space:]]*=/d' "$stage/runtime/pyvenv.cfg"
  } > "$stage/config.new"
  mv -f "$stage/config.new" "$stage/runtime/pyvenv.cfg"
}
set_home "$stage"
export HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 HF_HUB_DISABLE_TELEMETRY=1
"$stage/runtime/bin/python" -I -B - "$stage" "$manifest" <<'PY'
import hashlib, json, pathlib, sys
base = pathlib.Path(sys.argv[1]).resolve()
if pathlib.Path(sys.prefix).resolve() != base/'runtime' or pathlib.Path(sys.base_prefix).resolve() != base/'python':
    sys.exit('Python 环境路径不正确')
from mflux.models.flux2.cli.flux2_edit_generate import main
model = base/'klein'
manifest = pathlib.Path(sys.argv[2])
for entry in json.loads(manifest.read_text())['files']:
    if entry['path'].endswith('.md') or entry['path']=='NOTICE':
        continue
    path = model/entry['path']
    with path.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest() != entry['sha256']:
            sys.exit('文件校验失败 '+entry['path'])
PY
set_home "$dest"
[[ ! -e "$dest" && ! -L "$dest" ]] || fail '目标已存在。'
mv "$stage" "$dest"
trap - EXIT
echo '已安装本机 AI 环境。请重新打开光屿修图。'
