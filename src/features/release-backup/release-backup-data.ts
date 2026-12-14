export type ReleaseArtifactType = "skill" | "agent" | "mcpApp"
export type ReleaseAgentPurpose = "business" | "dev" | "devTeam"
export type ReleasePublishScope = "team" | "tenant"
export type AssociationBackupStatus = "backed" | "unbacked"

export interface BackupAssociation {
  id: string
  name: string
  code: string
  type: ReleaseArtifactType
  source: "local" | "remote"
  /** 开发智能体及团队按备份状态决定下载范围；业务智能体仍沿用 source 规则。 */
  backupStatus?: AssociationBackupStatus
  children?: BackupAssociation[]
}

export interface ReleaseBackup {
  id: string
  name: string
  code: string
  type: ReleaseArtifactType
  agentPurpose?: ReleaseAgentPurpose
  publishScope?: ReleasePublishScope
  projectId: string
  backedAt: string
  associations: BackupAssociation[]
  /** 目标项目本地目录中已有同名文件时，下载前需要确认替换。 */
}

export const initialReleaseBackups: ReleaseBackup[] = [
  {
    id: "backup-supplier-agent",
    name: "供应商准入评估（发布覆盖）",
    code: "supplier-access-evaluator",
    type: "agent",
    agentPurpose: "business",
    projectId: "scm-skills",
    backedAt: "2026-12-11 10:26",
    associations: [
      {
        id: "supplier-rule-skill",
        name: "供应商资质核查",
        code: "supplier-qualification-check",
        type: "skill",
        source: "local",
        children: [
          {
            id: "supplier-data-backup",
            name: "供应商主数据读取",
            code: "supplier-master-data-reader",
            type: "mcpApp",
            source: "remote",
          },
        ],
      },
      {
        id: "supplier-risk-skill",
        name: "履约风险识别",
        code: "delivery-risk-analysis",
        type: "skill",
        source: "local",
        children: [
          {
            id: "supplier-report-component",
            name: "准入评估结果表",
            code: "supplier-evaluation-table",
            type: "mcpApp",
            source: "local",
          },
        ],
      },
    ],
  },
  {
    id: "backup-cosmic-dev-agent-team",
    name: "苍穹应用开发智能体（关联备份）",
    code: "cosmic-app-dev-archive",
    type: "agent",
    agentPurpose: "dev",
    publishScope: "team",
    projectId: "scm-skills",
    backedAt: "2026-12-10 09:20",
    associations: [
      {
        id: "archive-legacy-code-agent",
        name: "旧版代码开发专家",
        code: "legacy-code-dev-expert",
        type: "agent",
        source: "local",
        backupStatus: "backed",
      },
    ],
  },
  {
    id: "backup-cosmic-dev-agent",
    name: "苍穹应用开发智能体（关联备份）",
    code: "cosmic-app-dev-archive",
    type: "agent",
    agentPurpose: "dev",
    publishScope: "tenant",
    projectId: "scm-skills",
    backedAt: "2026-12-12 14:36",
    associations: [
      {
        id: "archive-code-dev-agent",
        name: "代码开发专家",
        code: "code-dev-expert",
        type: "agent",
        source: "local",
        backupStatus: "backed",
        children: [
          {
            id: "archive-code-standard-skill",
            name: "代码规范检查",
            code: "code-standard-check",
            type: "skill",
            source: "local",
            backupStatus: "backed",
          },
          {
            id: "archive-unit-test-skill",
            name: "单元测试生成",
            code: "unit-test-generation",
            type: "skill",
            source: "remote",
            backupStatus: "unbacked",
          },
        ],
      },
      {
        id: "archive-api-doc-agent",
        name: "接口文档专家",
        code: "api-doc-expert",
        type: "agent",
        source: "remote",
        backupStatus: "unbacked",
        children: [
          {
            id: "archive-openapi-doc-skill",
            name: "OpenAPI 文档生成",
            code: "openapi-doc-generation",
            type: "skill",
            source: "local",
            backupStatus: "backed",
          },
        ],
      },
    ],
  },
  {
    id: "backup-cosmic-dev-team-space",
    name: "苍穹应用开发团队（成员备份）",
    code: "cosmic-app-team-archive",
    type: "agent",
    agentPurpose: "devTeam",
    publishScope: "team",
    projectId: "scm-skills",
    backedAt: "2026-12-10 11:12",
    associations: [
      {
        id: "archive-legacy-team-agent",
        name: "旧版团队开发智能体",
        code: "legacy-team-agent",
        type: "agent",
        source: "local",
        backupStatus: "backed",
      },
    ],
  },
  {
    id: "backup-cosmic-dev-team",
    name: "苍穹应用开发团队（成员备份）",
    code: "cosmic-app-team-archive",
    type: "agent",
    agentPurpose: "devTeam",
    publishScope: "tenant",
    projectId: "scm-skills",
    backedAt: "2026-12-12 16:08",
    associations: [
      {
        id: "archive-cosmic-product-agent",
        name: "苍穹产品开发智能体",
        code: "cosmic-product",
        type: "agent",
        source: "local",
        backupStatus: "backed",
      },
      {
        id: "archive-cosmic-app-agent",
        name: "苍穹应用开发智能体",
        code: "cosmic-app",
        type: "agent",
        source: "local",
        backupStatus: "backed",
      },
      {
        id: "archive-cosmic-quality-agent",
        name: "苍穹质量开发智能体",
        code: "cosmic-quality",
        type: "agent",
        source: "remote",
        backupStatus: "unbacked",
      },
      {
        id: "archive-cosmic-api-agent",
        name: "苍穹API开发智能体",
        code: "cosmic-api",
        type: "agent",
        source: "local",
        backupStatus: "backed",
      },
    ],
  },
  {
    id: "backup-delivery-skill",
    name: "发货通知单查询（发布新增）",
    code: "delivery-notice-query",
    type: "skill",
    projectId: "scm-skills",
    backedAt: "2026-12-11 09:42",
    associations: [
      {
        id: "delivery-data-component",
        name: "发货通知单数据读取",
        code: "delivery-notice-reader",
        type: "mcpApp",
        source: "local",
      },
      {
        id: "delivery-permission-component",
        name: "发货数据权限校验",
        code: "delivery-data-permission",
        type: "mcpApp",
        source: "remote",
      },
    ],
  },
  {
    id: "backup-attendance-component",
    name: "考勤明细表（文件覆盖）",
    code: "attendance-detail-table",
    type: "mcpApp",
    projectId: "hr-assistant",
    backedAt: "2026-12-10 17:18",
    associations: [],
  },
]

export function flattenAssociations(associations: BackupAssociation[]): BackupAssociation[] {
  return associations.flatMap((association) => [association, ...flattenAssociations(association.children ?? [])])
}

/** 同一产物经多个共享路径成功发布时，仅保留最新一次成功发布的完整快照。 */
export function latestReleaseBackups(backups: ReleaseBackup[]): ReleaseBackup[] {
  const latest = new Map<string, ReleaseBackup>()
  for (const backup of backups) {
    const key = [backup.projectId, backup.type, backup.agentPurpose ?? "business", backup.code].join(":")
    const current = latest.get(key)
    if (!current || backup.backedAt.localeCompare(current.backedAt) > 0) latest.set(key, backup)
  }
  return backups.filter((backup) => {
    const key = [backup.projectId, backup.type, backup.agentPurpose ?? "business", backup.code].join(":")
    return latest.get(key) === backup
  })
}
