import type { ISODate, ISODateTime, IssueStatus, Observation } from './types'

/**
 * Issue 聚合纯函数（Phase 3 §6–7）。
 *
 * Issue = 相同 issueId 的 Observation 聚合视图，无独立 Issue 表。
 * - 当前状态由该 issue 最新 Observation 决定：latest.status ?? 'monitoring'
 * - 类型取该 issue 第一条 Observation（问题起源）
 * - next follow-up = 最新 Observation 设置的 followUpDate（仅保存与显示，不触发提醒）
 */

export interface IssueAggregate {
  issueId: string
  plantId: string
  /** 问题起源类型（第一条 Observation 的 type） */
  type: Observation['type']
  /** 当前状态：最新 Observation 决定；无 status 时 fallback = monitoring */
  status: IssueStatus
  firstObserved: ISODateTime
  latestUpdate: ISODateTime
  /** 最新 Observation 计划的复查日期（可能已过期，仅展示） */
  nextFollowUpDate: ISODate | null
  /** 该 issue 的 Observation 数 */
  count: number
  observations: Observation[]
}

/** 按 (date asc, createdAt asc) 排序 —— 正序时间链 */
export function byDateAsc(a: Observation, b: Observation): number {
  return (
    a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)
  )
}

/** 按 (date desc, createdAt desc) 排序 —— 倒序列表 */
export function byDateDesc(a: Observation, b: Observation): number {
  return (
    b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
  )
}

/** 聚合单个 issue（输入为该 issue 的全部 Observation，无序即可） */
export function aggregateIssue(
  issueId: string,
  plantId: string,
  observations: readonly Observation[],
): IssueAggregate | null {
  if (observations.length === 0) return null
  const sorted = [...observations].sort(byDateAsc)
  const first = sorted[0]
  const latest = sorted[sorted.length - 1]
  return {
    issueId,
    plantId,
    type: first.type,
    status: latest.status ?? 'monitoring',
    firstObserved: first.date,
    latestUpdate: latest.date,
    nextFollowUpDate: latest.followUpDate ?? null,
    count: sorted.length,
    observations: sorted,
  }
}

/**
 * 将全部 Observation 归并为 issue 聚合列表（仅保留 status !== resolved）。
 * 普通 Observation（issueId = null）不参与。
 */
export function activeIssueAggregates(
  observations: readonly Observation[],
): IssueAggregate[] {
  const byIssue = new Map<string, Observation[]>()
  for (const o of observations) {
    if (!o.issueId) continue
    const list = byIssue.get(o.issueId)
    if (list) list.push(o)
    else byIssue.set(o.issueId, [o])
  }
  const result: IssueAggregate[] = []
  for (const [issueId, list] of byIssue) {
    const agg = aggregateIssue(issueId, list[0].plantId, list)
    if (agg && agg.status !== 'resolved') result.push(agg)
  }
  // 展示顺序：最近更新的在前
  return result.sort((a, b) =>
    b.latestUpdate.localeCompare(a.latestUpdate),
  )
}

/**
 * 每个 issueId 的「当前聚合状态」（Phase 3 polish）：
 * 以该 issue 最新 Observation 决定（latest.status ?? 'monitoring'）。
 * 用于 Observation History 的 Issue 徽标——徽标表达的是 Issue 当前状态，
 * 而非某条 Observation 写入时的 status。
 */
export function currentIssueStatusByIssueId(
  observations: readonly Observation[],
): Map<string, IssueStatus> {
  const latestByIssue = new Map<string, Observation>()
  for (const o of observations) {
    if (!o.issueId) continue
    const existing = latestByIssue.get(o.issueId)
    if (!existing || byDateAsc(existing, o) < 0) latestByIssue.set(o.issueId, o)
  }
  const result = new Map<string, IssueStatus>()
  for (const [issueId, latest] of latestByIssue) {
    result.set(issueId, latest.status ?? 'monitoring')
  }
  return result
}

/**
 * 重链 + 重算（Phase 3 §14）：删除 issue 内某条后调用（纯函数，返回值需持久化的记录）。
 * - 正序后：首条 followUpToObservationId = null；后续逐条指向前一条
 * - 最新一条重新计算状态：latest.status ?? 'monitoring'
 * 只返回「需要写回」的记录（调用方在同一 transaction 内 put）。
 */
export function rechainAndRecalc(
  remaining: readonly Observation[],
): Observation[] {
  if (remaining.length === 0) return []
  const sorted = [...remaining].sort(byDateAsc)
  const changed: Observation[] = []
  sorted.forEach((o, i) => {
    const nextFollowUpTo = i === 0 ? null : sorted[i - 1].id
    if (o.followUpToObservationId !== nextFollowUpTo) {
      changed.push({ ...o, followUpToObservationId: nextFollowUpTo })
    }
  })
  const latest = sorted[sorted.length - 1]
  const nextStatus = latest.status ?? 'monitoring'
  if (latest.status !== nextStatus) {
    const idx = changed.findIndex((c) => c.id === latest.id)
    if (idx >= 0) changed[idx] = { ...changed[idx], status: nextStatus }
    else changed.push({ ...latest, status: nextStatus })
  }
  return changed
}
