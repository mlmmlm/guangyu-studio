# 光屿部署与发版

桌面客户端、下载官网和可选的 GPU 生成服务分开部署。官网是静态网页，安装包由 GitHub Releases 分发。官网无需安装 Python、GPU 或访问密钥。

## 1. 获取源码与验证

```sh
git clone https://github.com/mlmmlm/guangyu-studio.git
cd guangyu-studio
npm ci
node desktop/cloud-bundle.cjs
npm test
```

推荐 Node.js 22 LTS。Mac 构建前安装 Xcode 命令行工具。桌面端通过 127.0.0.1:48971 从内置资源打开项目，保留这一地址和应用标识 studio.luma.editor，避免旧项目看起来消失。开发服务器 `npm run dev` 默认使用另一端口。请勿将桌面资源服务器开放至公网。

## 2. 构建

先同步 package.json 与 package-lock.json 的版本号。构建时保持工作区干净，勿把用户数据、钥匙串内容、照片、令牌、虚拟环境或下载的生成模型纳入仓库。

### macOS

在 Mac 上分别构建两个架构。每次先生成对应架构的本机人物识别工具，前一个包完成后再切换架构。以下未配置 Developer ID，请在配置证书、公证凭据后进行正式签名分发。

```sh
mkdir -p release
for arch in arm64 x64; do
  node scripts/build-people.cjs "$arch"
  npx electron-builder --mac dir "--$arch" --publish never -c.directories.output="dist/$arch"
  bundle=$(find "dist/$arch" -name '光屿修图.app' -type d -print -quit)
  test -n "$bundle" || exit 1
  codesign --verify --deep --strict "$bundle" || exit 1
  ditto -c -k --norsrc --noextattr --keepParent "$bundle" "release/Guangyu-mac-$arch.zip"
done
```

本地开发如无签名且验证失败，只对自己构建的测试包使用 `codesign --force --deep --sign - "$bundle"` 并重新验证和压缩。临时签名不提供开发者身份认证。不要对已获正式签名的应用重新临时签名。

### Windows x64

在 Windows PowerShell 中执行。正式发行前可配置受信任的代码签名证书。

```powershell
New-Item -ItemType Directory -Force release
npm run build:desktop -- --win nsis --x64 --publish never
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
Copy-Item "dist/Guangyu-Setup-$version-x64.exe" "release/Guangyu-Setup-x64.exe"
```

### 移动端开发

执行 `npm run build:web` 和 `npx cap copy ios`，在 Xcode 打开 ios/App/App.xcodeproj，配置自己的开发团队和签名后再进行设备测试。没有提供已签名的 iOS 或 Android 安装包。

### FLUX.2 服务端

详见 [server/README.md](server/README.md)。从干净仓库生成独立服务包，不要压缩整个本地虚拟环境。

```sh
zip -q release/Guangyu-FLUX-server.zip server/*.py server/Dockerfile server/requirements.txt server/README.md server/.dockerignore
```

## 3. 发布正式版本

将三个桌面包和服务端包放入同一个空的 release 目录，保持上述四个固定文件名。先将版本对应的源码推送到 main。用已授权的 GitHub CLI，或在网页 Releases 中选择同一提交。

```sh
version=$(node -p 'require("./package.json").version')
(cd release && shasum -a 256 Guangyu* > SHA256SUMS.txt && shasum -a 256 -c SHA256SUMS.txt)
gh release create "v$version" --target "$(git rev-parse HEAD)" --draft --title "光屿修图 v$version" --generate-notes release/Guangyu* release/SHA256SUMS.txt
gh release view "v$version"
gh release edit "v$version" --draft=false --latest
```

上传完成后检查四个资产的大小和 SHA-256，再从草稿转正式。标签必须使用 v主版本.次版本.补丁号。不要把预发布版设为最新版。若有错误，另发更高的新版本，避免覆盖用户已缓存的包。

## 4. 免费官网

仓库公开后，进入 Settings → Pages → Build and deployment。选择 Deploy from a branch，来源为 main 分支的 /docs 目录，保存。发布地址为 [光屿官网](https://mlmmlm.github.io/guangyu-studio/)。只发布 docs 目录，不要发布整个编辑器或桌面服务。以后提交到 main 的 docs 变更会重新部署。

本地可运行 `python3 -m http.server 8080 --bind 127.0.0.1 --directory docs`。用浏览器分别检查手机、Windows 和两种 Mac 入口。浏览器不报告芯片型号时，页面保留手动选择。官网按固定的 releases/latest/download 地址链接每个文件，版本号接口不可用时仍保留下载入口。

## 5. 更新及验收

客户端只读取 mlmmlm/guangyu-studio 的公开正式版。默认每天自动检查一次，后台下载需用户开启。下载仅允许固定的官方路径和 GitHub 资产主机，使用发布接口中的 SHA-256 与字节数校验，打开前再次检查。校验失败时不会启动安装包。校验保证文件与发布记录匹配，不能替代平台代码签名。

```sh
gh api repos/mlmmlm/guangyu-studio/releases/latest --jq '.tag_name, (.assets[] | [.name,.size,.digest])'
curl -fsSIL https://mlmmlm.github.io/guangyu-studio/
curl -fsSIL https://github.com/mlmmlm/guangyu-studio/releases/latest/download/Guangyu-mac-arm64.zip
```

使用未登录浏览器检查官网和三个安装包，测试旧版本的「检查更新」以及新版本的「已是最新」状态。GitHub 发布接口临时限流、未公开或缺少匹配资产时可稍后再试。GPU 服务与软件升级互不依赖。
