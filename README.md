<div align="center">
  <h1>luci-app-online-upgrade</h1>
  <p><b>面向 ImmortalWrt / OpenWrt 的在线固件检测与一键升级插件</b></p>
  <p>
    <a href="https://github.com/LianXia233/luci-app-online-upgrade/releases"><img src="https://img.shields.io/github/v/release/LianXia233/luci-app-online-upgrade?label=Release&color=2563eb" alt="Release"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--2.0-16a34a.svg" alt="License"></a>
    <a href="https://immortalwrt.org/"><img src="https://img.shields.io/badge/OpenWrt%20%2F%20ImmortalWrt-25.x%2B-38bdf8.svg" alt="Platform"></a>
    <a href="rust/"><img src="https://img.shields.io/badge/Backend-Rust%20%2B%20Tokio-f59e0b.svg" alt="Backend"></a>
    <img src="https://img.shields.io/badge/Arch-aarch64%20%7C%20x86__64-6366f1.svg" alt="Arch">
  </p>
  <p>原生 JS 动态 SVG 界面 · Rust 分段并发下载 · 固件兼容性五层校验 · 插件独立自更新</p>
  <p><img src="screenshot.png" alt="luci-app-online-upgrade 界面预览" width="860" style="border-radius:10px"></p>
  <p>
    <a href="#-安装与部署"><b>快速安装</b></a> ·
    <a href="#-快速上手"><b>使用指南</b></a> ·
    <a href="#-常用配置"><b>常用配置</b></a> ·
    <a href="#-云编译固件预置"><b>云编译预置</b></a> ·
    <a href="#-进阶文档"><b>进阶文档</b></a>
  </p>
</div>

## ✨ 功能亮点

- **防变砖安全引擎**：自动识别本机硬件架构、平台与板型，对云端固件做五层兼容性判定；刷写前强制执行 `SHA-256` 校验、`fwtool` 与 `sysupgrade -T` 双重预检，不匹配时直接阻断。
- **多线程分段下载**：内置 Range 并发分块引擎，支持块内精确断点续传、429 并发退避、慢速保护自动停止，以及「加速源 → 官方网页 → GitHub API 直链」多线路自动回退。
- **零配额 Release 网页兜底**：遇到 GitHub API `403` 匿名限流时，固件检查与插件自更新会自动切换解析 GitHub Releases 网页（含中文标签解码与附件列表解析），无需 Token 也能检查更新。
- **配置容灾与自举恢复**：刷写前自动创建配置备份；支持 `sysupgrade -f` 保留配置、升级后自动清理缓存与恢复缺失配置；Web 端可一键下载或恢复备份包。
- **插件独立自更新**：只更新插件自身、不刷固件、不重启路由器；严格按 `online-upgrade-manifest.json` + `SHA256SUMS` 校验安装包，安装后自动核对版本并刷新界面。
- **现代全端体验**：全量动态 SVG 拓扑与图标，桌面双栏工作台、手机端自适应布局与底部抽屉；实时终端日志、四阶段流水线、任务状态直读快照（无卡顿轮询）。
- **可靠的页面与锁管理**：任务锁严格校验进程名与运行状态（防 PID 复用误判残留锁）；刷机重启恢复后**直接刷新浏览器当前页面**，不再跳转硬编码的 `192.168.1.1`。

## 📦 安装与部署

- **支持架构**：`aarch64`（`aarch64_cortex-a53` 等）与 `x86_64`。
- **包管理器**：Release 提供 `.apk` 安装包（适用于 ImmortalWrt 25.12+ / OpenWrt 25+）。

### 方式 A：安装 Release 包（推荐）

1. 前往 [Releases 页面](https://github.com/LianXia233/luci-app-online-upgrade/releases) 下载与路由器架构匹配的 `.apk`（例如 `aarch64_cortex-a53`）。
2. 上传到路由器 `/tmp` 目录，SSH 执行安装：

```bash
# 加上 --force-reinstall 可避免 apk 在版本号相同时静默跳过替换
apk add --allow-untrusted --force-reinstall /tmp/luci-app-online-upgrade_*.apk
```

3. 浏览器打开 LuCI → **系统 → 在线升级**（`/cgi-bin/luci/admin/system/online_upgrade`）。

> **后续版本升级**：直接使用页面里的「插件更新」自更新即可，会自动校验哈希、清理 LuCI 缓存并保留 `/etc/config/online-upgrade` 中的现有配置。

### 方式 B：源码编译

需要预先用交叉工具链编译 Rust 静态内核（`Makefile` 的编译阶段直接打包预编译二进制）：

```bash
# 1. 交叉编译 Rust 内核（以 aarch64 为例，x86_64 换目标三元组即可）
cargo install cargo-zigbuild
cd rust
cargo zigbuild --release --target aarch64-unknown-linux-musl
cp target/aarch64-unknown-linux-musl/release/online-upgrade ../root/usr/bin/online-upgrade

# 2. 放入 OpenWrt / ImmortalWrt SDK 或源码树的 package/ 目录后编译
make package/luci-app-online-upgrade/compile V=s
```

## 🚀 快速上手

1. **填写固件仓库**：粘贴仓库地址（如 `owner/repo` 或完整 GitHub URL）并点击「识别」。
    - `Release 标签追踪策略` 保持 `latest` 时，可用独立的 `TAG 规则`（如 `^FM350-` 或 `^自用-`）只追踪特定编译通道。
2. **生成固件匹配规则**：点击「获取固件列表」，选中本机固件并点击「使用此文件 → 生成规则」。插件会自动生成**版本无关**的正则（日期段通配），以后出新版固件不用重配。
    - 默认过滤小于 **15 MB** 的附件（自动剔除 `.sha256`、`.txt` 清单等非固件文件）。
3. **选择下载加速**：选择实测可用的加速代理或「直连 GitHub」，高级项（并发数、分块大小、慢速阈值等）保持默认即可。
4. **检查与升级**：
   - **检查更新**：查看目标版本、资产大小、SHA256 来源与兼容性结论。
   - **立即升级**：下载 → 校验 → 预检 → 备份 → 刷写。
   - **同版本重装**：当云端与本机同版本时，可显式点击「同版本重装（强制升级）」重刷当前固件。
   - **下载固件**：只下载并校验固件到 `/tmp`，不触发刷写。

## 🔧 常用配置

配置文件路径为 `/etc/config/online-upgrade`（WebUI「保存配置」或 SSH `uci` 修改均可，保存即时生效）：

| 配置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `repo` / `repo_url` | 空 | 固件仓库，`owner/repo` 或完整 GitHub URL（`repo_url` 优先） |
| `tag` | `latest` | `latest` 追踪最新发布，或填写固定 Tag 名（支持中文标签） |
| `tag_rule` | 空 | 标签过滤正则，仅在 `tag=latest` 时生效（如 `^自用-`） |
| `firmware_pattern` | 空 | 目标固件文件名正则，建议用「生成规则」产出版本无关规则 |
| `proxy` | `https://gh.acg2.mom/` | 下载加速代理前缀，留空为直连 GitHub |
| `min_size_mb` | `15` | 忽略小于该体积的附件，`0` 为不过滤 |
| `keep_config` | `1` | 刷机是否保留 `/etc/config` 配置（`1` 保留，`0` 全新刷入） |
| `expected_sha256` | 空 | 手动指定固件 SHA256；留空时自动从 Release 校验单 / 说明正文获取 |
| `dl_workers` | `6` | 并发下载线程数（1–16） |
| `dl_chunk_mb` | `4` | 分块大小（MB） |
| `dl_min_speed_kb` | `32` | 慢速保护阈值（KB/s），持续低于该速度超时会自动停止，`0` 关闭 |
| `dl_slow_window_sec` | `15` | 慢速判定持续窗口（秒），另有 `10` 秒启动宽限期 |
| `github_token` | 空 | 可选 GitHub PAT（公开仓库只读权限即可），用于解除出口 IP 的 API 配额限制；**只会发给 `api.github.com`** |
| `plugin_repo` | `LianXia233/luci-app-online-upgrade` | 插件自身更新源仓库 |

最小配置示例：

```ini
config online-upgrade 'settings'
	option repo 'LianXia233/OpenWRT-CI'
	option tag 'latest'
	option tag_rule '^FM350-'
	option firmware_pattern '^AP3000M-FM350-aarch64-[0-9]{2}\.[0-9]{2}\.[0-9]{2}-sysupgrade\.bin$'
	option keep_config '1'
```

> 完整字段（含 `build_branch`、`workflow_filter`、各模型缓存 `ttl_*` 等）与 Ubus RPC 接口表见 [docs/RPC_AND_CONFIG.md](docs/RPC_AND_CONFIG.md)。

## 🏗 云编译固件预置

将插件直接打进固件镜像时，可把配置放在源码树的 `files/etc/config/online-upgrade` 中预置：

- **把插件加入固件编译**：在本仓库提供预编译二进制，云编译脚本拉取本插件源码放入 `package/luci-app-online-upgrade`，并在 `.config` 中选中 `CONFIG_PACKAGE_luci-app-online-upgrade=y`（或预装最新 Release `.apk`）。
- **重要提醒**：如果固件镜像内嵌的是旧版插件，**每次刷入该固件都会把单独升级的新版插件覆盖回旧版**。建议在云编译脚本里同步拉取最新 Release 的 `.apk` 或本仓库最新源码后再编译固件。

四种完整集成方案（`files/` 覆盖、`uci-defaults` 首启脚本、GitHub Actions 注入、feed 源码集成）与可复制模板见 **[docs/PRESET_GUIDE.md](docs/PRESET_GUIDE.md)**。

## ⚙️ 关键机制速览

```text
浏览器 (原生 JS + 动态 SVG)
   │  fetch('/ubus/') JSON-RPC（LuCI 会话鉴权）
   ▼
rpcd ucode 桥接 (luci.online-upgrade)
   │  spawn 二进制 / 直接读取状态与任务快照
   ▼
online-upgrade 内核 (Rust + Tokio)
   ├── 检查更新：GitHub API → 403/超时时网页 Release 兜底
   ├── 下载引擎：Range 并发分块 + .parts.json 断点 + 多线路回退
   └── 刷写自举：SHA256 / sysupgrade -T / 备份 / sysupgrade -f / 自举恢复
```

- **LuCI 动态缓存版本戳**：模板每次渲染读取 `/usr/share/online-upgrade/version`，并结合 `style.css`、`app.js`、`icons.js`、`main.ut` 与版本文件的大小/mtime 计算 8 位哈希，生成 `<版本>-r<发布号>-<hash8>` 戳拼到静态资源 `?v=` 上。自更新替换文件后戳值必然变化，`postinst` 同时清理 LuCI 缓存并 reload `rpcd`/`uhttpd`，前端检测到后端戳与页面戳不一致时自动带防缓存参数刷新当前页面。
- **任务与锁安全**：任务历史持久化在 `/root/.online-upgrade-tasks.json`（最多 30 条，断电重启不丢），下载中断、暂停、取消或进程意外退出时均保留已下载分块与断点记录以便续传；锁文件会校验 `/proc/<pid>/comm` 是否确为 `online-upgrade` 且非僵尸状态，杜绝残留锁因 PID 复用永久锁死界面。
- **重启页面恢复**：固件刷写重启后，遮罩层只探测当前页面的同源管理地址，收到正常 HTTP 响应后直接刷新当前浏览器页面（保留域名、端口、路径和参数并附防缓存参数）。

## 📚 进阶文档

| 文档 | 内容 |
| :--- | :--- |
| [docs/PRESET_GUIDE.md](docs/PRESET_GUIDE.md) | 云编译固件预置完整指南（4 种方案 + 模板） |
| [docs/RPC_AND_CONFIG.md](docs/RPC_AND_CONFIG.md) | 完整 UCI 配置项、ACL 与 Ubus RPC 接口定义 |
| [docs/STATE_MODELS.md](docs/STATE_MODELS.md) | Actions / Releases / Artifacts / Compat 四套独立状态模型设计 |
| [docs/ERROR_DIAGNOSTICS.md](docs/ERROR_DIAGNOSTICS.md) | 错误分类码表与常见报错（如 `RPC -32002`）排查指南 |
| [CHANGELOG.md](CHANGELOG.md) | 各版本发布变更记录 |

<details>
<summary><b>历史测试与改造报告（存档参考）</b></summary>

- [docs/IMPLEMENTATION_REPORT.md](docs/IMPLEMENTATION_REPORT.md)：v2.6 通用化改造实施报告（历史快照）
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md)：v2.6 阶段 QEMU 虚拟机测试矩阵与记录（历史快照）

</details>

## 🧪 本地校验

```bash
# 静态检查：版本一致性、DOM ID 唯一性、图标完整性、模板与脚本接线
python3 tests/ui_static_check.py

# Rust 单元测试
cargo test --manifest-path rust/Cargo.toml --locked --bin online-upgrade
```

## ❓ 常见问题

<details>
<summary><b>检查更新提示 API 403 或限速怎么办？</b></summary>

插件遇到匿名 API `403` 时会先等待重试，随后自动切换免 API 配额的 GitHub 网页 Release 兜底，稍等片刻即可出结果。若局域网共享出口 IP 频繁触发限流，可在「高级配置」中填入 `github_token`（公开仓库只读权限即可，Token 只发送给 `api.github.com`）。
</details>

<details>
<summary><b>为什么「获取固件列表」里看不到 sha256 或 txt 文件？</b></summary>

这是保护机制：默认 `min_size_mb=15` 会过滤掉所有小于 15MB 的小文件，防止误把校验单或说明文档当固件选中。确需选择小体积文件时，可在高级配置中调低该值。
</details>

<details>
<summary><b>刷机后插件变回了旧版本？</b></summary>

说明刷入的固件镜像本身内置了旧版插件包，刷写后覆盖了单独安装的新版本。可通过插件「插件更新」再自更新一次升回最新版；长期使用建议在云编译固件时预置最新插件（见上文「云编译固件预置」）。
</details>

<details>
<summary><b>下载中断、取消或失败后还能续传吗？</b></summary>

可以。「暂停」会立即断开连接并保留已下分块，点「继续」按块内偏移精确续传；「取消」、网络失败或慢速保护停止同样会保留分块与 `.parts.json` 侧车文件，在设备未断电重启的情况下重新下载会自动复用（`/tmp` 为内存盘，整机断电后临时分块不保留）。只有手动「删除」非活动任务且没有其他已完成任务引用该镜像时，才会清理临时固件文件。
</details>

<details>
<summary><b>下载或刷写途中断电会变砖吗？</b></summary>

下载与校验阶段文件全部存放在内存盘 `/tmp`，断电只会中断下载，不会触碰闪存系统。只有在完整通过 `SHA-256` 校验与 `sysupgrade -T` 预检后才会进入刷写阶段；刷写本身使用系统原生 `sysupgrade`。
</details>

<details>
<summary><b>为什么提示「已有任务正在执行」但界面上看不到任务？</b></summary>

v2.7.6 起已修复内核 PID 复用导致的残留锁误判：锁文件会核对进程真实身份（`online-upgrade` 且非僵尸态），正常残留的锁文件会被后端自动回收。若确有正在运行的下载/插件任务，可在「下载任务」中暂停或停止后再操作。
</details>

## 📄 许可证

本项目基于 [GNU General Public License v2 (GPL-2.0)](LICENSE) 开源。欢迎提交 Issue 与 Pull Request！
