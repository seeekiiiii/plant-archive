import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/db'
import { seedDemoData } from '../src/db/seed'
import { observationService } from '../src/services/observationService'
import { observationRepository } from '../src/repositories/observationRepository'
import type { Observation, ObservationType } from '../src/domain/types'

const PLANT_ID = 'seed-plant-dorayaki-anthurium'
const OTHER_PLANT_ID = 'seed-plant-mathilde-hoya'

async function freshDb() {
  await db.delete()
  await db.open()
  await seedDemoData(true)
}

beforeEach(async () => {
  await freshDb()
})

/** 建一条带固定日期的 Observation，可选 Track */
async function createObs(
  plantId: string,
  type: ObservationType,
  date: string,
  track = false,
): Promise<string> {
  return observationService.createObservation(
    plantId,
    { type, date },
    track ? { trackAsIssue: true } : undefined,
  )
}

/** 读取某 issue 的全部记录（正序） */
async function issueRecords(plantId: string, issueId: string): Promise<Observation[]> {
  return observationRepository.getByIssueId(plantId, issueId)
}

/** 建立一条标准 issue 链：A(open, tracked) → B(follow-up) → C(follow-up) */
async function seedChain() {
  const a = await createObs(PLANT_ID, 'brown_tip', '2026-08-01T08:00:00.000Z', true)
  const issueId = (await db.observations.get(a))!.issueId!
  const b = await observationService.createFollowUp({
    plantId: PLANT_ID,
    issueId,
    followUpToObservationId: a,
    date: '2026-08-05T08:00:00.000Z',
  })
  const c = await observationService.createFollowUp({
    plantId: PLANT_ID,
    issueId,
    followUpToObservationId: b,
    date: '2026-08-10T08:00:00.000Z',
  })
  return { a, b, c, issueId }
}

describe('创建普通 Observation（§1 / §3）', () => {
  it('最简路径：类型 + 默认 date = now；issueId / status 均为 null', async () => {
    const before = Date.now()
    const id = await observationService.createObservation(PLANT_ID, { type: 'new_leaf' })
    const after = Date.now()
    const o = await db.observations.get(id)
    expect(o).toBeDefined()
    expect(o?.plantId).toBe(PLANT_ID)
    expect(o?.type).toBe('new_leaf')
    expect(o?.issueId).toBeNull()
    expect(o?.status).toBeNull()
    expect(o?.followUpToObservationId).toBeNull()
    expect(o?.severity).toBeNull()
    expect(o?.progress).toBeNull()
    const ts = Date.parse(o?.date ?? '')
    expect(ts).toBeGreaterThanOrEqual(before - 1000)
    expect(ts).toBeLessThanOrEqual(after + 1000)
  })

  it('普通生长记录绝不成为 Issue：new_leaf + trackAsIssue → 拒绝', async () => {
    await expect(
      observationService.createObservation(
        PLANT_ID,
        { type: 'new_leaf', date: '2026-08-01T08:00:00.000Z' },
        { trackAsIssue: true },
      ),
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_ALLOWED_FOR_TYPE' })
    expect(await observationRepository.count()).toBe(0)
  })

  it('recovery 同样不允许跟踪', async () => {
    await expect(
      observationService.createObservation(
        PLANT_ID,
        { type: 'recovery', date: '2026-08-01T08:00:00.000Z' },
        { trackAsIssue: true },
      ),
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_ALLOWED_FOR_TYPE' })
  })

  it('其他（other）类型允许跟踪（可能是未列出的问题）', async () => {
    const id = await observationService.createObservation(
      PLANT_ID,
      { type: 'other', date: '2026-08-01T08:00:00.000Z' },
      { trackAsIssue: true },
    )
    const o = await db.observations.get(id)
    expect(o?.issueId).toBeTruthy()
    expect(o?.status).toBe('open')
  })

  it('invalid Plant → PLANT_NOT_FOUND，不写入任何记录', async () => {
    await expect(
      observationService.createObservation('nope', { type: 'new_leaf' }),
    ).rejects.toMatchObject({ code: 'PLANT_NOT_FOUND' })
    expect(await observationRepository.count()).toBe(0)
  })
})

describe('Track as Issue（§3：用户主动开启）', () => {
  it('问题类 Observation → issueId 自动生成（UUID）且 status=open', async () => {
    const id = await createObs(PLANT_ID, 'brown_tip', '2026-08-01T08:00:00.000Z')
    const issueId = await observationService.trackAsIssue(id)
    expect(issueId).toMatch(/^[0-9a-f-]{36}$/)

    const o = await db.observations.get(id)
    expect(o?.issueId).toBe(issueId)
    expect(o?.status).toBe('open')
  })

  it('issueId 每次生成都不同（独立 UUID）', async () => {
    const id1 = await createObs(PLANT_ID, 'pest', '2026-08-01T08:00:00.000Z')
    const id2 = await createObs(PLANT_ID, 'pest', '2026-08-02T08:00:00.000Z')
    const i1 = await observationService.trackAsIssue(id1)
    const i2 = await observationService.trackAsIssue(id2)
    expect(i1).not.toBe(i2)
  })

  it('已跟踪的记录重复 Track → ISSUE_ALREADY_TRACKED，原 issueId 不变', async () => {
    const id = await createObs(PLANT_ID, 'brown_tip', '2026-08-01T08:00:00.000Z', true)
    const original = (await db.observations.get(id))!.issueId
    await expect(observationService.trackAsIssue(id)).rejects.toMatchObject({
      code: 'ISSUE_ALREADY_TRACKED',
    })
    expect((await db.observations.get(id))?.issueId).toBe(original)
  })

  it('生长类型不允许 Track → ISSUE_NOT_ALLOWED_FOR_TYPE', async () => {
    const id = await createObs(PLANT_ID, 'flowering', '2026-08-01T08:00:00.000Z')
    await expect(observationService.trackAsIssue(id)).rejects.toMatchObject({
      code: 'ISSUE_NOT_ALLOWED_FOR_TYPE',
    })
  })

  it('记录不存在 → OBSERVATION_NOT_FOUND', async () => {
    await expect(observationService.trackAsIssue('nope')).rejects.toMatchObject({
      code: 'OBSERVATION_NOT_FOUND',
    })
  })
})

describe('Follow-up（§9：自动继承 + followUpToObservationId）', () => {
  it('继承 plantId / issueId / type；status 为 null；followUpToObservationId 指向被跟进记录', async () => {
    const { a, b, issueId } = await seedChain()
    const target = await db.observations.get(a)
    const followUp = await db.observations.get(b)

    expect(followUp?.plantId).toBe(PLANT_ID)
    expect(followUp?.issueId).toBe(issueId)
    expect(followUp?.type).toBe(target?.type) // 继承类型 brown_tip
    expect(followUp?.followUpToObservationId).toBe(a)
    expect(followUp?.status).toBeNull()
  })

  it('用户主要补充 date / progress / severity / description / hypothesis / actionTaken / followUpDate', async () => {
    const { a, issueId } = await seedChain()
    const id = await observationService.createFollowUp({
      plantId: PLANT_ID,
      issueId,
      followUpToObservationId: a,
      date: '2026-08-06T08:00:00.000Z',
      severity: 'high',
      progress: 'improving',
      description: '焦尖没有扩散',
      hypothesis: '湿度提升有效',
      actionTaken: '继续加湿',
      followUpDate: '2026-08-20',
    })
    const o = await db.observations.get(id)
    expect(o?.severity).toBe('high')
    expect(o?.progress).toBe('improving')
    expect(o?.description).toBe('焦尖没有扩散')
    expect(o?.hypothesis).toBe('湿度提升有效')
    expect(o?.actionTaken).toBe('继续加湿')
    expect(o?.followUpDate).toBe('2026-08-20')
  })

  it('issueId 不允许跨 Plant 复用：目标记录属于另一植物 → ISSUE_NOT_FOUND', async () => {
    const a = await createObs(PLANT_ID, 'brown_tip', '2026-08-01T08:00:00.000Z', true)
    const issueId = (await db.observations.get(a))!.issueId!
    // 目标记录属于 PLANT_ID，但调用方声称 OTHER_PLANT_ID
    await expect(
      observationService.createFollowUp({
        plantId: OTHER_PLANT_ID,
        issueId,
        followUpToObservationId: a,
        date: '2026-08-05T08:00:00.000Z',
      }),
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' })
  })

  it('目标记录的 issueId 与传入不一致 → ISSUE_NOT_FOUND', async () => {
    const a = await createObs(PLANT_ID, 'brown_tip', '2026-08-01T08:00:00.000Z', true)
    // 传一个不存在的 issueId（目标记录实际为其他 issue）
    await expect(
      observationService.createFollowUp({
        plantId: PLANT_ID,
        issueId: 'ghost-issue',
        followUpToObservationId: a,
        date: '2026-08-05T08:00:00.000Z',
      }),
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' })
  })

  it('invalid Plant → PLANT_NOT_FOUND', async () => {
    const { a, issueId } = await seedChain()
    await expect(
      observationService.createFollowUp({
        plantId: 'nope',
        issueId,
        followUpToObservationId: a,
      }),
    ).rejects.toMatchObject({ code: 'PLANT_NOT_FOUND' })
  })
})

describe('severity / progress 独立（§5）', () => {
  it('severity = high 与 progress = improving 可以共存', async () => {
    const id = await observationService.createObservation(PLANT_ID, {
      type: 'brown_tip',
      date: '2026-08-01T08:00:00.000Z',
      severity: 'high',
      progress: 'improving',
    })
    const o = await db.observations.get(id)
    expect(o?.severity).toBe('high')
    expect(o?.progress).toBe('improving')
  })
})

describe('Resolve Issue（§10：不修改旧记录）', () => {
  it('新增 recovery + recovered + resolved；旧 Observation 全部原样保留', async () => {
    const { issueId } = await seedChain()
    const before = await issueRecords(PLANT_ID, issueId)
    const snapshot = before.map((o) => ({ ...o }))

    const rid = await observationService.resolveIssue(PLANT_ID, issueId, {
      date: '2026-08-15T08:00:00.000Z',
      result: '移到散射光后新叶不再焦尖',
    })

    const after = await issueRecords(PLANT_ID, issueId)
    expect(after.length).toBe(before.length + 1)
    // 旧记录未被动过
    for (let i = 0; i < snapshot.length; i += 1) {
      expect(after[i]).toEqual(snapshot[i])
    }
    const resolved = await db.observations.get(rid)
    expect(resolved?.type).toBe('recovery')
    expect(resolved?.progress).toBe('recovered')
    expect(resolved?.status).toBe('resolved')
    expect(resolved?.followUpToObservationId).toBe(after[after.length - 2].id)
  })

  it('Result / Learning（conclusion + confidence）保存', async () => {
    const { issueId } = await seedChain()
    const rid = await observationService.resolveIssue(PLANT_ID, issueId, {
      date: '2026-08-15T08:00:00.000Z',
      result: '新叶健康',
      learning: { conclusion: '焦尖多半是空气太干', confidence: 'medium' },
    })
    const o = await db.observations.get(rid)
    expect(o?.result).toBe('新叶健康')
    expect(o?.learning).toEqual({
      conclusion: '焦尖多半是空气太干',
      confidence: 'medium',
    })
  })

  it('resolve 后聚合状态 = resolved，从 Active Issues 消失', async () => {
    const { issueId } = await seedChain()
    const aggBefore = await observationService.getIssueAggregate(PLANT_ID, issueId)
    expect(aggBefore.status).toBe('monitoring')

    await observationService.resolveIssue(PLANT_ID, issueId, {
      date: '2026-08-15T08:00:00.000Z',
    })
    const aggAfter = await observationService.getIssueAggregate(PLANT_ID, issueId)
    expect(aggAfter.status).toBe('resolved')

    const all = await observationRepository.getByPlant(PLANT_ID)
    const active = all.filter((o) => o.issueId === issueId)
    expect(active.some((o) => o.status === 'resolved')).toBe(true)
  })

  it('issue 不存在 → ISSUE_NOT_FOUND', async () => {
    await expect(
      observationService.resolveIssue(PLANT_ID, 'ghost', {}),
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' })
  })
})

describe('编辑（§13）', () => {
  it('允许修改 date / severity / progress / description / hypothesis / actionTaken / followUpDate / result / learning', async () => {
    const id = await createObs(PLANT_ID, 'brown_tip', '2026-08-01T08:00:00.000Z')
    await observationService.updateObservation(id, {
      date: '2026-08-02T09:00:00.000Z',
      severity: 'medium',
      progress: 'worse',
      description: '扩散到第三片叶',
      hypothesis: '光照过强',
      actionTaken: '移到东窗',
      followUpDate: '2026-08-20',
      result: '稳定',
      learning: { conclusion: '东窗合适', confidence: 'high' },
    })
    const o = await db.observations.get(id)
    expect(o?.date).toBe('2026-08-02T09:00:00.000Z')
    expect(o?.severity).toBe('medium')
    expect(o?.progress).toBe('worse')
    expect(o?.description).toBe('扩散到第三片叶')
    expect(o?.hypothesis).toBe('光照过强')
    expect(o?.actionTaken).toBe('移到东窗')
    expect(o?.followUpDate).toBe('2026-08-20')
    expect(o?.result).toBe('稳定')
    expect(o?.learning).toEqual({ conclusion: '东窗合适', confidence: 'high' })
  })

  it('plantId / issueId / followUpToObservationId / type / status 不可被普通编辑修改', async () => {
    const { a, b } = await seedChain()
    const snapshot = await db.observations.get(a)

    await observationService.updateObservation(a, {
      description: '只改描述',
      date: '2026-08-02T09:00:00.000Z',
    })
    const o = await db.observations.get(a)
    expect(o?.plantId).toBe(snapshot?.plantId)
    expect(o?.issueId).toBe(snapshot?.issueId)
    expect(o?.type).toBe(snapshot?.type)
    expect(o?.status).toBe(snapshot?.status)
    // followUpToObservationId 保持为 null（首条）
    expect(o?.followUpToObservationId).toBeNull()
    // b 的 followUpToObservationId 仍指向 a
    expect((await db.observations.get(b))?.followUpToObservationId).toBe(a)
    expect(o?.description).toBe('只改描述')
  })

  it('记录不存在 → OBSERVATION_NOT_FOUND', async () => {
    await expect(observationService.updateObservation('nope', {})).rejects.toMatchObject({
      code: 'OBSERVATION_NOT_FOUND',
    })
  })
})

describe('删除（§14）', () => {
  it('删除普通 Observation：直接删除，不影响其他记录', async () => {
    const id = await createObs(PLANT_ID, 'new_leaf', '2026-08-01T08:00:00.000Z')
    const other = await createObs(PLANT_ID, 'flowering', '2026-08-02T08:00:00.000Z')
    await observationService.deleteObservation(id)
    expect(await db.observations.get(id)).toBeUndefined()
    expect(await db.observations.get(other)).toBeDefined()
  })

  it('删除 Issue 唯一记录：issue 自然消失', async () => {
    const a = await createObs(PLANT_ID, 'brown_tip', '2026-08-01T08:00:00.000Z', true)
    const issueId = (await db.observations.get(a))!.issueId!
    await observationService.deleteObservation(a)
    expect(await issueRecords(PLANT_ID, issueId)).toEqual([])
    await expect(
      observationService.getIssueAggregate(PLANT_ID, issueId),
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' })
  })

  it('删除第一条：最早剩余记录成为新起点，followUpToObservationId = null', async () => {
    const { a, b, c, issueId } = await seedChain()
    await observationService.deleteObservation(a)
    const remaining = await issueRecords(PLANT_ID, issueId)
    expect(remaining.map((o) => o.id)).toEqual([b, c])
    expect(remaining[0].followUpToObservationId).toBeNull()
    expect(remaining[1].followUpToObservationId).toBe(b)
  })

  it('删除中间 follow-up：后续链路重连到前一条', async () => {
    const { a, b, c, issueId } = await seedChain()
    await observationService.deleteObservation(b)
    const remaining = await issueRecords(PLANT_ID, issueId)
    expect(remaining.map((o) => o.id)).toEqual([a, c])
    expect(remaining[0].followUpToObservationId).toBeNull()
    expect(remaining[1].followUpToObservationId).toBe(a) // 重连到 a
  })

  it('删除最新 resolved：按剩余最新重算，status 为空 fallback = monitoring', async () => {
    const { issueId } = await seedChain()
    const rid = await observationService.resolveIssue(PLANT_ID, issueId, {
      date: '2026-08-15T08:00:00.000Z',
    })
    expect((await observationService.getIssueAggregate(PLANT_ID, issueId)).status).toBe(
      'resolved',
    )

    await observationService.deleteObservation(rid)
    const agg = await observationService.getIssueAggregate(PLANT_ID, issueId)
    expect(agg.status).toBe('monitoring') // 剩余最新 C 无 status → fallback
    // 剩余最新记录的 status 已持久化为 monitoring
    const remaining = await issueRecords(PLANT_ID, issueId)
    expect(remaining[remaining.length - 1].status).toBe('monitoring')
  })

  it('删除最新 follow-up（非 resolved）：状态回到剩余最新（open）', async () => {
    const { b, c, issueId } = await seedChain()
    expect((await observationService.getIssueAggregate(PLANT_ID, issueId)).status).toBe(
      'monitoring',
    )
    await observationService.deleteObservation(c)
    const agg = await observationService.getIssueAggregate(PLANT_ID, issueId)
    expect(agg.status).toBe('monitoring') // 剩余最新 B 无 status → fallback monitoring
    // 再删 B → 只剩首条 open
    await observationService.deleteObservation(b)
    expect(
      (await observationService.getIssueAggregate(PLANT_ID, issueId)).status,
    ).toBe('open')
  })

  it('记录不存在 → OBSERVATION_NOT_FOUND', async () => {
    await expect(observationService.deleteObservation('nope')).rejects.toMatchObject({
      code: 'OBSERVATION_NOT_FOUND',
    })
  })
})

describe('Issue 聚合查询（§8）', () => {
  it('issueId 不属于当前 Plant → ISSUE_NOT_FOUND', async () => {
    const { issueId } = await seedChain()
    await expect(
      observationService.getIssueAggregate(OTHER_PLANT_ID, issueId),
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' })
  })

  it('invalid issueId → ISSUE_NOT_FOUND', async () => {
    await expect(
      observationService.getIssueAggregate(PLANT_ID, 'ghost'),
    ).rejects.toMatchObject({ code: 'ISSUE_NOT_FOUND' })
  })
})

describe('事务与持久化', () => {
  it('createObservation 写入失败 → 无残留', async () => {
    const spy = vi
      .spyOn(db.observations, 'add')
      .mockRejectedValueOnce(new Error('boom'))
    await expect(
      observationService.createObservation(PLANT_ID, { type: 'new_leaf' }),
    ).rejects.toThrow('boom')
    spy.mockRestore()
    expect(await observationRepository.count()).toBe(0)
  })

  it('deleteObservation 中途失败 → 原记录保留（事务回滚）', async () => {
    const { a, issueId } = await seedChain()
    const spy = vi.spyOn(db.observations, 'delete').mockRejectedValueOnce(new Error('boom'))
    await expect(observationService.deleteObservation(a)).rejects.toThrow('boom')
    spy.mockRestore()
    // 事务回滚：记录仍在，issue 完好
    expect(await db.observations.get(a)).toBeDefined()
    expect((await issueRecords(PLANT_ID, issueId)).length).toBe(3)
  })

  it('reload 后 Observation 与 Issue 关系持久化', async () => {
    const { a, issueId } = await seedChain()
    db.close()
    await db.open()
    const o = await db.observations.get(a)
    expect(o?.issueId).toBe(issueId)
    expect(o?.status).toBe('open')
    expect(await issueRecords(PLANT_ID, issueId)).toHaveLength(3)
  })
})
