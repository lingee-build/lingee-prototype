import { create } from "zustand"
import { initialReleaseBackups, type ReleaseBackup } from "./release-backup-data"

interface ReleaseBackupState {
  backups: ReleaseBackup[]
  downloaded: Record<string, string>
  recordDownload: (backupId: string, directory: string) => void
}

/** 发布存档在三个开发资产页之间共享；原型仅保存本次打开期间的下载状态。 */
export const useReleaseBackupStore = create<ReleaseBackupState>((set) => ({
  backups: initialReleaseBackups,
  downloaded: {},
  recordDownload: (backupId, directory) => set((state) => ({
    downloaded: { ...state.downloaded, [backupId]: directory },
  })),
}))
