# 光屿 V21 · FLUX.2 Klein 4B 服务端

这套服务让多台安装光屿 V21 的 Mac / Windows 电脑共用一张 NVIDIA GPU。客户端的「本机运行」也可连接本机上的 NVIDIA 服务。Apple 芯片 Mac 可以直接使用已经安装的 MLX 模型。

## 先选运行方式

- 想免维护、偶尔使用，可保留现有 Cloudflare 方案。下面的服务端与 Cloudflare 令牌无关。
- 想使用自有 HTTPS 地址且设备分散，优先考虑 Modal 按需部署。第一次请求要等待容器和模型启动。
- 有常驻主机或租赁 GPU 时，使用下方 Docker 或 Python 启动方式。推荐 24 GB 显存、32 GB 主机内存，预留约 50 GB 磁盘给镜像、依赖和模型。服务使用 BF16，建议 NVIDIA Ampere 或更新架构。
- 只在 Apple 芯片 Mac 本机使用时，在废纸篓将原有 GuangyuAI-v8 放回原位置，打开光屿 → FLUX.2 设置 → 本机运行 → Apple 芯片 · MLX → 选择文件夹（也可使用外置硬盘上的完整运行目录）→ 启用本机运行。原路径为 ~/Library/Application Support/GuangyuAI-v8。缺少模型时应用会提示，保留当前服务。服务端包不含 Mac 的 Python 和模型权重。

## 为每台设备分配密钥

在解压目录用 Python 3.11 运行以下命令，每台设备各执行一次。密钥只放在服务商 Secret、设备授权框或本机受保护的环境变量里。不要上传到代码仓库、聊天或日志。

```sh
python device_key.py
```

将有效密钥用英文逗号连接，不留空格，作为服务器端环境变量 GUANGYU_KEYS。每台客户端仅填写分配给自己的那一条。移除某台设备的密钥后重启或重新部署服务。每个密钥允许调用生成接口，请仅发给可信设备并设置服务商预算提醒。

## 方案 A · Modal 按需 GPU

1. 先在账户中核对 Starter 计算额度和超额规则，按预算设置使用上限。构建镜像、启动、推理和闲置等待都可能产生费用。
2. 在 Modal 后台创建名为 guangyu-devices 的 Secret，添加变量 GUANGYU_KEYS。不在项目中创建密钥文件。
3. 在当前目录用 Python 3.11 的独立虚拟环境执行以下命令。最后一条会实际发布服务，可能产生费用。

```sh
python -m pip install "modal>=1.2,<2"
python -m modal setup
python -m modal deploy modal_app.py
```

4. 使用部署输出中 api 的 HTTPS 地址。CPU 网关先校验设备密钥，GPU 只在需要时启动。模板最多一个 L4 容器，最低为零，闲置窗口设为 10 秒。镜像构建时从 Hugging Face 下载固定版本的权重。首次测试若因冷启动超时，先检查服务日志再重试。使用完可在 Modal 控制台停止应用。

## 方案 B · Linux NVIDIA 服务器

安装支持 CUDA 12.8 的 NVIDIA 驱动、Docker 和 NVIDIA Container Toolkit。在解压目录构建，使用受保护的运行环境注入 GUANGYU_KEYS。以下例子仅向本机开放 8765 端口。

```sh
docker build -t guangyu-flux:21 .
docker run --rm --gpus all --name guangyu-flux -e GUANGYU_KEYS \
  -v guangyu-weights:/weights -p 127.0.0.1:8765:8765 guangyu-flux:21
```

使用有效 HTTPS 证书的反向代理，将服务地址转发到 127.0.0.1:8765。将请求上限设为 3 MiB，代理等待时长至少 180 秒。关闭请求正文和授权头日志。配置防火墙，仅向受信任设备开放。部分算力平台要求认证后才能开通公网端口，选购前确认能拿到 HTTPS 服务地址。租赁实例用完记得关机并核实磁盘费用。

## 方案 C · Windows 或 Linux 本机 NVIDIA

使用 Python 3.11 和与显卡驱动匹配的 PyTorch。以下以 CUDA 12.8 为例。在已设置 GUANGYU_KEYS 的虚拟环境中执行。

```sh
python -m pip install torch==2.8.0 torchvision==0.23.0 --index-url https://download.pytorch.org/whl/cu128
python -m pip install -r requirements.txt
python serve.py --desktop
```

未选择文件夹时，第一次启动需要联网下载模型。默认使用模型分阶段加载来降低显存占用。权重已在本地时，可把 GUANGYU_MODEL 设为包含 model_index.json 的完整 Diffusers 模型目录。启动完成后在光屿「本机运行」选择「本机服务 · NVIDIA」，输入本设备密钥。此选项固定连接 http://127.0.0.1:8765。

光屿 V21 支持在「FLUX.2 设置 → 本机运行 → 本机服务 · NVIDIA」选择已有的 Diffusers 文件夹。使用同一系统用户运行上面的 --desktop 命令。更换目录后请重启服务，选中路径优先于 GUANGYU_MODEL。恢复默认只清除路径记录。

## 连接与验证

- 远程客户端进入光屿主页 → FLUX.2 设置 → 自建服务器，输入服务地址和设备密钥，确认生成区域和提示词的传输范围，然后点「测试并启用」。程序发送内置图形，只有收到有效且改变的 512 × 512 PNG 才会保存。切换到已保存配置无需重输。额度耗尽或连接失败时不会改用其他模式。
- GET /health 用于检查网关。它不会验证 GPU 是否能出图。POST /v1/edit 使用 Bearer 设备密钥和 JSON，请求字段为 image（单张 512 × 512 PNG 的 Base64）、prompt（最长 1500 字符）及 seed（无符号 32 位整数）。返回 PNG。服务端不主动保存图片文件，仍需检查所选平台的日志和数据保留政策。
- 当前按单 GPU 单任务处理，多台设备同时调用时可能返回 429，稍后重试即可。取消客户端等待不一定能停止服务器上的推理或计费。
- 协议测试使用模拟生成器。安装 requirements.txt 和 httpx 后执行 python -m unittest test_api。上线前请用光屿测试真实 GPU 出图，再用获准的样片确认效果和速度。

模型与部署参考 [FLUX.2 Klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)、[Modal 计费](https://modal.com/pricing)、[Modal Web Functions](https://modal.com/docs/guide/webhooks)。
