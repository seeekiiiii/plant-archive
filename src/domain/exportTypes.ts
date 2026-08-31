import type { CareLog, Observation, Photo, Plant, Space } from './types'

/**
 * Export / Backup 领域常量与类型（Phase 5）。
 *
 * 原则：「App 可以停止维护，但我的植物档案不能消失。」
 * - 导出是只读操作，绝不修改数据库（见 exportService）。
 * - JSON 是权威数据源；Photo 用 filePath 指向 ZIP 内原图，绝不携带 Blob/base64/objectURL。
 * - schemaVersion 从 V0.1 起正式写入备份，供未来 Import 判断版本。
 */

/** 备份格式标识 */
export const EXPORT_FORMAT = 'plant-archive' as const

/** 备份 schema 版本（未来 Import 据此判断兼容性）。从 V0.1 起使用。 */
export const SCHEMA_VERSION = 1

/**
 * 应用版本（与 package.json 的 version 保持一致）。
 * 单独声明以避免在三个运行环境（tsc / vitest / vite build）里 import JSON 的边界问题。
 */
export const APP_VERSION = '0.1.0'

export interface EntityCounts {
  plants: number
  spaces: number
  careLogs: number
  observations: number
  photos: number
}

export interface Manifest {
  format: typeof EXPORT_FORMAT
  schemaVersion: number
  exportedAt: string
  appVersion: string
  entityCounts: EntityCounts
}

/** 导出包内的 Photo DTO：保留全部元数据 + 附加 ZIP 内相对路径 filePath，绝不携带 Blob */
export interface ExportPhoto extends Photo {
  /** ZIP 内相对路径，例如 plants/<plantId>/photos/<photoId>-<清洗后的原名>.<ext> */
  filePath: string
}

export interface ExportArchive {
  plants: Plant[]
  spaces: Space[]
  careLogs: CareLog[]
  observations: Observation[]
  photos: ExportPhoto[]
}

/**
 * 导出被完整性预检阻止时抛出：携带可读的错误摘要（dangling reference 列表）。
 * 渲染层据此展示「为什么不能导出」而不是生成一个看起来成功的空壳备份。
 */
export class ExportBlockedError extends Error {
  readonly code = 'EXPORT_BLOCKED'
  issues: string[]
  constructor(issues: string[]) {
    super(`Export blocked: ${issues.length} integrity issue(s)`)
    this.name = 'ExportBlockedError'
    this.issues = issues
  }
}
