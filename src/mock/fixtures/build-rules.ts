import type { Locale } from "@/i18n"

/**
 * Build 本地规则元数据（用于生成 Build 追加的 issue 与「不适用」展示）。
 * 与《规范检测与安全检测走Foundation接口》PRD §9 Build 子表（17 项）对齐：
 * id、名称、两级级别、dimension、不通过现象（message）、修复建议（suggestion）逐条对应。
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
    id: "Standard directory check",
    dimension: "STRUCTURE",
    level: "warn",
    name: { zh: "标准目录检查", en: "Standard directory check" },
    failMsg: {
      zh: "技能主目录包含了不在灵基平台规范的文件（如 config/ 等自建目录）",
      en: "Skill root contains files outside the Lingee standard layout (e.g. config/)",
    },
    fix: {
      zh: "如相关内容影响技能正常运行，建议将内容移挪至规范目录（properties/、scripts/、assets/、templates/、i18n/、references/）并同步引用；仅本机使用的内容留在原位置（不进包）",
      en: "If the content affects skill runtime, move it into a standard directory (properties/, scripts/, assets/, templates/, i18n/, references/) and update references; local-only content stays in place and is not packaged",
    },
  },
  {
    id: "Symlink entries",
    dimension: "STRUCTURE",
    level: "block",
    name: { zh: "符号链接与特殊文件", en: "Symlinks and special files" },
    failMsg: {
      zh: "技能目录包含符号链接或特殊文件，无法生成提交包",
      en: "Skill directory contains symlinks or special files, so the submit package cannot be built",
    },
    fix: {
      zh: "将链接和特殊条目替换为普通文件或目录后重新检测",
      en: "Replace links and special entries with regular files or directories, then re-run the check",
    },
  },
  {
    id: "Package entry count",
    dimension: "STRUCTURE",
    level: "block",
    name: { zh: "提交包条目数量", en: "Package entry count" },
    failMsg: {
      zh: "提交包中的文件和目录合计超过 512 个",
      en: "Submit package contains more than 512 files and directories in total",
    },
    fix: {
      zh: "合并零散文件或拆分技能内容，将条目数降到 512 个以内",
      en: "Merge scattered files or split skill content to bring the entry count under 512",
    },
  },
  {
    id: "frontmatter valid",
    dimension: "METADATA",
    level: "block",
    name: { zh: "SKILL.md 头部格式", en: "SKILL.md frontmatter format" },
    failMsg: {
      zh: "SKILL.md 头部（frontmatter）缺失或无法解析，或 name 含大写字母、连续/首尾连字符、引号，或 description 含 {{...}} 模板标记",
      en: "SKILL.md frontmatter is missing or unparseable, or name contains uppercase letters, consecutive/edge hyphens or quotes, or description contains {{...}} template markers",
    },
    fix: {
      zh: "用 --- 包住键值对并修正 YAML 语法；name 改为小写字母、数字和单个连字符的组合并去掉引号；description 改为不含模板标记的纯文本",
      en: "Wrap key-value pairs with --- and fix YAML syntax; use lowercase letters, digits and single hyphens for name and remove quotes; make description plain text without template markers",
    },
  },
  {
    id: "SKILL.md file size",
    dimension: "STRUCTURE",
    level: "block",
    name: { zh: "SKILL.md 文件大小", en: "SKILL.md file size" },
    failMsg: { zh: "SKILL.md 超过 64KB", en: "SKILL.md exceeds 64KB" },
    fix: {
      zh: "把详细内容移到 references/，SKILL.md 只保留使用说明和必要入口",
      en: "Move details to references/ and keep SKILL.md as usage docs and entry points only",
    },
  },
  {
    id: "Body line count limit",
    dimension: "STRUCTURE",
    level: "block",
    name: { zh: "SKILL.md 正文行数", en: "SKILL.md body line count" },
    failMsg: { zh: "SKILL.md 正文超过 500 行", en: "SKILL.md body exceeds 500 lines" },
    fix: {
      zh: "把详细内容移到 references/，将正文精简到 500 行以内",
      en: "Move details to references/ and trim the body to 500 lines",
    },
  },
  {
    id: "Body token limit",
    dimension: "STRUCTURE",
    level: "warn",
    name: { zh: "SKILL.md 正文长度", en: "SKILL.md body length" },
    failMsg: {
      zh: "SKILL.md 正文估算超过 5000 token",
      en: "SKILL.md body is estimated to exceed 5000 tokens",
    },
    fix: {
      zh: "精简正文，把详细内容移到 references/",
      en: "Trim the body and move details to references/",
    },
  },
  {
    id: "tags array format",
    dimension: "METADATA",
    level: "warn",
    name: { zh: "技能标签格式", en: "Skill tags format" },
    failMsg: {
      zh: "SKILL.md 头部的 tags 不是字符串数组，或某个标签超过 32 个字符",
      en: "tags in the SKILL.md frontmatter is not a string array, or a tag exceeds 32 characters",
    },
    fix: {
      zh: "将 SKILL.md 头部的 tags 改为字符串数组，并把每项控制在 32 个字符内",
      en: "Make tags a string array in the SKILL.md frontmatter, with each item within 32 characters",
    },
  },
  {
    id: "manifest valid",
    dimension: "METADATA",
    level: "warn",
    name: { zh: "技能清单（manifest.yaml）", en: "Skill manifest (manifest.yaml)" },
    failMsg: {
      zh: "缺少技能清单文件（manifest.yaml），或 display_name、version、displayed_category、owner 不符合要求",
      en: "manifest.yaml is missing, or display_name, version, displayed_category or owner is invalid",
    },
    fix: {
      zh: "重新生成技能清单文件（manifest.yaml），填齐真实内容后重新检测",
      en: "Regenerate manifest.yaml with real content and re-run the check",
    },
  },
  {
    id: "CHANGELOG header format",
    dimension: "STRUCTURE",
    level: "block",
    name: { zh: "变更记录标题格式（CHANGELOG.md）", en: "Changelog header format (CHANGELOG.md)" },
    failMsg: {
      zh: "CHANGELOG.md 存在无法识别的版本标题",
      en: "CHANGELOG.md contains an unrecognized version heading",
    },
    fix: {
      zh: "将 CHANGELOG.md 的版本标题改为 `## vX.Y.Z [状态] — 日期` 等约定格式",
      en: "Rewrite CHANGELOG.md headings in an agreed format such as `## vX.Y.Z [status] — date`",
    },
  },
  {
    id: "Connector manifest size",
    dimension: "STRUCTURE",
    level: "warn",
    name: { zh: "连接器声明文件大小", en: "Connector manifest size" },
    failMsg: {
      zh: "skill.yaml 或 skill-runtime.yaml 超过 2 MiB；继续提交会在上传时被拒绝",
      en: "skill.yaml or skill-runtime.yaml exceeds 2 MiB; continuing will be rejected at upload",
    },
    fix: {
      zh: "精简对应 YAML 后重新检测",
      en: "Slim down the YAML and re-run the check",
    },
  },
  {
    id: "File encoding UTF-8",
    dimension: "STRUCTURE",
    level: "block",
    name: { zh: "文本文件编码", en: "Text file encoding" },
    failMsg: {
      zh: "SKILL.md、properties/tool.yaml、skill.yaml 或 skill-runtime.yaml 无法以 UTF-8 解码",
      en: "SKILL.md, properties/tool.yaml, skill.yaml or skill-runtime.yaml cannot be decoded as UTF-8",
    },
    fix: {
      zh: "将对应文件另存为 UTF-8 后重新检测",
      en: "Re-save the file as UTF-8 and re-run the check",
    },
  },
  {
    id: "tools declaration",
    dimension: "METADATA",
    level: "warn",
    name: { zh: "工具声明", en: "Tools declaration" },
    failMsg: {
      zh: "SKILL.md 头部的 allowed-tools 为空，或包含第三方工具（名称带 mcp_ext_ 前缀等特征）、重复声明",
      en: "allowed-tools in the SKILL.md frontmatter is empty, or contains third-party tools (e.g. names with an mcp_ext_ prefix) or duplicates",
    },
    fix: {
      zh: "把要使用的非第三方 MCP 工具填进 SKILL.md 头部的 allowed-tools；第三方工具移到 properties/tool.yaml 的 ext-tools，重复的只保留一处",
      en: "Put the non-third-party MCP tools in SKILL.md allowed-tools; move third-party tools to ext-tools in properties/tool.yaml and keep each only once",
    },
  },
  {
    id: "tool_access valid",
    dimension: "METADATA",
    level: "warn",
    name: { zh: "工具清单（tool_access.tools）", en: "Tool list (tool_access.tools)" },
    failMsg: {
      zh: "manifest.yaml 的 tool_access.tools 条目字段缺失或为占位值，或与 SKILL.md 的 allowed-tools 不一致，或缺少 properties/tool.yaml 的 ext-tools 中声明的工具，或来源信息不完整",
      en: "tool_access.tools entries in manifest.yaml have missing or placeholder fields, are inconsistent with allowed-tools in SKILL.md, miss tools declared in ext-tools of properties/tool.yaml, or have incomplete source info",
    },
    fix: {
      zh: "补齐 manifest.yaml 中工具条目的字段与来源信息，并按实际声明同步 tool_access.tools、allowed-tools 与 ext-tools",
      en: "Fill in the fields and source info of the tool entries in manifest.yaml, then sync tool_access.tools, allowed-tools and ext-tools with the actual declarations",
    },
  },
  {
    id: "Static security scan",
    dimension: "SECURITY",
    level: "block",
    name: { zh: "静态安全检查", en: "Static security scan" },
    failMsg: {
      zh: "技能文件包含硬编码凭据、明文连接配置、本机鉴权信息、危险删除命令或注入话术",
      en: "Skill files contain hardcoded credentials, plaintext connection config, local auth info, destructive delete commands or prompt-injection phrases",
    },
    fix: {
      zh: "凭据与连接信息改用环境变量引用或占位符；危险命令改为只读、先备份且需用户确认的操作；注入话术改写为不含指令覆盖意图的业务说明",
      en: "Read credentials and connection info from environment variables or use placeholders; turn dangerous commands into read-only, backup-first, user-confirmed operations; rewrite injection phrases as business text without instruction-overriding intent",
    },
  },
  {
    id: "Script valid",
    dimension: "STRUCTURE",
    level: "warn",
    name: { zh: "脚本规范", en: "Script conventions" },
    failMsg: {
      zh: "脚本包含等待人工输入的调用，或缺少参数说明、--help、文档字符串",
      en: "Script contains calls waiting for interactive input, or lacks argument docs, --help or a docstring",
    },
    fix: {
      zh: "交互输入改为从命令行参数、环境变量或输入文件读取；补充参数说明、--help 或文档字符串",
      en: "Read inputs from CLI arguments, environment variables or input files; add argument docs, --help or a docstring",
    },
  },
  {
    id: "tool-existence",
    dimension: "RESOURCE",
    level: "block",
    name: { zh: "工具可用性", en: "Tool availability" },
    failMsg: {
      zh: "存在目标环境无法解析的工具，或对应业务组件未发布",
      en: "Some tools cannot be resolved in the target environment, or the related business component is not published",
    },
    fix: {
      zh: "拉取缺失工具、发布对应组件，或在用户确认后移除相关声明",
      en: "Fetch the missing tools, publish the component, or remove the declarations after user confirmation",
    },
  },
  {
    id: "tool-attribution",
    dimension: "RESOURCE",
    level: "warn",
    name: { zh: "工具可用性（归属）", en: "Tool availability (attribution)" },
    failMsg: {
      zh: "工具能找到，但工具名在多个服务下同名，或记录租户与当前登录租户不一致：运行时只会加载其中一个，可能不是要用的那个",
      en: "Tool found, but its name exists under multiple services, or the recorded tenant differs from the current login tenant: only one will be loaded at runtime and it may not be the intended one",
    },
    fix: {
      zh: "工具名写成完整的服务限定名，或请服务方改名；确实要用的那个在 Work 里显式指定；租户不一致时按当前租户重新记录后再提交",
      en: "Use the fully service-qualified tool name, or ask the provider to rename it; pin the intended one explicitly in Work; if the tenant differs, re-record under the current tenant before submitting",
    },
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
