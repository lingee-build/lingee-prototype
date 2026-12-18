# 原型多语言文案约定

原型支持中文（`zh`）与英文（`en`）两套界面语言，入口在左下角用户菜单 → 语言，也可以在设置 → 通用 → 界面语言里切换。语言选择保存在 `localStorage` 的 `lingee-prototype.locale`，刷新后保持。

## 文案分三层

| 来源 | 位置 | 说明 |
| --- | --- | --- |
| 线上同步字典 | `src/i18n/dict/{app,ui}/{zh,en}.ts` | `bun run sync` 从 lingee-build 同步，key 与线上一致，不要手改 |
| 原型补充文案 | `src/i18n/local.ts`、`src/i18n/evaluation.ts` | 线上还没有对应 key 的旧补充，继续维护 |
| 原型新增文案 | `src/i18n/dict/proto/*.ts` | 本次起的约定：按模块分文件，`zh` / `en` 成对导出 |

## 新增文案的写法

1. 组件里用 `const t = useT()`，非组件模块用 `tSync`（不要在模块顶层求值成常量，否则切换语言不会更新）。
2. key 用 `proto.<模块>.<语义>`，模块取文件名小驼峰，例如 `proto.evaluationPanel.title`、`proto.migrationDialog.confirm`。
3. 中英文必须同时写；占位符用 `{{name}}`。
4. 英文按产品术语翻译：Skill / Agent / Workflow / MCP App / Evaluation / Artifact / Workspace / Deliverable，句子用祈使句、首字母大写，不要用机器直译腔。
5. 间距不要靠前后空格拼接句子；用完整句子 + 占位符。

## 数据与界面文案的边界

- 界面壳层（导航、标题、按钮、表单标签、表头、状态、空态、提示、Toast、对话框）必须走 `t()`。
- 用户数据（项目名、会话标题、对话正文）在真实产品里由用户语言决定，原型里通过 `src/mock/fixtures/i18n.ts` 的 `localizeMock` 映射英文演示值；对话正文保留中文。
- 不要在 JSX 里直接写中文；注释不受限制。

## 检查

```bash
bun run check:i18n         # 中英 key 对齐 + 源码引用的 key 必须存在
bun run check:i18n --scan  # 额外列出仍写死中文的 UI 行，人工复核
bun run typecheck
bun run build
```

英文文案通常比中文长 20%–50%，改完要在英文模式下逐页看是否截断或换行错位，重点检查按钮、标签、表头、表单行和对话框标题。