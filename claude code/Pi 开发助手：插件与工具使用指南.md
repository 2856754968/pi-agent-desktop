# Pi 开发助手：插件与工具使用指南

本文面向团队成员，介绍 Pi 开发助手的常用插件、代码分析工具和 WMS 页面生成技能，涵盖功能定位、适用场景、安装配置及基本使用流程。建议结合项目技术栈和个人工作需要选择安装。



> 插件功能和安装要求以各项目当前版本的说明为准；安装命令默认获取当时可用的版本。
> 
> 



[Pi 官网和安装地址](https://pi.dev/)

## 一、重点推荐



建议优先关注以下插件与工具组合，分别支持外部资料检索、长内容处理、项目知识积累、实施方案评审、模型接入及工具协作。



### 1\. pi\-web\-access：网络检索与资料读取



支持搜索网页、读取链接内容，也能处理 PDF、视频等资料。适合查询最新技术信息、阅读产品文档和分析用户提供的链接。



```Bash
pi install npm:pi-web-access
```



安装后可直接让 Pi 搜索或阅读链接。具体可用功能取决于搜索或内容服务的配置，部分服务需要认证或收费。



### 2\. context\-mode：长内容处理与上下文管理



处理长日志、大文档和大量命令输出时，可以先提取需要的信息并建立索引，再按需搜索。适合排查构建错误、分析大文件和长时间开发任务。



```Bash
pi install npm:context-mode
```



当前安装版本要求 Node\.js **24\.15\.0 或更高版本**；Windows 还需要 Git for Windows。



### 3\. pi\-hermes\-memory：持久记忆与历史检索



提供持久记忆、历史会话搜索和可复用技能。可以记录个人偏好、项目约定和排查经验，后续任务按需检索；也可以查找过去讨论过的问题。



```Bash
pi install npm:pi-hermes-memory
```



适合长期维护项目、跨会话延续工作，以及积累团队常见问题的处理方法。



### 4\. @narumitw/pi\-plan\-mode：方案设计与实施交接



通过 `/plan` 进入计划模式，让 Pi 先调研代码、澄清关键问题并整理实施方案，再进入实施。适合复杂需求、跨模块修改和需要先评审的方案。



```Bash
pi install npm:@narumitw/pi-plan-mode
```



**推荐工作流程： 使用gpt\-6\-astra进行任务的规划，其他模型完成执行**



1. 在 Pi 中输入 `/plan`，或直接输入 `/plan 需求描述`。例如：`/plan 设计库存查询页面，先分析现有代码和接口`。

2. Pi 调研项目，并与使用者讨论关键选择。计划模式限制编辑工具；可以回答结构化问题，也可以在支持的界面中用 `F2` 或 `/plan` 菜单切换为自由讨论。

3. 讨论完成后，Pi 提交完整计划供审阅。若需要调整，继续提出修改意见；也可以运行 `/plan finalize` 请求整理完成的方案。

4. 审阅完成后运行 `/plan`，选择接下来的操作：

    - **Implement here**：在当前会话实施，保留完整的计划讨论和工具调用历史。也可使用 `/plan implement`。

    - **Start fresh and implement**：新开关联会话实施，把确认的完整计划交给新会话；计划阶段的聊天消息和工具结果不会被复制过去。

    - **Save for later**：在当前会话保存计划，以后重新打开该会话继续处理。

    - **Export plan…**：导出为 Markdown 文件，便于分享和审阅；也可使用 `/plan export [路径]`。

        

**新会话可以重新选择模型和思考等级。** 选择 **Start fresh and implement** 后，会出现设置页面，可从可用模型中搜索并选择目标模型，也可调整 thinking 等级。例如，可以先用一个模型讨论方案，再选择 `gpt-6.1-sol` 在新会话执行；前提是该模型已配置且可用。未修改的选项默认沿用计划会话对应的设置。也可以通过 `/plan settings` 配置新会话的默认模型和 thinking 等级。



新会话会加载项目正常使用的 `AGENTS.md`、skills 和扩展；原计划会话不会被删除，之后仍可恢复查看。新会话只收到确认的计划，因此影响实施的关键约束应写进计划本身。保存的计划属于当前会话，不会自动出现在另一个手动创建的会话中。



常用命令：



|命令|作用|
|---|---|
|`/plan`|打开计划菜单，开始计划或处理已完成的计划。|
|`/plan show`|查看已保存的计划。|
|`/plan finalize`|请求完成计划，或澄清剩余的重要问题。|
|`/plan save`|保存已完成的计划，之后可在当前会话恢复处理。|
|`/plan export [路径]`|将计划导出为 Markdown。|
|`/plan settings`|配置计划及新会话相关选项。|
|`/plan exit`|退出计划模式或清除相应计划状态。|



计划阶段需要使用 CodeGraph、MCP 等额外工具时，可在开始前通过 `/plan tools` 选择允许的工具；具体能否使用还取决于工具是否已注册和可用。



### 5\. pi\-relay\-models：统一管理中转站模型



自动获取中转站的模型列表，并匹配 Pi 官方模型目录中的能力、上下文窗口等信息；同一供应商内可按模型选择兼容协议。适合通过中转站使用多个模型的团队。



团队成员可从项目仓库克隆源码，并通过本地目录安装：



```Bash
git clone https://github.com/2856754968/pi-relay-models.git
cd pi-relay-models
pi install .
```



安装前需确认具备仓库访问权限。也可以通过内部渠道分发源码包，解压后进入目录执行 `pi install .`。安装配置会引用成员电脑上的源码目录，请保留该目录；后续更新时，在该目录拉取或替换源码，再在 Pi 中运行 `/reload`。克隆获取的是远程分支内容，不包含开发者本地尚未提交或推送的修改。



安装完成后重启 Pi 或运行 `/reload`。在 Pi 中运行 `/relay-add` 添加中转站，按提示使用 `/login` 输入密钥，再运行 `/relay-sync` 同步模型。密钥应输入登录界面，不要发送到聊天中。



开发环境中的源码目录为 `D:\workspace\pi-relay-models`。仓库 `package.json` 声明了 Pi 扩展入口；要求 Node\.js 22\.6 及以上、Pi 0\.82\.1 及以上，具体模型目录可能要求更新版本的 Pi。各成员应通过自己的 `/login` 配置凭据，无需复制个人凭据文件。



#### 常用命令



以下命令在 Pi 会话中输入：

|命令|功能|
|---|---|
|`/relay-add`|通过交互向导添加或更新中转站，依次填写 Provider ID、显示名称和 Base URL。完成后按提示登录。|
|`/login <provider-id>`|使用 Pi 的登录界面保存对应中转站的 API Key；这是 Pi 的登录命令。|
|`/relay-sync`|刷新已配置中转站的模型，并匹配 Pi 官方模型元数据。|
|`/relay-list`|查看已配置的中转站，以及本次会话中已同步的模型数和匹配数量。|
|`/relay-usage [provider-id]`|统计本地历史会话中记录的 Token 使用量；省略 ID 时显示所有供应商。|
|`/relay-remove [provider-id]`|删除中转站及其保存的凭据和模型缓存；省略 ID 时从列表选择，删除前会要求确认。|



例如，添加 ID 为 `team-relay` 的中转站后，可依次执行：



```Plain Text
/login team-relay
/relay-sync
/relay-list
/relay-usage team-relay
```



`/relay-usage` 根据本地保存的会话记录统计，估算费用使用记录中的模型价格，不代表中转站实际账单；缺失的使用记录也无法计入。



扩展还向 AI 提供 `relay_models` 工具，可用于检查模型匹配状态、调整模型映射和协议、排除或恢复模型。涉及映射、协议、排除或删除等变更时，应先核对拟执行的具体操作。



### 6\. Pi Code Mode \+ gpt\-6\.1\-sol：组合工具完成复杂任务



**Code Mode（****`codemode`****）是 Pi 的工具能力，****`gpt-6.1-sol`**** 是模型。** 两者配合使用时，模型可以编写一段 JavaScript 来调用多个工具、并行处理独立任务，以及筛选工具结果后再继续分析。适合同时查询多个来源、批量核查配置或处理输出较多的任务。



Code Mode 不需要作为上面列出的独立 npm 插件安装。支持该工具的 Pi 环境可在用户或项目的 `settings.json` 中追加启用：



```JSON
{
  "defaultTools": ["+codemode"]
}
```



如果已有 `defaultTools` 或其他设置，应将 `+codemode` 合并到现有配置中，避免覆盖原有设置。重新加载后即可让 Pi 根据任务调用 `codemode`。



`gpt-6.1-sol` 的可用性取决于团队使用的模型供应商或中转站。可以通过前述 `pi-relay-models` 添加供应商、登录并同步模型，然后在 Pi 的模型选择界面选择该模型；如果供应商没有提供它，需使用可用模型。



## 二、插件功能总览



|插件|作用|适合场景|
|---|---|---|
|**pi\-mcp\-adapter**|连接和调用 MCP 服务，让 Pi 使用数据库、IDE 等外部工具。|接入团队已有的 MCP 服务。|
|**pi\-web\-access**|提供网页搜索、网页内容读取等能力，也支持 PDF、视频等内容处理。|查询最新资料、阅读网页或分析在线文档。|
|**pi\-lens**|集成语言服务器、代码诊断、格式化和结构化代码分析。|理解项目代码、发现类型错误和代码问题。|
|**pi\-hermes\-memory**|提供持久记忆、历史会话搜索和可复用的操作技能。|保存团队约定、查找之前的讨论和经验。|
|**pi\-subagents**|支持将任务委派给子代理，也支持多代理工作流。|并行调研、代码审查、复杂任务拆分。|
|**context\-mode**|处理较大的命令输出和文档，通过索引和检索减少上下文占用。|分析长日志、大文档或持续时间较长的任务。|
|**@upstash/context7\-pi**|查询程序库和框架的文档及代码示例。|确认 API 用法、配置或版本差异。|
|**@narumitw/pi\-plan\-mode**|提供 `/plan` 计划模式，先调研和讨论方案，再进入实施。|有多个实现方案、需要先评审的改动。|
|**pi\-open\-tui**|美化 Pi 的终端界面，包括标题、状态栏、输入区和工具展示。|改善终端使用体验。|
|**@wuyaos/pi\-notify**|任务完成时发送桌面通知，支持 Windows 等平台。|执行耗时任务时及时收到提醒。|
|**@deqiying/pi\-image\-gen**|通过兼容 Images API 的服务生成或编辑图片。|生成插画、界面素材等；需要配置图片服务。|
|**@normful/pi\-auto\-name**|自动为 Pi 会话等生成便于识别的名称。|同时处理多个会话，方便区分任务。|
|**pi\-relay\-models**|从中转站发现模型，并为模型匹配元信息和选择兼容协议。|通过兼容 OpenAI 或 Anthropic 的中转站使用模型。|
|**Everything 搜索自定义扩展**|在 Windows 上调用 Everything 的 `es.exe` 快速搜索文件和文件夹。|已使用 Everything，希望让 Pi 快速查找本机文件。|



## 三、其他插件安装



先确保已经安装 Pi，并且终端可以运行 `pi`，然后按需执行：



```Bash
pi install npm:pi-mcp-adapter
pi install npm:pi-web-access
pi install npm:pi-lens
pi install npm:pi-hermes-memory
pi install npm:pi-subagents
pi install npm:context-mode
pi install npm:@upstash/context7-pi
pi install npm:@narumitw/pi-plan-mode
pi install npm:pi-open-tui
pi install npm:@wuyaos/pi-notify
pi install npm:@deqiying/pi-image-gen
pi install npm:@normful/pi-auto-name
```



安装后重启 Pi，或在 Pi 会话中运行 `/reload` 加载扩展。



## 四、配置说明



- **context\-mode**：当前安装版本的说明要求 Node\.js **24\.15\.0 或更高版本**；Windows 还需要 Git for Windows。

- **pi\-web\-access、Context7、图片生成**：具体可用功能取决于所选服务及其认证配置；部分服务可能收费。

- **pi\-mcp\-adapter**：安装扩展后，还需要配置要连接的 MCP 服务。

- **pi\-notify**：Windows 首次使用可在 Pi 中运行 `/notify-install`，再用 `/notify-test` 测试通知。

- **pi\-relay\-models**：按上面的本地源码方式安装，运行 `/relay-add` 添加中转站，按提示通过 `/login` 输入密钥，再运行 `/relay-sync` 同步模型。密钥应输入登录界面，不要发到聊天中。

- **Everything 搜索自定义扩展**：这是本地自定义脚本，不是上述 npm 包。需要将 `pi-everything-search-custom/index.js` 分享给团队，并在各自机器上安装 Everything 和命令行工具 `es.exe`。扩展支持通过 `ES_PATH` 指定 `es.exe` 路径，也会尝试从 `PATH` 查找；原电脑的本地路径不能直接照搬。

    

## 五、CodeGraph：代码索引与调用关系



CodeGraph 为项目建立代码符号及调用关系索引，帮助 AI 查找实现、理解调用链和分析修改影响。它是独立工具，通过 MCP 接入 Pi；需要先安装上面的 `pi-mcp-adapter`。



首先安装 CodeGraph：



```Bash
npm install -g @colbymchenry/codegraph
codegraph --version
```



在需要分析的项目根目录创建索引，并查看状态：



```Bash
codegraph init
codegraph status
```



每个项目需要分别初始化。源码更新后可运行 `codegraph sync` 同步索引；`codegraph index` 会完整重建索引。



在 Pi 的用户配置文件 `~/.pi/agent/mcp-adapter.json` 中，将以下配置合并到已有的 `mcpServers` 对象中，保留其他服务：



```JSON
{
  "mcpServers": {
    "codegraph": {
      "transport": "stdio",
      "command": "codegraph",
      "args": ["serve", "--mcp"],
      "disabled": false,
      "directTools": true
    }
  }
}
```



重启 Pi 或运行 `/reload` 后，即可让 AI 使用 CodeGraph 调查项目。使用前请确认目标项目已执行 `codegraph init`。



## 六、WMS 页面生成 Skills



除了插件，还有两个面向 Polymer 1\.x / Things WMS 项目的技能。Skill 是指导 AI 完成任务的一组说明和参考资料，并非独立的命令行程序。



|Skill|作用|适合场景|
|---|---|---|
|**wms\-page\-gen**|根据选定布局生成 Polymer 页面基础结构，包括菜单元数据、搜索表单和表格；提供 12 种布局参考。|新建 WMS 页面，需要快速生成界面骨架。|
|**wms\-page\-scaffold**|先核对目标项目的页面约定、接口和数据库结构，再按需求生成页面、菜单安装与卸载 SQL、配置清单及入口引用。|新建查询、主从表或业务按钮页面，或为已有页面补充配置。|



两者可以独立使用：`wms-page-gen` 侧重页面骨架；`wms-page-scaffold` 覆盖页面及配套配置，自带布局参考，不依赖前者。



### 分享与使用



将以下两个**完整目录**分享给团队，保留其中的 `SKILL.md` 和其他文件；尤其 `wms-page-scaffold` 需要一并保留 `references/`：

https://semi\-tech\.feishu\.cn/drive/folder/Ef30fodtllZXV2dwvE1cs94vnQg?from=space\_personal\_filelist



团队成员可将技能目录放入其使用的 AI 工具支持的技能目录，并按该工具的加载规则启用。Claude Code 项目技能可放在目标项目的 `.claude/skills/` 下；Pi 则放入其配置的技能目录。加载后可通过技能名称调用，例如 `/wms-page-gen` 或 `/wms-page-scaffold`，也可以描述具体的页面需求。



`wms-page-scaffold` 会参考目标项目的实际代码、接口和数据库结构；生成 SQL 不代表已执行，使用前应结合目标环境核对。



## 七、建议的起步组合



可以先试用 **pi\-web\-access、context\-mode、pi\-hermes\-memory、pi\-plan\-mode 和 pi\-relay\-models**，并结合 **Pi Code Mode 与 gpt\-6\.1\-sol**；再根据是否需要代码诊断、多代理或 MCP 补充安装。

