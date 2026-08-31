import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import { seedDemoData } from '../src/db/seed'
import { DomainError } from '../src/domain/errors'
import { careLogRepository } from '../src/repositories/careLogRepository'
import { plantRepository } from '../src/repositories/plantRepository'
import { relocationService } from '../src/services/relocationService'

const PLANT_ID = 'seed-plant-dorayaki-anthurium'
const HOME = 'seed-space-home'
const LIVING = 'seed-space-living-room'
const PLANT_AREA = 'seed-space-plant-area'

async function freshDb() {
  await db.delete()
  await db.open()
  await seedDemoData(true)
}

async function currentSpace(plantId: string) {
  return (await db.plants.get(plantId))?.currentSpaceId ?? null
}

beforeEach(async () => {
  await freshDb()
})

describe('relocationService.relocatePlant（§19：事件 + 状态原子更新）', () => {
  it('创建 relocation 记录并同步更新 currentSpaceId', async () => {
    const logId = await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: LIVING,
      reason: '移到客厅',
    })

    const log = await db.careLogs.get(logId)
    expect(log?.type).toBe('relocation')
    expect(log?.relocation?.fromSpaceId).toBe(PLANT_AREA)
    expect(log?.relocation?.toSpaceId).toBe(LIVING)
    expect(log?.relocation?.reason).toBe('移到客厅')
    expect(await currentSpace(PLANT_ID)).toBe(LIVING)
  })

  it('目标空间不存在 → 抛 SPACE_NOT_FOUND，不产生任何写入（rollback）', async () => {
    const before = await currentSpace(PLANT_ID)
    await expect(
      relocationService.relocatePlant({
        plantId: PLANT_ID,
        toSpaceId: 'nope',
      }),
    ).rejects.toBeInstanceOf(DomainError)

    expect(await currentSpace(PLANT_ID)).toBe(before)
    expect(await careLogRepository.getByPlantAndType(PLANT_ID, 'relocation')).toHaveLength(0)
  })

  it('植物不存在 → 抛 PLANT_NOT_FOUND', async () => {
    await expect(
      relocationService.relocatePlant({ plantId: 'nope', toSpaceId: HOME }),
    ).rejects.toMatchObject({ code: 'PLANT_NOT_FOUND' })
  })

  it('连续多次搬迁：currentSpaceId 始终等于最新一条', async () => {
    await relocationService.relocatePlant({ plantId: PLANT_ID, toSpaceId: LIVING })
    await relocationService.relocatePlant({ plantId: PLANT_ID, toSpaceId: HOME })
    expect(await currentSpace(PLANT_ID)).toBe(HOME)

    const relocations = await careLogRepository.getRelocationsByPlant(PLANT_ID)
    expect(relocations).toHaveLength(2)
    expect(relocations[0].relocation?.toSpaceId).toBe(HOME)
    expect(relocations[1].relocation?.toSpaceId).toBe(LIVING)
  })
})

describe('relocationService.updateRelocation（§20：仅最新一条影响当前状态）', () => {
  it('编辑最新一条并修改 toSpaceId → currentSpaceId 同步更新', async () => {
    await relocationService.relocatePlant({ plantId: PLANT_ID, toSpaceId: LIVING })
    const latest = (await careLogRepository.getRelocationsByPlant(PLANT_ID))[0]

    await relocationService.updateRelocation(latest.id, { toSpaceId: HOME })
    expect(await currentSpace(PLANT_ID)).toBe(HOME)
  })

  it('编辑历史（非最新）一条 → currentSpaceId 不受影响', async () => {
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: LIVING,
      date: '2026-01-01T10:00:00.000Z',
    })
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: HOME,
      date: '2026-02-01T10:00:00.000Z',
    })
    const older = (await careLogRepository.getRelocationsByPlant(PLANT_ID))[1]

    await relocationService.updateRelocation(older.id, { toSpaceId: PLANT_AREA })
    expect(await currentSpace(PLANT_ID)).toBe(HOME) // 最新一条仍是 HOME
    const updated = await db.careLogs.get(older.id)
    expect(updated?.relocation?.toSpaceId).toBe(PLANT_AREA)
  })

  it('目标空间不存在 → rollback，不修改任何数据', async () => {
    await relocationService.relocatePlant({ plantId: PLANT_ID, toSpaceId: LIVING })
    const latest = (await careLogRepository.getRelocationsByPlant(PLANT_ID))[0]

    await expect(
      relocationService.updateRelocation(latest.id, { toSpaceId: 'nope' }),
    ).rejects.toMatchObject({ code: 'SPACE_NOT_FOUND' })

    expect(await currentSpace(PLANT_ID)).toBe(LIVING)
    expect((await db.careLogs.get(latest.id))?.relocation?.toSpaceId).toBe(LIVING)
  })
})

describe('relocationService.deleteRelocation（§20）', () => {
  it('删除最新一条 → 恢复上一条的 toSpaceId', async () => {
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: LIVING,
      date: '2026-01-01T10:00:00.000Z',
    })
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: HOME,
      date: '2026-02-01T10:00:00.000Z',
    })
    expect(await currentSpace(PLANT_ID)).toBe(HOME)

    const latest = (await careLogRepository.getRelocationsByPlant(PLANT_ID))[0]
    await relocationService.deleteRelocation(latest.id)

    expect(await currentSpace(PLANT_ID)).toBe(LIVING) // 恢复上一条
    expect(await careLogRepository.getRelocationsByPlant(PLANT_ID)).toHaveLength(1)
  })

  it('删除唯一一条 relocation → currentSpaceId 保持不变（不猜测历史位置）', async () => {
    await relocationService.relocatePlant({ plantId: PLANT_ID, toSpaceId: LIVING })
    const only = (await careLogRepository.getRelocationsByPlant(PLANT_ID))[0]

    await relocationService.deleteRelocation(only.id)

    expect(await currentSpace(PLANT_ID)).toBe(LIVING)
    expect(await careLogRepository.getRelocationsByPlant(PLANT_ID)).toHaveLength(0)
  })

  it('删除非最新一条 → currentSpaceId 不受影响', async () => {
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: LIVING,
      date: '2026-01-01T10:00:00.000Z',
    })
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: HOME,
      date: '2026-02-01T10:00:00.000Z',
    })
    const older = (await careLogRepository.getRelocationsByPlant(PLANT_ID))[1]

    await relocationService.deleteRelocation(older.id)

    expect(await currentSpace(PLANT_ID)).toBe(HOME)
  })

  it('删除不存在的记录 → RELOCATION_NOT_FOUND', async () => {
    await expect(
      relocationService.deleteRelocation('nope'),
    ).rejects.toMatchObject({ code: 'RELOCATION_NOT_FOUND' })
  })
})

describe('relocationService 与 plantRepository 一致', () => {
  it('getBySpace 反映搬迁后的状态', async () => {
    await relocationService.relocatePlant({ plantId: PLANT_ID, toSpaceId: LIVING })
    const inLiving = await plantRepository.getBySpace(LIVING)
    expect(inLiving.map((p) => p.id)).toContain(PLANT_ID)
  })
})

describe('Phase 2 补充：最新易主与补录过去时间', () => {
  it('编辑最新一条的 date 使其早于上一条 → 最新易主，currentSpaceId 重算', async () => {
    // R1: 2026-01 → LIVING；R2: 2026-02 → HOME（current = HOME）
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: LIVING,
      date: '2026-01-01T10:00:00.000Z',
    })
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: HOME,
      date: '2026-02-01T10:00:00.000Z',
    })
    expect(await currentSpace(PLANT_ID)).toBe(HOME)

    // 把 R2 的 date 改到 R1 之前 → R1 成为最新，current 应为 R1 的 toSpaceId
    const r2 = (await careLogRepository.getRelocationsByPlant(PLANT_ID))[0]
    await relocationService.updateRelocation(r2.id, {
      date: '2025-12-01T10:00:00.000Z',
    })

    expect(await currentSpace(PLANT_ID)).toBe(LIVING)
  })

  it('补录过去时间的 relocation → 不篡改当前位置', async () => {
    // 现在（2026-08）搬去 LIVING
    await relocationService.relocatePlant({ plantId: PLANT_ID, toSpaceId: LIVING })
    expect(await currentSpace(PLANT_ID)).toBe(LIVING)

    // 补录一条更早的历史搬移（→ HOME）
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: HOME,
      date: '2026-01-01T10:00:00.000Z',
    })

    // 最新仍是 LIVING 那条，当前位置不变
    expect(await currentSpace(PLANT_ID)).toBe(LIVING)
    expect(await careLogRepository.getRelocationsByPlant(PLANT_ID)).toHaveLength(2)
  })

  it('编辑历史一条的 date 并不影响最新 → currentSpaceId 不变', async () => {
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: LIVING,
      date: '2026-01-01T10:00:00.000Z',
    })
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: HOME,
      date: '2026-02-01T10:00:00.000Z',
    })
    const older = (await careLogRepository.getRelocationsByPlant(PLANT_ID))[1]

    await relocationService.updateRelocation(older.id, {
      date: '2025-06-01T10:00:00.000Z',
    })
    expect(await currentSpace(PLANT_ID)).toBe(HOME)
  })
})
