import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/db'
import { seedDemoData } from '../src/db/seed'
import { careLogService } from '../src/services/careLogService'
import { relocationService } from '../src/services/relocationService'
import { careLogRepository } from '../src/repositories/careLogRepository'

const PLANT_ID = 'seed-plant-dorayaki-anthurium'
const LIVING = 'seed-space-living-room'

async function freshDb() {
  await db.delete()
  await db.open()
  await seedDemoData(true)
}

beforeEach(async () => {
  await freshDb()
})

describe('careLogService.quickWater（§17：一键，不先开表单）', () => {
  it('一次调用即保存 plantId + type=watering + date=now', async () => {
    const before = Date.now()
    const id = await careLogService.quickWater(PLANT_ID)
    const after = Date.now()

    const log = await db.careLogs.get(id)
    expect(log).toBeDefined()
    expect(log?.plantId).toBe(PLANT_ID)
    expect(log?.type).toBe('watering')
    expect(log?.watering).toBeNull()
    expect(log?.notes).toBeNull()
    // date 为完整 datetime 且等于当前时间（±2s 容差）
    const ts = Date.parse(log?.date ?? '')
    expect(ts).toBeGreaterThanOrEqual(before - 1000)
    expect(ts).toBeLessThanOrEqual(after + 1000)
    // createdAt === updatedAt（首次创建）
    expect(log?.createdAt).toBe(log?.updatedAt)
  })

  it('植物不存在 → PLANT_NOT_FOUND，不写入任何记录', async () => {
    await expect(careLogService.quickWater('nope')).rejects.toMatchObject({
      code: 'PLANT_NOT_FOUND',
    })
    expect(await careLogRepository.count()).toBe(0)
  })
})

describe('careLogService.createCareLog', () => {
  it('浇水记录带完整 WateringDetails', async () => {
    const id = await careLogService.createCareLog(PLANT_ID, {
      type: 'watering',
      date: '2026-08-30T08:30:00.000Z',
      notes: '  见干见湿  ',
      watering: {
        amountMl: 250,
        method: '盆底浸水',
        soilConditionBefore: 'dry',
        potWeightFeeling: 'light',
        wateredThrough: true,
        drainageObserved: '通畅',
      },
    })

    const log = await db.careLogs.get(id)
    expect(log?.type).toBe('watering')
    expect(log?.notes).toBe('见干见湿') // trim
    expect(log?.watering).toEqual({
      amountMl: 250,
      method: '盆底浸水',
      soilConditionBefore: 'dry',
      potWeightFeeling: 'light',
      wateredThrough: true,
      drainageObserved: '通畅',
    })
  })

  it('施肥记录带 FertilizingDetails', async () => {
    const id = await careLogService.createCareLog(PLANT_ID, {
      type: 'fertilizing',
      date: '2026-08-30T08:30:00.000Z',
      notes: null,
      fertilizing: {
        productName: '花多多1号',
        dilution: '1:1000',
        method: '灌根',
      },
    })
    const log = await db.careLogs.get(id)
    expect(log?.fertilizing?.productName).toBe('花多多1号')
    expect(log?.fertilizing?.dilution).toBe('1:1000')
  })

  it('换盆记录带 RepottingDetails', async () => {
    const id = await careLogService.createCareLog(PLANT_ID, {
      type: 'repotting',
      date: '2026-08-30T08:30:00.000Z',
      notes: null,
      repotting: {
        fromPotSize: '12cm',
        toPotSize: '15cm',
        soilMix: '泥炭 + 珍珠岩',
        rootCondition: '健康，轻微盘根',
        rootPhotoIds: [],
      },
    })
    const log = await db.careLogs.get(id)
    expect(log?.repotting?.fromPotSize).toBe('12cm')
    expect(log?.repotting?.toPotSize).toBe('15cm')
  })

  it('普通类型（修剪等）仅 datetime + notes', async () => {
    const id = await careLogService.createCareLog(PLANT_ID, {
      type: 'pruning',
      date: '2026-08-30T09:00:00.000Z',
      notes: '剪掉两片黄叶',
    })
    const log = await db.careLogs.get(id)
    expect(log?.type).toBe('pruning')
    expect(log?.notes).toBe('剪掉两片黄叶')
    expect(log?.watering).toBeNull()
  })

  it('type = relocation → 拒绝，必须走 relocationService', async () => {
    await expect(
      careLogService.createCareLog(PLANT_ID, {
        type: 'relocation',
        date: '2026-08-30T09:00:00.000Z',
        notes: null,
      }),
    ).rejects.toMatchObject({ code: 'RELOCATION_USES_RELOCATION_SERVICE' })
  })

  it('植物不存在 → PLANT_NOT_FOUND', async () => {
    await expect(
      careLogService.createCareLog('nope', {
        type: 'watering',
        date: '2026-08-30T09:00:00.000Z',
        notes: null,
      }),
    ).rejects.toMatchObject({ code: 'PLANT_NOT_FOUND' })
  })

  it('date 缺失 → DATE_REQUIRED', async () => {
    await expect(
      careLogService.createCareLog(PLANT_ID, {
        type: 'watering',
        date: '',
        notes: null,
      }),
    ).rejects.toMatchObject({ code: 'DATE_REQUIRED' })
  })
})

describe('careLogService.updateCareLog（§7：保留 id/createdAt，type/plantId 不可改）', () => {
  it('补充 WateringDetails（Quick Water → 添加详情）', async () => {
    const id = await careLogService.quickWater(PLANT_ID)
    const before = await db.careLogs.get(id)

    await careLogService.updateCareLog(id, {
      watering: {
        amountMl: null,
        method: null,
        soilConditionBefore: 'dry',
        potWeightFeeling: 'very_light',
        wateredThrough: true,
        drainageObserved: null,
      },
      notes: '基质全干，浇透',
    })

    const after = await db.careLogs.get(id)
    expect(after?.id).toBe(id)
    expect(after?.createdAt).toBe(before?.createdAt)
    expect((after?.updatedAt ?? '') >= (before?.updatedAt ?? '')).toBe(true)
    expect(after?.type).toBe('watering')
    expect(after?.plantId).toBe(PLANT_ID)
    expect(after?.watering?.soilConditionBefore).toBe('dry')
    expect(after?.watering?.wateredThrough).toBe(true)
    expect(after?.notes).toBe('基质全干，浇透')
  })

  it('编辑换盆 details', async () => {
    const id = await careLogService.createCareLog(PLANT_ID, {
      type: 'repotting',
      date: '2026-08-30T08:30:00.000Z',
      notes: null,
      repotting: {
        fromPotSize: '12cm',
        toPotSize: '15cm',
        soilMix: null,
        rootCondition: null,
        rootPhotoIds: [],
      },
    })
    await careLogService.updateCareLog(id, {
      repotting: {
        fromPotSize: '12cm',
        toPotSize: '15cm',
        soilMix: '泥炭:珍珠岩 = 3:1',
        rootCondition: '健康',
        rootPhotoIds: [],
      },
    })
    const log = await db.careLogs.get(id)
    expect(log?.repotting?.soilMix).toBe('泥炭:珍珠岩 = 3:1')
  })

  it('记录不存在 → CARE_LOG_NOT_FOUND', async () => {
    await expect(careLogService.updateCareLog('nope', { notes: 'x' })).rejects.toMatchObject({
      code: 'CARE_LOG_NOT_FOUND',
    })
  })

  it('relocation 记录不允许走 updateCareLog', async () => {
    const id = await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: LIVING,
    })
    await expect(careLogService.updateCareLog(id, { notes: 'x' })).rejects.toMatchObject({
      code: 'RELOCATION_USES_RELOCATION_SERVICE',
    })
  })
})

describe('careLogService.deleteCareLog', () => {
  it('删除普通记录', async () => {
    const id = await careLogService.quickWater(PLANT_ID)
    await careLogService.deleteCareLog(id)
    expect(await db.careLogs.get(id)).toBeUndefined()
  })

  it('删除 relocation 委托 relocationService：恢复上一位置', async () => {
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: LIVING,
      date: '2026-01-01T10:00:00.000Z',
    })
    await relocationService.relocatePlant({
      plantId: PLANT_ID,
      toSpaceId: 'seed-space-home',
      date: '2026-02-01T10:00:00.000Z',
    })
    const relocations = await careLogRepository.getRelocationsByPlant(PLANT_ID)

    // 删除最新一条（经 careLogService 入口）
    await careLogService.deleteCareLog(relocations[0].id)
    expect(
      (await db.plants.get(PLANT_ID))?.currentSpaceId,
    ).toBe(LIVING)
  })

  it('记录不存在 → CARE_LOG_NOT_FOUND，数据保留', async () => {
    await expect(careLogService.deleteCareLog('nope')).rejects.toMatchObject({
      code: 'CARE_LOG_NOT_FOUND',
    })
  })
})

describe('事务回滚', () => {
  it('quickWater 写入失败 → 无残留', async () => {
    const spy = vi.spyOn(db.careLogs, 'add').mockRejectedValueOnce(new Error('boom'))
    await expect(careLogService.quickWater(PLANT_ID)).rejects.toThrow('boom')
    spy.mockRestore()
    expect(await careLogRepository.count()).toBe(0)
  })

  it('updateCareLog 中途失败 → 原记录原样保留', async () => {
    const id = await careLogService.quickWater(PLANT_ID)
    const before = await db.careLogs.get(id)

    const spy = vi.spyOn(db.careLogs, 'put').mockRejectedValueOnce(new Error('boom'))
    await expect(
      careLogService.updateCareLog(id, { notes: '不应写入' }),
    ).rejects.toThrow('boom')
    spy.mockRestore()

    const after = await db.careLogs.get(id)
    expect(after).toEqual(before)
  })
})

describe('reload 持久化（IndexedDB 真实读写）', () => {
  it('quickWater 后重新打开数据库，记录仍存在', async () => {
    const id = await careLogService.quickWater(PLANT_ID)

    // 模拟 reload：关闭后重开（数据仍在本机 IndexedDB）
    db.close()
    await db.open()

    const log = await db.careLogs.get(id)
    expect(log?.type).toBe('watering')
    expect(log?.plantId).toBe(PLANT_ID)
  })

  it('浇水详情补充后持久化', async () => {
    const id = await careLogService.quickWater(PLANT_ID)
    await careLogService.updateCareLog(id, {
      watering: {
        amountMl: null,
        method: null,
        soilConditionBefore: 'moist',
        potWeightFeeling: null,
        wateredThrough: false,
        drainageObserved: null,
      },
    })
    db.close()
    await db.open()
    const log = await db.careLogs.get(id)
    expect(log?.watering?.soilConditionBefore).toBe('moist')
    expect(log?.watering?.wateredThrough).toBe(false)
  })
})
