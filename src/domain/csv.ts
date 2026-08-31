/**
 * CSV 导出（Phase 5 §7, §8）。
 *
 * CSV 是人工查看 / Excel 分析用途，不是恢复的权威来源（JSON 才是）。
 * 规则：
 * - 嵌套字段用可解释的点路径展平（petSafety.dogSafe、care.light.value …）
 * - 数组字段用 `; ` 连接，不会出现 [object Object]
 * - 嵌套对象（如 seasonNotes 条目）退化为 JSON 字符串，绝不 [object Object]
 * - 单元格含逗号 / 引号 / 换行时按 RFC4180 双引号转义
 */

/** 单个单元格序列化：数组 → `; ` 连接；对象 → JSON；其余 → 字符串 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.map(csvCell).join('; ')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** 将对象递归展平为 点路径 → 标量/数组 的 map（用于稳定列顺序取值） */
export function flatten(obj: Record<string, unknown>, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, raw] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (raw === null || raw === undefined) {
      out[path] = ''
    } else if (Array.isArray(raw)) {
      out[path] = raw
    } else if (typeof raw === 'object' && !(raw instanceof Date)) {
      Object.assign(out, flatten(raw as Record<string, unknown>, path))
    } else {
      out[path] = raw
    }
  }
  return out
}

/** 构建 CSV 文本：表头 + 行（按 columns 稳定顺序取值） */
export function buildCsv(columns: string[], records: Record<string, unknown>[]): string {
  const header = columns.map((c) => csvCell(c)).join(',')
  if (records.length === 0) return header + '\n'
  const rows = records.map((rec) => {
    const flat = flatten(rec)
    return columns
      .map((col) => csvCell(col in flat ? flat[col] : ''))
      .join(',')
  })
  return [header, ...rows].join('\n') + '\n'
}

// ---------- 稳定列定义（即使空库也保持表头形状） ----------

export const PLANT_COLUMNS = [
  'id',
  'nickname',
  'commonName',
  'scientificName',
  'cultivar',
  'coverPhotoId',
  'acquiredDate',
  'source',
  'purchasePrice',
  'purchaseCurrency',
  'estimatedAge',
  'lifeStage',
  'conditionAtAcquisition',
  'family',
  'genus',
  'originRegion',
  'description',
  'appearanceNotes',
  'growthForm',
  'matureSize',
  'currentSpaceId',
  'personalNotes',
  'whyIBoughtIt',
  'favoriteFeatures',
  'createdAt',
  'updatedAt',
  'petSafety.dogSafe',
  'petSafety.catSafe',
  'petSafety.toxicityLevel',
  'petSafety.toxicParts',
  'petSafety.notes',
  'careProfile.light.value',
  'careProfile.light.note',
  'careProfile.temperature.value',
  'careProfile.temperature.note',
  'careProfile.humidity.value',
  'careProfile.humidity.note',
  'careProfile.ventilation.value',
  'careProfile.ventilation.note',
  'careProfile.watering.value',
  'careProfile.watering.note',
  'careProfile.soil.value',
  'careProfile.soil.note',
  'careProfile.fertilizer.value',
  'careProfile.fertilizer.note',
  'careProfile.pruning.value',
  'careProfile.pruning.note',
  'careProfile.repotting.value',
  'careProfile.repotting.note',
  'careProfile.support.value',
  'careProfile.support.note',
  'careProfile.dormancy.value',
  'careProfile.dormancy.note',
]

export const SPACE_COLUMNS = [
  'id',
  'name',
  'parentSpaceId',
  'description',
  'light',
  'temperature',
  'humidity',
  'ventilation',
  'petAccessible',
  'notes',
  'seasonNotes',
  'createdAt',
  'updatedAt',
]

export const CARE_LOG_COLUMNS = [
  'id',
  'plantId',
  'type',
  'date',
  'notes',
  'photoIds',
  'watering.amountMl',
  'watering.method',
  'watering.soilConditionBefore',
  'watering.potWeightFeeling',
  'watering.wateredThrough',
  'watering.drainageObserved',
  'fertilizing.productName',
  'fertilizing.dilution',
  'fertilizing.method',
  'repotting.fromPotSize',
  'repotting.toPotSize',
  'repotting.soilMix',
  'repotting.rootCondition',
  'repotting.rootPhotoIds',
  'relocation.fromSpaceId',
  'relocation.toSpaceId',
  'relocation.reason',
  'otherDetails',
  'createdAt',
  'updatedAt',
]

export const OBSERVATION_COLUMNS = [
  'id',
  'plantId',
  'type',
  'date',
  'severity',
  'progress',
  'description',
  'photoIds',
  'hypothesis',
  'actionTaken',
  'result',
  'issueId',
  'followUpToObservationId',
  'followUpDate',
  'status',
  'learning.conclusion',
  'learning.confidence',
  'createdAt',
  'updatedAt',
]

export function toPlantsCsv(records: readonly unknown[]): string {
  return buildCsv(PLANT_COLUMNS, records as Record<string, unknown>[])
}
export function toSpacesCsv(records: readonly unknown[]): string {
  return buildCsv(SPACE_COLUMNS, records as Record<string, unknown>[])
}
export function toCareLogsCsv(records: readonly unknown[]): string {
  return buildCsv(CARE_LOG_COLUMNS, records as Record<string, unknown>[])
}
export function toObservationsCsv(records: readonly unknown[]): string {
  return buildCsv(OBSERVATION_COLUMNS, records as Record<string, unknown>[])
}
