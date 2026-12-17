import type { Locale } from "@/i18n"

/**
 * Build 本地规则元数据（用于生成 Build 追加的 issue 与「不适用」展示）。
 * 平台检测项不在本表：平台项的名称、级别、现象、位置、建议全部取报告 issues，不查本地清单。
 */
export interface BuildRule {
  id: string
  name: { zh: string; en: string }
  /** 本地判定的两级：block 阻断提交 / warn 只提示 */
  level: "block" | "warn"
  /** 写进 issue 的 dimension 编码 */
  dimension: string
  failMsg: { zh: string; en: string }
  fix: { zh: string; en: string }
}

export const BUILD_RULES: BuildRule[] = [
  {
    id: 'allowed-tools required',
    dimension: 'METADATA',
    level: 'block',
    name: { zh: 'allowed-tools 必填', en: 'allowed-tools required' },
    failMsg: { zh: '声明了 MCP 工具但 allowed-tools 为空', en: 'MCP tools declared but allowed-tools is empty' },
    fix: { zh: '填齐 allowed-tools', en: 'Fill in allowed-tools' },
  },
  {
    id: 'tools declaration conflict',
    dimension: 'METADATA',
    level: 'block',
    name: { zh: '第三方工具声明位置', en: 'Third-party tool location' },
    failMsg: { zh: '第三方工具出现在 allowed-tools 中（如 mcp_ext_ 开头的工具），或同一工具同时在 ext-tools 与 allowed-tools 中声明', en: 'Third-party tool appears in allowed-tools, or is declared in both places' },
    fix: { zh: '把第三方工具从 allowed-tools 移到 properties/tool.yaml 的 ext-tools 中声明', en: 'Move third-party tools to properties/tool.yaml ext-tools' },
  },
  {
    id: 'SKILL.md file size',
    dimension: 'STRUCTURE',
    level: 'block',
    name: { zh: '主文件大小', en: 'SKILL.md file size' },
    failMsg: { zh: 'SKILL.md 超过 64KB', en: 'SKILL.md exceeds 64KB' },
    fix: { zh: '把长内容拆到 references/，主文件只留使用说明', en: 'Move long content to references/ and keep the main file as usage docs' },
  },
  {
    id: 'frontmatter valid',
    dimension: 'STRUCTURE',
    level: 'block',
    name: { zh: '元数据规范', en: 'Frontmatter valid' },
    failMsg: { zh: 'frontmatter 不是合法 YAML；name 缺失或非法；description 缺失或含模板标记', en: 'frontmatter is not valid YAML; name missing or invalid; description missing or contains template markers' },
    fix: { zh: '按 YAML 语法重写 frontmatter；name、description 按列出的要求改', en: 'Rewrite frontmatter as valid YAML; fix name and description per the rules' },
  },
  {
    id: 'tags array format',
    dimension: 'STRUCTURE',
    level: 'warn',
    name: { zh: 'tags 数组格式', en: 'Tags array format' },
    failMsg: { zh: 'frontmatter 的 tags 不是字符串数组，或某项超过 32 字符', en: 'tags is not a string array, or an item exceeds 32 chars' },
    fix: { zh: '改成字符串数组，每项不超过 32 字符', en: 'Use a string array with items of at most 32 chars' },
  },
  {
    id: 'Body line count limit',
    dimension: 'STRUCTURE',
    level: 'block',
    name: { zh: '正文行数限制', en: 'Body line limit' },
    failMsg: { zh: 'SKILL.md 正文超过 500 行', en: 'SKILL.md body exceeds 500 lines' },
    fix: { zh: '把细节拆到 references/，正文精简到 500 行内', en: 'Move details to references/ and trim the body to 500 lines' },
  },
  {
    id: 'Body token limit',
    dimension: 'STRUCTURE',
    level: 'warn',
    name: { zh: '正文 token 限制', en: 'Body token limit' },
    failMsg: { zh: '正文估算超过 5000 token', en: 'Body exceeds about 5000 tokens' },
    fix: { zh: '精简正文，细节外链到 references/', en: 'Trim the body and link details from references/' },
  },
  {
    id: 'Referenced file exists',
    dimension: 'STRUCTURE',
    level: 'block',
    name: { zh: '引用文件存在', en: 'Referenced file exists' },
    failMsg: { zh: '正文引用的文件不在包里', en: 'A referenced file is missing from the package' },
    fix: { zh: '补上被引用文件，或删掉正文里的引用', en: 'Add the missing file or remove the reference' },
  },
  {
    id: 'File reference depth',
    dimension: 'STRUCTURE',
    level: 'warn',
    name: { zh: '引用深度', en: 'File reference depth' },
    failMsg: { zh: '引用路径嵌套了子目录（超过一层目录）', en: 'Reference path is nested deeper than one level' },
    fix: { zh: '引用改为一级目录内的路径，不嵌套子目录', en: 'Use first-level paths instead of nested directories' },
  },
  {
    id: 'manifest valid',
    dimension: 'STRUCTURE',
    level: 'warn',
    name: { zh: '元数据清单', en: 'Manifest valid' },
    failMsg: { zh: '包里没有 manifest.yaml；display_name / version / displayed_category 缺失或是占位符；version 不是 x.y.z 格式；owner 写了占位名', en: 'manifest.yaml missing; required fields missing or placeholders; version not x.y.z; owner is a placeholder' },
    fix: { zh: '补 manifest.yaml，填齐 display_name、version、displayed_category，owner 写真实负责人', en: 'Add manifest.yaml with display_name, version, displayed_category and a real owner' },
  },
  {
    id: 'tool_access valid',
    dimension: 'STRUCTURE',
    level: 'warn',
    name: { zh: '工具条目字段', en: 'tool_access valid' },
    failMsg: { zh: '工具条目缺字段或是占位符；带来源的工具缺来源必填字段；来源与声明位置不符；tool_access.tools 与 allowed-tools、ext-tools 的合集对不上', en: 'Tool fields missing or placeholders; source fields missing; source mismatched; union does not match' },
    fix: { zh: '补齐字段与来源信息；按 allowed-tools 与 ext-tools 的合集补齐 tool_access.tools', en: 'Fill in the fields and source info; rebuild tool_access.tools from allowed-tools and ext-tools' },
  },
  {
    id: 'CHANGELOG header format',
    dimension: 'STRUCTURE',
    level: 'warn',
    name: { zh: 'CHANGELOG 标题格式', en: 'Changelog header format' },
    failMsg: { zh: '版本标题不是约定的三种格式之一', en: 'Heading does not match any of the three formats' },
    fix: { zh: '按 `## vX.Y.Z [状态] — 日期` 等三种格式改写标题', en: 'Rewrite headings as `## vX.Y.Z [status] - date`' },
  },
  {
    id: 'Script valid',
    dimension: 'STRUCTURE',
    level: 'warn',
    name: { zh: '脚本规范', en: 'Script valid' },
    failMsg: { zh: '脚本含交互式输入调用，或没有参数说明、help、文档字符串', en: 'Script has interactive input calls, or lacks argument docs, help or docstrings' },
    fix: { zh: '改成参数传入去掉交互式输入；补参数说明、--help 或文档字符串', en: 'Pass inputs as arguments and add argument docs, --help or docstrings' },
  },
  {
    id: 'Static security scan',
    dimension: 'SECURITY',
    level: 'block',
    name: { zh: '静态安全扫描', en: 'Static security scan' },
    failMsg: { zh: '存在硬编码凭据、ERP 连接配置、配置泄露、危险命令或注入话术', en: 'Hardcoded credentials, ERP connection config, leaked config, destructive commands or injection phrases found' },
    fix: { zh: '删风险内容：凭据改环境变量引用，删危险命令与注入话术，泄露内容改占位符', en: 'Remove the risky content: read credentials from env vars, delete destructive commands and injection phrases, replace leaked values with placeholders' },
  },
  {
    id: 'tool-existence',
    dimension: 'RESOURCE',
    level: 'block',
    name: { zh: '工具存在性', en: 'Tool existence' },
    failMsg: { zh: '声明的 MCP 工具在快检与四级来源（租户、第三方、业务组件、个人）都补不上', en: 'Declared MCP tool not found in the quick check or any of the four sources' },
    fix: { zh: '拉取缺失工具、发布对应业务组件，或从声明里移除', en: 'Fetch the missing tool, publish the component, or remove it from the declaration' },
  },
]

/** 报告 dimension 编码 → 分组名（十维见 PRD 10.4；RESOURCE 为 Build 专属分组） */
export const DIMENSION_LABELS: Record<string, { zh: string; en: string }> = {
  STRUCTURE: { zh: "结构合规性", en: "Structure" },
  METADATA: { zh: "元数据完整性", en: "Metadata" },
  TRIGGER: { zh: "触发设计", en: "Trigger design" },
  WORKFLOW: { zh: "工作流质量", en: "Workflow" },
  OUTPUT: { zh: "输出规范", en: "Output" },
  ERROR_HANDLING: { zh: "错误处理", en: "Error handling" },
  SECURITY: { zh: "安全与合规", en: "Security" },
  UX: { zh: "用户体验", en: "UX" },
  MAINTAINABILITY: { zh: "可维护性", en: "Maintainability" },
  AGENT: { zh: "智能体", en: "Agent" },
  RESOURCE: { zh: "资源存在性", en: "Resource availability" },
}

/** 分组展示顺序：按十维顺序，未知维度排最后 */
export const DIMENSION_ORDER = Object.keys(DIMENSION_LABELS)

export const dimensionLabelOf = (code: string, locale: Locale) => (DIMENSION_LABELS[code] ?? { zh: code, en: code })[locale]
