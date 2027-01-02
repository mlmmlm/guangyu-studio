# 光屿部署与发版

桌面客户端、下载官网和可选的 GPU 生成服务分开部署。官网是静态网页，安装包由 GitHub Releases 分发。官网无需安装 Python、GPU 或访问密钥。

[Cloudflare 接入](#cloudflare) · [正式签名与公证](#正式签名与公证) · [发版前隐私检查](#发版前隐私检查)

## Cloudflare

### 在一台电脑上启用 Workers AI

桌面版可直连 [FLUX.2 Klein 4B](https://developers.cloudflare.com/workers-ai/models/flux-2-klein-4b/)，无需租 GPU、部署 Worker 或修改源码。公开下载包没有预设的账户。若只在一台电脑上用，仅在该电脑的个人系统账户中完成以下操作。其他电脑可继续离线识别，或由使用者自行授权。

1. 在光屿中选「FLUX.2 设置 → Cloudflare → 打开控制台」，登录 [Cloudflare](https://dash.cloudflare.com/?to=/:account/ai/workers-ai)，确认选中要使用的账户。只使用免费额度时，先确认 Workers 套餐为 Free，不要为了测试升级套餐或购买预付额度。
2. 打开 Workers AI，选择 **Use REST API**。在 **Get Account ID** 复制 32 位十六进制账户 ID 到光屿的「账户 ID」。域名的 Zone ID 不能用于此处。
3. 选择 **Create a Workers AI API Token**，检查预填权限。资源范围限制到当前账户，只授予 Workers AI 读取、编辑权限。建议每台设备使用独立令牌，可设置过期时间。选择 **Create API Token**，将令牌直接粘贴到光屿令牌栏，无需加 Bearer 前缀。不要使用 Global API Key。参见 [Cloudflare 官方 REST 接入步骤](https://developers.cloudflare.com/workers-ai/get-started/rest-api/)。
4. 阅读并勾选发送授权，点「测试并启用」。光屿会用内置图形发起一次真实生成，不需要导入照片。看到「出图测试成功」后点「完成」。测试失败时先核对账户和权限，勿重复点击。
5. 重新启动后若显示「当前 · Cloudflare」，可留空两栏，勾选发送授权后点「重新测试连接」验证。若曾切换模式，先选「使用已保存的配置」。仅显示剩余次数不能证明令牌仍有效。

**用量与照片**　V21 每台设备每天限制 85 次请求，北京时间早上 8 点重置。连接测试和已发出的失败请求也会占用本机计数。账户额度由该账户各设备和服务共享，部分操作可能发出多次请求。实际额度和费用以 [Workers AI 价格表](https://developers.cloudflare.com/workers-ai/platform/pricing/) 及控制台用量为准。人脸等识别留在本机。使用云端生成时会发送提示词和选区，部分功能会发送整图预览。处理需要保密的照片时请选本机模式。

**更换或移除**　凭据经 Electron safeStorage 加密，保存在应用的系统用户数据目录。同一系统用户的光屿实例可能共用配置。切换到本机运行会保留已存配置。要移除，请选「断开并清除凭据」或「清除此配置」，再到 Cloudflare 的 API Tokens 页面撤销对应令牌。若令牌外泄，先在控制台撤销，再重新生成并授权。不要将用户数据目录拷给他人，不要把账户 ID、令牌或控制台截图放入源码、环境示例、官网、安装包、GitHub Actions 或问题反馈。

| 现象 | 如何处理 |
| --- | --- |
| 账户 ID 无效、授权失败或 HTTP 401/403 | 检查账户与令牌是否匹配、是否过期、权限和资源范围是否正确 |
| HTTP 429 或本机上限 | 核对控制台用量和请求频率，等待恢复。不要反复测试 |
| 无法读取凭据或系统安全存储不可用 | 确认登录的是原系统用户，解锁系统钥匙串后重试。若原配置失效，重新授权 |
| 测试成功但生成超时 | 检查网络和服务可用性。光屿不会自动切换到其他远程服务 |

## 1. 获取源码与验证

```sh
git clone https://github.com/mlmmlm/guangyu-studio.git
cd guangyu-studio
npm ci
node desktop/cloud-bundle.cjs
npm test
```

推荐 Node.js 22 LTS。Mac 构建前安装 Xcode 命令行工具。桌面端通过 127.0.0.1:48971 从内置资源打开项目，保留这一地址和应用标识 studio.luma.editor，避免旧项目看起来消失。开发服务器 `npm run dev` 默认使用另一端口。请勿将桌面资源服务器开放至公网。

## 2. 本地测试构建和服务端打包

正式桌面包请直接转到[正式签名与公证](#正式签名与公证)。先同步 package.json 与 package-lock.json 的版本号。构建时保持工作区干净，勿把用户数据、钥匙串内容、照片、令牌、虚拟环境或下载的生成模型纳入仓库。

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
mkdir -p release
git archive --format=zip --output=release/Guangyu-FLUX-server.zip HEAD -- 'server/*.py' server/Dockerfile server/requirements.txt server/README.md server/.dockerignore
```

## 正式签名与公证

下面是新版本的签名流程。V21 的 Mac 包仅有临时签名，未获 Apple 公证，Windows 包未签名。仓库中的脚本无法为历史下载自动补签。请先更新版本号和锁文件，在干净的源码副本上执行第 1 节的步骤。正式发版使用本节脚本代替上面的桌面测试构建。每个平台使用单独的构建机。准备空的 `release` 输出目录，不要混用旧包。

### macOS 正式发布

1. 准备 [Apple Developer Program](https://developer.apple.com/programs/) 会员资格和 [Developer ID Application](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/) 证书。用 Xcode 或开发者账户管理证书及私钥。签名机的钥匙串搜索范围内应有且仅有一个有效的 Developer ID Application 身份。使用当前 Xcode，确认可运行 `xcrun notarytool` 和 `xcrun stapler`。
2. 首次执行以下第一条命令，在本机交互输入 Apple 账户、团队 ID 和 App 专用密码，存入钥匙串。不要把密码放入命令参数、项目或 GitHub。已有该公证配置时只运行第二条命令。

```sh
xcrun notarytool store-credentials "guangyu-notary"
node scripts/build-signed.cjs
```

脚本在系统临时目录中构建应用，避免同步目录写入 Finder 元数据干扰签名验证。请预留足够的本机临时空间。脚本依次为 Apple 芯片和 Intel 编译人物识别工具，启用强化运行时，检查应用和工具的签名、时间戳及团队一致性。仅提交签名后的应用压缩包给 Apple 公证。等到 Accepted 后，在应用上附加并验证票据，执行 Gatekeeper 评估，再压缩为最终 ZIP。脚本会重新解压 ZIP，复验签名、票据和 Gatekeeper。两个架构都通过才复制到 `release`。若被拒，使用 `xcrun notarytool history --keychain-profile guangyu-notary` 查询提交记录，按 [Apple 公证说明](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow) 获取日志，修复后重新构建。不要对已公证的应用覆盖签名。

### Windows 正式发布

准备受 Windows 信任的代码签名证书，按签发机构说明配置硬件令牌或密钥服务。此脚本使用 Windows 当前用户证书存储区中的代码签名证书及关联私钥，要求可由 SignTool 使用。只提供远程 API 的签名服务需要单独接入供应商工具。请勿将证书文件、PIN、私钥或服务凭据提交至仓库。

在 Windows x64 构建机的 PowerShell 中执行。第一条命令只在本机列出可选证书，第二条按提示输入选中证书的指纹。

```powershell
Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Select-Object Subject, Thumbprint, NotAfter
$env:GUANGYU_SIGN_THUMBPRINT = Read-Host 'Certificate thumbprint'
node scripts/build-signed.cjs
if ($LASTEXITCODE -ne 0) { throw 'Signing or verification failed' }
```

证书指纹只用于选择证书，文件签名使用 SHA-256。脚本分别验证安装目录中的主程序与 NSIS 安装包，要求签名有效、发布者证书匹配且有时间戳。成功后输出 `release/Guangyu-Setup-x64.exe`。请另在干净设备上测试安装、启动、更新和卸载。签名后新版本仍可能出现 [SmartScreen 信誉提示](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)。

### 发版前隐私检查

在完整的 Git 克隆中执行。先将最终三个桌面包和一个服务包放入 `release`。解包检查需要 Bash、unzip 和 7-Zip 命令行工具（7zz 或 7z），可在 macOS 或 Linux 上完成，无需启动安装程序。

```sh
node scripts/check-privacy.cjs --history
bash scripts/check-release.sh release
```

检查覆盖受 Git 跟踪的文件、可达历史、本地配置文件名、常见密钥格式以及桌面包中的 app.asar 和解压后的脚本。普通桌面构建也会检查受跟踪文件和打包清单。新增应用资源时要显式更新 package.json 的 build.files。服务端 ZIP 仅从干净的已跟踪源码生成。检查依赖文件名与内容特征，不能发现所有形式的敏感信息。发布前请另用空白系统用户验证首次启动没有任何已保存的远程账户。签名机的用户资料、证书私钥、开发者登录信息和 Cloudflare 凭据全部留在本机。

发布后可在 [GitHub Actions](https://github.com/mlmmlm/guangyu-studio/actions/workflows/release-privacy.yml) 复查最新稳定版。检查仅需读取公开文件和版本信息，不使用 Cloudflare 令牌，也不会请求生成图片。签名脚本本身不会上传 GitHub 或自动发布。

## 3. 发布正式版本

确认 release 目录仅包含隐私检查通过的三个已签名桌面包和服务端包，保持上述四个固定文件名。先将版本对应的源码推送到 main。用已授权的 GitHub CLI，或在网页 Releases 中选择同一提交。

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
