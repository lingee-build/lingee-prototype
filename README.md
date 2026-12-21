# lingee-prototype

灵基 Build 的前端原型工程：React + mock 数据，用来做原型和后续功能的演进。视觉资产（样式、文案、图标、主题）从 lingee-build 同步，保证和线上一致；来源路径在 `sync.config.json` 里配置（也可用环境变量 `LINGEE_BUILD_DIR` 覆盖）。

## 启动

```bash
bun install
bun run dev        # http://127.0.0.1:5180
```

其他命令：

| 命令 | 作用 |
| --- | --- |
| `bun run typecheck` | 类型检查 |
| `bun run build` | 生产构建 |
| `bun run sync` | 从 lingee-build 重新同步样式 / 文案 / 图标 / 主题（线上视觉有变化时跑一次） |

## 目录

```
scripts/sync-from-lingee.ts   同步脚本
src/
  app/          路由、全局 Provider、主框架（侧边栏 + 内容区）
  ui/           React 版基础组件（对应 kcode-ui），一个组件一个目录
  i18n/         文案：dict/ 下是同步来的中英文字典，key 与线上一致
  theme/        明暗主题（复用线上的色板推导逻辑）
  stores/       Zustand：sync（服务端数据）、layout（界面状态）、prompt（输入框状态）
  services/     数据接口层，页面只调这里
  mock/         内存数据库、fixtures、流式回放引擎、剧本
  features/     跨页面复用的能力：sidebar、prompt-input、dev-page、dialogs
  pages/        session（新任务 + 会话）、dev（技能 / 智能体 / 业务组件）、settings
  vendor/       同步来的原始资产，不要手改
```

## 约定

- **不要改 `src/vendor/` 和 `*.gen.ts`**，它们会被 `bun run sync` 覆盖。
- 组件的 DOM 结构、`data-component` / `data-slot` 属性和类名照抄原工程，样式才能直接生效。
- 原工程用 Kobalte，这里用 Radix；`src/lib/kobalte-state.ts` 负责把 Radix 的 `data-state` 镜像成 Kobalte 的 `data-expanded` / `data-closed`。
- 页面不直接碰 mock：数据走 `services/`，以后接真实后端只换实现。
- 文案一律用 `useT()` + 线上的 key，新增文案要同时补中英文。

## 路由

| 路径 | 页面 |
| --- | --- |
| `/p/:projectId/session` | 新任务 |
| `/p/:projectId/session/:sessionId` | 会话 |
| `/dev/skill` `/dev/agent` `/dev/mcpapp` | 技能开发 / 智能体开发 / 业务组件 |
| `/dev/workflow` `/dev/workflow/:id` | 工作流开发（列表）/ 跳转到工作流的关联会话并打开画布 |
| `/dev/app` `/dev/expert` `/dev/cloudTenant` `/settings` | 占位，待建 |

## 会话里的产物卡片

模型回复末尾的 `:::render:kind {json}:::` 指令会渲染成一张产物卡片（`src/ui/render-card`，解析逻辑同步自线上）：

| 提示词开头 | 剧本 | 卡片 | 点卡片打开 |
| --- | --- | --- | --- |
| `/kingdee-skill-creator`（及其他） | `mock/scenarios/skill-create.ts` | 技能 `kdskill` | 技能预览抽屉 |
| `/ai-partner-creator` | `mock/scenarios/agent-create.ts` | 智能体 `ai-partner` | 智能体配置抽屉（可编辑） |
| `/mcp-apps-builder` | `mock/scenarios/mcp-app-create.ts` | 业务组件 `kdapp-artifact` | 组件详情抽屉 |

剧本走到最后一步时把产物写进 `mock/dev-store.ts`，所以对应的开发页里能看到新卡片。抽屉在 `features/side-panel/drawer`，内容与开发页的详情弹窗共用同一批组件（`features/skill-detail`、`features/agent-config`、`features/mcp-app-detail`）。

## 技能详情：关联工具页签与搜索（US-2026-101087）

技能详情弹窗与技能预览抽屉共用 `features/skill-detail/RelatedToolsTab.tsx`，mock 直接写 manifest 条目（`mock/fixtures/skill-detail.ts` 的 `tool_access.tools`），分组与第二行徽标由 `features/skill-detail/tool-groups.ts` 推导——与线上 `utils/skill-tool-groups.ts` 同名同规则：按来源分组（租户工具 → 第三方工具 → 个人 MCP → 业务组件 → 内置工具），卡片三行（名称 + 编码 / 本工程业务组件「项目名称 · 供应商」、第三方工具与个人 MCP 只显示服务名称、内置工具不显示、租户工具「供应商 · 服务」 / 描述），无来源记录的旧技能不分组、不显示第二行。

- 搜索框阈值：关联工具 6 条及以上才出现；只过滤已加载清单，匹配名称、编码、描述（忽略大小写与首尾空格），无匹配分组的标题整体隐藏，全部不匹配时显示「无匹配工具」。
- 演示数据（`mock/fixtures/skill-detail.ts`）：「发货通知单查询」8 条 / 5 组（跨组过滤），「应收账龄分析」恰好 6 条（阈值下界），「办理请假申请」3 条（不显示搜索框），「掷骰子」0 条（无页签），「供应商准入核查」为无来源记录的旧技能（单组、无标题、不显示第二行）。

## 项目技能安装为个人技能（US-2026-082714）

入口与设置页「+ 个人安装」共用同一个「个人安装」弹窗（`features/skill-install/InstallPersonalSkillDialog.tsx`，按线上 `settings-skills.tsx` 的 `DialogInstallSkill` 逐行移植：同样的 480px 宽、`gap-4 px-5 pt-5 pb-6`、标题 `text-16-medium`、h-[140px] 来源卡（`border-2 dotted + var(--primary-200)` + `var(--icon-bg-hover)` 底、folder-plus-24 图标、名称取路径最后一段）、`list-disc` 三条格式要求、取消 / 主按钮原版样式，文案全取线上字典 `settings.skills.install.*`）：设置页入口是拖放区 + 选文件夹 / 选文件（local 来源，原型无 Electron bridge，选文件夹直接填演示目录 mo-solution-design），卡片菜单入口来源已定为该技能（project 来源）——来源卡显示工程目录下该技能的路径（无移除按钮），其余与设置页完全一致。同名判定提前到弹窗打开时（PRD 2026-11-16 修订，线上为点「安装」后服务端 409）：打开即按个人技能库预判，有同名直接显示警告框（warning 色边框底色 + warning-circle 图标 + 冲突文案）+ 勾选「确认覆盖已有技能」，主按钮为「覆盖并安装」，勾选后才可点；无同名主按钮为「安装」；安装提交期间按钮全部禁用。个人技能库在 `stores/personal-skills.ts`（覆盖沿用原启用状态），设置页「技能」页签的「我的技能」列表在 `pages/settings/PersonalSkillsSection.tsx`。

- 无同名：弹窗打开无警告框，点「安装」→ 安装成功，弹窗关闭并 toast「技能安装成功」。
- 有同名：弹窗打开即显示警告框「已存在同名技能「X」，是否覆盖安装？」+ 勾选「确认覆盖已有技能」→「覆盖并安装」→ 成功（覆盖后沿用原启用状态）。
- 设置 → 技能 → 我的技能：按线上结构搭——「我的技能 / 更多技能」二级页签、搜索、刷新、「+ 个人安装」入口；列表行是技能名 +「个人」标签 + 描述 + 启停开关 + 卸载（垃圾桶，走确认弹窗）。
- 演示数据：预置「发货通知单查询」（与供应链技能包里的项目技能同名，用来演示覆盖警告）和「办理请假申请」（停用状态，来源 HR 智能助手）；「价格表批量调价」等其余技能无同名，用来演示首次安装。
- 个人技能库持久化在 localStorage 的 `proto-personal-skills`，刷新不丢；要回到初始数据，清掉这个 key 即可。
- 入口：`/dev/skill` 打开技能卡片详情；会话里的技能产物卡片打开右侧预览抽屉。

## 设置 → 开发配置页（全页面，照线上 pages/settings.tsx 移植）

`/settings` 全屏页（左侧宿主菜单为示意仿制，线上是 webview 外的原生侧栏）：居中 800px、大标题「开发配置」（`settings.title`）、SegmentedControl 页签，五个页签全部照线上 `components/settings-*.tsx` 逐行移植为 React（Solid→React：class→className、classList→cx、createSignal→useState、Show/For→条件/map）：

- 通用 `pages/settings/SettingsGeneral.tsx`（线上 settings-general.tsx）：基本配置（语言 / 地域 / 自动接受权限等 14 行）、目标模式（轮次 / Token / 分钟）、外观（颜色方案 / 字体）、系统通知、音效；配置动作本地 state + toast 模拟。
- 工作树 `pages/settings/SettingsWorktree.tsx`（线上 settings-worktree.tsx）：创建（存储位置 / 分支前缀）、自动清理、工作树列表（手风琴展开、当前项目徽标、N/max 计数、超限提示、删除确认）。
- 环境 `pages/settings/SettingsEnvironments.tsx`（线上 settings-environments.tsx）：「苍穹应用开发 测试环境」板块照录 ErpRow（默认 / 云端 / 本地 / OAuth 失效 tag 体系、重新授权、dot-grid 下拉动作、从云端刷新确认弹窗），mock 三条环境；「灵基环境」板块为 US-2026-043955 需求落地形态，替换线上「Lingee 测试环境」板块。
- 技能 `pages/settings/SettingsSkills.tsx`（线上 settings-skills.tsx 的 SettingsSkills）：「我的技能 / 更多技能」二级页签、搜索、刷新、「+ 个人安装」（打开 `features/skill-install/InstallPersonalSkillDialog.tsx`）；「我的技能」复用 `pages/settings/PersonalSkillsSection.tsx`（keyword 嵌入模式），「更多技能」为 mock 的社区技能列表（含安装状态切换）。
- MCP `pages/settings/SettingsMcp.tsx`（线上 settings-mcp.tsx）：Computer Use 板块（完整状态判定链）+ MCP 服务器列表（状态徽标、工具展开、授权 / 刷新 / JSON 预览 / 编辑），mock 四个服务。
- 线上依赖 bridge / fetch 的数据与动作全部 mock 化（组件内演示数据 + setTimeout 模拟 loading）；文案全用线上字典键，dict 未同步的键在 `src/i18n/local.ts` 按线上值补齐（zh / en 两段）。


## 采购价格异常预警创建演示

启动后进入 `/p/scm-skills/session?demo=procurement`。该链接仅在原有新任务输入框预填需求，点击发送后，进入产品现有的技能创建会话。

- 完全复用 MessageTimeline、SessionTurn、ReasoningPart、ToolPart、TodoDock、QuestionDock、RenderCard 和 SkillDrawer，不使用独立演示页面或样式。
- 原有流式回放驱动技能加载、技能检索、业务对象发现、工具发现及校验、执行方案、集中提问和技能文件生成。创建过程不展示待办控件或订单分析报告；完成后显示简短说明与技能产物卡片。
- 规则通过原有提问区确认，可一键选择全部推荐项；阈值可自填。跳过时采用推荐配置，最终在生成摘要中明确展示实际规则。
- 点击本地测试后才展示采购订单价格分析。默认 90 天、15% 阈值时精密轴承异常、紧固件套装正常；改为 30% 时两项均正常。180 天历史样本可展示时间范围及数量加权的影响。
- 产物卡片打开原有技能预览抽屉；「本地测试」预填该技能，发送后按创建时的规则再次模拟。原有文件面板可查看技能说明、Python 脚本、执行方案和 10 条评测用例（已打开的文件树可点刷新）。
- 重新演示：点击产品原有「新任务」，再次输入需求。所有记录及产物仅保存在原项目 Mock 内存数据库中，刷新会清空。
- 核心剧本：`src/mock/scenarios/procurement-create.ts`；独立数据适配：`src/services/procurement.ts`；生成产物：`src/mock/procurement-artifacts.ts`。均不调用真实 ERP/DC/MCP。

## 与产品源码对齐的运行时组件

运行时样式来自当前「Build的源码」，通过 `npm run sync:runtime` 更新；原始组件代码保存在 `src/source-runtime/reference/`，CSS 和来源校验清单保存在同级目录。React 移植及组件对应关系见 [运行时移植说明](docs/runtime-source-port.md)。

执行 `npm run test:runtime` 可检查来源完整性、执行分组和采购规则联动，再用 `npm run build` 检查构建。

领导演示版本：界面及生成技能文件隐藏技术性 Mock 标签；底层继续使用独立本地 fixture，不调用真实 DC/ERP。采购业务样本及工具结构位于 `src/mock/fixtures/procurement-context.ts`。

## 工作流开发

左侧导航「智能体开发」下方新增「工作流开发」。工作流详情不是独立页面，而是「关联的 Build 会话 + 右侧画布」：左边用 Build 原生会话和助手对话，右边是画布。会话 / 画布 / 右栏默认 1:1:1，两条分隔线都可以左右拖动（沿用 Build 的 resize-handle，双击恢复默认，比例记在 `lingee-prototype.workflow-layout`）。

- **列表**（`pages/dev/workflow/`）：复用 `DevPageLayout`、`Tile`、`SegmentedControl` 等开发页控件。状态四种：已保存 / 已提交 / 已发布 / 已驳回（驳回卡片显示原因）。点卡片进入关联会话并打开画布（没有会话时自动新建，`features/workflow/use-open-workflow.ts`）。右上角「导入」读入 DSL（「导出定义」生成的 JSON，格式见 `features/workflow/dsl.ts`；也接受只有 `nodes` / `edges` 的画布），校验开始 / 结束节点、节点类型和连线后新建一条「已保存」的工作流。
- **新建**：进入新任务页并选中 `workflow-builder`（触发名 `/workflow-creator`）。场景模板里有「销售分析 / 费用审核 / 批量审批」（`mock/fixtures/workflow-cases.ts`），对话剧本见 `mock/scenarios/workflow-create.ts`，结束时推出 `kd-workflow` 卡片，点卡片在右侧打开画布并收起左侧导航。
- **画布**（`features/workflow/`，原生 React 实现）：头部「保存」「试运行」「提交」（已提交时变成「撤回提交」）和「···」（查看试运行记录、设计历史、查看定义、导出定义、编辑基本信息、使用说明）。头部操作栏里可以搜索节点（选中后画布定位到该节点）；底部操作栏的「节点」打开节点库（智能体、MCP 工具、代码、条件、并行、并行汇入、人工输入、循环），拖到画布上放下后从节点下方端口拖出连线，或点击插到选中节点之后。节点配置对齐原工作流设计器，分「节点配置 / 输入输出 / 执行记录 / 文件」四页（`NodePanel.tsx`、`node-config.tsx`）：条件是有序分支 + 默认出口，人工输入按动作走出口，智能体可「依据处理意图选择下一步」，分支定义在节点配置里、连线用 `edge.branch` 指向分支。修改即时写入画布，可撤销。
- **双向同步**：会话里要求修改画布时，`mock/scenarios/workflow-edit.ts` 先生成修改方案（`kd-workflow-change` 卡片 + 画布顶部横幅，改动节点蓝色虚线框），画布只读预览，点「应用」才写入、可撤销；「放弃」则丢弃。画布上的手动修改会被记录下来，下次发消息时助手自动读取（「读取画布」步骤），不需要用户操作。已提交状态下助手只读。
- **保存 / 提交**（方案 10.1 / 10.2）：保存做轻校验，形成「已保存基线」（判断未保存修改、设计历史可恢复）；提交做完整校验，不通过时列出问题并可定位，通过后弹提交清单（版本号、发布范围、写操作步骤、人工确认数、依赖对象、按「已提交基线」生成的变更说明），审核在 Console 进行。撤回提交回到已保存，已提交基线回退。
- **试运行**：模板只保存画布内容。MCP 工具账号、智能体版本、人工输入的实际办理人在试运行时配置（`doc.runtime`，可一键使用推荐配置，不进模板）。`trial-run.ts` 在本地模拟：并行分支、条件只走命中分支、循环逐轮输出、人工输入停在「待我处理」由你模拟办理并选择动作。智能体步骤记模拟 Token，汇总显示状态 / 耗时 / Token / 步骤；结果分「业务结果」（结束节点的最终输出）和「运行产物」（文件）。写操作 MCP 工具绑定「华东区账套（只读）」会失败，可在失败卡片里换账号后「重试该步骤并继续」。每次运行有记录可切换，步骤可展开看输入输出，结果文件可预览、下载、定位产出步骤，完成后在会话里追加一轮结果摘要。
- 数据存在 localStorage（`lingee-prototype.workflows.v3`、`lingee-prototype.workflow-docs.v3`），刷新不丢；关联会话在内存数据库里，刷新后会重新建。

## 会话方式发起技能 / 业务组件动作（US-2026-094680）

在普通会话里直接说一句话发起开发页的动作：「提交销售订单查询技能」「云端测一下销售订单查询」「把这个技能删了」。入口是「新任务」页或任意普通会话，不需要先进入开发页。

**动作是原子，触发是壳**：会话入口不发提示词、也不靠模型判定能不能执行——动作解析、前置校验、确认界面、结果回传全部由程序完成。按 PRD《会话方式发起-技能》v0.8 与《会话方式发起-业务组件》v0.5：**技能与业务组件动作的确认 / 结果都收敛在会话内的卡片上**（程序按票据把卡推入发起动作的那一轮消息，卡上按钮回到程序侧），不再弹开发页确认界面。

### 怎么演示（技能，PRD v0.8 口径）

1. `bun run dev`，进入 `/p/workspace/session`（侧栏「新任务」）。
2. 输入一句带动作词的话，例如：
   - 「检查一下销售订单查询技能」→ 不确认、直接执行；进度与结论（通过 / 不通过项）显示在会话里的结果卡上，不通过时卡上可点「去修复」。
   - 「把销售订单查询技能装到个人技能库」→ 会话里出现确认卡；预置同名冲突（如「办理请假申请」）时卡上出现覆盖警告，勾选「确认覆盖」后才能继续。
   - 「提交销售订单查询技能」→ 提交卡分步走：选通道（企业分发 / 个人自用）→ 企业首次提交时选发布范围 → 检查（进度）→ 确认提交。检查不通过（如请假申请技能的 yaml）时卡上列出不通过项、可点「去修复」，本次不提交。
   - 「导出销售订单查询技能」→ 导出卡：点「选择目录」打开目录选择窗口（对话里说的路径只是预填）；选到 `~/Documents/lingee-export` 会弹同名冲突警告，勾选后才能「覆盖导出」。
   - 「撤回销售订单查询技能的提交」→ 撤回卡；确认时程序复核审核状态，状态已不在审核中则卡显示「已失效」并如实回复。
   - 「删除费用报销技能」→ 删除卡，勾选「我确认删除本地工程文件」后才能删除。
3. 卡开着时会话不阻塞：可以继续打字、发送；此时对**同一个对象**再说一个动作会被互斥拦下（回复「进行中」），对**别的对象**可以再发一张卡（跨对象多卡并存）。
4. 卡上点「取消」→ 原轮回「已取消」；点确认后按真实结果回复（成功 / 失败 / 转去修复）。

### 怎么演示（业务组件，PRD v0.5 口径）

- 「提交订单摘要卡片业务组件」→ 提交确认卡：确认文案与开发页同一组线上 key；产物与线上版本一致时卡上出现「产物未修改」提醒，勾「仍然上传」后才能继续；上传前校验不通过时不再弹「上传前校验未通过」窗口，未通过项与「去修复」都在卡上。
- 「导出入库任务看板业务组件」→ 导出卡：点「选择目录」打开目录选择窗口；打包后代码有改动（`stale`）时卡上勾「我了解导出的可能是旧产物」；选到 `~/Documents/lingee-export` 弹同名覆盖警告，勾选后才能「覆盖导出」。
- 「删除费用报销卡片业务组件」→ 删除卡，勾「我确认删除该业务组件」后才能删除。
- 「云端测一下订单摘要卡片」→ 与技能检查一样不确认、直接执行，结果落在结果卡上（上传前校验不通过时列未通过项、可「去修复」）。
- 「本地测一下订单摘要卡片」→ 不确认，直接打开测试会话（跳走后再回原会话发起动作会说明「确认卡发不出来」）。

### 演示对象（`src/mock/fixtures/dev.ts`，按当前工程过滤——下面以 workspace 工程的会话为例）

| 对象 | 编码 | 用来演示 |
| --- | --- | --- |
| 销售订单查询（技能） | `sales-order-query` | 提交 / 检查 / 导出的正常路径 |
| 费用报销提交（技能） | `expense-claim-submit` | 检查不通过（合规声明缺失）→ 结果卡列不通过项 → 去修复 |
| 合同智能审查（技能） | `contract-smart-review` | 多项不通过（yaml + 安全扫描） |
| 周边门店搜索（技能） | `remote-place-search` | 撤回（企业分发在审核中） |
| 库存台账导出（技能） | `stock-ledger-export` | 删除（勾选确认） |

同名导出目录用 `~/Documents/lingee-export`（选它会弹「目标位置已有同名技能」）。

**安装的同名冲突要跨工程演示**：个人技能库预置的同名技能（`delivery-notice-query`、`leave-request`）都在别的工程里，workspace 工程的技能不会命中同名。要演示覆盖警告，切到「HR 智能助手」工程再开会话说「把办理请假申请技能安装到个人技能库」；workspace 工程里则走普通安装路径（如「周报生成」）。

> 业务组件的演示对象不变：订单摘要卡片（正常路径）、入库任务看板（`stale` 旧产物提醒）、费用报销卡片（产物待修复）。

### 演示变体（URL 参数，刷新后仍生效）

`?dev-action=` 后面用逗号分隔，可叠加：

| 值 | 效果 |
| --- | --- |
| `personal-edition` | 个人版：会话里发起一律回「个人版不支持…请在企业版操作」 |
| `web` | Web 端：导出等动作回「网页端不支持导出，请前往桌面端」 |
| `confirm-unavailable` | 确认卡发不出来：不执行，会话里说明「暂时无法从这里发起，可以从开发页卡片菜单操作」 |
| `timeout` | 程序超时无结果：回「结果未确认，请到开发页查看」 |

例：`/p/workspace/session?dev-action=confirm-unavailable`。变体只影响「会话发起」这条路径，开发页卡片菜单行为不变。

### 原型取舍（与 PRD 的差异）

- **导出缺配置文件时仍走「产物待修复」弹窗**，不在卡内列缺失文件（技能 / 业务组件同口径，PRD AC-15：与卡片菜单同一行为）。
- **业务组件卡与技能同名动作的形态不同**：`dev-action-card` part 的 `kind` 字段区分（提交无通道 / 范围步骤，云端测试有独立的结果卡 action）。
- **卡是浏览器内渲染的消息部件**。PRD 里桌面端确认卡由客户端渲染；原型用消息里的 `dev-action-card` part 模拟，交互直接回程序侧，效果一致（非模态、会话不阻塞）。
- **刷新页面会丢失开着的卡和正在等待的流程**。内存 mock 重置后那一轮停在中断处，不会补写结果。演示时请在一轮里做完（发起 → 确认 / 取消），不要中途刷新。
- 「上传进行中」这类互斥用登记表模拟（`devObjectBusyReason`），上传本身是 mock 的固定耗时，不是真实上传进度。
- **技能 / 业务组件卡片菜单的提交 / 删除 / 撤回 / 检查 / 安装仍走开发页自己的弹窗**，没有收敛到触发服务：这些路径不登记「进行中」，也不受「一次只开一个确认窗口」约束。会话发起的动作全部走触发服务（卡流）。
- 会话卡的确认勾选（覆盖同名 / 删除本地文件）状态存放在卡的 part 数据里，不在组件本地——卡片随消息流重挂载（过程区 → 结论区）时状态不丢。

### 代码地图

- 剧本（只扮演「模型」那部分）：`src/mock/scenarios/dev-action-skill.ts`、`src/mock/scenarios/dev-action-mcpapp.ts`；路由在 `src/mock/scenarios/index.ts` 的 `routeDevAction`。
- 解析与前置：`src/mock/dev-action.ts`（`parseDevAction`、`locateDevObject`、`appPrecheck` / `skillPrecheck`、`devActionEnv`）。
- 程序侧（会话卡流、开发页弹窗流、结算、互斥登记）：`src/services/dev-action-trigger.tsx`；会话卡按票据推入消息见 `pushDevActionCard` / `patchDevActionCard`。
- 会话卡组件：`src/features/dev-action/DevActionCard.tsx`（渲染 `dev-action-card` part，交互经 `devCardAction` 回程序侧）。
- 会话页宿主（把票据交给触发服务、结果按票据回传给回放引擎）：`src/features/dev-action/use-dev-action-host.ts`。
- 回放引擎的让出 / 续写 / 推卡：`src/mock/stream-engine.ts`（`waitAction`、`resolveDevAction`、`pushDevActionCard`、`patchDevActionCard`、`abortStream`）。
