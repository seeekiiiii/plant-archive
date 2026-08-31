import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import { seedDemoData, SEED_SPACE_IDS } from '../src/db/seed'
import { DomainError } from '../src/domain/errors'
import { newId, nowIso } from '../src/domain/ids'
import type { CareLog, Observation, Plant } from '../src/domain/types'
import { plantService, type PlantFormInput } from '../src/services/plantService'

function baseInput(overrides: Partial<PlantFormInput> = {}): PlantFormInput {
  return {
    nickname: null,
    commonName: '测试植物',
    scientificName: null,
    cultivar: null,
    acquiredDate: null,
    source: null,
    purchasePrice: null,
    purchaseCurrency: null,
    conditionAtAcquisition: null,
    estimatedAge: null,
    lifeStage: null,
    family: null,
    genus: null,
    originRegion: null,
    description: null,
    appearanceNotes: null,
    growthForm: null,
    matureSize: null,
    petSafety: {
      dogSafe: 'unknown',
      catSafe: 'unknown',
      toxicityLevel: 'unknown',
      toxicParts: [],
      notes: null,
    },
    currentSpaceId: null,
    personalNotes: null,
    whyIBoughtIt: null,
    favoriteFeatures: null,
    ...overrides,
  }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedDemoData(true)
})

describe('plantService.createPlant', () => {
  it('成功建档：未知字段保持 null，petSafety 保持 unknown', async () => {
    const id = await plantService.createPlant(baseInput())
    const plant = await plantService.getPlant(id)
    expect(plant).toBeDefined()
    expect(plant?.commonName).toBe('测试植物')
    expect(plant?.nickname).toBeNull()
    expect(plant?.scientificName).toBeNull()
    expect(plant?.petSafety.dogSafe).toBe('unknown')
    expect(plant?.petSafety.catSafe).toBe('unknown')
    expect(plant?.createdAt).toBe(plant?.updatedAt)
  })

  it('空 commonName 拒绝', async () => {
    await expect(
      plantService.createPlant(baseInput({ commonName: '   ' })),
    ).rejects.toThrow(DomainError)
  })

  it('指定不存在的 Space 拒绝（位置必须来自现有 Space tree）', async () => {
    await expect(
      plantService.createPlant(baseInput({ currentSpaceId: 'no-such-space' })),
    ).rejects.toThrow(DomainError)
  })

  it('nickname 空白字符串归一化为 null（显示名回退 commonName）', async () => {
    const id = await plantService.createPlant(baseInput({ nickname: '   ' }))
    const plant = await plantService.getPlant(id)
    expect(plant?.nickname).toBeNull()
  })

  it('合法 Space 接受', async () => {
    const id = await plantService.createPlant(
      baseInput({ currentSpaceId: SEED_SPACE_IDS.plantArea }),
    )
    const plant = await plantService.getPlant(id)
    expect(plant?.currentSpaceId).toBe(SEED_SPACE_IDS.plantArea)
  })
})

describe('plantService.updatePlant', () => {
  it('保留 id / createdAt，更新 updatedAt 与字段', async () => {
    const id = await plantService.createPlant(baseInput())
    const before = (await plantService.getPlant(id)) as Plant

    // 保证 updatedAt 可区分
    await new Promise((r) => setTimeout(r, 5))

    await plantService.updatePlant(id, baseInput({ nickname: '小绿', commonName: '改名植物' }))
    const after = await plantService.getPlant(id)

    expect(after).toBeDefined()
    expect(after?.id).toBe(id)
    expect(after?.createdAt).toBe(before.createdAt)
    expect((after?.updatedAt ?? '') > before.updatedAt).toBe(true)
    expect(after?.nickname).toBe('小绿')
    expect(after?.commonName).toBe('改名植物')
  })

  it('更新不存在的植物拒绝', async () => {
    await expect(
      plantService.updatePlant('no-such-plant', baseInput()),
    ).rejects.toThrow(DomainError)
  })
})

describe('plantService.deletePlant', () => {
  it('删除植物及其全部从属数据，其他植物不受影响', async () => {
    const id = await plantService.createPlant(baseInput())
    const otherId = await plantService.createPlant(
      baseInput({ commonName: '另一株' }),
    )

    // 造从属数据：careLog / observation / photo + blob
    const now = nowIso()
    const careLog: CareLog = {
      id: newId(),
      plantId: id,
      type: 'watering',
      date: now,
      notes: null,
      photoIds: [],
      watering: null,
      fertilizing: null,
      repotting: null,
      relocation: null,
      otherDetails: null,
      createdAt: now,
      updatedAt: now,
    }
    const observation: Observation = {
      id: newId(),
      plantId: id,
      type: 'new_leaf',
      date: now,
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
      createdAt: now,
      updatedAt: now,
    }
    await db.careLogs.add(careLog)
    await db.observations.add(observation)

    await plantService.deletePlant(id)

    expect(await plantService.getPlant(id)).toBeUndefined()
    expect(await db.careLogs.where('plantId').equals(id).count()).toBe(0)
    expect(await db.observations.where('plantId').equals(id).count()).toBe(0)
    expect(await db.photos.where('plantId').equals(id).count()).toBe(0)
    // 另一株不受影响
    const other = await plantService.getPlant(otherId)
    expect(other?.commonName).toBe('另一株')
  })

  it('删除不存在的植物拒绝（PLANT_NOT_FOUND）', async () => {
    await expect(plantService.deletePlant('no-such-plant')).rejects.toThrow(DomainError)
  })
})

describe('持久化（模拟 reload）', () => {
  it('关闭再重开数据库后，新增植物仍存在', async () => {
    const id = await plantService.createPlant(baseInput({ nickname: '重启还在' }))
    db.close()
    await db.open()
    const plant = await plantService.getPlant(id)
    expect(plant?.nickname).toBe('重启还在')
  })
})

describe('invalid plant id', () => {
  it('getPlant 查无此植物返回 undefined（UI 显示 not found）', async () => {
    expect(await plantService.getPlant('totally-invalid-id')).toBeUndefined()
  })
})
