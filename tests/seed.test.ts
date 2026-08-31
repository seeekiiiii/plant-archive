import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import { SEED_VERSION, seedDemoData } from '../src/db/seed'

async function freshDb() {
  await db.delete()
  await db.open()
}

beforeEach(async () => {
  await freshDb()
})

describe('seed', () => {
  it('写入三盆植物与「家 → 客厅 → 植物区」层级', async () => {
    const { seeded } = await seedDemoData(true)
    expect(seeded).toBe(true)

    expect(await db.plants.count()).toBe(3)
    expect(await db.spaces.count()).toBe(3)

    const plantArea = await db.spaces.get('seed-space-plant-area')
    expect(plantArea?.parentSpaceId).toBe('seed-space-living-room')
    const livingRoom = await db.spaces.get('seed-space-living-room')
    expect(livingRoom?.parentSpaceId).toBe('seed-space-home')
    const home = await db.spaces.get('seed-space-home')
    expect(home?.parentSpaceId).toBeNull()

    const plants = await db.plants.toArray()
    for (const p of plants) {
      expect(p.currentSpaceId).toBe('seed-space-plant-area')
      expect(p.source).toBe('花卉市场')
    }
  })

  it('未查证信息一律为 null / unknown，绝不补全', async () => {
    await seedDemoData(true)
    const plants = await db.plants.toArray()
    for (const p of plants) {
      // 植物学信息
      expect(p.scientificName).toBeNull()
      expect(p.family).toBeNull()
      expect(p.genus).toBeNull()
      expect(p.originRegion).toBeNull()
      expect(p.acquiredDate).toBeNull()
      // 养护档案
      expect(p.careProfile.light).toBeNull()
      expect(p.careProfile.watering).toBeNull()
      expect(p.careProfile.soil).toBeNull()
      // 宠物安全：unknown 永不映射为 safe
      expect(p.petSafety.dogSafe).toBe('unknown')
      expect(p.petSafety.catSafe).toBe('unknown')
      expect(p.petSafety.toxicityLevel).toBe('unknown')
      expect(p.petSafety.toxicParts).toEqual([])
    }
  })

  it('幂等：重复 seed 不重复写入、不清除用户数据', async () => {
    await seedDemoData(true)

    // 模拟用户新增的植物（seed 不应清掉它）
    const userId = 'user-plant-1'
    await db.plants.add({
      id: userId,
      nickname: null,
      commonName: '用户自建植物',
      scientificName: null,
      cultivar: null,
      coverPhotoId: null,
      acquiredDate: null,
      source: null,
      purchasePrice: null,
      purchaseCurrency: null,
      estimatedAge: null,
      lifeStage: null,
      conditionAtAcquisition: null,
      family: null,
      genus: null,
      originRegion: null,
      description: null,
      appearanceNotes: null,
      growthForm: null,
      matureSize: null,
      careProfile: {
        light: null,
        temperature: null,
        humidity: null,
        ventilation: null,
        watering: null,
        soil: null,
        fertilizer: null,
        pruning: null,
        repotting: null,
        support: null,
        dormancy: null,
      },
      petSafety: {
        dogSafe: 'unknown',
        catSafe: 'unknown',
        toxicityLevel: 'unknown',
        toxicParts: [],
        notes: null,
      },
      currentSpaceId: 'seed-space-plant-area',
      personalNotes: null,
      whyIBoughtIt: null,
      favoriteFeatures: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })

    const second = await seedDemoData(false)
    expect(second.seeded).toBe(false)
    expect(await db.plants.count()).toBe(4) // 3 seed + 1 用户
    expect(await db.plants.get(userId)).toBeDefined()
  })

  it('schemaVersion 元数据正确写入', async () => {
    await seedDemoData(true)
    const meta = await db.appMeta.get('seedVersion')
    expect(meta?.value).toBe(SEED_VERSION)
  })
})
