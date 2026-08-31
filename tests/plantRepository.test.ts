import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import { seedDemoData } from '../src/db/seed'
import { displayName } from '../src/domain/display'
import { newId, nowIso } from '../src/domain/ids'
import type { Plant } from '../src/domain/types'
import { plantRepository } from '../src/repositories/plantRepository'
import { spaceRepository } from '../src/repositories/spaceRepository'

async function freshDb() {
  await db.delete()
  await db.open()
}

function makePlant(overrides: Partial<Plant> = {}): Plant {
  const now = nowIso()
  return {
    id: newId(),
    nickname: null,
    commonName: '测试植物',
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
    currentSpaceId: null,
    personalNotes: null,
    whyIBoughtIt: null,
    favoriteFeatures: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

beforeEach(async () => {
  await freshDb()
  await seedDemoData(true)
})

describe('plantRepository', () => {
  it('CRUD 基本链路', async () => {
    const plant = makePlant({ commonName: '铜锣烧花烛' })
    await plantRepository.create(plant)

    const found = await plantRepository.getById(plant.id)
    expect(found?.commonName).toBe('铜锣烧花烛')

    await plantRepository.update(plant.id, { nickname: '小铜' })
    const updated = await plantRepository.getById(plant.id)
    expect(updated?.nickname).toBe('小铜')

    await plantRepository.remove(plant.id)
    expect(await plantRepository.getById(plant.id)).toBeUndefined()
  })

  it('按空间查询 currentSpaceId', async () => {
    // 用测试专用空间 id，避免与 seed 植物（都在 seed-space-plant-area）重叠
    const a = makePlant({ commonName: 'A' })
    const b = makePlant({ commonName: 'B', currentSpaceId: 'space-test-1' })
    await plantRepository.create(a)
    await plantRepository.create(b)

    const inArea = await plantRepository.getBySpace('space-test-1')
    expect(inArea.map((p) => p.id)).toEqual([b.id])
  })
})

describe('displayName（§09）', () => {
  it('nickname 优先，其次 commonName', () => {
    const plant = makePlant({ nickname: '小铜', commonName: '铜锣烧花烛' })
    expect(displayName(plant)).toBe('小铜')
    expect(displayName({ ...plant, nickname: null })).toBe('铜锣烧花烛')
    expect(displayName({ ...plant, nickname: '  ' })).toBe('铜锣烧花烛')
  })
})

describe('spaceRepository 层级', () => {
  it('getPath 返回根到叶的完整链', async () => {
    const path = await spaceRepository.getPath('seed-space-plant-area')
    expect(path.map((s) => s.name)).toEqual(['家', '客厅', '植物区'])
  })

  it('getChildren / getRoots', async () => {
    const children = await spaceRepository.getChildren('seed-space-home')
    expect(children.map((s) => s.name)).toEqual(['客厅'])
    const roots = await spaceRepository.getRoots()
    expect(roots.map((s) => s.name)).toEqual(['家'])
  })

  it('未知 id 返回空链', async () => {
    expect(await spaceRepository.getPath('nope')).toEqual([])
    expect(await spaceRepository.getPath(null)).toEqual([])
  })
})
