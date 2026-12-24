<div align="center">

# luci-app-online-upgrade

**适用于 ImmortalWrt / OpenWrt 的下一代现代化 GitHub 在线固件升级插件**

[![License: GPL v2](https://img.shields.io/badge/License-GPL%20v2-blue.svg)](LICENSE)
[![LuCI Version](https://img.shields.io/badge/LuCI-25.12%2B-0052cc.svg)](https://github.com/openwrt/luci)
[![OpenWrt/ImmortalWrt](https://img.shields.io/badge/OpenWrt%20%2F%20ImmortalWrt-25.x%2B-brightgreen.svg)](https://immortalwrt.org/)
[![Rust Tokio](https://img.shields.io/badge/Rust-Tokio%20Async-orange.svg?logo=rust)](https://www.rust-lang.org/)
[![UI Style](https://img.shields.io/badge/UI-Modern%20Pure%20White-6366f1.svg)](#1-极简纯白现代视觉设计)
[![Architecture](https://img.shields.io/badge/Arch-aarch64%20%7C%20x86__64-success.svg)](#支持架构)

<p align="center">
  <b>极简纯白现代美学 · 原生 SVG 科技矢量插画 · 全端响应式适配 · Rust Tokio 多线程分段加速 · 零 Lua 轻量架构</b>
</p>

<p align="center">
  <img src="screenshot.png" alt="luci-app-online-upgrade 界面预览" width="880" style="border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">
</p>

</div>

---

> 本文档对应插件版本 **2.7.0**。

## 简介

`luci-app-online-upgrade` 是专为 ImmortalWrt 与 OpenWrt 路由器打造的在线固件检测与一键升级插件。

本插件为 **v2 全面重构版**，彻底告别传统庞杂臃肿的 Lua 脚本与外部 curl 进程调用，采用：
- **前端**：原生纯净 JavaScript + 现代 CSS3 响应式布局 + 运行时动态 SVG 图标与遥测组件，无任何第三方重型前端框架依赖。
- **中间层**：OpenWrt 官方现代标准的 `rpcd` ucode 插件桥接，轻量高效，原生融入 LuCI 会话鉴权体系。
- **后端内核**：基于 **Rust (Tokio 异步运行时)** 编写的静态 Musl 二进制程序，内置自研 **并发分段下载引擎**，参考 FluxDown 分段调度思路强化块内偏移续传、严格 Range/校验器核对、并发降额与平滑吞吐。

无论是在电脑大屏还是手机移动端，均可获得流畅、优雅且极速的固件升级与配置容灾体验。

---

## 核心特性

### 1. 全量动态 SVG 与紧凑双栏工作台
- **运行时动态 SVG（零静态 `<svg>` 模板）**：所有功能图标由 `icons.js` 图标槽位在运行时挂载；Hero 拓扑流动线、进度圆环、分块覆盖条、速度 sparkline 与重启环形动画全部由 JS 动态生成与增量更新，渐变 ID 实例隔离，并尊重 `prefers-reduced-motion`。
- **首屏大幅瘦身**：1280px 桌面下 Hero 高度约 116px、模块栏约 68px，整页高约 1178px（旧版同口径约 2233px）；左侧「固件更新」与右侧「下载任务 + 运行日志」同排呈现，无需长距离滚动。
- **紧凑模块栏与抽屉**：远程状态/诊断、配置备份、仓库配置、插件更新收进横向 4 格模块栏，点击打开右侧抽屉（移动端底部面板），保留完整字段、未保存确认、焦点循环与焦点恢复。
- **四阶段升级流水线**：在 `#card-progress` 内展示检测/下载/备份/刷写阶段，流水线容器默认收起、进入对应阶段才展开；仅下载完成只显示下载完成结论，不冒充完整升级流程。

### 2. 全端全场景响应式适配
- **桌面双栏 / 窄屏单列**：视口宽度 ≤1180px 自动切为单列；≤760px 模块栏变为 2×2 网格，卡片头保持「标题在左、操作在右」横排，下载控制 4 键一行紧凑排布，无横向溢出。
- **任务卡自适应**：桌面端任务行并排展示文件名、分段条与状态；≤760px 自动把分段条与百分比放到下一整行，详情/删除按钮保持 ≥34px 触控面积。
- **统一弹窗交互**：确认、危险操作、提示、任务详情与重启状态共用同一套白底圆角弹窗规范，支持焦点圈定与关闭后焦点恢复；模块抽屉仅通过关闭按钮关闭（遮罩与 ESC 不关闭），避免误丢未保存配置。

### 3. 智能架构与机型识别（防变砖安全决策引擎）
- **自动探查设备硬件特征**：全自动识别路由器当前硬件架构（如 `aarch64`、`x86_64`、`mips` 等）、芯片平台（如 `mediatek/filogic`、`rockchip` 等）以及设备具体板型（如 `Hiveton H5000M`、`H3C Magic NX30 Pro` 等）。
- **云端固件兼容性智能评估（该不该刷）**：全自动分析云端 Release 各固件产物，多维度交叉比对硬件架构与设备签名。若检测到架构或机型冲突（例如 ARM64 设备误选 x86_64 固件，或 H5000M 设备误选 NX30 Pro 固件），**系统将自动判定为「不兼容」并强制阻断升级**，从源头彻底杜绝刷错固件变砖的悲剧。
- **固件列表智能打标与置顶推荐**：探查固件列表时，自动将完美适配当前机型的固件置顶并标注 `[推荐]`，对不匹配的固件标注 `[不匹配]`，即便未配置固件匹配正则也能全自动智能匹配。
- **底层内核级预检 (`sysupgrade -T`) 双重安全屏障**：在固件下载完成后，插件不仅执行 SHA-256 完整性校验，更会调用系统底层 `sysupgrade -T` 及 `fwtool` 针对固件包头、分区表与硬件签名做二次无损预检，预检不通过坚决不刷入。

### 4. 智能仓库识别与固件自动过滤
- **一键智能解析**：支持直接粘贴 GitHub Release 页面链接、仓库主页链接或简单的 `owner/repo`，全自动提取仓库与标签。
- **智能过滤小文件（≥15MB）**：点击「获取固件列表」时，自动探查目标 Release 附件产物，**全自动剔除小于 15MB 的非固件文件**（如 `.txt` 配置单、`.manifest` 清单、`.sha256` 校验和），仅保留真正可刷写的固件包供用户点选，一键自动生成固件匹配正则。
- **版本解析与升级方向判定**：版本号优先取自资产文件名，其次取自 Release tag；支持多段版本（`25.12.0.1`）、`-rc`/`-beta`/`-alpha` 后缀、有无 `v` 前缀、版本号不在首段的命名（如 `vendor-2.1.0-immortalwrt-24.10.0-...`），也不会把 SoC/架构里的数字当版本。日期型版本比较前按两位年份归一化（`26.11.16` 与 `2026.11.16` 视为同版本）。比较结果分为「目标更高 / 同版本 / 目标更低 / 无法比较」四种，目标更低时默认拒绝降级（需强制模式）；目标版本与当前固件相同时不算「有更新」，界面不摆普通升级入口，重装只能手动点「强制升级」。

### 5. 多线程分段加速下载与任务管理
- **动态分块与并发治理**：自动探测 HTTP Range 支持并计算块大小（上限 256 块避免尾块拖尾），共享 `VecDeque` 分块队列由异步 Worker 拉取；`WorkerGovernor` 遇到 HTTP 429 / 并发 403 时乘性降低并发并按 `Retry-After` 退避，连续成功后逐步恢复。
- **严格校验器与块内偏移续传**：仅强 ETag 作为 `If-Range` 校验器（缺失时用 Last-Modified）；严格核对 206 `Content-Range` 与 `identity` 编码，忽略 Range 返回 200 或范围错误判致命错误。version 2 `.parts.json` 原子记录每个块的已提交字节偏移，断流/重试按 `块起点 + 已提交偏移` 精确重连且不重复累计进度；跨镜像复用 partial 要求强 ETag 一致。
- **开始 / 暂停 / 继续 / 停止**：控制指令经 `/tmp/online-upgrade-control.json` 与 `tokio::sync::watch` 广播。暂停立即取消在途 HTTP 响应流（连接真正释放、不挂空闲连接）并把块标为暂停，同时落盘 partial；继续从块内精确偏移续传；暂停中也可立即「停止」。取消、慢速停止与断流失败均保留已下分块与侧车文件，下次开始可直接续传。
- **删除历史任务**：任务记录持久化在 `/root/.online-upgrade-tasks.json`（最多 30 条，重启不丢），状态、进度、实测速度与停止原因都可查，支持单条删除。仍在运行/暂停的任务需先取消；删除时若已无「已完成」记录，会一并清理 `/tmp/firmware.img.gz` 及 `.ts` / `.parts.json` 侧车，避免残留占满 tmpfs。
- **慢速保护（自动停止并抛出原因）**：每秒采样共享字节计数器计算实测吞吐，连续低于 `dl_min_speed_kb`（默认 32 KB/s）达到 `dl_slow_window_sec`（默认 15 秒）即停止下载，并在状态文件、运行日志和任务历史中输出具体原因（窗口内平均速度、阈值、观测时长、当前线路），同时列出可切换的加速节点。TLS 握手与 TCP 慢启动由 `dl_slow_grace_sec`（默认 10 秒）宽限；`dl_min_speed_kb=0` 可关闭保护。慢速停止是**任务级终止**，不自动换线路重试，断点续传记录会保留。
- **已实测可用镜像代理**：预置 7 个快捷节点 `gh.acg2.mom`（默认）、`ghfast.top`、`ghproxy.net`、`gh-proxy.com`、`ghproxy.imciel.com`、`ghproxy.monkeyray.net`、`ghproxy.vip`，2026-11-10 逐个验证均能正确返回同一份文件内容；已移除不再解析的 `github.moeyy.xyz`。
- **下载线路自动回退**：优先使用所选镜像/直连的 Release 下载地址；当 `github.com` 网页前端返回 5xx 或超时时，自动回退到 GitHub API 资产直链（`api.github.com/repos/<owner>/<repo>/releases/assets/<id>` → 签名 CDN），网页前端故障期间仍能完成升级。**只有线路级网络失败才回退**，用户取消与慢速保护触发的停止不会回退。

#### 下载任务 CLI（SSH 排查用）

| 命令 | 作用 |
| :--- | :--- |
| `online-upgrade download` | 开始一个下载任务（只下载并校验，不刷机） |
| `online-upgrade pause` / `resume` | 暂停 / 继续当前下载 |
| `online-upgrade cancel` | 取消当前下载 |
| `online-upgrade tasks` | 输出历史任务 JSON（状态、进度、速度、原因） |
| `online-upgrade task-delete <id> [--force]` | 删除历史任务；`--force` 用于清理进程崩溃后残留的 `running` 记录 |

### 6. 固件哈希校验与配置容灾安全升级
- **固件 SHA-256 完整性校验（来源链）**：按 `expected_sha256`（配置）→ Release 校验单（`sha256sums` / `sha256sums.txt` / `<firmware>.sha256`）→ Release 说明正文的顺序取期望哈希；哈希不符立即终止刷写并清理固件。上游三种来源都拿不到哈希时不会静默跳过：界面与日志明确标注「无校验依据，仅记录本地 SHA256」，此时不做比对校验，也不宣称“已校验”。
- **刷前自动全备份**：每次启动刷写前，全自动为路由器当前配置创建压缩归档存于 `/root/`。
- **三维恢复通道**：在 Web 界面即可随时「下载备份包到电脑」、「一键自动恢复现有备份」或「手动上传历史备份包恢复」。
- **升级自举无损保留**：与 `sysupgrade -f` 及 `keep.d` 深度集成，升级完成后自动触发 `uci-defaults` 恢复缺失配置。自动重装脚本同时支持 `apk` 与 `opkg`，按本机真实架构筛选安装包（不再“取第一个”），缺 `jsonfilter` 时用等效文本提取兜底，任何失败都会写入 syslog 并以非零码退出。

### 7. 真实进度条与实时控制台终端
- **真实字节级进度**：精准展示下载百分比、实时下载速度、已下体积与总大小，非虚假动画估算。
- **内嵌实时日志控制台**：支持折叠/展开的暗色终端，实时捕获升级输出；支持一键「清空日志」；**内置内存保护，日志文件上限 512KB，超过后自动裁剪并仅保留最近 256KB**；读取端同样限制 512KB 并按整行对齐，避免切断 UTF-8 字符。
- **结构化日志渲染**：每行拆成「类型徽标 + 级别点 + 原始标签 + 正文」。类型按后端 `[tag]` 细分为下载 / 检测 / 升级 / 备份 / 插件 / 系统六类，颜色区分并支持点击筛选；`[check]` / `[plugin]` 等原始标签保留为等宽字体列。纯 JSON 行（states 等）默认折叠为一行摘要（`model` / `state` / `ok` / 时间 / 大小，可展开原文）；连续重复行合并为 `×N`；顶部固定统计条显示总行数、文件大小 / 512KB 上限、错误 / 警告 / 成功数与折叠段数；错误行红、警告黄、成功绿。超过 1200 行只渲染最近部分并在顶部注明。
- **日志源降噪**：`refresh_states` 这类输出完整 JSON 的 detached 命令只把 `stderr` 写入日志，不再把整段 states JSON 刷进终端。

### 8. 插件自我更新（独立于固件升级）
- **独立更新按钮**：界面新增「插件版本与自我更新」卡片，提供「检查插件更新」与「更新插件」两个按钮；只替换 `luci-app-online-upgrade` 自身，不触碰系统固件、不重启路由器。
- **Token 回填与校对**：已保存的 `github_token` 会在页面初始化时回填到「GitHub Personal Token」输入框（默认掩码，可切「显示 / 隐藏」核对）；避免旧版本因输入框为空、保存时把 Token 清掉。留空并保存仍会显式清除。
- **固定发布契约**：始终读取本仓库的稳定 Release，按固定名称的 `online-upgrade-manifest.json` 选择与本机包架构匹配的 `.apk`，并用清单内 SHA256 校验；清单缺失时退回 `SHA256SUMS`，两者都没有就**拒绝安装**，绝不“下载了就装”。
- **安装后复核**：调用本机 `apk` / `opkg` 原地安装，安装完成后重新读取版本文件与包管理器版本，确认已到目标版本才上报成功；随后清理 LuCI 索引缓存，刷新页面即可加载新界面。
- **状态隔离**：插件检查/更新写入独立的 `/tmp/online-upgrade-plugin-status.json`，不会覆盖固件检查或升级进度；但仍与固件任务共用操作锁，避免同时改写 `/usr/bin/online-upgrade`。
- **任务列表联动**：插件更新会创建 `kind=plugin` 的下载任务，在「下载任务管理」中显示下载/校验/安装阶段与完成、失败终态；完成后自动刷新插件版本、状态标识与任务列表。插件下载失败/被停止时若保留了断点会标记「已停止 · 断点保留」并可继续下载；下载进程退出后残留的 `running`/`paused` 记录收敛为保留断点的停止态，不再抹掉 partial。
- **分块与线程可见**：插件包与固件共用分块下载器，任务详情可查看 worker 数、实际分段数、分块大小、完成/传输中/等待的分块网格，并每 2 秒刷新。
- **卡片位置与折叠**：插件更新入口位于顶部「插件更新」模块磁贴（右侧抽屉 / 移动端底部面板）；插件下载任务与固件任务统一显示在右侧「下载任务」中心，无需展开折叠面板。

---

## 架构拓扑

```
┌────────────────────────────────────────────────────────┐
│                   Web 浏览器 UI 客户端                  │
│       原生 JS (app.js) + 现代响应式 CSS (style.css)      │
│     SVG 矢量图标 · 4阶流水线 · 纯白卡片 · 移动端/桌面适配    │
└───────────────────────────┬────────────────────────────┘
                            │ fetch /ubus/ (JSON-RPC)
                            │ 带 LuCI Web 会话鉴权
                            ▼
┌────────────────────────────────────────────────────────┐
│            rpcd ucode 桥接服务 (luci.online-upgrade)    │
│    /usr/share/rpcd/ucode/luci.online-upgrade           │
│    API: get_status, get_sysinfo, get_config, probe...  │
└───────────────────────────┬────────────────────────────┘
                            │ popen / setsid
                            ▼
┌────────────────────────────────────────────────────────┐
│             Rust 静态二进制核心 (/usr/bin/online-upgrade) │
│           Tokio 异步引擎 · reqwest + rustls (静态 musl) │
├────────────────────────────────────────────────────────┤
│  ├─ probe    探测 GitHub Release 产物附件列表与体积     │
│  ├─ check    双重比对版本与构建时间，解析匹配目标固件    │
│  ├─ upgrade  6线程并发分段下载 → 校验 → 刷机          │
│  ├─ backup   升级前全自动配置打包 (/root/backup-*.tar.gz)│
│  └─ restore  自动/手动恢复备份配置                     │
└──────────────┬──────────────────────────┬──────────────┘
               │ 写入状态 JSON             │ 执行升级
               ▼                          ▼
   /tmp/online-upgrade-status.json   sysupgrade -f (保留配置刷机)
```

---

## v2.6 通用化架构：四套独立状态模型与统一诊断

> 本节说明 v2.6 的通用化改造。核心原则：**不依赖特定设备、不依赖特定 CI 仓库、不依赖固定固件命名规则**。文中出现的仓库名仅为兼容性测试样本，代码中没有任何硬编码依赖。

### 1. 旧实现的问题

| 旧实现 | 后果 |
| :--- | :--- |
| 检测 / 下载 / 升级 / 兼容性共用一份 `/tmp/online-upgrade-status.json`（`stage` / `pct` / `msg` / `error` / `result`） | 一次 API 失败会覆盖已获取的 Release 状态；无法区分「构建失败」与「没有固件」 |
| 只解析 Release，完全没有 Actions 与 Artifacts | 正在构建、构建失败、仅有 Artifacts 等场景无法解释 |
| 仅靠文件名判断设备适配 | 容易把 SDK / rootfs / 校验文件当成固件，或漏掉压缩包内的镜像 |
| HTTP 403 一律按普通错误处理 | 匿名 API 限流与权限错误混为一谈 |
| 单一状态变量 | 四套信息无法独立缓存、独立刷新、独立失败 |

### 2. 四套完全独立的状态模型

四套模型在**底层真正独立**：各有自己的 Rust 模块、状态枚举、缓存文件、TTL、刷新函数与错误处理。任一模型刷新失败绝不会覆盖其他模型的真实状态。

| 模型 | 模块 | 独立缓存 | 默认 TTL | 只回答什么 |
| :--- | :--- | :--- | :--- | :--- |
| GitHub Actions | `actions.rs` | `actions.json` | 120s | 远程 CI 构建任务状态 |
| GitHub Releases | `releases.rs` | `releases.json` | 300s | 正式发布与发布资产 |
| Actions Artifacts | `artifacts.rs` | `artifacts.json` | 180s | 临时构建产物（会过期） |
| 固件兼容性 | `compatstate.rs` | `compat.json` | 600s | 某个固件文件是否适合本机 |

缓存目录统一为 `/tmp/online-upgrade-cache/`，另有独立的 `network.json` 保存网络探测结果。**统一诊断层 `diagnostics.rs` 只以不可变引用读取这四套模型**（编译期即阻止修改），输出中文结论，不写回任何模型。

### 3. GitHub Actions 的 `status` / `conclusion` 严格分离

只有 `status=completed` 才依据 `conclusion` 判定最终结果；未完成状态不会被误显示成「构建失败」。

| 阶段 | 识别值 | 显示 |
| :--- | :--- | :--- |
| 未完成 | `queued` / `requested` / `waiting` / `pending` / `in_progress` | 排队中 / 已请求 / 等待中 / 待处理 / 构建中 |
| 已完成 | `success` / `failure` / `cancelled` / `timed_out` / `action_required` / `neutral` / `skipped` | 成功 / 失败 / 已取消 / 超时 / 需人工处理 / 中性 / 跳过 |
| 未知 | 其它值 | 未知状态（不推测） |

### 4. 统一诊断层的典型结论

| 场景 | 诊断结论（摘要） |
| :--- | :--- |
| 构建失败 + 已有历史 Release | 最新构建失败，但历史正式发布仍可能可用 |
| 无 Release + 存在 Artifacts | 没有正式 Release，不代表没有可用固件 |
| API 限流 | GitHub API 请求受到限流，暂时无法获取最新构建状态，已保留上次成功查询的数据 |
| 构建成功但无可识别固件 | 构建成功，但未识别到可刷写镜像；不等于设备不兼容 |
| 兼容性无法确认 | 当前设备的兼容性尚无法确认，因此暂不允许自动刷写 |

### 5. 固件识别与五层兼容性判定

固件来源支持 **Release Assets / Actions Artifacts / 自定义公开地址**；格式覆盖 `.bin` / `.img` / `.gz` / `.xz` / `.zst` / `.zip` / `.tar*` / `.ubi` / `.trx` / `.chk` 等；用途区分 `sysupgrade` / `factory` / U-Boot / EFI / rootfs / kernel / packages / SDK / Toolchain / Debug / 校验文件 / 构建日志。ZIP 等压缩包**只读取中央目录清单、绝不落盘解压**，并拦截路径穿越、绝对路径、NUL、异常条目数与解压炸弹。

| 层 | 名称 | 内容 |
| :--- | :--- | :--- |
| L1 | 文件名 / 格式初筛 | 扩展名与用途分类，排除校验文件、日志、SDK |
| L2 | 固件内部元数据 | 压缩包清单、Release `digest`、声明字段 |
| L3 | 设备维度比对 | 型号 / Device Tree compatible / Target / Subtarget / CPU 架构 / Package Arch / ABI / 版本 / 类型 |
| L4 | 下载后完整性 | HTTP 响应、文件大小、SHA-256、实际格式 |
| L5 | 系统原生安全验证 | `fwtool` 元数据 + `sysupgrade -T`（只读测试，绝不刷写） |

**「无法确认兼容」不等于「明确不兼容」**：下载前绝不宣称已确认兼容；未通过安全检查不允许自动刷写。设备信息采集失败一律保留 `unknown`，Target / Subtarget / CPU 架构 / Package Arch / ABI 互不混淆。

### 6. 网络、缓存与安全

- **匿名优先**：公开仓库默认匿名调用 GitHub API，不强制 Token；可选 Token 仅从 UCI 读取、仅在 `api.github.com` 作为请求头发送，日志 / 错误消息 / 前端 / 交付文件全程脱敏。
- **限流与错误分类**：读取 `X-RateLimit-*` / `Retry-After`，区分 403 限流与权限、429、5xx、DNS / TCP / TLS / 超时、响应内容异常、加速源不可用、官方服务不可用。
- **缓存 Envelope**：失败时保留上次成功 payload 并显式标记 `stale` 与「上次成功查询时间」，**绝不把缓存伪装成实时数据**；提供进程内请求去重、并发限制与失败退避，不无限重试、不高频轮询。
- **API 与下载策略分离**：API 默认直连 `api.github.com`（多数加速源不支持 API）；下载链路加速源优先、失败自动回退官方直连。**不关闭 TLS 证书验证**。
- 新增只读 / 刷新命令不写全局 `status.json`、不占用升级流程操作锁；旧 `check` / `download` / `upgrade` 流程与刷写安全标准未改。

### 7. WebUI

「远程状态与统一诊断」卡片包含：诊断结论、设备信息、Actions / Releases / Artifacts / 固件兼容性四面板、网络与请求策略，以及「刷新状态 / 读取缓存 / 校验仓库 / 网络检测 / 清空状态缓存」按钮。所有状态均**文字 + 色标**同时表达，760px / 380px 下自动单列并强制长文本换行。

> 详细设计见 [docs/STATE_MODELS.md](docs/STATE_MODELS.md)；RPC 与配置见 [docs/RPC_AND_CONFIG.md](docs/RPC_AND_CONFIG.md)；错误诊断见 [docs/ERROR_DIAGNOSTICS.md](docs/ERROR_DIAGNOSTICS.md)；测试矩阵与报告见 [docs/TEST_REPORT.md](docs/TEST_REPORT.md)；完整实施报告见 [IMPLEMENTATION_REPORT.md](IMPLEMENTATION_REPORT.md)。

---

## 使用向导

> 界面入口：LuCI → **系统 → 在线升级**（`/cgi-bin/luci/admin/system/online_upgrade`）。下文按钮名称与默认值均以 2.7.0 实际界面为准。

### 步骤一：填写固件仓库

1. 打开「在线升级」页面，在仓库输入框中粘贴 GitHub Release 链接、仓库链接或 `owner/repo`（例如 `LianXia233/OpenWRT-CI`）。
2. 点击「识别」，插件会解析出 `repo` 与 `tag`；也可以直接填写高级配置里的 `repo_url`。
3. 「Release 标签追踪策略」保持 `latest`，在下方独立的「TAG 规则」输入框填通道正则（如 `^自用-`、`^NetWiz-`），只跟随对应编译通道的最新发布；留空则跟随全部 Release。
4. 点击「保存配置」，写入 `/etc/config/online-upgrade` 的 `settings` 段（`tag` 与 `tag_rule` 分开保存）。

### 步骤二：获取固件列表并生成匹配规则

1. 点击「获取固件列表」，插件读取目标 Release 的资产列表。
2. 默认过滤小于 **15 MB** 的文件（`min_size_mb`，可设为 0 关闭），避免把 `sha256sums`、说明文本当成固件。
3. 在下拉框选择本机固件，点击「使用此文件 → 生成规则」，`firmware_pattern` 会写入**版本无关**规则：机型、架构、镜像类型固定，编译日期段自动通配（如 `^H5000M-SelfUse-aarch64-[0-9][0-9.]*-sysupgrade\.bin$`），后续新版固件无需重新生成。
4. 再次「保存配置」。规则保存在 `online-upgrade.settings.firmware_pattern`，检测与下载都以它为准。

### 步骤三：选择加速代理与高级配置

1. 「下载加速代理」提供若干实测节点与「直连 GitHub」，对应 `proxy`；下载链路加速源优先，失败自动回退官方直连。
2. 展开「高级配置」，可修改并发线程、分块大小、停滞超时、重试、最小体积、慢速保护、Token、期望 SHA256 等。
3. 本版本新增的高级项：

| 界面字段 / UCI 键 | 默认值 | 取值范围 | 实际作用 |
| :--- | :--- | :--- | :--- |
| 升级时保留配置 `keep_config` | `1` | `0` / `1` | `1` 时刷写使用 `sysupgrade -f` 保留现有配置；`0` 为全新刷入 |
| GitHub API 走加速源 `api_via_proxy` | `0` | `0` / `1` | `1` 时 API 也经 `proxy` 前缀转发；多数镜像不支持 `api.github.com`，默认直连 |
| API 超时 `api_timeout` | `25` | `5`–`120` 秒 | 单次 GitHub API 请求的整体超时，超时后按失败/重试策略处理 |
| Actions 缓存 `ttl_actions` | `120` | `15`–`86400` 秒 | 远程构建状态在缓存内直接复用，不重复请求 |
| Releases 缓存 `ttl_releases` | `300` | `15`–`86400` 秒 | 正式发布列表的缓存时长 |
| Artifacts 缓存 `ttl_artifacts` | `180` | `15`–`86400` 秒 | 临时构建产物的缓存时长 |
| 兼容性缓存 `ttl_compat` | `600` | `15`–`86400` 秒 | 五层兼容性判定结果的缓存时长 |
| 网络探测缓存 `ttl_network` | `60` | `15`–`86400` 秒 | GitHub API 连通性探测结果的缓存时长 |

> `enabled` 是内部开关（默认 `0`），界面**不提供**修改入口，保持默认即可；不要把它当成“启用插件”的开关手动改成 `1`。

4. 修改后点击「保存配置」立即生效；状态缓存相关项在下次刷新或 TTL 到期后体现。

### 步骤四：检查更新与升级

1. 点击「检查更新」：先强制刷新 Actions / Releases / Artifacts / Compat / Network 四套状态，再执行版本检测，结论与「远程状态与统一诊断」同源同刻。
2. 查看「检测依据与规则」：目标版本、资产名、大小、SHA256、本机版本来源（强/弱依据）都会列出。
3. 存在新版本时会出现「立即升级」：下载 → SHA256 校验 → `sysupgrade -T` 预检 → 备份配置 → 刷写。仅想验证下载链路时，可用右侧「下载任务」中心的「下载固件」，它只下载与校验，**不刷写**。
4. 同版本重装不会出现在普通升级入口，需要用命令行 `online-upgrade upgrade --force` 显式强制。

### 任务状态与清理规则

| 场景 | 任务终态 | 临时文件与断点侧车 | 状态文件 |
| :--- | :--- | :--- | :--- |
| 正常完成 | `done` | 固件保留（等待刷写）；插件安装包删除 | `downloaded`（带 `result.firmware`），无活动任务且删除记录后复位 `idle` |
| 暂停 | `paused` | 断开连接、保留已下分块与 `.parts.json`，点「继续」精确续传 | `paused` |
| 手动停止 / 取消 | `aborted` | **保留**已下分块与 `.parts.json`，下次开始可续传；删除记录且无 `done` 引用时才回收固件文件 | `aborted`（不会被轮询清除） |
| 网络/校验失败或慢速保护停止 | `failed` | **保留**半成品与侧车，不切镜像自动重下、不重复累计进度 | `failed`（不会被轮询清除） |
| 进程被强杀 / 重启后孤儿收敛 | `aborted`（保留 partial） | **保留**已下分块与侧车，不再清盘 | 仅当无执行进程且阶段仍为 `downloading`/`paused` 时复位 `idle` |

- UI 遥测按 **1 秒**刷新（速度经 EMA 平滑）；写入闪存 `/root` 的任务历史最多每 **5 秒**落盘一次，`/tmp` 实时状态照常更新，减少闪存磨损。
- 「删除」只针对非活动任务，需先停止运行中/暂停任务；删除固件任务且不存在 `done` 任务引用时会一并清理固件镜像、`.ts` 与 `.parts.json`。

### 步骤五：固件云编译预设配置向导（Firmware Builder Preset Guide）

> 这是一个**编译期集成指南**，不是界面里的独立向导。目标是把仓库、匹配规则等预设写进固件，刷入后打开页面即可直接「检查更新」。运行时的等价入口是页面里的「高级配置」。
>
> 独立文档（可直接复制到云编译仓库）：[`docs/PRESET_GUIDE.md`](docs/PRESET_GUIDE.md)；PDF 版：[`docs/PRESET_GUIDE.pdf`](docs/PRESET_GUIDE.pdf)（2.6.7 历史快照，以 Markdown 版为准）

#### 5.1 生效链路

```text
编译期写入 /etc/config/online-upgrade
        │（若用 uci-defaults：首次开机执行一次，成功后脚本自删）
        ▼
插件读取 online-upgrade.settings
        ▼
页面「高级配置」回填 → 「检查更新」按预设仓库/规则检测
```

#### 5.2 方案一：`files/` 目录直接覆盖（推荐）

1. 在固件源码根目录建立目录：
   ```bash
   mkdir -p files/etc/config
   ```
2. 新建 `files/etc/config/online-upgrade`，内容示例：
   ```uci
   config online-upgrade 'settings'
   	option repo 'your-username/your-firmware-repo'
   	option tag 'latest'
   	option firmware_pattern 'H5000M-.*-sysupgrade\.bin'
   	option proxy 'https://gh.acg2.mom/'
   	option keep_config '1'
   	option min_size_mb '15'
   	option dl_workers '6'
   	option dl_chunk_mb '4'
   	option dl_stall_sec '30'
   	option dl_retries '3'
   	option dl_min_speed_kb '32'
   	option dl_slow_window_sec '15'
   	option dl_slow_grace_sec '10'
   	option api_via_proxy '0'
   	option api_timeout '25'
   	option ttl_actions '120'
   	option ttl_releases '300'
   	option ttl_artifacts '180'
   	option ttl_compat '600'
   	option ttl_network '60'
   ```
3. 字段含义：`repo` 为 `owner/repo`；`tag` 用 `latest` 追踪最新 Release，具体 tag 则固定版本；`tag_rule` 是独立的标签过滤正则（如 `^自用-`，仅 `latest` 模式生效）；`firmware_pattern` 是 ERE 正则，反斜杠需写成 `\.`；`proxy` 留空则直连。
4. 打包后文件位于固件的 `/etc/config/online-upgrade`，权限应为 `644 root:root`，编码 UTF-8、行尾 LF。
5. 不要写 `enabled`：它是内部开关，保持默认 `0`。

#### 5.3 方案二：`uci-defaults` 首次开机脚本（适合多机型）

1. 建立脚本：
   ```bash
   mkdir -p files/etc/uci-defaults
   cat > files/etc/uci-defaults/99-default-online-upgrade <<'EOF'
   #!/bin/sh
   BOARD_NAME="$(cat /tmp/sysinfo/board_name 2>/dev/null)"
   case "$BOARD_NAME" in
       *h5000m*) PAT='H5000M-.*-sysupgrade\.bin' ;;
       *x86*)    PAT='.*-x86-64-.*-combined-efi\.img\.gz' ;;
       *)        PAT='immortalwrt-.*-sysupgrade\.bin' ;;
   esac
   uci -q batch <<EOC
   set online-upgrade.settings.repo='your-username/your-firmware-repo'
   set online-upgrade.settings.tag='latest'
   set online-upgrade.settings.firmware_pattern='$PAT'
   set online-upgrade.settings.proxy='https://gh.acg2.mom/'
   set online-upgrade.settings.keep_config='1'
   commit online-upgrade
   EOC
   exit 0
   EOF
   chmod 755 files/etc/uci-defaults/99-default-online-upgrade
   ```
2. 注意 section 名必须是 `settings`（`online-upgrade.settings.xxx`），不是 `main`。
3. 脚本在首次开机运行一次，成功后由系统删除；配置固化在 `/etc/config/online-upgrade`。
4. 脚本必须 LF 行尾、`755` 权限，否则 BusyBox ash 可能拒绝执行。

#### 5.4 方案三：GitHub Actions 云编译注入

在云编译模板的 `diy-part1.sh` / `diy-part2.sh` 中追加写入。P3TERX 模板使用 `files/`，其他模板可能是 `package/base-files/files/`，按模板实际根目录选择：

```bash
mkdir -p files/etc/uci-defaults
cat > files/etc/uci-defaults/99-default-online-upgrade <<'EOF'
#!/bin/sh
uci -q batch <<EOC
set online-upgrade.settings.repo='your-username/your-firmware-repo'
set online-upgrade.settings.tag='latest'
set online-upgrade.settings.firmware_pattern='immortalwrt-.*-sysupgrade\.bin'
set online-upgrade.settings.proxy='https://gh.acg2.mom/'
set online-upgrade.settings.keep_config='1'
commit online-upgrade
EOC
exit 0
EOF
chmod 755 files/etc/uci-defaults/99-default-online-upgrade
```

#### 5.5 方案四：把插件加入编译源码树

1. `feeds.conf.default` 追加：
   ```text
   src-git onlineupgrade https://github.com/LianXia233/luci-app-online-upgrade.git;main
   ```
2. 更新并安装：
   ```bash
   ./scripts/feeds update onlineupgrade
   ./scripts/feeds install -a -p onlineupgrade
   ```
3. `make menuconfig` → `LuCI` → `3. Applications` → `<*>` `luci-app-online-upgrade`；云编译可 `echo "CONFIG_PACKAGE_luci-app-online-upgrade=y" >> .config`。

#### 5.6 刷入后验证

```bash
uci show online-upgrade | grep -E 'repo|tag|firmware_pattern|keep_config|api_|ttl_'
ls -l /etc/config/online-upgrade        # 应为 644 root:root
ls /etc/uci-defaults/99-default-online-upgrade 2>/dev/null  # 已执行则不存在
```

页面「高级配置」应看到同样的值；点击「检查更新」应直接命中预设仓库与规则。若为空，先确认文件路径与 section 名是否正确。

#### 5.7 常见坑

- 把 `enabled` 当成“启用开关”写成 `1`：界面不提供该项，保持默认。
- 写成 `online-upgrade.main=...`：section 必须是 `settings`。
- 正则没有转义：`sysupgrade.bin` 中的 `.` 会匹配任意字符，建议写成 `\.bin`。
- `uci-defaults` 只在首次启动执行一次；改脚本后需重新刷机或手动执行。
- 预设里 `keep_config='0'` 会导致升级后配置不保留，确认需求后再改。

---

## 识别与判定矩阵（机型 × 架构 × 版本 × 自用构建）

插件不硬编码任何仓库、组织名、资产命名规则、机型标识或版本格式：仓库、标签规则、文件名正则、期望哈希全部来自 UCI 配置，识别逻辑只依赖「本机真实身份」与「资产声明信息」的结构化比对。默认值（例如默认镜像前缀）可以被配置覆盖，覆盖后逻辑不再依赖默认值。

### 1. 判定输入

| 维度 | 本机侧（真实身份） | 资产侧（声明信息） |
| :--- | :--- | :--- |
| 机型 | `/tmp/sysinfo/board_name`、`/tmp/sysinfo/model`、`/etc/board.json` 的 `model.id`，缺失时才执行 `ubus call system board` | 文件名里的机型令牌，与上面这些标识逐段比对（归一化后比较；平台词、SoC 词、架构词、发行版词、镜像类型词一律**不**作为机型证据） |
| 架构 | `DISTRIB_ARCH`（`/etc/openwrt_release`）→ `apk --print-arch` → `opkg print-architecture` → `uname -m` | 文件名里的架构/SoC 词表（`aarch64/arm64/cortex-a53/mt7981/rk3568`…、`x86/x86-64/x86_64/amd64`、`mipsel/mt7621`…、`armv7/armhf`…） |
| 版本 | 按可信度依次尝试：构建写入的固件版本标记（`/etc/online-upgrade/firmware-version` 首选，另兼容 `/etc/online-upgrade/online-upgrade-version` 与旧路径 `/etc/online-upgrade-version`）→ `DISTRIB_VERSION` / `DISTRIB_RELEASE` / os-release 的 `VERSION_ID` → `DISTRIB_DESCRIPTION` / `DISTRIB_REVISION` / `BUILD_ID` / `/etc/openwrt_version` → `base-files` 包版本 → 固件构建时间（`/etc/openwrt_release` 的修改时间）。命中的来源会随结果一起返回并在界面显示，详见「3.1 本机版本从哪来」 | 文件名版本（优先）或 Release tag；通用解析：多段数字 + 可选 `-rc/-beta/-alpha` 后缀 + 可选 `v` 前缀，取最后一个候选避免把厂商/SOC 数字当版本 |

### 2. 机型 × 架构判定矩阵

| 架构比对 | 机型比对 | 判定级别 | 是否允许升级 | 界面呈现 |
| :--- | :--- | :--- | :--- | :--- |
| `ok`（架构一致） | `exact`（完整标识或专属令牌命中） | Compatible | 允许 | 「机型匹配」+ 命中标识 |
| `ok` | `rule`（命中配置的正则） | Compatible | 允许 | 「命中配置规则」+ 规则原文 |
| `ok` | `partial`（只命中通用词，如厂商名） | Warning | 阻止，需强制模式 | 「机型部分匹配，需人工核对」 |
| `ok` | `unmatched`（本机标识都没出现） | Unknown | 阻止 | 「无法确认是否适配」 |
| `undeclared`（资产名没有架构词） | 任意（无规则） | Warning / Unknown | 阻止 | 「资产未声明架构」，不猜成“通用” |
| `undeclared` | `rule` | Compatible | 允许 | 「配置规则匹配·架构未声明」并在依据里写明 |
| `unknown`（本机架构读不出来） | 任意（无规则） | Warning | 阻止 | 「本机架构未知」 |
| `conflict`（资产声明的架构与本机不同） | 任意 | Incompatible | 阻止，规则也不能覆盖 | 「架构冲突，严禁刷入」 |
| 文件名是 `factory` / `initramfs` 镜像 | 任意 | Warning | 阻止 | 提示应选 `sysupgrade` 产物 |

`can_upgrade=false` 时后端直接拒绝执行升级；只有用户显式点击「强制更新」（`--force`）才会绕过，且绕过行为会写进日志。

### 3. 版本判定矩阵

#### 3.1 本机版本从哪来

自用构建的 SNAPSHOT 固件通常没有 `DISTRIB_RELEASE=24.10.0` 这类版本号（`DISTRIB_RELEASE` 字面就是 `SNAPSHOT`）。直接放弃会让版本方向永远落到「无法比较」，所以插件按可信度从高到低依次尝试，并把命中的来源与依据一并返回（`version.local` / `version.local_source` / `version.local_source_text` / `version.local_confidence` / `version.local_basis_score` / `version.local_evidence` / `version.local_advice`，`current` 对象里对应 `version_*` 同名字段）：

| 顺序 | 来源 | 可信度 | 典型值 |
| :--- | :--- | :--- | :--- |
| 1 | 构建写入的固件版本标记：`/etc/online-upgrade/firmware-version`（首选）；兼容读取 `/etc/online-upgrade/online-upgrade-version`、`/etc/online-upgrade-version`、`/etc/build-version`、`/etc/firmware-version`、`/etc/version` | 可信 | CI 打进去的自用 tag，如 `26.11.08` |
| 2 | `/etc/openwrt_release` 的 `DISTRIB_VERSION`、`DISTRIB_RELEASE`；`/etc/os-release` 的 `VERSION_ID` | 可信 | `24.10.0` |
| 3 | `DISTRIB_DESCRIPTION`（内嵌版本号时） | 可信 | `ImmortalWrt 24.10.0 r28000-…` |
| 4 | `DISTRIB_REVISION`、`BUILD_ID`、`/etc/openwrt_version`、`base-files` 包版本 | 弱 | `r0-23a1cd3`、`0~23a1cd3` |
| 5 | 固件构建时间（`/etc/openwrt_release` 的修改时间，UTC+8） | 弱 | `26.11.07`（只与日期型标签（`YY.MM.DD` / `YYYY.MM.DD`，月日合法）比较，并按目标年份位数对齐；目标不是日期型标签时**不比较**） |

`SNAPSHOT` 这类非版本文本不会被当成版本号；拿不到任何来源时，结果里明确写「无法比较」，不会伪造版本。

**SNAPSHOT 设备的版本锚点**：当上面 1–4 都拿不到可解析版本时，插件会采用「上次成功升级记录的版本」（UCI `last_upgrade_version`）。锚点不再要求与 rootfs 构建日期逐日相等（overlay copy-up、恢复配置都会改动 mtime，逐日相等会把强依据误丢）：按「不晚于构建日期且差值在 14 天窗口内」给出 75–90 分的依据强度，超出窗口仍可用但降为 40–45 分并提示核对，明显超前于构建日期（>30 天）的残留锚点直接拒绝、退回构建时间。这样升级过一次之后，SNAPSHOT 设备不再因为 mtime 变化而一直显示「依据较弱」。

依据强度 `basis_score`（0–100）由来源等级、锚点日期窗口、多源交叉验证共同决定：版本文件/发行信息为 85 分起，多源一致 +10、多源冲突 −20，构建时间弱依据为 30。`basis_score < 60` 即使来源标为可信也会判为 `suspect`，结果里同时给出 `local_advice`（例如「写入 `/etc/online-upgrade/firmware-version` 统一固件版本标记」）。

**固件版本标记（`firmware-version`）的使用方法**：这是让 SNAPSHOT 固件拿到强依据（85 分起、消除「判定依据较弱」）的推荐方式喵。

- **位置**：固件的 `/etc/online-upgrade/firmware-version`。
- **格式**：shell 风格 `KEY='value'` 多行（与 `/etc/os-release` 一致），字段命名稳定；三个 CI 仓库构建期自动写入如下五字段喵：

  | 字段 | 含义 | 示例 |
  | :--- | :--- | :--- |
  | `DEVICE` | 机型 | `H5000M` |
  | `ARCH` | 目标架构 | `aarch64` |
  | `BUILD_TIME` | 完整编译时间，精确到秒并带时区 | `2026-11-17T01:35:20+08:00` |
  | `BUILD_SEQ` | 当天编译序号令牌 | `seq-9876543210`（GitHub `run_id`） |
  | `VERSION` | 固件版本（`YY.MM.DD`，与 tag/资产同源） | `26.11.17` |

- **版本判定**：插件**只从 `VERSION` 字段取版本**用于升级比较，`DEVICE` / `ARCH` / `BUILD_TIME` / `BUILD_SEQ` 只进入判定依据展示（`version.local_evidence`），不影响比较结果——避免编译时间/序号里的数字被误当版本喵。
- **BUILD_SEQ 规则**：用 GitHub Actions 的 `run_id`（全局唯一、单调递增），同一 run 重跑序号不变（可重复），不同 run 永不撞号（并发不冲突）；本地手跑无 `GITHUB_RUN_ID` 时回退 `seq-<UTC+8 秒级时间戳>`喵。
- **兼容处理**：任何字段缺失都不影响版本判定；缺 `VERSION` 时插件退化为「把整段文本当纯版本号解析」；缺 `DEVICE` / `ARCH` / `BUILD_TIME` / `BUILD_SEQ` 时对应展示项省略，不报错喵。旧的单行纯版本号格式（仅一行 `26.11.17`）继续识别喵。
- **兼容文件名与路径**：插件 additionally 识别 `/etc/online-upgrade/online-upgrade-version` 与旧路径 `/etc/online-upgrade-version`；自行构建时写这三处任一即可，但**只写一处**——多处版本不一致会触发多源冲突降分喵。
- **不要写插件目录**：插件自身版本文件是 `/usr/share/online-upgrade/version`（形如 `2.6.13-r1`），由插件包维护、会在插件自更新时被替换，**不是**固件版本来源，插件也不会从那里读固件版本喵。
- **刷机后自动刷新**：该路径不在 `/lib/upgrade/keep.d` 保留清单内，sysupgrade 后随新固件更新为新版本，不会残留旧标记喵。
- **手动验证**：刷机后执行 `cat /etc/online-upgrade/firmware-version` 应看到上述五字段；再在在线升级插件页执行一次检测，`version.local_source` 应显示 `version_file:/etc/online-upgrade/firmware-version`、`version.local_confidence=strong`、`version.local_basis_score≥85`，且依据里列出机型/架构/构建时间/构建序号喵。

**锚点何时会被判为过期**：`last_upgrade_version` 是「上次经本插件成功升级的版本」，不是当前运行固件版本。用户在插件之外手动刷机后，锚点会滞留旧值。检测时若同时满足 ① 固件构建日期按目标年份位数对齐后**等于**目标版本、② 锚点版本**旧于**目标版本，则判定锚点过期，改以构建日期作为本机版本（`source=build_date_matches_target`、`confidence=weak`、`basis_score=55`），并在 `local_evidence` / `local_advice` 中写明冲突与刷新方法。这样同版本会得出 `same` / `has_update=false`，不会误报「发现新版本」。该判断只在日期型标签且构建日期与目标一致时生效，普通发布号（如 `24.10.0`）不受影响；同版本时仍保留显式「强制升级」入口。

#### 3.2 判定状态

版本判定分三种状态，只有降级才需要用户二次确认，不确定本身不构成阻断：

| 本机版本 | 目标版本 | 关系 | 状态 | 行为 |
| :--- | :--- | :--- | :--- | :--- |
| 可解析（可信来源） | 高于当前 | `newer` | `decidable` | 允许升级 |
| 可解析（可信来源） | 等于当前 | `same` | `decidable` | 提示「已是最新（同版本）」；**不出现「有新版本」引导，也不提供普通升级按钮**，只保留显式的「强制升级」（同版本重装）。Release 更新时间变化（重新构建）时同样只走强制升级 |
| 可解析（可信来源） | 低于当前 | `older` | `decidable` | 拒绝（`confirm_required=true`），需强制模式并记录原因 |
| 只有弱依据（构建时间、修订号、包版本） | 高于当前 | `newer` | `suspect` | 允许升级，界面标注「依据较弱」并给出取到的版本与来源 |
| 只有弱依据 | 等于 / 低于当前 | `same` / `older` | `suspect` | 同版本提示已是最新（同版本重装只能强制升级）；降级仍拒绝并需强制确认 |
| 确实取不到（如 `SNAPSHOT` 且无任何其他来源） | 任意 | `unknown` | `incomparable` | **放行**：按「将升级到该发布版本」处理，界面说明原因；机型匹配、架构匹配与 SHA-256 校验全部照旧生效 |
| 只有构建时间，但目标不是日期型标签（如 `24.10.0`、`25.12.0.1`） | 任意 | `unknown` | `incomparable` | **不比较、放行**：构建时间与普通发布号不是同一坐标系（`26.11.07` 对 `24.10.0` 只会得出错误方向），按「将升级到该发布版本」处理，其余校验照旧 |
| 任意 | 无法解析 | `unknown` | `incomparable` | 按 Release 发布时间提示 |

界面上除了关系结论，还会显示「本地版本」「依据（含强度 N/100）」「判定状态」三个标签，证据链里另外列出每条版本依据、建议与「标签版本 / 资产名版本是否一致」；`version.confirm_required` 同时提供给 API 调用方。

**日期型版本的年份宽度归一化**：当本机版本与 Release 标签都是日期型（`YY.MM.DD` / `YYYY.MM.DD`）时，比较前统一按两位年份对齐。`26.11.16`（本机 SNAPSHOT 构建日期）与 `2026.11.16`（Release 标签）判为**同版本**，不会因 `26 < 2026` 误判为降级。普通版本号（如 `2.6.10` / `25.12.0.1`）不受影响，仍按数值逐段比较。结果直接给出 `relation`（`newer` / `same` / `older` / `unknown`）与 `has_update`，升级流程据此判定，无需人工判断。

同版本（`same`）不视为「有更新」：后端给出 `has_update=false`，前端不显示「有新版本」角标、不摆出普通升级按钮，只保留手动点击的「同版本重装（强制升级）」；直接调用 `upgrade` 而未加 `--force` 也会被拒绝，重装必须显式强制。降级与无法比较两种情形的处理不受影响。

### 4. 「自用构建」兜底路径

1. 先用架构比对：资产名声明了与本机冲突的架构 → 直接 Incompatible（有正面证据，不能被规则覆盖）。
2. 再看配置规则：`firmware_pattern` 命中 → 命中即视为适配，`matched_rule` 与 `basis` 同时写入日志和界面（含「资产名未声明架构」这类前提）。
   - 规则未命中时（常见于把编译日期写死的旧规则），后端自动生成版本无关回退规则，并要求资产同时通过设备型号与架构的结构化 `Compatible` 判定；仍无法确认才回退自动模式。检测结果中的 `match_mode`（`rule` / `relaxed` / `auto`）与 `rule_stale` 标明实际采用的路径。
3. 再看结构化机型比对：命中完整标识或专属（字母+数字）令牌 → 匹配；只命中厂商/通用词 → 部分匹配。
4. 都判定不了 → `unknown`，界面显示「无法确认是否适配」，**不会**自动当成可升级；用户需要显式使用强制模式。自动选择也**不会**退化成「取第一个」。

### 5. 资产选择在常见情况下如何表现

| 情况 | 表现 |
| :--- | :--- |
| 资产名不含机型 | 有匹配正则时按规则命中（视为配置声明）；无规则时结构化比对为 `unmatched`/`partial` → 报「无法确认」并列出候选文件名，不自动选择 |
| 规则把编译日期写死、新版固件发布后 | 规则不再命中 → 版本无关规则回退并按型号/架构确认；错误信息列出真实候选文件与被体积门槛过滤的资产数，不再误报「候选文件：无」 |
| 同一 Release 有多个 sysupgrade 变体 | 按架构/机型/规则打分排序，只接受 Compatible 的最高分；最高分并列多个时**报歧义错误**并列出候选，要求你配置更精确的正则或手动指定，不会取第一个 |
| tag 不是 `vX.Y.Z`（如 `自用构建`、`20261107`、`latest`） | tag 只用于定位 Release；版本优先从资产文件名解析。tag 无法解析且文件名也无版本时，判定为 `unknown`，按 Release 发布时间提示，不做降级/升级的强行判断 |
| 资产名同时含内核版本与固件版本（`distro-24.10.0-linux-6.6.73-sysupgrade.bin`） | 候选打分对紧邻内核/工具链上下文降权，取固件版本 `24.10.0`；日期、前缀、预发布后缀与命中片段写入 `version_evidence` / `version_fragment` |
| Release 标签与资产名解析出的版本不同（如标签 `2026.11.15`、资产名 `26.11.15`） | `versions_agree()` 按两位/四位年份对齐后判为一致；确实不同则 `tag_version_agree=false`，仍以资产名为准但显式记录分歧 |

## 并发保护与撞锁行为

- 后端进程互斥用的是 `/tmp/online-upgrade.lock`，内容为 `<pid> <owner> <时间戳>`。
- 判定顺序：先按 PID 做存活探测（`/proc/<pid>`），进程已不存在或 PID 就是自己时才回收；PID 存活且不是自己则直接返回「已有任务正在运行 (pid N, owner)」。
- **锁的新鲜度**：如果锁文件存在但读不出 PID（典型情况是另一个进程刚 `create_new` 建好文件、还没来得及写入 PID，或首行只写了一半），在 **2 秒宽限期内一律按“忙”处理**，超过 2 秒仍不可读才当作崩溃残留回收。这样既能避免两个进程同时持锁去写同一份固件与状态文件，也不会让“建锁后立即崩溃”的残留永久占锁。
- rpcd 层还有一次快速失败探测（读锁文件首个字段做 `/proc` 探测），第二次点击立即拿到明确错误，而不是排队等待。
- **前端表现**：`check` / `start_upgrade` 拿到 `{ok:false, error}`（撞锁）时立即在面板上显示后端返回的错误、恢复两个升级按钮、**不进入轮询**，也不会显示上一次任务的进度卡片；只有真正启动成功才隐藏按钮并开始轮询。

---

## 安装与部署

### 支持架构
- **aarch64**（如 MediaTek Filogic MT798x / RK3568 / RK3588 等）
- **x86_64**（软路由、工控机、虚拟机）

### 方式 A：通过 Release 安装包（推荐）
从本仓库的 [Releases 页面](https://github.com/LianXia233/luci-app-online-upgrade/releases) 下载对应架构的最新 `.apk` 安装包，上传至路由器并执行：

```bash
# 适用于 ImmortalWrt 25.12+ / OpenWrt 25+ (apk 包管理器)
apk add --allow-untrusted luci-app-online-upgrade_*.apk
```

> **版本号与标签规则**：Release 标签固定为 `v<PKG_VERSION>`（如 `v2.6.11`），安装包文件名为 `luci-app-online-upgrade_<PKG_VERSION>-r<PKG_RELEASE>_<arch>.apk`，并附带固定名称的 `online-upgrade-manifest.json` 与 `SHA256SUMS`。标签、产物版本、清单内容与更新日志均由 `Makefile` 的 `PKG_VERSION` / `PKG_RELEASE` 统一派生；`rust/Cargo.toml` 与模板中的 `app.js?v=` / `style.css?v=` 由 CI 一致性校验锁定，发布前 CI 会校验安装包名与版本相符。

### 方式 B：从源码编译打包

#### 1. 编译 Rust 后端内核（宿主机交叉编译，无需 OpenWrt 全量环境）
```bash
# 安装 cargo-zigbuild 工具链
cargo install cargo-zigbuild

# 进入 Rust 源码目录
cd rust

# 交叉编译 aarch64 静态二进制
cargo zigbuild --release --target aarch64-unknown-linux-musl
cp target/aarch64-unknown-linux-musl/release/online-upgrade ../root/usr/bin/online-upgrade

# 或交叉编译 x86_64 静态二进制
cargo zigbuild --release --target x86_64-unknown-linux-musl
cp target/x86_64-unknown-linux-musl/release/online-upgrade ../root/usr/bin/online-upgrade
```

#### 2. OpenWrt / ImmortalWrt 源码树打包
将仓库放入 SDK 或源码树的 `package/` 目录：
```bash
cd openwrt
make package/luci-app-online-upgrade/compile V=s
```

#### 3. CI 构建流程（自动）
GitHub Actions 将构建拆成两段，避免在 OpenWrt SDK 内重复编译 Rust：

1. **`rust` 作业**：使用 rustup + cargo，按 `aarch64-unknown-linux-musl` / `x86_64-unknown-linux-musl` 直接交叉编译；`Swatinem/rust-cache` 缓存 Cargo registry 与 `target`，依赖未变化时无需重新编译。
2. **`package` 作业**：只把预编译二进制与 LuCI 文件放入 ImmortalWrt SDK，生成最终 `.apk`；`actions/cache` 复用 SDK 压缩包，避免每次重新下载数百 MB 的 SDK。
3. **`release` 作业**：上传当前版本产物后，自动删除除当前 tag 外的所有 Release 对象，并校验清理后只剩 1 个 Release；Git tag 默认保留，作为历史源码引用。

`Makefile` 的 `Build/Compile` 刻意为空，并在 `Build/Prepare` 中校验预编译二进制是否存在；若缺少会直接给出交叉编译提示，而不是到安装阶段才报错。

---

## 插件自我更新与版本发布契约

插件自身更新与固件升级是两条完全独立的链路：固件升级读取 UCI 中的固件仓库，插件更新则固定读取本仓库的稳定 Release。两者共用操作锁，但状态文件分开存放。

### 1. 界面操作

1. 打开 LuCI 页面，在「插件版本与自我更新」卡片点击「检查插件更新」。
2. 检查完成后会显示当前版本、云端最新版本、可用的安装包、架构与 SHA256 摘要。
3. 只有确认存在更新且安装包可验证时，「更新插件」按钮才会出现；点击并确认后开始下载与安装。
4. 更新完成会提示「刷新页面」，刷新后即可加载新的前端资源；无需重启路由器。

### 2. 自更新判定链路

| 步骤 | 行为 |
| :--- | :--- |
| 本地版本 | 依次读取 `/usr/share/online-upgrade/version` → `apk info -v` / `opkg info` → 运行二进制的编译版本；前两者缺失时才使用弱依据 |
| 选择 Release | 只接受非 draft、非 prerelease 且标签严格匹配 `vMAJOR.MINOR.PATCH` 的稳定版本；日期型标签（如 `v26.11.10`）不会被当成插件版本 |
| 选择安装包 | 优先读取固定名称的 `online-upgrade-manifest.json`，按本机包架构精确匹配；无精确项时才接受唯一的架构家族或 `all` 候选，多候选直接报错而不是猜 |
| 完整性 | 安装包必须通过清单中的 SHA256 与大小校验；manifest 缺失时退回 `SHA256SUMS`，仍无校验值则拒绝安装 |
| 安装与复核 | 使用本机 `apk add --allow-untrusted` / `opkg install` 原地安装，安装后重新读取版本并确认达到目标版本 |

### 3. 标签与产物命名（CI 强制）

| 对象 | 固定格式 | 示例 |
| :--- | :--- | :--- |
| Release 标签 | `v<MAJOR>.<MINOR>.<PATCH>` | `v2.6.11` |
| Release 标题 | `v<MAJOR>.<MINOR>.<PATCH>` | `v2.6.11` |
| 安装包 | `luci-app-online-upgrade_<版本>-r<发布号>_<架构>.apk` | `luci-app-online-upgrade_2.6.11-r1_aarch64_cortex-a53.apk` |
| 机器清单 | `online-upgrade-manifest.json`（固定名称） | 含 `schema`、`version`、`pkg_release`、`tag` 与每个架构的 `file` / `sha256` / `size` |
| 校验单 | `SHA256SUMS`（固定名称） | 每行 `<sha256>  <文件名>`，含 manifest 自身 |

约定要点：

- 包名与版本之间使用**下划线**，版本与架构之间也使用下划线，架构内部的 `-`（如 `cortex-a53`）保持不变；不要再用 `包名-版本` 的混用形式。
- 稳定版不要发布 prerelease；测试版本请使用 `-rc.N` 并标记为 prerelease，自更新会忽略它们。
- 每次发布必须同时上传 `online-upgrade-manifest.json` 与 `SHA256SUMS`；CI 会在发布前自动生成并校验。
- **自更新只比较 `PKG_VERSION`**：任何对外发布的功能或修复都必须提升 `PKG_VERSION`。仅提升 `PKG_RELEASE` 的同版本重打包不会被识别为更新，需要手动安装；这是为了避免同版本重装被误当成升级。
- 清单中的 `version` 必须与标签一致，`assets[].file` 必须真实存在于同一 Release，大小必须与 Release 资产一致；任一不一致后端都会拒绝更新。

### 4. 下载任务、接口与状态字段

插件更新下载复用固件下载的任务历史，但通过 `kind=plugin` 与固件任务区分。

| 接口 / 字段 | 说明 |
| :--- | :--- |
| `start_plugin_update`（ubus） | 启动 detached 的 `online-upgrade plugin-update`；进程创建插件任务后执行检查、下载、校验、安装 |
| `get_plugin_status` | 返回 `/tmp/online-upgrade-plugin-status.json`，包含 `state`、`pct`、`msg`、`error`、`ts`、`pid`、`result` |
| `plugin_info` | 返回本地版本、`cache_version`、包管理器、包架构、更新源与命名约定 |
| `list_tasks` | 返回 `/root/.online-upgrade-tasks.json` 中的任务；插件任务带 `kind=plugin` |
| 任务字段 | `id`、`kind`、`name`、`url`、`state`、`total`、`done`、`speed_bps`、`workers`、`segments`、`chunk_size`、`chunks_total`、`chunks_done`、`chunks_running`、`chunk_states`、`reason`、`created`、`finished` |
| 插件状态字段 | `state` 取值 `checking/checked/check_failed/updating/downloading/verifying/installing/done/failed`；`result.task_id` 关联任务，`result.installed_version` / `result.cache_version` 为安装后的版本 |

任务状态：下载任务与固件状态检测展示在同一张卡片内（先看版本状态，再管理任务）；固件任务使用 `running/paused/done/failed/aborted`；插件任务使用 `running/done/failed`，下载、校验、安装阶段通过 `reason` 与插件状态 `pct/msg` 区分。任务记录每 1 秒写入一次进度，与顶部进度条一致；点“取消”会清理半成品（镜像、`.parts.json`），点“删除”回收任务与残留文件；进程被强杀后下次读取任务表会自动收敛。插件任务运行期间，固件下载的暂停/继续/取消按钮不会作用到它；任务列表中的「自动更新中」表示由自更新流程管理。任务表为空时，「开始下载」可用，「暂停 / 继续 / 取消」均为禁用，按钮状态严格跟随真实任务。

执行「检查更新」时，后端会先强制刷新 Actions / Releases / Artifacts / Compat / Network 四套状态，再执行固件检测；检测完成后前端自动重读缓存，因此「远程状态与统一诊断」与本次检测同源同刻，不需要再手动点「刷新状态」。

插件包现在与固件共用 `downloader`：优先使用配置的 worker/分块/重试/慢速保护；小于 2MB 的插件包会按 worker 数强制拆分（分块不小于 64KB），从而能在任务详情看到真实线程与分块状态。

**下载线路顺序**：配置了加速代理时，插件包、manifest/SHA256SUMS 与固件下载均先走代理；代理请求失败、文件大小不符或 SHA256 不匹配时再回退直连。

**历史清理与内存缓存**：插件更新成功后自动删除本次任务记录与内存盘上的安装包，不在设备上留存可重复安装的副本；更新包只允许落在 `/tmp`（tmpfs），每次更新前先回收历史安装包与续传记录，保证任意时刻至多一个镜像。当任务进程被 `postinst`、断电或 `kill` 打断时，读取任务表会按锁文件 pid 收敛孤儿任务：**插件任务**下载已完成则删除记录并清理安装包，未完成则标记 `failed`；**固件任务**标 `failed` 并清理镜像与续传 sidecar，同时删除残留锁。删除最后一个任务后，状态文件会自动复位为 `idle`，不会出现“暂无任务 + 正在下载”同时存在。若进程在写入 `done` 之后、删除任务之前被杀，下次读取任务表会回收这条残留的插件任务并清理安装包。

### 5. 缓存版本戳与失效时机

| 时机 | 行为 |
| :--- | :--- |
| 构建/安装 | `Makefile` 写入 `/usr/share/online-upgrade/version`（`<PKG_VERSION>-r<PKG_RELEASE>`）；模板中的 `style.css?v=` / `app.js?v=` 使用同一 `PKG_VERSION` |
| 页面加载 | 前端从 `style.css?v=` / `app.js?v=` 读取当前静态资源版本戳，并通过 `plugin_info.cache_version` 获取后端版本 |
| 自更新安装完成 | `apk/opkg` 替换文件并写入新版本文件；`clear_luci_cache()` 删除 `/tmp/luci-indexcache*` 与 `/tmp/luci-modulecache*`；插件状态写为 `done` |
| 完成后刷新 | 前端重新读取 `plugin_info`，若 `cache_version` 与页面资源版本不一致，提示刷新页面；刷新后模板携带新 `?v=`，浏览器重新拉取 CSS/JS |

任何对外发布的内容变化都必须提升 `PKG_VERSION`，这样安装版本、资源查询串和缓存戳会一起变化。

---

## UCI 配置详解与参数说明

插件的核心配置文件存储于路由器的 `/etc/config/online-upgrade`。支持通过 Web 界面图形化配置，亦可直接通过 SSH 命令行或 UCI 指令修改。

### 1. 配置项参考表

| 配置项 | 类型 | 默认值 | 说明与示例 |
| :--- | :--- | :--- | :--- |
| `enabled` | bool | `0` | **内部开关**：界面不提供修改入口，保持默认 `0` 即可；不要把它当作“启用插件”的开关 |
| `repo` | string | 空 | GitHub 仓库路径，格式为 `owner/repo`（如 `LianXia233/OpenWRT-CI`） |
| `tag` | string | `latest` | Release 追踪模式：<br>• `latest`：追踪最新发布的 Release；<br>• 具体 Tag 名（如 `自用-26.11.16`，中文会自动 URL 编码）；<br>过滤通道请用下方的 `tag_rule`，不要把正则写在 `tag` 里 |
| `tag_rule` | string | 空 | **v2.6.11 独立 TAG 规则**：Release 标签过滤正则，仅 `tag=latest` 时生效。`tag=latest` + `tag_rule=^自用-` 等价于旧写法 `tag=latest@^自用-`；优先级高于写在 `tag` 里的旧内联规则。留空表示不过滤、追踪全部 Release。正则写错会**直接报错并中止检测**（不会退化成“不过滤”） |
| `firmware_pattern` | string | 空 | 目标固件文件名匹配的正则表达式（如 `immortalwrt-.*-sysupgrade\.bin`）；界面「生成规则」会产出版本无关规则，避免写死编译日期 |
| `proxy` | string | `https://gh.acg2.mom/` | GitHub 文件与 API 加速反代节点，留空则直连 GitHub |
| `min_size_mb` | integer | `15` | **最小固件体积阈值 (MB)**：获取列表与检测匹配时自动忽略小于此体积的文件（过滤 metadata/txt/sha256），设为 `0` 则不限制 |
| `expected_sha256` | string | 空 | 固件 SHA-256 校验和（64 位十六进制）：<br>• **留空（推荐）**：依次尝试 Release 附件 `sha256sums` / `sha256sums.txt` / `<固件>.sha256` 与 Release 说明正文；<br>• **手动填写**：强制使用该值校验，不一致则自动阻断刷写。<br>三种来源都没有哈希时界面会标注「无校验依据，仅记录本地哈希」，不假装校验通过 |
| `keep_config` | bool | `1` | 升级时是否调用 `sysupgrade -f` 保留现有配置（`1`=保留配置，`0`=完全全新刷入）；界面「高级配置」可改 |
| `dl_workers` | integer | `6` | 并发下载线程数（范围 1~16，建议 4~8；不支持 Range 的节点自动平滑降级为单线程） |
| `dl_chunk_mb` | integer | `4` | 动态分段切片大小（MB），默认 4MB |
| `dl_stall_sec` | integer | `30` | 分块传输停滞超时看门狗阈值（秒），分片停滞时自动重调度与故障转移 |
| `dl_retries` | integer | `3` | 单个分块下载失败后允许的最大重试次数 |
| `dl_min_speed_kb` | integer | `32` | **慢速保护阈值 (KB/s)**：实测速度持续低于该值达到判定窗口即自动停止下载并输出原因；设为 `0` 关闭保护 |
| `dl_slow_window_sec` | integer | `15` | 慢速判定窗口（秒，范围 3~300）：速度连续低于阈值达到该时长才判为异常 |
| `dl_slow_grace_sec` | integer | `10` | 启动宽限期（秒，范围 0~300）：TLS 握手与 TCP 慢启动期间不做慢速判定 |
| `github_token` | string | 空 | 可选。GitHub Personal Access Token（只读权限即可），用于防止局域网内公网 IP 触发 GitHub API 403 限流。令牌只会发给 `api.github.com`，经镜像前缀转发或回退到镜像下载时一律不带 Authorization 头 |
| `plugin_repo` | string | `LianXia233/luci-app-online-upgrade` | 插件自身更新源，格式为 `owner/repo`。默认指向本仓库；自更新会读取该仓库中符合 `vX.Y.Z` 的稳定 Release，并按 `online-upgrade-manifest.json` 选择本机架构安装包 |
| `repo_url` | string | 空 | **v2.6** 通用仓库地址，支持 `owner/repo`、完整 GitHub URL、`/tree/<分支>`、`.git`、SSH 形式；留空时回退旧 `repo` 字段，保证历史配置兼容 |
| `build_branch` | string | 空 | **v2.6** Actions 构建分支筛选；留空跟随仓库默认分支。仅筛选运行记录，不影响 Release 资产 |
| `workflow_filter` | string | 空 | **v2.6** Actions Workflow 名称子串筛选；留空显示全部公开工作流 |
| `api_via_proxy` | bool | `0` | **v2.6** 是否让 API 也走加速源。默认关闭（多数加速源不支持 API），下载链路仍保持加速源优先；界面可改 |
| `api_timeout` | integer | `25` | **v2.6** GitHub API 请求超时（秒），范围 5–120；界面可改 |
| `ttl_actions` | integer | `120` | **v2.6** Actions 模型独立缓存 TTL（秒），范围 15–86400；界面可改 |
| `ttl_releases` | integer | `300` | **v2.6** Releases 模型独立缓存 TTL（秒），范围 15–86400；界面可改 |
| `ttl_artifacts` | integer | `180` | **v2.6** Artifacts 模型独立缓存 TTL（秒），范围 15–86400；界面可改 |
| `ttl_compat` | integer | `600` | **v2.6** 兼容性模型独立缓存 TTL（秒），范围 15–86400；界面可改 |
| `ttl_network` | integer | `60` | **v2.6** 网络探测结果缓存 TTL（秒），范围 15–86400；界面可改 |

> 以上字段均为可选并带默认值；`uci-defaults` 只在字段缺失时补默认值，升级不会覆盖已有配置。`tag_rule` / `repo_url` / `build_branch` / `workflow_filter` / `keep_config` / `api_via_proxy` / `api_timeout` / `ttl_*` 均可在 WebUI「高级配置」中修改；`enabled` 仅作内部开关，不提供界面入口。

### 2. 标准 UCI 配置文件示例 (`/etc/config/online-upgrade`)

```uci
config online-upgrade 'settings'
	option repo 'your-username/your-firmware-repo'
	option tag 'latest'
	option tag_rule '^H5000M-'
	option firmware_pattern 'immortalwrt-.*-sysupgrade\.bin'
	option proxy 'https://gh.acg2.mom/'
	option keep_config '1'
	option min_size_mb '15'
	option dl_workers '6'
	option dl_chunk_mb '4'
	option dl_stall_sec '30'
	option dl_retries '3'
	option dl_min_speed_kb '32'
	option dl_slow_window_sec '15'
	option dl_slow_grace_sec '10'
	option plugin_repo 'LianXia233/luci-app-online-upgrade'
	# --- v2.6 可选：通用仓库与四套状态模型独立 TTL ---
	option repo_url ''
	option build_branch ''
	option workflow_filter ''
	option api_via_proxy '0'
	option api_timeout '25'
	option ttl_actions '120'
	option ttl_releases '300'
	option ttl_artifacts '180'
	option ttl_compat '600'
	option ttl_network '60'
```

---

## 命令行与 Ubus 调试

无需打开 Web 页面，您也可以通过 SSH 终端直接运行命令行进行调试与自动化任务：

### 命令行工具 (`online-upgrade`)
```bash
# 检查更新（输出格式化 JSON 到状态文件，详细日志写入 /tmp/online-upgrade.log）
online-upgrade check

# 探查指定仓库最新 Release 产物列表
online-upgrade probe --repo owner/repo --tag latest

# 清空运行日志文件（内存占用归零）
online-upgrade clear-log

# 手动备份当前路由器配置
online-upgrade backup

# 触发在线升级流程
online-upgrade upgrade

# 查看当前下载与执行状态 JSON
online-upgrade status

# 插件自身版本与更新（写入独立的 /tmp/online-upgrade-plugin-status.json）
online-upgrade plugin-info
online-upgrade plugin-check
online-upgrade plugin-update

# --- v2.6 只读 / 诊断命令（不写全局 status.json，不占用升级操作锁）---
online-upgrade device                 # 输出标准化设备信息 JSON
online-upgrade states                 # 只读四套状态模型 + 网络 + 诊断结果（不联网）
online-upgrade probe-repo owner/repo  # 校验仓库并自动发现默认分支与公开 Workflow
online-upgrade netcheck               # 真实 HTTP 探测 GitHub API 连通性
online-upgrade refresh                # 并发刷新四套模型 + 网络，最后只读汇总诊断
online-upgrade refresh --only actions --force   # 只强制刷新指定模型，其他缓存不动
online-upgrade clear-cache            # 清空四套模型与网络缓存（不动固件/任务/日志）
```

### Ubus JSON-RPC 接口 (`luci.online-upgrade`)
```bash
# 获取当前路由器运行状态及固件信息
ubus call luci.online-upgrade get_sysinfo

# 读取插件配置
ubus call luci.online-upgrade get_config

# 清空运行日志
ubus call luci.online-upgrade clear_log

# 列出 /root/ 目录下的历史备份列表
ubus call luci.online-upgrade list_backups

# 探查仓库资产文件
ubus call luci.online-upgrade probe_assets '{"repo":"owner/repo","tag":"latest"}'

# 插件自身版本与更新状态
ubus call luci.online-upgrade plugin_info
ubus call luci.online-upgrade get_plugin_status
ubus call luci.online-upgrade start_plugin_check
ubus call luci.online-upgrade start_plugin_update

# --- v2.6：只读状态 / 诊断 / 刷新 ---
ubus call luci.online-upgrade get_states          # 一次拿到四套模型 + 设备 + 网络 + 诊断（只读缓存）
ubus call luci.online-upgrade get_device          # 标准化设备信息（CLI / 外部诊断用）
ubus call luci.online-upgrade get_diagnostics     # 仅诊断层结论（CLI / 外部诊断用）
ubus call luci.online-upgrade refresh_states '{"model":"","force":false}'  # detached 提交刷新
ubus call luci.online-upgrade probe_repo '{"repo":"owner/repo"}'           # 必填 repo
ubus call luci.online-upgrade netcheck '{"force":true}'                     # 真实 HTTP 探测
ubus call luci.online-upgrade clear_states_cache                            # 清空状态缓存
```

---

## 错误诊断与状态说明（v2.6）

所有错误都带 **模块 / 阶段 / HTTP 状态码 / 关键原因 / 是否可重试 / 是否存在缓存**，且日志按模块区分（`[ghapi]` / `[actions]` / `[releases]` / `[artifacts]` / `[compat]` / `[network]` / `[download]` / `[verify]`）。日志与错误消息绝不输出 Token、敏感请求头或用户隐私。

| 现象 | 正确处理 |
| :--- | :--- |
| 匿名 API 403 且 `remaining=0` | `rate_limited`：保留上次成功数据并标记 `stale`，提示约多少秒后可重试 |
| 403 但非限流 | `forbidden`：权限不足，不伪装成「没有 Release」 |
| 404 | 仓库 / 资源不存在；`probe-repo` 会给出解析后的 `owner/repo` 便于核对 |
| 429 / 5xx | 可重试错误，按 `Retry-After` 退避，不无限重试 |
| DNS / TCP / TLS / 超时 | 按 `NetClass` 分类，明确区分网络层与 API 层故障 |
| API 查询失败 | **只替换该模型的 `api` 元数据**，业务 `state` / `data` 保持不变 |
| 缓存已过期 | 标记 `stale` 并显示「上次成功查询时间」，不当实时数据使用 |

状态一律**文字化**表达（如「排队中」「等待中」「构建中」「无法确认兼容」「明确不兼容」），颜色只是辅助。完整错误码表与排查步骤见 [docs/ERROR_DIAGNOSTICS.md](docs/ERROR_DIAGNOSTICS.md)。

---

## 常见问题 (FAQ)

<details>
<summary><b>Q1: 为什么点击「获取固件列表」时，没有看到 Release 里的文本配置单或说明文件？</b></summary>
这是插件的预期保护特性。Release 中往往混杂了 <code>Config.txt</code>、<code>.manifest</code> 或 <code>.sha256</code> 等小于几百 KB 的辅助文本。插件默认开启了 <b>≥15MB</b> 过滤机制，避免误将文本文件选为固件导致刷机失败。如需调整，可在「高级配置」中修改「最小固件体积 (MB)」。
</details>

<details>
<summary><b>Q2: 下载过程中如果遇到断网或路由器突然断电，会变砖吗？</b></summary>
不会变砖。本插件采用严格的安全流水线：固件下载期间文件暂存在内存临时目录（<code>/tmp</code>），且必须完整通过分段合并与体积校验后，才会调用系统底层的 <code>sysupgrade</code> 开始真正写入 Flash。在正式刷写前，断电或断网仅相当于下载中断，不会对路由器现有系统造成破坏。
</details>

<details>
<summary><b>Q3: 国内网络访问 GitHub Releases API 偶尔超时怎么办？</b></summary>
1. 可以在插件的「第 3 步」选用已实测可用的反代加速节点（<code>gh.acg2.mom</code>、<code>ghfast.top</code>、<code>ghproxy.net</code>、<code>gh-proxy.com</code> 等共 7 个）或直连；<br>
2. 如果提示 API 限速（403 Rate Limit），公开的 GitHub 仓库默认匿名调用即可；若因局域网共享公网 IP 触发限流，可在「高级配置」中填入 GitHub Personal Access Token。读取公开仓库无需任何 scope：经典 PAT 的 <code>public_repo</code> 或 finer-grained PAT 的公开仓库只读权限均可。Token 只会发给 <code>api.github.com</code>，不会经加速镜像转发；<br>
3. 下载持续过慢时插件会<b>自动停止并输出原因</b>（实测速度、阈值、观测窗口、当前线路），可换一个节点后点「开始下载」从断点继续；阈值与窗口在「高级配置」中可调，<code>dl_min_speed_kb=0</code> 可关闭该保护。
</details>

<details>
<summary><b>Q4: 能检查到新版本，但一点「立即升级」就下载失败（如 HTTP 504）？</b></summary>
这通常是 <code>github.com</code> 网页前端自身故障——Release 下载地址就由它提供。插件会先用你选择的镜像/直连地址，失败后自动回退到 GitHub API 资产直链（走 <code>release-assets.githubusercontent.com</code> 签名 CDN），两条线路都失败才报错。若回退也失败，说明 GitHub API 同时不可用，稍后重试即可。可先在 SSH 里执行 <code>online-upgrade download</code> 单独验证下载链路——它只下载与校验，<b>不会刷机</b>；状态文件里的 <code>dry_run="true"</code> 与 <code>verified</code> 字段可以确认走到了哪一步。
</details>

<details>
<summary><b>Q5: 下载中断后怎么重试？还能不能续传？</b></summary>
先看「下载任务管理」里的任务终态：<br>
1. <b>网络/校验失败（<code>failed</code>）</b>：半成品会保留，重新点「开始下载」会复用已有分块并重新校验；<br>
2. <b>进程被强杀 / 断电（<code>failed</code>）</b>：插件会清理镜像、续传文件与残留锁，无法续传，需重新开始下载；<br>
3. <b>主动取消（<code>aborted</code>）</b>：同样会清理半成品，重新开始即可。<br>
无论哪种情况，刷写前都必须通过 SHA256 与 <code>sysupgrade -T</code> 预检，不会把半成品写进 Flash。
</details>

<details>
<summary><b>Q6: 「暂停」和「取消」有什么区别？</b></summary>
<b>暂停</b>只停止传输，保留镜像与 <code>.parts.json</code>，点「继续」可从断点恢复；<b>取消</b>则放弃本次下载，任务标记为 <code>aborted</code>，镜像与续传文件会被删除。想稍后继续用「暂停」，确定不要这次下载才用「取消」。
</details>

<details>
<summary><b>Q7: 升级后我的配置会保留吗？插件自身配置会不会被覆盖？</b></summary>
1. 固件升级：由 <code>keep_config</code> 控制，默认 <code>1</code>，刷写时使用 <code>sysupgrade -f</code> 保留 <code>/etc/config</code> 下的配置；设为 <code>0</code> 则全新刷入。<br>
2. 插件自更新：安装包只替换程序与静态资源，<code>/etc/config/online-upgrade</code> 不会被覆盖；包内 <code>uci-defaults</code> 只在字段缺失时补默认值，已有值保持不变。
</details>

---

## 许可证

本项目基于 **GNU General Public License v2 (GPL-2.0)** 协议开源。欢迎提交 Issue 与 Pull Request！
