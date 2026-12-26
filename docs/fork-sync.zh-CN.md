# 与桌面上游同步，同时保留本地 UI

## 两条更新来源

- `origin`：当前用户 fork，`2856754968/pi-agent-desktop`。本地开发分支为 `develop`，远程推送只能到 `origin/develop`。
- `upstream`：桌面上游，`abcwyc/pi-agent-desktop`。功能修复和桌面版本从这里合入。
- pi-web / Pi SDK 的组件更新是另一层；现有 `component-updates.yml` 处理的是这一层，
  不代替与桌面上游的同步。它目前需要手动触发，不会自动完成本 fork 的 UI 整合。

不要通过重置 fork 到 upstream 的方式更新，也不要让安装器覆盖自定义版本。
保持 upstream 的提交祖先关系，之后 Git 才能只合并新增的修改。

## 同步桌面 0.9.7

合入 `abcwyc/pi-agent-desktop` 的 v0.9.7（`b065b313f`），保留 pi-web 0.22.2 和 Pi SDK 1.11.0。聊天支持文档附件、用户指定的只读目录和失败回复重试。发送与重试共用本地投递状态和草稿恢复逻辑，保留思考滑块、首页用量与消息动效。

会话搜索沿用多关键词匹配和侧聊边界，单文件扫描上限调整为 64 MiB。最近 500 个会话以外，缓存不足时停止继续扫描并标记结果不完整。

## 同步桌面 0.9.5

合入 `abcwyc/pi-agent-desktop` 的 v0.9.5（`87bd04437`），保留 pi-web 0.22.2 和 Pi SDK 1.10.0。侧栏支持拖动项目调整顺序，沿用本地项目别名和活动筛选。筛选期间禁用拖动，悬停展开的侧栏保持可交互。

自动压缩、自动重试和队列投递模式移至设置中的 Agent 行为分区。会话菜单保留手动压缩，跳回最新消息后继续跟随流式输出。设置、作品和非英文语言包按需加载，保留本地翻译、韩语和俄语支持。

## 同步桌面 0.9.4

合入 `abcwyc/pi-agent-desktop` 的 v0.9.4（`86f2a7589`）。文件查看器通过 `fileLanguage` 识别语言，保留 Markdown 元数据预览和编辑权限检查。设置面板在更新安装期间禁止关闭，平时关闭仍会检查未保存的草稿。

桌面进程启动时接管原生接口令牌，终端沿用用户的 Node 路径优先级。保留 Windows x64 测试构建和独立的内置 Node 版本配置。差异检查以本地已合入的 pi-web v0.22.2（`a2d252698`）为基线。

## 同步桌面 0.9.3

合入 `abcwyc/pi-agent-desktop` 的 v0.9.3（`1aa068001`）。桌面启动时，身份探测无需等待 Pi SDK 加载。调度器和 SDK 预加载延后 3 秒启动，提前收到请求的路由仍可按需加载 SDK。

配置目录由 `lib/agent-dir.ts` 统一解析，沿用 Windows 路径兼容测试。安装包使用 SDK 自带的 bundle，额外保留扩展页脚读取 Git 分支用的 `core/footer-data-provider.js`、`utils/fs-watch.js` 和 `utils/wsl.js`。`scripts/sdk-bundle.test.mjs` 在裁剪后导入该模块，防止后续更新遗漏运行时依赖。Pi SDK 仍为 1.10.0，pi-web 仍为 0.22.2。

## 同步桌面 0.9.2

合入 `abcwyc/pi-agent-desktop` 的 v0.9.2（`f8521dfbf`），保留 pi-web 0.22.2 和 Pi SDK 1.10.0。
终端可在右侧和底部之间移动，同目录的多个终端仍按序号区分。关闭右侧标签时，只在右侧可见的标签中选择下一个。
模型列表和默认模型沿用项目感知的共享运行时，创建运行时统一经过 `createAppModelRuntime()`，按上游规则排除 Google AI Ultra。
错误报告与使用情况沿用上游的默认开启设置，可在「设置 → 常规 → 隐私」关闭，也可用 `PI_WEB_TELEMETRY=0` 禁用。

## 同步 pi-web 0.22.2

从 `agegr/pi-web` 的 v0.21.0 合入 v0.22.2（`a2d252698`），Pi SDK 更新到 1.10.0，桌面版本保留 0.9.1。会话重连和扩展页眉页脚接入桌面版的 `useAgentSession` 与 `rpc-manager`。项目菜单的批量归档沿用上游的会话筛选，保留正在运行、当前选中、未读和置顶的会话。

桌面版保留原有的项目树、消息复制、滚动条对齐和主题。同步文档中以 `pi-web/` 开头的文件路径指向上游源码。Windows 打包时，工作树目录使用已解析的仓库绝对路径和规范化后缀，避免 Next.js 把整个仓库追踪进 standalone。

## 同步桌面 0.8.9

合入桌面上游 `v0.8.9`（`244cc42f`）。聊天草稿按会话独立存储，保留本 fork 的命令草稿保护和文本附件恢复。接入会话置顶与归档的磁盘持久化、后台空闲连接释放、文件预览恢复及 Linux 桌面图片粘贴回退。项目归档沿用本 fork 的磁盘偏好存储，全文搜索沿用已有的增量缓存。

桌面版本更新至 0.8.9，pi-web 处于 0.20.0，Pi SDK 处于 1.7.0。CSS 基线仍对应当前集成的 pi-web。

## 同步桌面上游 `41d75faf`

合入桌面 `v0.8.8` 之后的 3 个上游提交。新的模型运行时会等待 SDK 在加载扩展时启动的后台刷新完成，避免刚刷新的模型目录暂时缺项。Homebrew Cask 同步到 0.8.8。

## 同步桌面 0.8.8

合入桌面上游 `v0.8.8`（`2294e648`），更新桌面发布配置和组件清单。通知在各自的退出动画结束后移除，快速关闭多条通知时也能完整播放每条动画。`develop` 沿用已集成的 pi-web 0.20.0 和 Pi SDK 1.7.0。

## 同步桌面上游 `fcba6653`

同步桌面上游的 Pi SDK 1.7.0 合并提交。当前分支已使用同一 SDK 版本，并通过 `/api/notices` 提供逐项通知设置。此次同步记录上游历史，保留现有通知路由、设置界面和测试。

## 同步桌面上游 `c2081d96`

在已合入 pi-web v0.20.0 的基础上，同步桌面上游 `79d74598..c2081d96`。会话标题生成在接口明确拒绝 `effort: "none"` 时，优先用会话当前的思考等级重试，或选用模型支持的下一个档位。模型配置测试也会识别这类拒绝，避免将档位拒绝当作连接失败。

Next.js 16.4.6 和会话 JSON 压缩由 Next.js 统一处理的修复已随 pi-web 合入。合并沿用现有路由实现和压缩回归测试。

## 合入 v0.8.7 之后的上游 main

合入 `upstream/main` 的 `79d74598`（v0.8.7 之后的 23 个提交）。桌面版本仍为
0.8.7，Pi SDK 仍为 1.5.2。接入 `chart` 围栏、图表和预览错误反馈、工具步骤
分组与思考显示开关、模型思考等级探测，以及应用更新缓存刷新。新增图表依赖
`diagrammatic@0.0.4`。

消息渲染的导入冲突同时保留了本地聊天动效、编辑差异解析和上游步骤显示逻辑。
Claude 主题、首页、思考滑块及 Windows 安装包的 Node 26.13.0 固定配置均保留。
两份基础 CSS 与既有基线一致。

依赖检查、TypeScript、lint、drift 和 91 项菜单／CSS／发布与 fork 边界测试通过。
完整测试 4351 项，4285 通过、56 跳过、10 失败，10 项均在纯上游 `79d74598`、
相同 Windows 环境与依赖下复现。Chrome 通过选项菜单、首页、聊天动效、流式预览、
会话删除和侧栏菜单定位回归。隔离的 `desktop:prepare` 和 `desktop:verify` 通过，
覆盖资源扫描、Bedrock、Code mode 沙箱和实际终端。

## 同步桌面 0.8.7

三方合并桌面上游 `v0.8.7`（`13d3efad`），桌面版本更新为 0.8.7，应用包仍为
0.15.0，Pi SDK 仍为 1.5.2，npm 锁文件沿用现有版本。接入插件市场、长文本粘贴
附件、输入历史恢复图片、llama.cpp 和自定义供应商显示名称，以及模型测试、项目
信任、设置文件兼容性和登录流程修复。采用上游的新版 π. 图标。

保留 Claude 主题、首页与像素伙伴、思考滑块、聊天动效及项目偏好持久化。唯一的
文本冲突位于 `package.json` 的 `test:e2e`，合并后入口包含本地剪贴板、文件链接
和上游插件市场回归。两份基础 CSS 的哈希与现有 pi-web 基线一致。

依赖检查、TypeScript、lint、drift、菜单一致性与 CSS 基线检查通过。完整测试
4275 项，4211 通过、54 跳过、10 失败。10 项均在纯上游 `13d3efad`、相同 Node
与依赖下复现。针对输入框、模型设置、附件、插件发现及 fork 边界的 199 项测试中，
198 通过、1 跳过。Chrome 通过长文本粘贴、插件市场、选项菜单、首页、聊天动效、
发送队列、流式预览、文件面板和设置控件回归。隔离的 `desktop:prepare` 与
`desktop:verify` 通过，覆盖资源扫描、Bedrock、Code mode 沙箱和打包终端。
本次更新本地源码，桌面资源用于验证，未生成原生安装包或推送远程。

## 同步桌面 0.8.6

以保留祖先关系的三方合并接入 `v0.8.6`（`efdab6b7`），桌面版本更新为
0.8.6；应用包保持 0.15.0，Pi SDK 保持 1.5.2，npm 锁文件没有变化。
接入任务日历、作品渐进预览与主题变量、预览填入后续问题的桥接，以及
异步引用发送竞态、设置加载竞态、关闭面板 inert 和触屏点击区域修复。
预览中的 `sendPrompt` 只填入当前会话输入框，不直接发送；渐进帧仍禁用
页面脚本与网络，完成后切换到独立最终帧。

保留 Claude 主题、首页与像素伙伴、思考滑块、聊天动效、项目名称／归档
磁盘持久化、本地 Node 优先级和 v0.8.5 的打包文档误报修复。发送动画捕获
移入上游 `submitResolvedMessage` 的获准发送回调，避免异步失效提交触发动效。
49 项输入框测试通过，补充动画只捕获实际获准发送的断言；跨 VM Promise
测试先等待 Send 取得共享 gate，再竞争 steer／follow-up，不依赖单次微任务。
项目选择器组合本地自定义名称与上游翻译；E2E 入口保留本地复制／文件链接
检查，并接入上游流式预览回归。

验证：依赖检查、TypeScript、lint、drift、菜单一致性与基础 CSS 保护通过。
完整测试 4245 项：4182 通过、53 跳过、10 失败；这 10 项均在干净
`efdab6b7`、相同 Node 和依赖下复现，仍为 Windows junction／符号链接、
ESM 盘符路径、HTTP file URL、relay 上限和只读目录权限问题，未放宽断言。
最终 139 项相关测试全通过。选项菜单、首页、聊天动效、发送队列、流式预览
和文件面板真实浏览器回归通过；动效首轮 480ms 淡入时间窗失败，单独重跑
浅深主题与 1280/390/320px 全通过。`desktop:prepare` 与 `desktop:verify`
通过，含最终资源扫描、Bedrock、Code mode 沙箱和真实终端启动。
本次仅更新本地源码与隔离桌面资源，未推送 v0.8.6 或生成原生安装包。

## 同步桌面 0.8.5

以保留祖先关系的三方合并接入 `v0.8.5`（`967df692`），桌面版本更新为
0.8.5；应用包保持 0.15.0，Pi SDK 保持 1.5.2，npm 锁文件没有变化。
接入设置页左侧导航、部分模型发现失败时保留成功结果、项目路径悬停提示、
项目菜单限高滚动、子代理默认折叠及 Fork 独立行，以及打包产物清理与检查。

保留 Claude 主题、首页与像素伙伴、思考滑块、聊天动效、项目重命名和归档
磁盘持久化，以及本地 Node 优先级。侧栏树构造采用上游拆出的
`lib/sidebar-session-nodes.ts`，将后代活跃时间排序迁入该模块；子代理和侧聊
活动提升所属会话，Fork 按新版规则独立排序。补充嵌套活动排序回归，浏览器
回归同步验证 Fork 独立行，未恢复旧树构造函数。

TypeScript、lint、drift、菜单一致性与基础 CSS 检查通过。完整测试 4194 项：
4133 通过、51 跳过、10 失败。10 项均在干净 `967df692`、相同 Node 与依赖
下复现，涉及 Windows junction／符号链接、Windows ESM 路径、HTTP file URL
样例、relay 连接上限及只读目录权限。未删除、跳过或放宽这些断言。
选项菜单、首页、聊天动效、侧栏排序和七个设置分区的真实浏览器回归通过，
覆盖浅深主题、1280/390/320px（侧栏排序为 1280/390px）。

本地隔离打包发现上游新增 payload 扫描将 Next.js 环境变量文档的 PEM 格式
示例误报为私钥。仅将该文档的精确路径加入既有标记白名单，保留独立的
`private-key-material` 检查；17 项针对性测试通过，覆盖同路径真实密钥仍被
拒绝，修改后的扫描器 lint 通过。最终 168 项相关回归全部通过。
`desktop:prepare` 与 `desktop:verify` 通过，含最终资源扫描、Bedrock 导入、
Code mode 沙箱自检和真实终端启动；仅打包子进程使用临时用户目录。
本次更新本地源码与隔离桌面资源，未生成／安装原生安装包，未推送远程。

## 同步桌面 0.8.4

以保留祖先关系的三方合并接入 `v0.8.4`（`7f2b14c5`），无文本冲突。
桌面版本更新为 0.8.4，应用包保持 0.15.0，内置 Pi SDK 八个包统一固定为
1.5.2。接入全宽 General 设置、日常与高级设置分组、更新摘要、设置中的
添加供应商弹层裁剪修复、侧栏长时间文字与标题重叠修复，以及原生窗口主题同步。
聊天内容宽度下限调整为 640，默认仍为 820；缺失存储值不会再误用最小宽度。

保留 Claude 主题、首页与像素伙伴、思考滑块、聊天动效、项目重命名与归档
磁盘持久化、Windows／sandbox 文件链接和代理超时。ChatWindow、AppShell
及提问导航条没有改动；基础 globals.css 与 settings.css 保持不变。

TypeScript、lint、drift、菜单一致性及 CSS 基线通过。完整测试 4166 项，
4105 通过、51 跳过、10 失败；10 项均在干净 `7f2b14c5`、相同 Node 与依赖
下复现，仍为既有 Windows junction／符号链接、Windows ESM 路径、HTTP
file URL 样例、relay 连接上限及目录权限测试。未删除或放宽断言。
选项控件、首页和聊天动效浏览器回归覆盖浅深主题与 1280/390/320px；动效
淡入时间断言首轮偶发失败，单独重跑通过。`desktop:prepare` 和
`desktop:verify` 通过，含 Code mode 沙箱、Bedrock 导入与真实终端。
仅打包子进程使用临时 USERPROFILE／PI_AGENT_HOME／PI_CODING_AGENT_DIR；
普通测试及浏览器使用正常用户环境，避免改变可信目录判定与 Edge 路径解析。

## 同步桌面 0.8.3

以三方合并接入桌面上游 `v0.8.3`（`3340d84c`），保留此前合入的
0.15 开发分支及代理分支祖先关系。桌面版本更新为 0.8.3，应用包保持
0.15.0，内置 Pi SDK 的八个包统一固定到 1.5.1。

接入 Projects 分组折叠及活动项目计数、provider sandbox 本地文件链接、
SDK 原生会话导出、应用图标和上游发布流程修复。保留 Claude 主题、首页与
像素伙伴、思考滑块、聊天动效、项目重命名与归档的磁盘持久化。
Markdown URL 转换同时保留 Windows 盘符处理与 sandbox 别名校验；
代理只初始化一次，继续使用 CONNECT、两秒地址族连接等待和用户 HTTP 超时。
代理回归同时验证隧道目标、内部请求及关闭代理后的请求不再经过代理。

TypeScript、lint、drift、菜单与基础 CSS 检查通过。选项控件、首页及聊天动效
浏览器回归覆盖浅深主题与 1280/390/320px，全部通过。完整测试 4162 项：
4101 通过、51 跳过、10 失败。10 项失败均在干净的 `3340d84c`、相同 Node
和依赖下复现，涉及 Windows junction／符号链接、Windows ESM 路径、
HTTP dispatcher 的 file URL 样例、relay 连接上限与只读目录权限；未修改断言。
`desktop:prepare` 的隔离构建及 `desktop:verify` 通过，包含 Bedrock 导入、
Code mode 沙箱自检及真实 shell 终端。Windows 构建需为子进程设置临时
`USERPROFILE`、`PI_AGENT_HOME` 和 `PI_CODING_AGENT_DIR`，避免文件追踪扫描
真实 Chrome 用户目录而被锁文件阻断；不修改用户全局环境或应用配置。
本次仅更新本地源码，未推送远程，未生成或安装原生安装包。

## 同步上游 0.15 开发分支（2026-11-10）

用户明确选择合并尚未进入上游 main 的开发代码。合入
`claude/upstream-v015-ui-port` 的 `e1daa2e4`（包含 `merge-upstream-v015`
与 `project-deep-checkup-933dbb`）及 `claude/analyze-three-issues-1ee976`
的 `0b9fac8d`，保持所有源分支的提交祖先关系。应用包版本为 0.15.0，
Pi SDK 保持 1.5.0。包括右侧侧聊、扩展对话框、模型端点覆盖、文件预览、
设置界面与 HTTP 代理功能。

保留本地主题、首页与像素伙伴、思考滑块、聊天动效、项目重命名、源码行号链接
和编号 edit diff。冲突中组合文件预览与本地初始行定位、响应式 diff 与编号解析、
项目置顶/删除入口与重命名；代理重新配置复用 CONNECT 隧道和已有 HTTP 超时。
Windows 链接统一使用上游 remark 阶段转换，避免把原始 HTML 中的盘符链接
也转成 file 链接；本地链接测试补齐真实渲染器使用的 remark + rehype 两阶段。
代理夹具支持 CONNECT，并断言隧道目标和内部请求，未移除超时保护。

TypeScript、lint、drift、69 项菜单/CSS/定制保护检查通过。浏览器选项菜单、
首页和聊天动效覆盖浅深主题与 1280/390/320px；源码链接覆盖分页和重复跳转。
Markdown、源码链接和代理集成的 49 项针对性测试通过。
完整测试中的 10 项上游问题已在干净 `e1daa2e4`、相同 Node 和依赖下复现：
Git diff junction、models.json 两项符号链接、技能内容符号链接、两项 hook
测试的 Windows ESM 路径、extension-ui-theme 的 Windows ESM 路径、
http-dispatcher 的 file URL 样例、relay 连接上限、只读目录权限测试。
未删除、跳过或降低这些断言。`desktop:prepare` 的隔离生产构建通过，
`desktop:verify` 的 Code mode 自检、Bedrock 导入与真实终端启动通过。
独立工作区保留用于检查，当前操作未推送远程，未生成或安装原生安装包。

## 同步桌面 0.8.2

以保留祖先关系的三方合并接入 `upstream/main` 的 `0a1c79e`（v0.8.2），
内置 Pi SDK 从 1.4.0 更新为 1.5.0。接入端到端加密远程中继、项目与会话归档、
可选自动命名、侧栏与会话加载优化。自动命名保持默认关闭。

保留 Claude 主题、统一选项菜单、首页用量与小螃蟹、思考滑块、项目重命名、
聊天动效、Windows 本地文件行号链接和完整内容复制修复。新项目归档的侧栏与
AppShell 入口共用既有磁盘偏好存储，保持跨端口、重启后的持久化；仅归档组
展开状态保存在浏览器。继续不挂载 NewSessionWelcome，不恢复无用项目活动函数。
基础 CSS 维持 pi-web `6fcd7d4`，请求安全边界按新增结构漂移上调为 medium。

验证：完整测试 3365 项，3319 通过、45 跳过、1 失败。剩余失败为
`lib/relay/connector.test.mjs` 的 unauthenticated phones 上限测试，干净上游
`0a1c79e` 在相同 Node、依赖与主机条件下同样为 19/20 通过并报 closed by desktop。
未跳过或修改该测试。TypeScript、lint、drift、菜单一致性及选项菜单、首页、
聊天动效、复制、文件链接浏览器回归通过。`desktop:prepare` 和 `desktop:verify`
通过，包含打包后的 Code mode 自检与真实 shell 终端验证。

云构建使用 `desktop-test-build.yml` 在 `develop` 上生成测试安装包，不创建 Release。

## 同步桌面 0.8.0

本地 `develop` 以三方合并接入桌面上游 `v0.8.0`（`9d1ca6d`），保留提交祖先关系。
接入作品库的产出／过程文件分类、收藏筛选、右键操作和可调整列表宽度，
不再列出已删除的文件，并在对话文件记录中说明文件已不存在；同时接入 Chats 折叠
状态的 hydration 修复，以及字号、字重和交互时长等主题变量整理。

冲突整合保留 Claude 主题、首页用量与小螃蟹、思考等级滑块、上下文百分比、
项目自定义名称和消息动效。依照既有首页设计与去除新会话品牌头部的边界，
不挂载上游新增的 NewSessionWelcome；仍使用定制首页。保留已删除的侧栏旧项目
活动辅助函数的删除，避免上游样式整理将无用代码带回。首页图表颜色移入主题
变量，符合上游新增的内联样式检查，配色不变。

Pi SDK 与 npm 依赖没有变化，基础 CSS 继续保持 pi-web `6fcd7d4` 基线。
验证：完整测试 3228 项（3186 通过、42 按原条件跳过、0 失败）；TypeScript、lint、
drift、菜单一致性、基础 CSS 与新增内联样式检查通过。真实浏览器选项菜单、首页、
聊天动效在深浅主题及 1280／390／320px 通过。未构建、安装原生桌面程序或推送远程。

## 同步桌面 0.7.10

本地 `develop` 以三方合并方式接入桌面上游 `v0.7.10`（`9c5b486`），保留提交祖先关系。
接入跨会话作品库及文件产出索引、会话切换加载优化、图片提示清理、草稿清空，以及
Windows 单实例、窗口拖动、WebView2 恢复和保留设置的缓存清理修复。

冲突整合保留 Claude 主题、首页用量与小螃蟹、思考等级滑块和消息动效，
并将上游 `onClearDraft`、图片显示投影与聊天 Shell 提示接到现有组件。
`lib/artifact-index.test.mjs` 使用显式项目根目录验证显示路径，避免 Windows 临时目录
位于用户 home、POSIX 临时目录通常位于 home 外造成的绝对路径假设；生产显示规则不变。
Pi SDK 与 npm 依赖没有变更，复用现有锁文件；pi-web 两份基础 CSS 保持原基线。

验证：完整测试 3219 项（3177 通过、42 按原条件跳过、0 失败）；TypeScript、lint、
drift、菜单一致性、CSS 基线和 71 项定制保护检查通过。真实浏览器选项菜单、首页与
聊天动效在深浅主题、1280/390/320px 通过。动效测试改用可在最窄输入框完整显示的短文案
验证光标位移，避免换行滚动触发原生光标回退；淡入截图移到时序断言之后，避免截图
耗时占用 480ms 淡入窗口。生产动效保持不变。本次没有构建或安装原生桌面程序。

以下较早的同步记录与示例中的仓库、分支仅供历史参考；当前 Git remote 和上述推送限制优先。

## 本次整合

2026-10-19 基于桌面 `0.7.4` / `3b6a877`，内置 Pi SDK `1.3.0`。
原有未提交修改完整保存为本地备份分支 `codex/backup-ui-before-sync-20261019`。
PR 分支 `codex/sync-desktop-ui-0.7.4` 从最新远端建立，把备份中的定制通过三方比较
应用在最新代码上，最后提交一个整合 commit；主分支未重写。

保留远端的新聊天空间隔离、项目时间线和分页、附件选择修复、OAuth、安全修复、
平台设置样式和组件拆分。设置菜单、项目菜单、项目切换及会话补全继续使用拆出的
组件，本地样式和键盘导航接到新组件上，不把旧 JSX 整块搬回去。

本地必须保留：

- 中性主题、统一菜单组件、4px 行间距、选中 / 悬停 / 键盘焦点和禁用状态。
- 推理级别与 Config 分别提供入口；Config 保留名称下方的说明和勾选状态。
- 圆形发送按钮与输入框底部圆角同心，换行后仍保持同心，触屏大小同步变化。
- 顶部操作靠近窗口右侧；业务菜单不恢复为系统原生菜单。
- `userHome()` 在运行时解析目录，保留 Windows 文件追踪内存修复。

所有定制样式仍放在 `app/native-theme.css`。`app/globals.css` 和
`app/settings.css` 保持 pi-web 基线。新加入的原生选项框改用 `AppSelect` 或
`AppCombobox`；不要只处理 Git 标出的冲突，新文件同样需要检查。

## 以后每次同步

以下命令用于已提交定制、工作区干净时，在 PowerShell 执行：

```powershell
git fetch --no-tags origin main
git fetch --no-tags upstream main
git switch -c codex/sync-desktop-next origin/main
$syncBase = git merge-base HEAD upstream/main
git log --oneline HEAD..upstream/main
git diff --name-only $syncBase upstream/main
git merge --no-commit upstream/main
```

如有未提交修改，先检查并提交到本地备份分支，包括新组件和测试；不要 `reset --hard`，
不要遗漏未跟踪文件。已有同名同步分支时使用新的分支名。

逐文件处理冲突：保留上游运行时和拆分结构，把定制重接到实际的新入口。尤其检查
`ChatInput`、`AppShell`、侧栏、拆出的菜单、主题、依赖锁和测试。不要批量选 ours / theirs。
依赖升级保留锁定版本，合并 Radix 依赖后运行 `npm install`；Tauri npm / Cargo 的
major/minor 配对由发布测试检查。不要通过重新解析全部 caret 版本解决锁文件冲突。

```powershell
npm ci
npm test -- --test-timeout=60000
npx tsc --noEmit
npm run lint
node scripts/upstream-css-baseline.mjs update 6fcd7d4
npm run drift
node e2e/option-controls.mjs
$env:PI_WEB_DESKTOP_BUILD = '1'
npm run build
Remove-Item Env:PI_WEB_DESKTOP_BUILD
git diff --check
git add --all
git commit
git push -u origin HEAD
gh pr create --repo martin666888/pi-agent-desktop --base main
```

`6fcd7d4` 是当前 pi-web 样式基线，不是桌面版本；只有同时更新 pi-web 时才换成
新的真实 pi-web 引用，不能用桌面上游提交来掩盖样式漂移。生产构建使用隔离的
`.next-desktop`，不会污染开发目录，也不覆盖正在运行的 exe 或资源。
Windows 使用 Node 22.19 以上版本。测试命令使用双引号 glob，避免 cmd 把单引号
当作文件名的一部分而静默执行 0 项测试；并发限制为 4，避免同时启动大量 SDK 测试进程。

最后在 PR 写明测试结果、上游已有或平台特有的失败，以及深浅主题、窄窗口、附件选择、
新聊天模式、菜单和多行输入框的检查结果。自动检查失败时查明原因，不通过跳过测试
或降低边界风险等级来制造通过结果。PR 合并后再把本地主分支快进到 `origin/main`。

完整菜单规范见 [ui-menu-audit.md](ui-menu-audit.md)，既有桌面设计边界见
[ownership-boundaries.md](ownership-boundaries.md) 和 [agents/fork-ui.md](agents/fork-ui.md)。

## 本次验证记录

- Node 22：全部组件、hooks、维护脚本和本次更新相关运行时共 1024 项，1015 项通过，
  9 项按原有条件跳过，0 项失败；新增同步分类 CLI 回归及样式 / tracing 边界检查另外通过。
- TypeScript、lint、隔离 standalone 生产构建、样式基线与 drift 检查通过。
- 真实组件在深浅主题 × 1280 / 390 / 320px 验证菜单行距、选中与悬停、键盘、
  IME、空值、长列表滚动、新 worktree 建议与创建，以及多行输入框同心圆角。
- Windows 全量测试仍不通过，不能声称全量绿灯。对剩余失败涉及的同一组测试，在相同
  Node / 依赖 / 权限下比较干净 `3b6a877` 副本与整合代码：上游 48 项失败，整合后
  26 项失败，整合代码的失败名称均在上游失败集合内。主要为文件符号链接权限、
  SDK / 子进程清理时的 `EBUSY`、Windows 路径及 npm 子进程兼容问题；完整运行另有
  SDK 测试的活跃句柄阻止退出。没有跳过这些测试或放宽生产代码来制造通过结果。
- 原始日志、对照结果和截图位于忽略的 `test-results/`，不会进入提交。Linux 完整测试
  与原生桌面 shell 由 PR 的现有 CI 继续验证，macOS 原生改动未在此 Windows 主机运行。
