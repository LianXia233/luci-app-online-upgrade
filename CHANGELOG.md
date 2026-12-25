# Changelog

本文件遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 格式，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [2.7.8] - 2026-12-25

### Fixed
- **刷机重启倒计时后跳转到打不开的网址**：原先重启遮罩会轮换探测 `immortalwrt.lan` 与 `192.168.1.1` 并跳转到其中任意一个地址，通过域名、端口映射或非默认网段访问时会跳到无法打开的页面；且未判断 HTTP 状态码，反向代理返回 502/503 也会误触发跳转。现改为只探测当前页面的同源管理地址（`location.origin`）并要求正常 HTTP 响应，恢复后直接刷新浏览器当前页面（保留原路径与参数，附加防缓存戳）。


## [2.7.7] - 2026-12-25

### Changed
- **主视觉拓扑的源站节点重绘为 GitHub Release**：页面顶部动态拓扑左侧的“远端源”云下载图标改为 GitHub 标识（Octocat，GitHub, Inc. 的商标，仅用于标示更新源）加 Release 标签角标，并补上与路由器端对称的旋转轨道环；节点标签改为 `GitHub Release`，角标带缓慢脉动动效。多连接车道、数据包、路由器进度环以及待机 / 传输 / 暂停 / 完成 / 异常 / 刷写各状态的表现不变，轮询刷新仍复用同一个 SVG 节点。
- 移除已没有对应节点的 `.ou-cloud-arrow` 旧动画规则，角标动效改由 `.ou-release-badge` 承担；系统开启“减少动态效果”时与其它动效一并关闭。

### Fixed
- **主视觉速度文字在中文 Windows 下回退成宋体等宽**：`.ou-hero-speed-text` 的字体栈补充 Cascadia Mono / SF Mono / Consolas，不再落到系统默认宋体。


## [2.7.6] - 2026-12-25

### Fixed
- **残留任务锁误报“已有任务正在执行(pid ...)”**：原先 ucode `busy_pid()`、Rust `lock.rs` 与 `taskctl.rs` 只判断 `/proc/<pid>` 是否存在，遇到进程异常退出留下锁文件后 PID 被内核复用给其他无关进程（或子进程变成未回收的僵尸）时会永久误判为占用。现统一严格校验 `/proc/<pid>/comm` 必须精确为 `online-upgrade` 且进程状态非 `Z`（僵尸）/`X`（死亡）——符合的锁文件正常复用，陈旧锁由 Rust 原子回收，孤儿任务记录也能正常收敛。
- **任务列表偶发报 `任务列表读取失败: Failed to fetch`**：
  - `list_tasks` 改为在 rpcd ucode 内直接读取 Rust 持久化的任务 JSON（字段与 `tasks` 子命令完全同构），不再在每次 2 秒轮询时为每个页面 fork 一个完整 Rust/Tokio 进程（实机单次调用从约 0.6s 降至毫秒级）。仅在无活跃进程但存在 `running`/`paused` 孤儿任务时，按 10 秒最多一次的限流调用 Rust CLI 做完整孤儿收敛。
  - 前端网络层把原生 `Failed to fetch` 翻译为可读中文提示并标记为瞬断错误；轮询偶发失败（切后台、Wi-Fi/隧道抖动、rpcd 重载）连续满 3 次（约 6 秒）才显示警告样式提示，恢复成功后自动清除提示。


## [2.7.5] - 2026-12-25

### Added
- **固件更新加入免 API 配额的 Release 网页兜底**：当 GitHub REST API（`api.github.com`）因匿名配额 403 限速或请求失败导致固件“检查更新”与“文件选择（probe）”失败时，自动切换 `github.com` 网页通道：
  - `latest` / `latest@<正则>`（含独立 TAG 规则如 `^FM350-`）读取 `/releases` 列表页按序解析全部标签（支持中文标签 percent 解码），严格按用户的 TAG 规则筛选（不会误用其他型号标签，例如最新一条是 `自用-` 时仍能正确筛出 `FM350-`），再读取各候选标签的 `expanded_assets` 附件页，最多取前 3 个有附件的 Release 无缝进入原有型号/架构/规则/版本号判定与多候选回退逻辑。
  - 固定标签模式直接读取该标签的 `expanded_assets` 并输出与 API 同构的单对象 JSON。
- **支持 GitHub 官方资产 SHA256 摘要（`digest`）**：API 与网页兜底解析出的资产 `digest`（`sha256:...`）均会作为校验依据（来源标识 `asset_digest`），同时保留并优先使用 `SHA256SUMS` 等校验单文件。


## [2.7.4] - 2026-12-25

### Fixed
- **插件自更新本地包强制重装**：`apk add` 增加 `--force-reinstall`（兼容 apk 2.x / 3.x），`opkg install` 增加 `--force-reinstall`。避免包管理器数据库与本地文件状态不一致（或重复自更新同一版本）时因“已安装相同版本”静默跳过安装（返回 0 但未替换文件），导致插件版本复核误报失败。实机已用 Airpi AP3000M（apk-tools 3.0.5，GitHub REST API 匿名配额 403 环境下）验证通过。


## [2.7.3] - 2026-12-25

### Added
- **插件自更新免 API 配额网页兜底**：实机验证发现共享出口 IP 下 `api.github.com` 匿名配额（60 次/小时）经常返回 HTTP 403 限速，导致插件“检查更新”失败。现当 REST API 请求失败（含 403 限速重试后仍失败）时，自动切换网页兜底通道：通过 `releases/latest` 的跳转地址解析最新稳定标签，再读取 `expanded_assets/<tag>` HTML 解析附件直链下载地址，随后无缝复用原有 `online-upgrade-manifest.json` / `SHA256SUMS` 严格校验与分片下载安装逻辑，全程不依赖 `api.github.com` 配额。直连失败或配置了加速代理时也会自动使用代理线路尝试。


## [2.7.2] - 2026-12-25

### Added
- **全量重绘拓扑 SVG 与矢量节点插画**：云端源与路由器之间改为 5 条“紧凑出线—中部舒展—端口汇聚”的三次贝塞尔流线，带渐变流光与双层光晕数据包；重绘云端下载图标（箭头上下浮动、外圈呼吸光晕）与路由器节点（进度圆弧、慢转轨道环、Wi-Fi 信号波动与绿色状态灯），文字标签字号加大，移动端拓扑横幅比例修正后满幅清晰显示。
- **LuCI 动态资源缓存戳（`ou_asset_stamp`）**：`main.ut` 模板在服务端实时计算 `版本号-8位哈希`（由版本文件与 style.css / app.js / icons.js / main.ut 的大小和修改时间经纯算术哈希生成），三处静态资源引用统一使用 `?v={{ ou_asset_stamp }}`，根节点写入 `data-asset-stamp` 与 `data-pkg-version`；Rust 后端 `asset_cache_stamp()` 使用完全一致的算法在 `plugin_info` 与自更新结果中返回 `cache_version`。
- **缓存戳展示与资源过期提示横幅**：插件抽屉新增“LuCI 资源缓存戳”行；页面初始化检测到后端磁盘资源戳与当前页面缓存戳不一致时（例如通过 SSH 手动安装新版插件后），显示可手动关闭的提示横幅与“加载新版界面”按钮，被动场景绝不自动刷新页面。
- **CI 发版分支保护**：Release 任务仅在 `main` 分支执行，`workflow_dispatch` 从其他分支触发时只构建测试产物，不再误覆盖正式 Release。

### Changed
- **移动端按钮与卡片排版重构**：固件更新卡的操作按钮（检查更新 / 升级 / 同版本重装）从标题栏移入独立的 `.ou-status-actionbar` 操作条；移动端以等宽网格同一行排布、桌面端统一 34px 高、9px 圆角、116px 最小宽度。“同版本重装（强制升级）”文案精简为“同版本重装”（详细说明移入悬停提示）。
- **统计卡与长文件名显示**：统计卡正文在所有视口统一为“标签 → 加粗数值 → 副信息”纵向排列；长固件文件名与机型副标题允许自然折行且不超出卡片边界，机型副标题不再被省略号截断。
- **插件自更新后体验**：本次页面主动发起的自更新在完成安装后，会先轮询等待 `rpcd`/`uhttpd` 重载恢复（最长 60 秒，容忍短暂 RPC 断连），随后对比后端缓存戳与当前页面戳：不一致时才启动 6 秒倒计时自动硬刷新并提供“取消自动刷新”，一致则直接提示无需刷新；硬刷新统一携带 `_ou_v`/`_ou_t` 防缓存参数。读取历史 `done` 状态时只提示、绝不自动刷新。

### Fixed
- **隐藏按钮被强制显示**：修复全站 `.btn.ou-btn { display: inline-flex !important }` 覆盖 `.is-hidden` 导致插件抽屉初始状态漏出“更新插件 / 刷新页面”按钮的问题（改为高特异度 `.btn.ou-btn.is-hidden { display: none !important }`）。
- **LuCI 模板缓存残留导致升级后仍显示旧界面**：`postinst` 与后端 `clear_luci_cache()` 新增清理 `/tmp/luci-templatecache*`，`postinst` 在重载 `rpcd` 前先受保护地重载 `uhttpd`（带 `running` 启动兜底，绝不因重载失败中断安装），确保 uhttpd 工作进程释放旧 `main.ut` 编译缓存。
- **包管理器锁竞争直接失败**：`install_package` 对数据库锁占用/资源暂时不可用错误最多自动重试 3 次（间隔 5 秒并记录日志），非锁类错误立即返回；安装前后记录资源缓存戳变化以便诊断。
- **图标细节**：精修 `sliders`（改为清晰的横线滑杆造型）、`server`、`package`、`chip`、`legacy1` 等图标 24×24 几何比例，统一 `stroke-width=1.85`。

## [2.7.1] - 2026-12-25

### Added

- **全量 SVG 动效（无需 hover，手机端同样可见）**：Hero 拓扑在 6 条流线上新增 12 个沿贝塞尔曲线实时移动的数据包光点（空闲态持续慢速流动，下载中加速），叠加光晕呼吸、云箭头上下浮动与路由器绿灯闪烁；下载/上传/时钟/波形/闪电等图标部件加入持续或交互微动效，进度圆环外圈增加慢速虚线轨道，分块覆盖条在空闲态呈现波浪扫光，趋势图端点增加呼吸光晕；新增 21 组专用 `@keyframes` 并在 `prefers-reduced-motion` 下全部自动停止。
- **日志窗口展开/收起**：全宽运行日志卡片新增「展开 / 收起」按钮，默认紧凑高度，点击可切换更大查看区域。
- **CI 防回归检查**：`tests/ui_static_check.py` 的必需 ID 列表补充隐藏恢复文件输入框 `manual-backup-file` 与日志开关 `btn-toggle-log`。

### Changed

- **排版消除留白与截断**：`#card-log` 移出右栏改为全宽底部卡片，主工作区仅保留「固件更新 / 下载任务」两列并等高拉伸，消除左下大空白；版本与机型副标题允许换行显示（如 `Hivelton H5000M · aarch64_cortex-a53 · mediatek/filogic` 完整显示不再省略号截断），统计卡改为紧凑横向行；下载控制按钮（下载固件/暂停/继续/停止）从标题栏移出为独立等宽按钮条。
- **抽屉关闭按钮归位**：每个抽屉右上角改为固定在面板上的浅灰简洁 `×` 圆角图标按钮（滚动不跟随、悬停旋转 90°，移除原先突兀的大红实心关闭块）；四个抽屉统一新增独立于滚动区之外的固定底栏（左提示/右主操作+「关闭」），备份与插件等分散在标题栏的按钮归入正文操作区或固定底栏，头部只保留标题与状态徽标；打开抽屉初始焦点落在右上角 `×`，底栏「关闭」关闭后焦点回到模块磁贴。
- **全站按钮样式统一**：所有矩形动作按钮统一 34px 高度、9px 圆角、统一内边距与字号、扁平配色（主按钮 `#2563eb`、次按钮白底灰边、危险操作次级红边样式），加速节点与日志筛选标签做成胶囊样式与动作按钮区分；抽屉输入框统一 34px 高并修复前缀图标压字问题。

### Fixed

- 修复移动端抽屉关闭时部分按钮因 `visibility: visible !important` 透出（“幽灵按钮”）的问题；移动端保留紧凑动态拓扑横幅与完整机型副标题，修复手机端卡片标题居中偏右问题。
- **PC 与移动端兼容**：覆盖 360 / 390 / 768 / 1024 / 1280 / 1920 宽度无横向溢出；窄屏抽屉改为 90vh 底部弹出面板、底栏与右上角 `×` 触控尺寸加大并避让标题，主操作区、胶囊标签与 4 键控制条在手机端完整可见不溢出。

## [2.7.0] - 2026-12-25

### Added

- **全量运行时动态 SVG 图标与可视化**：新增 `icons.js`，模板与脚本不再内嵌静态 `<svg>` 字面量；所有图标通过槽位运行时挂载，新增 Hero 多连接流动拓扑、下载进度圆环、分块覆盖分段条（固定上限 rect 池原位更新）、吞吐趋势 sparkline 与重启遮罩动态环形动画，支持 `prefers-reduced-motion` 降级。
- **独立下载任务中心**：右栏新增常驻下载中心（进度环 + 实时速率 sparkline + 4 个控制按钮 + 全部/进行中/历史过滤 + 紧凑任务卡），支持固件与插件任务统一暂停/继续/停止、2 秒快照合并与增量渲染（DOM 指纹不变不重绘）、任务详情弹窗展示分块覆盖图与速度趋势。
- **下载引擎分段治理与遥测**：引入 `WorkerGovernor` 对 HTTP 429/并发 403 乘性降额与逐步恢复、`Retry-After` 退避；EMA 平滑吞吐采样与慢速保护；共享队列动态分块大小（上限 256 块防尾块拖尾）。
- **CI 测试门禁**：`verify` 新增 `icons.js?v=` 一致性校验与 UI 静态/动态 SVG 冒烟测试；新增 `rust-test` 单元测试门禁（`cargo test --locked`），通过后才进入跨架构交叉编译。

### Changed

- **紧凑双栏工作区重构**：Hero 横幅压缩为短标题 + 实时拓扑遥测条；四个功能模块改为横向 4 格紧凑抽屉入口（原面板、字段、焦点循环与未保存确认全部保留）；左侧固件检测与升级进度、右侧下载中心与运行日志同屏呈现，适配证据默认折叠。1280px 桌面整页高度由约 2233px 降至约 1178px。
- **断点续传与校验器强化**：仅强 ETag 作为 `If-Range` 校验器（缺失回退 Last-Modified）；严格核对 206 `Content-Range` 起止/总长度与 identity 编码，忽略 Range 返回 200 或范围不符直接判致命错误；跨镜像复用 partial 需强 ETag 一致（或严格同源同 Last-Modified）。侧车升级 version 2，逐次写入记录块内已提交偏移并原子落盘。
- **暂停/停止语义**：暂停通过 `watch` 立即取消在途 HTTP 流并保存块内偏移，恢复按 `chunk.start + committed` 精确续传、不重复累计进度；暂停中取消立即退出并保留断点。取消、停止、慢速保护与进程异常退出不再删除已下分块与侧车文件；仅在删除最后一个固件任务且无 `done` 任务引用时回收固件产物。

### Fixed

- 修复仅下载完成/失败后错误显示「强制更新」按钮、仅下载中途终态误判导致提前停止轮询、暂停后仍在途上报覆盖暂停状态、暂停状态下无法取消等问题；插件任务停止后标记「已停止 · 断点保留」并支持继续下载。
- 修复旧版查询任务列表时清除 `downloaded` 终态、孤儿任务收敛直接抹掉断点文件、任务完成速度不归零的问题；闪存任务历史改为最多 5 秒一次节流写入，tmpfs 实时状态照常更新。
- 修复抽屉打开初期按钮 `transition: all` 过渡 `visibility` 导致初始焦点无法落到关闭按钮、任务按钮 `setBusy` 覆盖图标容器文本、移动端卡片头纵向堆叠按钮全宽撑开、日志吸顶工具栏半透明露出半行文本等 UI 问题。

## [2.6.17] - 2026-11-22

### Changed

- **模块面板关闭按钮红色高亮**：远程状态、备份恢复、仓库配置、插件更新四个面板的「关闭」按钮改为实心红色渐变（沿用既有危险按钮的悬停与 focus 规则），白字白图标；尺寸、圆角、内边距、字号继续沿用 `.ou-btn`，与同排操作按钮保持完全一致的规格和对齐。

## [2.6.16] - 2026-11-22

### Changed

- **日志上限从 2MB 降为 512KB**：后端写入超过 512KB 时自动裁剪并仅保留最近 256KB；rpcd `get_log` 读取缓冲区同步限制为 512KB，并按整行对齐、丢弃被截断的首行，避免半行日志和切断多字节 UTF-8 字符。
- **日志类型细分**：按后端 `[tag]` 归类为下载 / 检测 / 升级 / 备份 / 插件 / 系统六类，未带标签的旧日志按正文关键字兜底归类；顶部新增类型筛选 chips 与各类型计数，并支持「仅错误」联动筛选。
- **日志排版优化**：每行改为「类型徽标 + 级别点 + 原始 tag + 正文」四列网格；错误行红色左边条与浅底、警告行琥珀色；JSON 折叠段共用类型徽标与网格；标题栏显示「当前大小 / 512KB 上限」，超限标注「已裁剪」；工具栏吸顶，移动端隐藏原始 tag 列并压缩 chip 与字号。

## [2.6.15] - 2026-11-21

### Changed

- **功能模块解耦为独立面板**：远程状态与统一诊断、配置备份与灾备恢复、仓库与更新源配置、插件版本与自我更新四个原内联大卡片，改为「功能模块」入口按钮；点击后按需打开独立面板。首屏更短，模块数据按需加载，不再叠加无关请求。
- **响应式面板交互**：桌面端为右侧抽屉（620px），移动端为底部弹出面板（最高 90vh、顶部拖动条）；两端共用同一套打开/关闭/焦点循环/滚动锁定逻辑，仅布局不同。面板头部吸顶，滚动时关闭按钮与操作按钮始终可见。
- **关闭防误触**：遮罩层点击与 ESC 均不关闭面板，关闭只能通过面板内的「关闭」按钮触发（按钮沿用与其它操作一致的默认样式）。仓库配置存在未保存修改时，关闭会先弹出确认框，可选择「继续编辑」或「放弃并关闭」；保存成功后自动清除未保存标记。

## [2.6.14] - 2026-11-21

### Changed

- **升级进度卡位置调整**：将 `#card-progress` 从「远程状态与统一诊断」卡片之后移入「固件状态与版本检测」卡片，紧贴「下载任务」上方。升级或仅下载任务进行时，进度条、流程步骤与任务列表处于同一视野，无需向下滚动查找。嵌套卡片采用浅底、弱边框样式，桌面与移动端均无溢出。

## [2.6.13] - 2026-11-17

### Changed

- **固件版本标记升级为结构化多字段**：`FirmwareMarker` 解析 `/etc/online-upgrade/firmware-version` 的 shell 风格字段 `DEVICE` / `ARCH` / `BUILD_TIME` / `BUILD_SEQ` / `VERSION`。版本判定只取 `VERSION` 字段（避免构建时间/序号数字被误当版本），其余字段进入判定依据展示；任一字段缺失自动降级，缺 `VERSION` 时回退整段文本兼容旧单行格式。新增 4 个单测覆盖结构化/兼容/降级/防误读。

## [2.6.12] - 2026-11-17

### Fixed

- **固件版本标记路径与识别**：新增专用固件版本标记 `/etc/online-upgrade/firmware-version`（由 CI 构建期自动注入 `YY.MM.DD`，与 tag/资产同源），插件读为强依据消除「判定依据较弱」。兼容识别 `/etc/online-upgrade/online-upgrade-version` 与旧路径 `/etc/online-upgrade-version`；三处任选其一，多处不一致触发多源冲突降分。插件自身版本文件 `/usr/share/online-upgrade/version` 不作为固件版本来源。

### Added

- **独立 TAG 规则选项 `tag_rule`**：Release 追踪模式（`tag`）与标签过滤正则解耦，UI 新增独立输入框；`tag=latest` + `tag_rule=^自用-` 等价于旧 `latest@^自用-`。后端 `effective_tag()` 兼容旧内联写法与固定标签，老配置无需迁移。
- 升级结果新增 `published_at` / `published_at_local` / `created_at` / `created_at_local`，前端「发布时间」不再为空；顶层输出 `tag_rule` / `effective_tag`。

### Fixed

- **版本比较误判**：`version::compare()` 补上日期年份宽度归一化——`26.11.16`（本机构建日期）与 `2026.11.16`（Release 标签）此前因首位 26 < 2026 被误判为「降级」，现按同版本处理；普通版本号（4 段）按原数值比较，不受影响。
- **X86 架构段冲突**：`compat::asset_arch()` 与 `firmware::infer_arch_hints()` 增加「机型段优先」——文件名首段为 `X86` 时直接判 x86-64，忽略历史产物误标的 `aarch64`，避免 x86 设备被拒绝升级。
- **中文 tag 404**：`probe` 与 check 的固定 tag 查询路径改用 `url_path_encode()` percent-encode，`自用-26.11.16` 可正常查询；不新增依赖。
- `release_url` 中的中文 tag 同样编码。

### Documentation

- README 更新至 2.6.11：补 `tag_rule` 独立选项、日期年份宽度归一化说明，修正两个失效锚点（`界面美学与设计` / `支持架构`），统一示例版本与 `enabled` 内部开关表述，明确 Token 只需公开仓库只读权限。
- `docs/PRESET_GUIDE.md` / `docs/RPC_AND_CONFIG.md` 补 `tag_rule` 字段与 check 结果字段说明；`docs/TEST_REPORT.md` / `IMPLEMENTATION_REPORT.md` 标注为历史快照，避免旧版本号被误认为当前值。

## [2.6.10] - 2026-11-16

### Fixed

- **固件状态与版本检测：规则过期导致「未找到可确认匹配的固件 / 候选文件为空」**：
  - 根因一：前端「使用此文件 → 生成规则」把完整文件名（含编译日期）锚定为 `^...$`，新版固件发布后规则必然失效（如 `26.11.14` 规则无法命中 `26.11.15` 资产）。
  - 根因二：`check()` 在显式规则模式下既不回退设备型号/架构识别，也不收集候选文件，报错固定显示「候选文件：无」，掩盖了真实存在的 70 个资产 / 17 个固件候选。
  - 根因三：`asset_size()` 仅认数值型 `size`，字段缺失或字符串化时返回 0，资产被 15 MB 门槛静默丢弃且无计数。
  - 修复：新增 `relax_rule()` 版本无关回退（日期段通配）并要求资产通过设备型号与架构的 `Compatible` 结构化判定；规则与回退均未命中时回退自动模式；候选清单与体积过滤计数在所有模式下统一收集并写入错误信息；`asset_size_opt()` 支持字符串体积，未知体积不再静默丢弃。
  - 结果新增 `match_mode`（`rule` / `relaxed` / `auto`）与 `rule_stale` 字段，日志同步记录实际匹配路径。
  - 前端 `applyAsset()` 改为生成版本无关规则（机型/架构/镜像类型固定，编译日期段自动通配）。
- **本机版本判定被误判为弱依据（`confidence=weak` / `state=suspect`）**：
  - 根因：原实现要求 UCI `last_upgrade_version` 锚点的年月日与 `/etc/openwrt_release` 的 mtime **逐日相等**才采信；overlay copy-up、配置恢复都会改动 mtime，导致插件自己写入的强依据被丢弃，退回构建时间弱依据，版本方向被抬高且所有比较都标成 `suspect`。
  - 修复：`anchor_trust()` 改为「锚点日期不晚于构建日期且差值在 14 天窗口内」即采信并给出 0–100 依据强度；超出窗口或多源不一致时降级并给出可操作建议；明显超前于构建日期（>30 天）的残留锚点拒绝采信，退回构建时间。
- **同版本固件被误报「发现新版本」：`last_upgrade_version` 锚点过期未识别**：
  - 根因：`last_upgrade_version` 记录的是「上次经插件成功升级的版本」，不是当前运行固件版本。用户在插件之外手动刷入新固件后锚点滞留旧值；上一轮的 14 天窗口把「锚点早于固件构建日期」误判为 mtime 漂移并给 75 分 `strong`，于是旧锚点被当成本机版本，与云端目标版本比较得出 `newer` / `has_update=true`，界面显示「目标版本更高」「版本可判定」「发现新版本」。
  - 实机证据：锚点 `26.11.10`，固件 `/rom` 与内核编译时间均为 `2026-11-15 01:37`，`last_upgrade_ts` 缺失，云端目标 `26.11.15`；设备 uptime 约 2.9 小时，即在插件之外刷机后重启。
  - 修复：新增 `anchor_is_stale()` 与 `detect_with_target(target)`：当「固件构建日期按目标年份位数对齐后 == 目标版本」且锚点更旧时，判定锚点过期，改以构建日期作为本机版本（弱依据、`basis_score=55`），结果给出依据、建议与 `source=build_date_matches_target`；`decide()` 在同版本且依据较弱时把依据与建议写进 `reason`。非日期型标签、构建日期与目标不一致、无目标版本等场景保持原行为。
  - 同版本时 `has_update=false`，不显示普通升级按钮，仍保留显式「强制升级」入口；用户确认本机确为旧版时可强制升级，不会因该修复被阻断。

### Changed

- **版本识别重写为候选打分 + 证据链**：`version.rs` 从「固定取最后一个点分数字」升级为 `pick_best()`，同时识别点分版本（2–6 段）、`v`/`ver`/`version`/`release`/`fw`/`firmware`/`build` 前缀、单段版本、`rc`/`beta`/`alpha`/`pre`/`SNAPSHOT` 后缀、`-rN` 构建号、`YY-MM-DD` / `YYYY_MM_DD` / `20261115` 日期并归一化为点分版本；按前缀证据、日期型、命中位置、紧邻内核/工具链上下文等打分选最佳候选，返回证据链与命中片段。新增 `versions_agree()` 做两位/四位年份对齐与段数补零的模糊一致性核对。
- **判定依据可观测**：`LocalVersion` 新增 `basis_score`（0–100）、`evidence`、`advice`；结果 JSON 的 `current` / `version` 与日志同步输出，界面在「本地版本依据」中显示强度。`weak` 判定由单一 `confidence` 改为 `confidence` 加 `basis_score < 60`，避免「来源标为可信但依据很薄」仍判 `decidable`。
- **辅助特征**：目标版本改用 `pick_best()`，结果新增 `tag_version` / `tag_version_agree` / `version_evidence` / `version_fragment`，交叉核对 Release 标签与资产名是否描述同一版本；不一致时仍以资产名为准，但显式记录分歧。多源版本一致性也纳入依据强度。
- **2026-11-12 全仓复核**：`build.yml` 中 `actions/checkout@v5` → `v7`、
  `actions/cache@v5` → `v6`（共 5 处），上方版本号已同步为当前最新大版本。GitHub 已于 2026-09-23 从托管 runner 移除 Node 20 运行时，仍声明 `node20` 的 action 会被强制跑在 Node 24 上并打印 `Node.js 20 is deprecated` 告警，属于未验证状态；本次按各 action 的 `action.yml` 逐一核对 `runs.using` 后统一升级。
- **仅改 CI 配置**：项目源码、`node-version` / `python-version` / `go-version` 等工具链版本、产物命名与 Release 流程均未改动。告警指的是 action 自身声明的运行时，不是项目构建所用的 Node 版本。
  升级后全仓复扫 `node20` 引用残留为 0。
- **CI 发布后自动清理旧 Release**：`Build Package` 上传当前版本后，通过 GitHub API 删除除当前 tag 外的所有 Release 对象，并校验清理后数量必须为 1；仅删除 Release，不删除 Git tag，保留历史源码引用。
- **CI 构建提速与 Node 24 迁移**：Rust 后端保持在 `rust` 作业中用 rustup/cargo 直接交叉编译（`aarch64-unknown-linux-musl` / `x86_64-unknown-linux-musl`），新增 `Swatinem/rust-cache` 缓存 Cargo registry 与 `target`；OpenWrt SDK 仅负责 LuCI 文件、包结构与 `.apk` 生成，新增 `actions/cache` 复用 SDK 压缩包，避免重复下载。所有 action 统一升级到当前最新大版本（`checkout@v7`、`upload-artifact@v7`、`download-artifact@v8`、`cache@v6`、`setup-node@v7`、`action-gh-release@v3`），消除 Node 20 弃用告警；`Makefile` 增加预编译二进制校验，明确不在 SDK 内编译 Rust。

## [2.6.9] - 2026-11-15

### Changed

- **下载任务与固件状态合并**：移除独立的「下载任务管理」卡片，任务按钮与任务表并入「固件状态与版本检测」；按钮/表格 ID 保持不变，任务轮询与状态同步逻辑无需改动。
- **手机多分辨率排版**：≤760px 下载按钮改为 2 列、任务表堆叠为卡片（文件名整行，状态/速度/原因分行）；761–992px 按钮为 4 列一行；≤380px 收紧卡片内边距与表格间距。

## [2.6.8] - 2026-11-15

### Fixed

- **残留的已完成插件任务不回收**：自更新写入 `done` 后，`postinst` 重启 rpcd 会杀掉更新进程，来不及执行“删除任务”，任务记录与 `/tmp` 安装包会留在设备上。
  - `TaskStore::open()` 新增 `prune_completed_plugin()`：无活跃进程时删除 `kind=plugin` 且状态为 `done` 的任务，并清理安装包。
  - 与既有孤儿收敛（`running/paused`）配合，覆盖“进程在写终态前后任一时点被杀”的情况。

## [2.6.7] - 2026-11-14

### Fixed

- **固件任务被强杀后不收敛**：孤儿任务收敛逻辑原先只处理 `kind=plugin`，固件下载进程被 kill/断电后，任务会永久停在 `running`、锁文件残留。
  - 收敛范围扩展到全部任务：下载类任务标 `failed` 并说明“临时文件已清理，请重新开始下载”，同时清理镜像、续传 sidecar 与残留锁。
- **状态文件与任务表脱节**：删除任务或中断后，`/tmp/online-upgrade-status.json` 仍停留在“正在下载”，页面会同时显示“暂无下载任务”和“正在下载固件”。
  - 新增 `status::clear_task_stage()`，在读取任务表与删除任务后调用；无活跃任务时复位为 `idle`。
- **取消下载后残留半成品**：用户取消时不再保留镜像与 `.parts.json`，阶段改为 `aborted` 并按实际进度计算百分比，前端补充“下载已取消”文案。
- **任务表进度不更新**：任务记录的写入节流由 5 秒改为 1 秒，任务表百分比与顶部进度条保持一致。

### Added

- **高级配置项界面化**：新增“升级时保留配置”“GitHub API 走加速源”“API 超时”与五套状态缓存 TTL 的控件，并支持通过 `set_config` 写入 `keep_config`；`app.js?v=` / `style.css?v=` 与版本同步。

### Docs

- **README 重新核对并扩充**：重写「使用向导」，将「固件云编译预设配置向导」并入步骤五，补全 4 种预设方式的文件路径、UCI 示例、生效位置与验证命令；新增高级配置项表（`keep_config` / `api_via_proxy` / `api_timeout` / `ttl_*`，含默认值与范围）、任务状态与清理规则表；FAQ 新增下载重试/续传、暂停与取消的区别、升级后配置保留三问；修正 `uci-defaults` 示例中的 section 名与按钮文案，并标明 `enabled` 为内部开关、界面不提供入口。

## [2.6.6] - 2026-11-14

### Fixed

- **GitHub Token 不回填且会被误清空**：`get_config` 虽已返回 `github_token`，但前端 `fillConfig()` 未将其写回输入框，页面上的「GitHub Personal Token」一直为空；此时保存配置会提交空值并清除已存 Token。
  - 现已在页面初始化时回填已存 Token，并新增「显示 / 隐藏」切换（默认掩码）；字段说明注明「留空并保存会清除已存 Token」。

## [2.6.5] - 2026-11-14

### Changed

- **运行日志排版与降噪**：日志改为结构化渲染（标签色块 + 正文列、长行自动换行），纯 JSON 行默认折叠为摘要并可展开原文，连续重复行合并为 `×N`，顶部固定统计总行数 / 错误 / 警告 / 折叠段数；`refresh_states` 等输出完整 JSON 的 detached 命令只保留 `stderr` 进日志，不再把整段 states JSON 刷进终端。

### Fixed

- **模板资源版本号与 `PKG_VERSION` 对齐**：`main.ut` 中 `app.js?v=` / `style.css?v=` 与 `Makefile` 版本保持一致，修复 CI 的版本一致性检查失败。

## [2.6.4] - 2026-11-14

### Fixed

- **修复「检查更新」与远程状态不同步**：`check` 原先只跑固件检测，四套状态仍用各自旧缓存，出现「检测完成但诊断还说没识别到固件」。现在先强制刷新
  Actions / Releases / Artifacts / Compat / Network，再执行检测（刷新失败不阻断检测）；前端在检测结束后自动重读缓存，两个面板同源同刻。
- **修复 compat 缓存丢失候选导致诊断误报**：`CompatModel::load()` 从缓存恢复时把 `checks` 清空，`fw_candidates = checks.len()` 恒为 0，于是页面一边报「找到 H5000M-SelfUse…」一边说「暂未识别出可刷写的固件文件」。
  - 缓存恢复改为保留 `check_count`、最佳匹配等级、最佳候选名与「是否命中配置规则」。
- **修复高置信度命中用户规则仍被列为阻断**：命中显式 `firmware_pattern` 且型号/架构一致时归为「待下载验证」，不再写入 `blocking_reasons`，同时在兼容性段落写明「未下载前不宣称确认兼容」。下载后的 SHA-256 与 `sysupgrade -T` 预检保持不变。
- **修复下载任务永久停在「更新中」**：插件安装在 `postinst`（重启 rpcd）或断电时被打断，任务记录来不及写终态，界面一直显示「安装中」。
  - 读取任务表时按锁文件 pid 收敛孤儿插件任务：下载已完成则删除记录并清理安装包，未完成则标记 `failed` 并提示重试。
  - 插件更新成功后删除本次任务记录与内存盘安装包。
- **更新包只落内存盘**：更新包固定写入 `/tmp`（tmpfs），每次更新前回收历史安装包与续传记录，保证任意时刻至多一个镜像，不在闪存留存安装包副本。

### Changed

- **SNAPSHOT 设备版本锚点**：新增「上次成功升级记录的版本」（UCI `last_upgrade_version`）作为本地版本来源，要求其年月日与 rootfs 构建日期一致才按可信依据（`decidable`）采信；不一致自动退回构建时间。解决自用构建永远显示「依据较弱」的问题。
- **诊断卡片排版**：明细改双列卡片并带严重度色条，去掉与顶部重复的「无法升级的原因 / 建议下一步」；无阻断时显示绿色结论；设备信息在宽屏改双列，整卡高度明显下降。
- **任务控件状态同步**：任务表为空时「开始下载」可用、「暂停 / 继续 / 取消」禁用；插件任务结束时自动刷新插件卡片与诊断状态。

## [2.6.3] - 2026-11-14

### Fixed

- **修复插件自更新永久卡在「安装中」**：`install_package()` 与安装后的版本复核都用无超时的 `Command::output()`，一旦 `apk`/`opkg` 阻塞（软件包数据库锁被占用、等待仓库索引、网络不可达）就会永久挂起，状态文件一直停在 `installing`。
  - 新增 `run_cmd_timeout()`：安装 300 秒、版本查询 20 秒、管理器探测 5 秒上限；超时先 `kill` 再 `wait`，避免僵尸进程。
  - 子进程输出重定向到临时文件而非管道：管道写满会让子进程阻塞在 `write()`，与「等锁」表现为同样的假死。
  - 超时后写入 `failed` 终态，错误信息包含超时阈值、最后几行包管理器输出与常见原因，并提示查看日志后重试。
- **修复残留活跃状态无法自动恢复**：`get_plugin_status` 原来只把状态文件原样返回。若更新进程被重启、断电或 `kill` 打断，`installing` 会永久保留，界面再也无法发起新更新。
  - 新增存活校验：状态属于 `checking/updating/downloading/verifying/installing` 且写入它的 pid 已不存在（`/proc/<pid>/cmdline` 不可读，或 cmdline 不含 `online-upgrade`，防止 pid 复用误判）时，自动收敛为 `failed` + `interrupted: true` 并回写状态文件。
- 前端区分「更新失败」与「上次更新中断」，中断时给出可操作中文说明并恢复「检查更新」入口；`installing` 持续超过 5 分钟时追加「可能卡在软件包锁，可查看 `/tmp/online-upgrade.log` 或 `ps | grep apk`」提示。

### Notes

- 已在「安装中」卡住的设备，删除 `/tmp/online-upgrade-plugin-status.json` 即可立即复位；升级到 2.6.3 后由后端自动收敛。

## [2.6.2] - 2026-11-14

### Fixed

- **修复 v2.6.1 升级后 LuCI 无法登录（一直提示密码错误）**：`postinst` 里的 `rpcd restart` 在部分设备上 `stop` 成功但 `start` 失败，错误又被 `>/dev/null 2>&1` 吞掉，rpcd 停留在停止状态；LuCI 登录依赖的 `session.login` 随之全部失败（uhttpd 仍在响应，所以不是「连接失败」，SSH 走独立 sshd 所以正常）。现改为 `reload` + **运行状态兜底**：未运行则 `start`，仍失败则写入 `/tmp/online-upgrade-postinst.log`。任何情况下都不会把 rpcd 留在停止状态，也不会阻塞包安装。
- 若升级到 v2.6.2 后仍无法登录，SSH 执行 `/etc/init.d/rpcd start` 即可恢复。

## [2.6.1] - 2026-11-14

### Fixed

- **修复「远程状态与统一诊断」卡片未加载 / `RPC error -32002`（Access denied）**：升级安装后 `rpcd` 仍持有旧的 ucode 插件与 ACL 白名单，新增的 `get_states` 等 RPC 被判为权限不足。现在 `postinst` 会重载 `rpcd`，使新 ACL 与新方法立即生效；已登录会话的 ACL 快照在重新登录 LuCI 后刷新。
- 前端把 `-32002` 转成可操作的中文指引（重新登录 / `/etc/init.d/rpcd restart` / 确认已装最新版），并在四套面板内显示明确的失败状态，不再留空白卡片。
- 附带修掉 `states-hint` 用 `textContent` 写入却先 `esc()` 导致的 HTML 实体明文显示（如 `&amp;`）。

## [2.6.0] - 2026-11-14

### Added

- **四套完全独立的状态模型**：新增 `actions` / `releases` / `artifacts` / `compat` 四个独立 Rust 模块，各自拥有独立数据结构、状态枚举、缓存文件（`/tmp/online-upgrade-cache/*.json`）、独立 TTL、独立刷新与独立错误处理。任一模型刷新失败或异常都不会覆盖其他模型的真实状态。新增统一诊断层 `diagnostics`，只读汇总四套模型并输出中文诊断结论。
- **GitHub Actions 匿名状态检测**：新增 `ghapi` 通用 API 层，支持仓库地址解析（owner/repo 或完整 URL）、公开信息/默认分支/Workflow 自动发现、最近多条运行记录、分支与 Workflow 筛选；严格区分 `status` 与 `conclusion`，覆盖 queued/requested/waiting/pending/in_progress 与 success/failure/cancelled/timed_out/action_required/neutral/skipped；只有 `status=completed` 才依据 conclusion 判定结果。
- **GitHub Artifacts 状态检测**：独立识别可用/多个/过期/已删除/匿名无法下载/尚未生成等状态，展示过期时间与关联构建任务；明确区分 Artifact 与 Release Asset，且不凭名称判定内部固件。
- **通用设备信息标准化**：新增 `device` 模块，采集型号、board_name、Device Tree compatible、Target/Subtarget、CPU 架构、Package Arch/ABI、固件版本、发行版、内核、系统标识、升级方式与固件平台；多来源逐级兜底，识别失败保留未知、绝不推测。
- **固件自动发现与识别**：新增 `firmware` 模块，支持 Release Assets/Artifacts 多来源、常见镜像与压缩格式、文件用途分类（sysupgrade/factory/uboot/efi/rootfs/kernel/packages/sdk/toolchain/debug/校验文件/日志等）、ZIP 中央目录安全解析（防路径穿越与解压炸弹）、多维度匹配与置信度分级。
- **五层兼容性判定**：新增 `compatstate` 模块，按文件名初筛 → 内部元数据 → 设备维度比对 → 下载后完整性 → `sysupgrade -T` 本机验证分层记录；严格区分「无法确认兼容」与「明确不兼容」，未下载绝不宣称确认兼容或允许自动刷写。
- **缓存 / 限流 / 并发控制**：新增 `cache` 与 `network` 模块；读取 `X-RateLimit-*`/`Retry-After`，区分 403 限流与权限、429/5xx/DNS/TCP/TLS/超时分类，请求去重与并发限制，失败退避，缓存数据显式标记 stale 与「上次成功查询时间」，绝不把缓存伪装成实时数据；加速源优先、失败可靠回退官方直连，API 与下载策略分离，不关闭 TLS 校验。
- **RPC / WebUI 扩展**：新增 `get_states`、`get_device`、`get_diagnostics`、`probe_repo`、`netcheck`、`refresh_states`、`clear_states_cache` 七个 RPC 并同步 ACL；新增「远程状态与统一诊断」卡片（设备信息 / Actions / Releases / Artifacts / 固件兼容性 / 诊断结果 / 网络策略），状态均用文字 + 色标表达，含 760px / 380px 移动端适配。
- **通用 UCI 配置**：新增 `repo_url`、`build_branch`、`workflow_filter`、`api_via_proxy`、`api_timeout` 及五套独立 `ttl_*`，全部可选且带中性默认值；老配置升级时逐项补齐，绝不覆盖用户已有值。

### Changed

- 保留全部原有子命令、RPC 方法、返回字段与 UCI 字段；`check` / `download` / `upgrade` 现有流程与刷写安全标准一字未改。
- 新增只读状态子命令 `states` / `device` / `probe-repo` / `netcheck` / `clear-cache` 与独立刷新子命令 `refresh`；它们不写全局 `status.json`、不占用升级流程操作锁。
- 完成官方 OpenWrt **25.12.0 x86/64** 真实 QEMU 虚拟机验证（GRUB → Linux 6.12.71 → procd → rpcd/ubus → 真实 GitHub API → `sysupgrade -T`），证据与限制见 `docs/TEST_REPORT.md` 第 5 节。

### Fixed

- 设备信息采集的 `KEY='value'` 逐行解析：早期草稿在首行不匹配时提前返回，会导致后续字段全部丢失（单元测试覆盖）。
- 固件用途分类改用 token 精确匹配：避免短词裸子串匹配把普通文件名误判为 EFI/SDK 镜像。
- `ghapi::api_url()` 空 suffix 产生尾斜杠导致 GitHub 返回 404：真实匿名 API 冒烟发现「公开仓库被误判资源不存在」，已改为不带尾斜杠并加回归单测。
- `device.rs` ABI 误推导：真实 OpenWrt 25.12.0 的 `DISTRIB_ARCH='x86_64'` 曾被 `split_once('_')` 拆成 `abi="64"`，把 CPU 位宽当成 ABI。改为 `derive_abi()` 只在后缀确含字母（CPU 变体 / FPU / 浮点 ABI）时拆分，纯数字位宽、空后缀、无分隔符一律保留 `unknown`；新增 10 组回归单测。

### Security

- GitHub Token 全程只从 UCI 读取、仅在 `api.github.com` 作为请求头发送；所有日志、错误消息、返回值、前端输出均经脱敏，绝不落盘到交付文件。
- ZIP 解析拒绝绝对路径、`..`、反斜杠与 NUL 路径，限制条目数、单条目与总未压缩体积、异常压缩比；不落盘解压。

## [2.5.6] - 2026-11-10

### Changed

- **插件卡位置调整**：将「插件版本与自我更新」移动到「仓库与更新源配置」之后、运行日志之前。
- **插件卡默认折叠**：PC 与手机均默认收起，只显示标题、状态与「展开插件更新」入口；展开后显示检查/更新按钮、版本元信息、进度与发布规范。
- **手机下载任务不再默认折叠**：下载任务管理从手机默认折叠列表移除，进入页面即可看到任务列表与详情入口；备份、仓库配置、运行日志仍默认收起。

## [2.5.5] - 2026-11-10

### Added

- **插件包分块下载**：插件自更新不再使用独立单流下载，改为复用固件下载器的 worker/分块/重试/停滞/慢速保护；小包会按 worker 数强制拆分（分块不小于 64KB），因此任务详情中可看到真实分块与线程。
- **分块/线程任务详情**：任务记录新增 `workers`、`segments`、`chunk_size`、`chunks_total`、`chunks_done`、`chunks_running`、`chunk_states`；任务列表显示线程数与分块进度，详情弹窗展示统计卡片与分块状态网格（完成/传输中/等待）。
- **下载历史自动清理**：插件更新成功后按任务类型自动保留最近一条终态记录，清理更早的完成/失败任务；运行中任务不受影响。
- **代理优先回退**：配置加速代理后，插件包、校验单/清单与固件下载均优先走代理；代理失败或内容大小/SHA 校验不通过时再回退直连。

### Fixed

- 修复仅提示弹窗仍显示“取消”按钮的问题：改用 `is-hidden` 类，避免被按钮 `display:inline-flex !important` 覆盖。

## [2.5.4] - 2026-11-10

### Changed

- **统一弹窗系统**：新增 `ouDialog` 组件，替代全部浏览器原生 `confirm/alert`。手机端（≤760px）使用从屏幕底部滑出的 Bottom Sheet，桌面端使用居中 Modal Dialog；支持遮罩点击、ESC、焦点循环与按钮焦点恢复。
- **弹窗视觉规范**：白底、18px 桌面圆角、20px 手机顶部圆角、柔和阴影与毛玻璃遮罩；标题/说明/详情/操作区分层，详情使用等宽字体；主操作、危险操作与警告操作分别使用蓝、红、琥珀色按钮。
- **重启状态弹窗**：手机端改为底部抽屉形态，桌面端保持居中卡片；刷新按钮补齐蓝底主按钮样式。
- **弹窗调用迁移**：固件升级/强制升级、删除任务、删除备份、自动恢复、手动恢复、清空日志、插件更新等确认与失败提示全部切换到新弹窗。

### Fixed

- 弹窗按钮位于 `.ou-container` 之外，原先无法继承主按钮样式，已补齐独立的按钮基类与主/危险/警告配色。
- 桌面弹窗打开动画不再依赖 `requestAnimationFrame` 添加 `is-open`，改为同步提交初始状态后触发过渡，兼容部分 WebView/无头环境。

## [2.5.3] - 2026-11-10

### Added

- **插件更新下载任务**：插件自更新现在会在 `/root/.online-upgrade-tasks.json` 创建 `kind=plugin` 的任务，复用下载任务列表展示插件包名称、插件更新标签、下载/校验/安装阶段、进度、速度、原因与终态；任务完成或失败会写入 `done` / `failed`。
- **任务类型字段**：任务 JSON 新增 `kind`（`firmware` / `plugin`），旧任务缺少该字段时按 `firmware` 兼容；插件任务不会被固件的暂停/继续/取消按钮误操作。
- **插件状态同步**：插件更新完成（或失败）后，前端自动刷新插件版本、运行环境、任务列表与状态标识；下载完成不再停留在“发现新版本/下载中”。
- **资源缓存版本戳**：`plugin_info.cache_version` 返回安装后的版本号；前端读取当前模板 `style.css?v=` / `app.js?v=` 的静态版本戳，二者不一致时提示刷新页面。自更新安装后清理 `/tmp/luci-indexcache*` 与 `/tmp/luci-modulecache*`，确保 LuCI 模块缓存及时失效。

### Changed

- 任务表表头由“固件文件”改为“文件 / 任务”，插件任务在文件名旁显示“插件更新”标签，状态列按阶段显示下载中/校验中/安装中。

## [2.5.2] - 2026-11-10

### Changed

- **手机端排版精简**：Hero 区在手机上隐藏说明与特性标签，只保留标题、版本胶囊；固件状态卡隐藏重复说明，三张统计卡改为紧凑单行（标签 + 值），隐藏统计副标题。
- **判定详情按需展开**：手机端默认只显示结论、适配标签与「展开判定详情」入口；本机身份、机型/架构、版本、校验、发布信息与证据链在展开后显示，避免首屏被 8 个事实卡占满。
- **插件卡压缩**：手机上隐藏副标题，四行元信息改为 2×2 紧凑网格，资产说明最多两行；保留「检查插件更新 / 更新插件」主操作。
- **次要工具默认收起**：下载任务、配置备份、仓库配置、运行日志在手机上只保留标题与「展开」按钮，按需展开；配置卡展开后隐藏与上方重复的摘要条。
- **重复提示合并**：手机端成功的绿色提示条不再重复展示，结论统一由判定面板给出；判定面板的英文式小标题在手机上隐藏，减少标题层级。
- **字号与触控密度**：统一缩小手机端卡片内边距、标题/正文/标签字号、按钮高度与终端高度，同时保留可读行高与触控尺寸。

## [2.5.1] - 2026-11-10

### Fixed

- **插件自更新架构识别不精确**：`apk-tools 3` 的 `apk --print-arch` 只返回架构家族（如 `aarch64`），而 OpenWrt 的包架构是 `DISTRIB_ARCH`（如 `aarch64_cortex-a53`）。自更新此前因此显示 `pkg_arch=aarch64`，只能用架构家族匹配安装包；同家族存在多个 CPU 变体时会无法安全选择。现在优先使用 `DISTRIB_ARCH`，恢复精确匹配；仅在 `DISTRIB_ARCH` 缺失时才回退到包管理器架构。

## [2.5.0] - 2026-11-10

> 发布标签 `v2.5.0`；安装包 `luci-app-online-upgrade_2.5.0-r1_<arch>.apk`，并附带固定名称的 `online-upgrade-manifest.json` 与 `SHA256SUMS`。

### Added

- **插件自我更新**：新增 `plugin-info` / `plugin-check` / `plugin-update` 子命令，以及 rpcd 的 `plugin_info` / `start_plugin_check` / `start_plugin_update` / `get_plugin_status` 方法。自更新固定读取本插件仓库的稳定 Release，按 `online-upgrade-manifest.json` 选择与本机包架构匹配的安装包，校验 SHA256 与文件大小后调用 `apk` / `opkg` 原地安装，并在安装后重新读取版本确认到位。清单缺失时退回 `SHA256SUMS`；两者都没有校验值时拒绝安装，不提供“无校验更新”路径。
- **独立插件更新卡片**：页面新增「插件版本与自我更新」区块，展示当前版本、最新版本、运行环境、最近检查时间、目标安装包与 SHA256 摘要，提供「检查插件更新」「更新插件」「刷新页面」三个动作；检查/更新状态写入独立的 `/tmp/online-upgrade-plugin-status.json`，不会覆盖固件任务进度。
- **发布清单与校验单**：CI 在发布前自动生成 `online-upgrade-manifest.json`（`schema` / `version` / `pkg_release` / `tag` / 每个架构的 `file`、`sha256`、`size`）与 `SHA256SUMS`，随安装包一起上传；发布标签严格为 `vMAJOR.MINOR.PATCH`，自更新忽略 draft、prerelease 与日期型标签。
- **安装版本事实来源**：`Makefile` 安装时写入 `/usr/share/online-upgrade/version`（内容为 `<PKG_VERSION>-r<PKG_RELEASE>`），避免只依赖运行中二进制或用户手工配置来判断本地版本。

### Changed

- **检测依据排版重构**：原先挤在一行里的判定文案与标签流改为「结论 → 短标签 → 关键事实网格 → 可展开证据链」四层结构；本机身份、机型通道、架构通道、版本通道、本地版本依据、校验依据、发布信息分别成格，长正则、板型与哈希允许任意换行，不再把标题挤成参差的胶囊行。Release 链接移到面板右上角，证据链默认折叠并显示条数。
- **全局排版统一**：统一卡片标题区间距、说明文字行高、按钮字号与内边距、表头字号/字距、标签芯片圆角与换行规则；桌面端保持三列统计卡，平板两列、手机单列，插件卡片在窄屏自动改为上下布局。
- **Release 产物命名统一**：安装包从 `luci-app-online-upgrade-<版本>-r<发布号>_<架构>.apk` 改为 `luci-app-online-upgrade_<版本>-r<发布号>_<架构>.apk`；CI 的版本校验、Release 说明与 README 同步更新，避免自更新解析时混淆包名、版本与架构分隔符。


### Fixed

- **插件页面不显示 LuCI 菜单栏**：`main.ut` 直接包含 `themes/<theme>/header`，绕过了 LuCI 基础 `header.ut` 中加载 `luci.js` 并初始化全局 `L` 的步骤；主题 footer 里的菜单脚本（如 Proton2025 的 `L.require('menu-proton2025')`）因此无法执行，`#mainmenu` 始终为空，页面只剩主题顶栏。现改为标准写法 `{% include('header') %}`，由基础模板负责包含主题 header、加载 `luci.js` 与初始化 `L`，主题侧边栏/顶部菜单恢复正常，`L.env.sessionid` 也能作为真实设备 ubus 会话的兜底。
- **点击「立即升级」报 `ubus error 2`，下载从未开始**：rpcd 依据 `args` 中每个提示值的**类型**（而非类型名）推导 blobmsg 策略，`args: { force: 'boolean' }` 中的字符串会落到 `BLOBMSG_TYPE_STRING`，前端传入的 JSON 布尔值因而被 `rpc_ucode_validate_call_args()` 判为类型不符并返回 `UBUS_STATUS_INVALID_ARGUMENT`（2）。改用字面量 `false` 后策略注册为 `Boolean`，`--force` 参数恢复正常。
- **「清空日志」被 ACL 拒绝**：`clear_log` 未写入 `luci-app-online-upgrade` 的 write 授权，LuCI 会话实测 `access:false`，前端调用会得到 `ubus error 6`（Permission denied）。已补齐授权。
- **复用旧固件只比对长度与时间戳**：`/tmp/firmware.img.gz` 残留时，旧实现只要「文件长度不为 0 且 `.ts` 里的 `updated` 与本次资产相同」就直接跳过下载并宣告成功——这与续传空洞是同源问题，长度正确并不等于内容正确。现在续传标记写入「`updated` 时间戳 + 完成文件的本地 SHA256」两行，复用前要求长度等于资产大小、标记两行齐备、且标记哈希与磁盘当前哈希一致；任何一项不满足就丢弃重下。标记只在文件通过校验后才写，因此「有标记」即代表「曾通过哈希闸门」。`download` 的复用分支同样执行完整校验并输出 `verified` / `hash_source` / `dry_run`，不再用一条精简状态绕过。
- **中断后无法真正续传**：每次开始下载前都会先 `cleanup_download()` 删掉固件与 `.parts.json`，于是上一进程留下的续传记录（哪怕安全）永远用不上，重启后续传只能从 0 开始；下载失败分支同样删除了可续传状态。现在开始下载前不再清理，失败时尊重下载器自身的判断（长度不一致才删），只有校验失败才整套清理。真机实测：`kill -9` 中断后复跑日志出现「续传 12 块」，最终 SHA256 与完整下载完全一致。
- **续传后固件出现“空洞”且仍被判为下载成功**：断点续传只校验文件长度，而长度恰好等于总大小并不能证明每个分块都写过——被 `set_len` 预分配过的分块是零填充的，最终得到一份长度正确但内容损坏的固件。现在恢复 sidecar 时要求数据文件存在且长度与总大小一致、分块大小与当前配置一致、且所有已完成分块的索引落在本次分块范围内；下载成功前要求**全部分块都为 done**，否则删除固件与 sidecar 并报错。
- **sidecar 与文件内容不匹配时被静默复用**：`.parts.json` 里记录的 `chunk` 与本次分块不一致、或残留已越界的分块索引时，旧实现会直接沿用，导致后续合并错位。现在这类 sidecar 一律不接受（丢弃并重新下载），失败中断时也只在长度正确的前提下保留 sidecar。
- **镜像前缀会收到 GitHub 令牌**：开启镜像加速时，`Authorization: Bearer <token>` 会被拼到镜像域名请求上，等于把令牌交给第三方。现在只有目标主机是 `api.github.com` 时才附加令牌；经镜像转发或回退到镜像下载的请求一律不带 Authorization。
- **校验单在双线路下只走一条**：读取 `sha256sums` 一类的校验文件时（直连/镜像两条线路）现在都校验 HTTP 状态码为 2xx，避免把镜像的 404/5xx HTML 当成校验单解析。
- **并发点击检测/升级互相踩状态**：`check` 与 `upgrade` 共用同一份状态文件，rpcd 又是 detached 启动，两次点击会同时写同一个临时固件与同一个状态文件。现在后端用 `/tmp/online-upgrade.lock`（`create_new` + `/proc/<pid>` 存活探测 + 崩溃后回收）做互斥，抢不到锁的进程只写日志并退出，**不覆盖**正在运行进程的进度；rpcd 层再做一次快速失败探测（`busy_pid`），第二次点击立即得到明确错误。真机复测又发现两处：主进程用 `process::exit` 结束，析构被跳过，锁文件每次运行后都留在 `/tmp`（一旦 pid 被复用就会被误判为仍在运行）；`busy_pid()` 用 `/^[0-9]+$/` 匹配整行、而锁文件是三字段格式，导致快速失败恒不触发。现在显式释放锁，且快速失败按首个字段取 pid。
- **前端在点击后立刻读到上一次运行的终态**：状态文件里留有上一次的 `failed` / `check_done`，首次轮询就把旧结果当成新结果（表现为点“检查更新”瞬间显示旧结论、点“升级”瞬间报失败）。状态文件现在写入 `pid`，前端在发起操作前快照旧 `pid`，只接受 `pid` 变化后的状态（不依赖浏览器与路由器时钟是否一致）；20 秒内拿不到新状态则提示“可能有另一个操作正在进行”。启动请求期间按钮立即禁用。
- **机型误判（把平台词当机型）**：旧实现按资产名里是否出现 `mediatek`、`mt7621` 这类平台/SoC 词判断机型，导致同平台不同板型被判为匹配。现在机型只由本机真实身份（`/tmp/sysinfo/board_name`、`/tmp/sysinfo/model`、`/etc/board.json` 的 `model.id`，缺失时才用 `ubus call system board`）与文件名里的机型令牌做结构化比对，平台/SoC/架构/发行版/镜像类型词被明确排除在机型证据之外；对不上时如实给出「机型未匹配 / 部分匹配」，不降级为匹配。
- **产物名不含架构时被当成“通用”放行**：现在架构未知只记为 `undeclared`（资产未声明），不再视为通用并放行；无架构证据的文件只有在用户配置的正则命中时才可用，且界面与日志会写明“资产未声明架构”。
- **版本解析不可靠**：改为通用解析（多段版本、`-rc`/`-beta`/`-alpha` 后缀、有无 `v` 前缀、版本号不在首段、日期/构建号 tag），取最后一个候选以避免把厂商版本号与 SoC/架构数字当成固件版本；解析不到就明确走「无法比较」分支，不编造版本。
- **期望哈希缺失时“假装校验通过”**：上游既无校验单也无正文哈希时，旧文案仍宣称已完成 SHA-256 校验。现在区分 `expected_sha256` / `release_asset` / `release_body` / `none` 四种来源，`none` 时明确标注“无校验依据，仅记录本地哈希”，不宣称校验通过。
- **代理前缀拼接错误**：`https://host` 这类没有结尾斜杠的前缀会被拼成 `https://hosthttps://...`。现在统一归一化（去尾斜杠后补一个 `/`）并校验主机非空；ucode 层与 uci-defaults 自动重装脚本使用同一规则，非法代理降级为直连并记日志。
- **校验单出现多个哈希时取第一个**：多条目校验单里取的应该是与固件 basename 匹配的那一行；只有全文仅存在一个去重哈希时才接受单哈希解析，避免拿别的文件的哈希做比对而永久不匹配。
- **备份失败后留下错误的“已升级”标记**：现在先记录版本再备份，备份失败则回滚 `last_upgrade_ts` / `last_upgrade_version` 并中止，不再让下一次检测误判成“已是最新”；`/root` 备份复制失败也从“静默忽略”改为报错退出。
- **自动重装脚本吞掉错误且只支持 apk**：`90-online-upgrade-auto` 现在同时支持 `apk` 与 `opkg`，按本机真实包管理器架构筛选安装包（不再“取第一个”），缺 `jsonfilter` 时用等效文本提取兜底，缺 `curl`、下载失败、安装失败都会写 syslog 并以非零码退出；代理前缀同样做归一化。真机复测又发现：`apk --print-arch` 在 apk-tools 3 上返回的是家族名 `aarch64`，而包名用的是 `aarch64_cortex-a53`，按家族名筛会把 cortex-a53 与 cortex-a72 的包一起命中、再取第一个就可能装错；现在优先读 `/etc/openwrt_release` 的 `DISTRIB_ARCH` 做完整架构匹配，家族名只作兜底，同架构多候选时把全部候选写进日志。
- **`app.js` 缓存版本与包版本漂移**：`app.js?v=` / `style.css?v=` 曾写死为 `2.7.0` 而 `PKG_VERSION` 为 `2.2.0`，导致升级后浏览器仍用旧脚本。现在统一以 `PKG_VERSION` 为准（本版为 `2.3.1`），并在 CI 增加一致性校验（Makefile / Cargo.toml / 模板）。
- **README 与真实配置键不一致**：示例里的 `config online-upgrade 'main'` / `online-upgrade.main.*` 与代码实际使用的 `settings` 段不符，照抄会写坏配置；已全部改为 `settings`，并修正示例正则的重复转义。
- **非法 `latest@` 正则被静默忽略**：`Regex::new` 的编译错误被 `.ok()` 吞成 `None`，`release_candidates` 因此不做任何过滤，等于在全部最近 Release 里挑，可能选中非预期渠道的产物。现在 `check` 与 `probe` 两处都走同一个 `parse_tag_filter`，非法正则按配置错误明确报错并中止，不再退化为“不过滤”。
- **空锁或半写锁被当陈旧锁回收**：锁文件先 `create_new` 建好、后写入 PID，并发进程在两步之间读到空锁时，旧逻辑直接删锁重试，两个进程于是同时持锁写同一份固件与状态文件。现在按锁文件 mtime 判定新鲜度：2 秒宽限期内不可读一律按“忙”返回，超过宽限期才回收，避免崩溃残留永久占锁。
- **撞锁时前端把 `ok:false` 当成“已启动”**：ubus 在 `result[0]==0` 时直接 resolve 业务 payload，`{ok:false,error}` 不会 reject。原实现继续进入轮询并隐藏两个升级按钮（`check` 则白等 20 秒给泛化提示），用户只能刷新页面。现在两处都先判 `ok`，立即显示后端错误、恢复按钮、不进入轮询。

### Added

- **界面展示判定依据**：检测结果卡片现在逐条显示命中哪条规则、比对了哪个标识（本机标识 / 架构 / 资产声明架构）、版本关系与哈希来源；判定失败时能看出是哪一步没通过（架构冲突 / 资产未声明架构 / 机型未匹配）。
- **识别与判定矩阵文档**：README 新增「识别与判定矩阵（机型 × 架构 × 版本 × 自用构建）」章节，说明三通道输入来源、九种判定组合、版本四种关系与「自用构建」兜底路径。
- **固件下载线路自动回退**：优先使用所选镜像/直连的 Release 下载地址，失败后自动回退到 GitHub API 资产直链（`api.github.com/repos/<owner>/<repo>/releases/assets/<id>` + `Accept: application/octet-stream` → 签名 CDN）。`github.com` 网页前端返回 5xx / 超时（Release 下载地址由该域名提供）时，升级流程仍可完成。下载请求统一携带 `Accept: application/octet-stream`，该头是 API 资产端点重定向到文件（而非返回 JSON 元数据）的必要条件。
- **`download` 子命令**：只下载并校验固件、不写 flash，状态文件带 `dry_run="true"` 与 `verified` 字段，可用于在设备上验证下载/续传/校验链路。
- **版本方向判定**：检测结果新增 `version.relation`（`newer` / `same` / `older` / `unknown`），目标版本更低时默认拒绝执行升级，需 `--force` 才会继续。

## [2.4.0] - 2026-11-10

> 发布标签 `v2.4.0`，安装包 `luci-app-online-upgrade-2.4.0-r1_<arch>.apk`。标签、Release 标题与产物版本均由 `Makefile` 的 `PKG_VERSION` / `PKG_RELEASE` 派生，Release 正文自动同步自本条目；CI 在发布前校验安装包文件名版本一致。

### Added

- **下载任务管理（开始 / 暂停 / 继续 / 取消 / 删除历史任务）**：新增 `taskctl` 模块，提供跨进程控制文件 `/tmp/online-upgrade-control.json` 与持久化历史 `/root/.online-upgrade-tasks.json`（最多 30 条，重启不丢）。控制指令由下载进程的 Tokio 任务轮询后经 `tokio::sync::watch` 广播给每个分块 Worker；暂停在分块边界生效，不悬挂 HTTP 连接，继续时从 `.parts.json` 断点续传。新增 `download / pause / resume / cancel / tasks / task-delete <id> [--force]` 子命令，rpcd 增加 `start_download` 等 6 个方法与 LuCI「下载任务管理」卡片。删除历史任务时若已无「已完成」记录，会一并清理 `/tmp/firmware.img.gz` 及 `.ts` / `.parts.json`。
- **慢速保护（自动停止并抛出原因）**：每秒采样实测吞吐，连续低于 `dl_min_speed_kb`（默认 32 KB/s）达 `dl_slow_window_sec`（默认 15 秒）即终止下载，状态文件、日志、任务历史三处输出具体原因（平均速度、阈值、观测窗口、当前线路）并列出可切换节点；`dl_slow_grace_sec`（默认 10 秒）覆盖 TLS 握手 / TCP 慢启动，`dl_min_speed_kb=0` 可关闭保护。停止属于任务级终止，**不触发**线路回退，断点续传记录保留。进度文案同时显示实时速度。
- **加速节点实测更新**：`github.rs` 新增 `MIRRORS`，前端快捷按钮由 3 个扩充到 7 个已实测可用节点（`gh.acg2.mom`、`ghfast.top`、`ghproxy.net`、`gh-proxy.com`、`ghproxy.imciel.com`、`ghproxy.monkeyray.net`、`ghproxy.vip`），移除不再解析的 `github.moeyy.xyz`。2026-11-10 逐个验证均返回同一份 709 字节文件内容。

### Changed

- **下载错误分类**：`downloader::download` 现在返回 `DownloadError`（`Stopped(StopReason)` / `Other(String)`），区分用户取消、慢速保护与线路级网络失败；只有后者才会回退到 GitHub API 资产直链，避免把「用户点了取消」当成线路故障静默换源重下。
- **Tokio 原生并发控制**：Cargo 启用 `tokio/sync`，数据块循环用 `tokio::select!` 同时等待响应流与 `watch::changed()`（cancel-safe），停滞看门狗统一使用 UCI 的 `dl_stall_sec`，`Mutex` 中毒改用 `into_inner()` 恢复而非 `unwrap()`。
- **静态资源缓存版本**：`PKG_VERSION` / `Cargo.toml` / `Cargo.lock` / `main.ut` 的 `?v=` 同步到 `2.4.0`。
- **Release 标签与产物版本统一**：CI 不再用 `v2.0.<github.run_number>` 作为标签（曾出现标签 `v2.0.17` 却挂载 `2.3.2-r1` 安装包的情况），改由 `verify` 任务输出 `PKG_VERSION` / `PKG_RELEASE`，发布标签固定为 `v<PKG_VERSION>`、标题同步；发布前逐个校验安装包文件名前缀，重复构建时先清理同名旧产物再上传，Release 正文由 `CHANGELOG.md` 对应版本段落自动生成。

### Fixed

- **watcher 初始化竞态**：控制文件轮询的基线 seq 若在异步任务内部读取，可能与启动后立即写入的暂停 / 取消命令竞争，导致该命令被当成基线而永不生效。现在在 `spawn` 之前同步读取基线；`taskctl::tests::watcher_publishes_commands` 覆盖该场景。
- **预分配文件被截断**：`File::options().create(true)` 未声明 truncate 行为，clippy 要求显式指定；断点续传必须保留已写入分块，现显式 `.truncate(false)`。
- **新版 Rust 1.93 clippy 门禁**：顺带修复基线代码在新 lint 下的告警（`explicit_auto_deref`、`useless_format`、`doc_lazy_continuation`、`vec_init_then_push`、`manual_is_multiple_of`、`invalid_regex` 测试），`cargo clippy --all-targets -- -D warnings` 恢复全绿。

## [2.3.2] - 2026-11-09

### Changed

- **Hero 头部横幅全端瘦身**：PC 端压缩卡片内边距（`28px 36px` → `16px 28px`）、元素间距、标题/描述/徽章字号与插画尺寸（`380px` → `300px`、最大高度 `160px` → `118px`），横幅实测高度由 224.7px 降至 176.6px（-21%），首屏可多露出一行功能卡片。
- **平板不再把 Hero 拆成上下两栏**：`992px` 断点原本改为 `flex-direction: column` 并将插画整幅下移，横幅被撑到 398.7px；现在保持横向双栏、仅把插画收窄至 220px，高度降至 175.1px（-56%）。
- **手机端 Hero 改为紧凑头部（本次重点）**：`768px` 以下隐藏 460×170 装饰 SVG（窄屏比例失真且纯占高度）、取消三个特性徽章的纵向堆叠改为横向紧凑徽章、内边距与字号整体收敛，并新增 `380px` 以下超小屏微调；描述文案完整保留、不做截断，仍遵循「无截断文本排版」。Chromium 无头实测：375×812 下横幅由 421px 降至 198.8px（-53%），320×700 下由 441.8px 降至 198.8px（-55%）；「固件状态」卡片顶部从 449px 上移到 216.8px，首屏无需滚动即可看到完整操作按钮与四项状态指标。
- **静态资源缓存版本同步**：`style.css?v=` / `app.js?v=` 随 `PKG_VERSION` 提升到 `2.3.2`（`Makefile` / `Cargo.toml` / `Cargo.lock` 同步），避免升级后浏览器继续使用旧样式；CI 一致性校验要求四处版本相同。

## [2.3.1] - 2026-11-09

### Fixed

- **自用 SNAPSHOT 固件因取不到版本号被挡住升级**：`DISTRIB_RELEASE` 字面是 `SNAPSHOT`，旧实现只认这一处，解析不出本机版本，版本方向恒为 `unknown`，界面只给「当前固件版本无法解析（SNAPSHOT），Release 版本 vX，请确认后升级」，把自用构建的设备挡在升级门外。现在本机版本按可信度逐级探测（构建写入的版本文件 → `DISTRIB_VERSION` / `DISTRIB_RELEASE` / os-release `VERSION_ID` → `DISTRIB_DESCRIPTION` / `DISTRIB_REVISION` / `BUILD_ID` / `/etc/openwrt_version` → `base-files` 包版本 → 固件构建时间），并把命中来源随结果返回（`local` / `local_source` / `local_source_text` / `local_confidence`）；判定区分 `decidable`、`suspect`、`incomparable` 三态，确实无法比较时不再阻断，而是按「将升级到该发布版本」放行并说明原因，机型匹配、架构匹配与 SHA-256 校验照旧生效，只有降级才要求二次确认。
- **同版本仍提示「有新版本」并把普通升级当主操作**：`relation == same` 且 Release 因重新构建而更新时间变化时，旧逻辑给出 `has_update=true`，界面显示「有新版本」并摆出普通升级按钮，容易被误当成升级。现在同版本一律 `has_update=false`，文案写明「已是最新（同版本）」；前端不显示「有新版本」角标、不展示普通升级按钮，只保留手动点击的「同版本重装（强制升级）」；后端在不带 `--force` 时同样拒绝同版本。降级需确认、无法比较放行的口径不变。
- **构建时间与普通发布号混比得出错误方向**：自用构建只能拿固件构建时间当版本时，旧实现把 `26.11.07` 直接和 `24.10.0` 这类发布号按数字比较（`26 > 24`），把本可升级的新 Release 判成「低于当前」而拒绝升级，首段数字更大的老发布则会被误判成可升级。现在先确认目标本身是日期型标签（`YY.MM.DD` / `YYYY.MM.DD`，且月日合法），只有日期型目标才用构建时间比较并按目标年份位数对齐；目标不是日期形态时不比较，落到 `incomparable` 按「将升级到该发布版本」放行并说明原因。
- **按钮的 `display:none` 被样式里的 `!important` 压过**：`.ou-container .ou-btn { display: inline-flex !important }` 使内联 `display:none` 失效，同版本场景下普通升级按钮仍然可见。现在改用 `is-hidden` 类配合 `display:none !important`，模板初始 class 与 `showBtn()` 同步切换，按钮显隐与判定状态保持一致。
