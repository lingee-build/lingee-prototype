export type ReleaseArtifactType = "skill" | "agent" | "mcpApp"

export interface BackupAssociation {
  id: string
  name: string
  code: string
  type: ReleaseArtifactType
  source: "local" | "remote"
  children?: BackupAssociation[]
}

export interface ReleaseBackup {
  id: string
  name: string
  code: string
  type: ReleaseArtifactType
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
