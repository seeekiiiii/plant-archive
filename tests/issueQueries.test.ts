import { describe, expect, it } from 'vitest'
import type { Observation } from '../src/domain/types'
import {
  activeIssueAggregates,
  aggregateIssue,
  currentIssueStatusByIssueId,
  rechainAndRecalc,
} from '../src/domain/issueQueries'

/** 构造测试 Observation（只填聚合相关的字段） */
function obs(
  partial: Partial<Observation> & {
    id: string
    plantId: string
    type: Observation['type']
    date: string
  },
): Observation {
  return {
    severity: null,
    progress: null,
    description: null,
    photoIds: [],
    hypothesis: null,
    actionTaken: null,
    result: null,
    issueId: null,
    followUpToObservationId: null,
    followUpDate: null,
    status: null,
    learning: null,
    createdAt: partial.date,
    updatedAt: partial.date,
    ...partial,
  }
}

const PLANT = 'plant-1'

describe('aggregateIssue（§6：Issue = Observation 聚合视图）', () => {
  it('类型取第一条；状态取最新一条；无 status fallback = monitoring', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'brown_tip', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open', followUpDate: '2026-08-10' }),
      obs({ id: 'b', plantId: PLANT, type: 'brown_tip', date: '2026-08-08T08:00:00.000Z', issueId: 'i1', followUpToObservationId: 'a' }),
    ]
    const agg = aggregateIssue('i1', PLANT, list)
    expect(agg?.type).toBe('brown_tip')
    expect(agg?.status).toBe('monitoring')
    expect(agg?.firstObserved).toBe('2026-08-01T08:00:00.000Z')
    expect(agg?.latestUpdate).toBe('2026-08-08T08:00:00.000Z')
    expect(agg?.nextFollowUpDate).toBeNull()
    expect(agg?.count).toBe(2)
  })

  it('最新一条为 resolved → 状态 resolved，next follow-up 取最新一条的 followUpDate', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'brown_tip', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'r', plantId: PLANT, type: 'recovery', date: '2026-08-15T08:00:00.000Z', issueId: 'i1', status: 'resolved', progress: 'recovered' }),
    ]
    const agg = aggregateIssue('i1', PLANT, list)
    expect(agg?.status).toBe('resolved')
    expect(agg?.type).toBe('brown_tip') // 起源类型不变
  })

  it('空列表 → null', () => {
    expect(aggregateIssue('i1', PLANT, [])).toBeNull()
  })

  it('输入乱序时仍按时间正序输出 observations', () => {
    const list = [
      obs({ id: 'c', plantId: PLANT, type: 'pest', date: '2026-08-09T08:00:00.000Z', issueId: 'i1' }),
      obs({ id: 'a', plantId: PLANT, type: 'pest', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
    ]
    const agg = aggregateIssue('i1', PLANT, list)
    expect(agg?.observations.map((o) => o.id)).toEqual(['a', 'c'])
  })
})

describe('activeIssueAggregates（§7：只展示 status !== resolved）', () => {
  it('普通 Observation（issueId=null）不参与聚合', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'new_leaf', date: '2026-08-01T08:00:00.000Z' }),
    ]
    expect(activeIssueAggregates(list)).toEqual([])
  })

  it('resolved 的 issue 被过滤；open / monitoring 保留', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'brown_tip', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'b', plantId: PLANT, type: 'leaf_drop', date: '2026-08-02T08:00:00.000Z', issueId: 'i2', status: 'open' }),
      obs({ id: 'c', plantId: PLANT, type: 'wilting', date: '2026-08-03T08:00:00.000Z', issueId: 'i3', status: 'resolved' }),
    ]
    const issues = activeIssueAggregates(list)
    expect(issues.map((i) => i.issueId).sort()).toEqual(['i1', 'i2'])
  })

  it('同一 issue 多条记录合并为一个聚合，最近更新的在前', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'pest', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'b', plantId: PLANT, type: 'pest', date: '2026-08-10T08:00:00.000Z', issueId: 'i1' }),
      obs({ id: 'c', plantId: PLANT, type: 'yellow_leaf', date: '2026-08-12T08:00:00.000Z', issueId: 'i2', status: 'open' }),
    ]
    const issues = activeIssueAggregates(list)
    expect(issues.map((i) => i.issueId)).toEqual(['i2', 'i1'])
    expect(issues[1].count).toBe(2)
  })

  it('空输入 → []', () => {
    expect(activeIssueAggregates([])).toEqual([])
  })
})

describe('currentIssueStatusByIssueId（Phase 3 polish：徽标 = 当前聚合状态）', () => {
  it('已解决 issue：原始焦尖与恢复记录都映射为 resolved', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'brown_tip', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'r', plantId: PLANT, type: 'recovery', date: '2026-08-15T08:00:00.000Z', issueId: 'i1', status: 'resolved' }),
    ]
    const map = currentIssueStatusByIssueId(list)
    expect(map.get('i1')).toBe('resolved')
  })

  it('最新一条无 status → fallback = monitoring', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'pest', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'b', plantId: PLANT, type: 'pest', date: '2026-08-02T08:00:00.000Z', issueId: 'i1' }),
    ]
    expect(currentIssueStatusByIssueId(list).get('i1')).toBe('monitoring')
  })

  it('多个 issue 互不影响；普通 Observation 不参与', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'brown_tip', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'b', plantId: PLANT, type: 'yellow_leaf', date: '2026-08-02T08:00:00.000Z', issueId: 'i2', status: 'open' }),
      obs({ id: 'c', plantId: PLANT, type: 'yellow_leaf', date: '2026-08-03T08:00:00.000Z', issueId: 'i2', status: 'resolved' }),
      obs({ id: 'd', plantId: PLANT, type: 'new_leaf', date: '2026-08-04T08:00:00.000Z' }),
    ]
    const map = currentIssueStatusByIssueId(list)
    expect(map.get('i1')).toBe('open')
    expect(map.get('i2')).toBe('resolved')
    expect(map.size).toBe(2)
  })

  it('空输入 → 空 Map', () => {
    expect(currentIssueStatusByIssueId([]).size).toBe(0)
  })
})

describe('rechainAndRecalc（§14：删除后重链 + 状态重算）', () => {
  it('空列表 → 无需写回', () => {
    expect(rechainAndRecalc([])).toEqual([])
  })

  it('首条 followUpToObservationId = null（成为新起点）', () => {
    const list = [
      obs({ id: 'b', plantId: PLANT, type: 'brown_tip', date: '2026-08-02T08:00:00.000Z', issueId: 'i1', followUpToObservationId: 'a' }),
      obs({ id: 'c', plantId: PLANT, type: 'brown_tip', date: '2026-08-03T08:00:00.000Z', issueId: 'i1', followUpToObservationId: 'b' }),
    ]
    const changed = rechainAndRecalc(list)
    const b = changed.find((o) => o.id === 'b')
    expect(b?.followUpToObservationId).toBeNull()
    const c = changed.find((o) => o.id === 'c')
    expect(c?.followUpToObservationId).toBe('b')
  })

  it('中间 follow-up 被删后，后续链路重连到前一条', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'brown_tip', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'c', plantId: PLANT, type: 'brown_tip', date: '2026-08-03T08:00:00.000Z', issueId: 'i1', followUpToObservationId: 'b' }),
    ]
    const changed = rechainAndRecalc(list)
    const c = changed.find((o) => o.id === 'c')
    expect(c?.followUpToObservationId).toBe('a')
  })

  it('最新一条 status 为空 → fallback = monitoring', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'brown_tip', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'b', plantId: PLANT, type: 'brown_tip', date: '2026-08-02T08:00:00.000Z', issueId: 'i1' }),
    ]
    const changed = rechainAndRecalc(list)
    const b = changed.find((o) => o.id === 'b')
    expect(b?.status).toBe('monitoring')
  })

  it('最新一条已有状态（open）→ 保持不变，不写回', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'brown_tip', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
    ]
    expect(rechainAndRecalc(list)).toEqual([])
  })

  it('链条已正确时返回最小写回集合', () => {
    const list = [
      obs({ id: 'a', plantId: PLANT, type: 'pest', date: '2026-08-01T08:00:00.000Z', issueId: 'i1', status: 'open' }),
      obs({ id: 'b', plantId: PLANT, type: 'pest', date: '2026-08-02T08:00:00.000Z', issueId: 'i1', followUpToObservationId: 'a', status: 'monitoring' }),
    ]
    expect(rechainAndRecalc(list)).toEqual([])
  })
})
