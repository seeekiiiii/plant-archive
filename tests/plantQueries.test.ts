import { describe, expect, it } from 'vitest'
import type { Plant, SafetyStatus, Space } from '../src/domain/types'
import {
  aggregatePetSafety,
  filterPlants,
  sortPlants,
  spaceChainOf,
  spacePathNames,
} from '../src/domain/plantQueries'
import { seedDemoData } from '../src/db/seed'
import { db } from '../src/db/db'

function makePlant(overrides: Partial<Plant> = {}): Plant {
  const now = '2026-08-28T00:00:00.000Z'
  return {
    id: crypto.randomUUID(),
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
      light: null, temperature: null, humidity: null, ventilation: null,
      watering: null, soil: null, fertilizer: null, pruning: null,
      repotting: null, support: null, dormancy: null,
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

function makeSpace(id: string, name: string, parentSpaceId: string | null): Space {
  return {
    id,
    name,
    parentSpaceId,
    description: null,
    light: null,
    temperature: null,
    humidity: null,
    ventilation: null,
    seasonNotes: [],
    petAccessible: true,
    notes: null,
    createdAt: '2026-08-28T00:00:00.000Z',
    updatedAt: '2026-08-28T00:00:00.000Z',
  }
}

describe('aggregatePetSafety（§03：Unknown 永不聚合为 Safe）', () => {
  const cases: [SafetyStatus, SafetyStatus, SafetyStatus][] = [
    ['safe', 'safe', 'safe'],
    ['safe', 'unknown', 'unknown'],
    ['unknown', 'safe', 'unknown'],
    ['unknown', 'unknown', 'unknown'],
    ['unsafe', 'safe', 'unsafe'],
    ['safe', 'unsafe', 'unsafe'],
    ['unsafe', 'unknown', 'unsafe'],
  ]
  it.each(cases)('dog=%s cat=%s → %s', (dog, cat, expected) => {
    const plant = makePlant({
      petSafety: {
        dogSafe: dog,
        catSafe: cat,
        toxicityLevel: 'unknown',
        toxicParts: [],
        notes: null,
      },
    })
    expect(aggregatePetSafety(plant)).toBe(expected)
  })
})

describe('spacePathNames / spaceChainOf', () => {
  const spaces = [
    makeSpace('home', '家', null),
    makeSpace('living', '客厅', 'home'),
    makeSpace('area', '植物区', 'living'),
  ]
  const byId = new Map(spaces.map((s) => [s.id, s]))

  it('返回根到叶路径', () => {
    expect(spacePathNames('area', byId)).toEqual(['家', '客厅', '植物区'])
    expect(spaceChainOf('area', byId).map((s) => s.id)).toEqual(['home', 'living', 'area'])
  })

  it('null / 未知 id 返回空', () => {
    expect(spacePathNames(null, byId)).toEqual([])
    expect(spacePathNames('nope', byId)).toEqual([])
  })

  it('环保护：父级互相引用不死循环', () => {
    const cyclic = new Map<string, Space>(byId)
    cyclic.set('home', makeSpace('home', '家', 'area'))
    const chain = spaceChainOf('area', cyclic)
    expect(chain.length).toBe(3)
  })
})

describe('filterPlants', () => {
  const area = 'space-area'
  const balcony = 'space-balcony'
  const plants = [
    makePlant({ id: 'p1', commonName: '甲', currentSpaceId: area, petSafety: { dogSafe: 'safe', catSafe: 'safe', toxicityLevel: 'none', toxicParts: [], notes: null } }),
    makePlant({ id: 'p2', commonName: '乙', currentSpaceId: balcony, petSafety: { dogSafe: 'unknown', catSafe: 'unknown', toxicityLevel: 'unknown', toxicParts: [], notes: null } }),
    makePlant({ id: 'p3', commonName: '丙', currentSpaceId: area, petSafety: { dogSafe: 'unsafe', catSafe: 'safe', toxicityLevel: 'moderate', toxicParts: ['叶'], notes: null } }),
  ]

  it('按 Space 筛选', () => {
    const result = filterPlants(plants, { spaceId: area, safety: null })
    expect(result.map((p) => p.id)).toEqual(['p1', 'p3'])
  })

  it('按 Pet Safety 筛选：unknown 只含未查证植物', () => {
    const result = filterPlants(plants, { spaceId: null, safety: 'unknown' })
    expect(result.map((p) => p.id)).toEqual(['p2'])
  })

  it('按 unsafe 筛选', () => {
    const result = filterPlants(plants, { spaceId: null, safety: 'unsafe' })
    expect(result.map((p) => p.id)).toEqual(['p3'])
  })

  it('不筛选返回全部', () => {
    expect(filterPlants(plants, { spaceId: null, safety: null })).toHaveLength(3)
  })
})

describe('sortPlants', () => {
  it('name：按显示名（含 nickname fallback）排序', () => {
    const plants = [
      makePlant({ id: 'a', commonName: '乙', nickname: null }),
      makePlant({ id: 'b', commonName: '甲甲', nickname: '阿甲' }),
      makePlant({ id: 'c', commonName: '丙' }),
    ]
    const sorted = sortPlants(plants, 'name')
    // nickname 优先参与排序；zh locale 按拼音：阿(a) < 丙(bing) < 乙(yi)
    expect(sorted.map((p) => p.nickname ?? p.commonName)).toEqual(['阿甲', '丙', '乙'])
  })

  it('recentlyAdded：createdAt 倒序', () => {
    const plants = [
      makePlant({ id: 'old', createdAt: '2026-01-01T00:00:00.000Z' }),
      makePlant({ id: 'new', createdAt: '2026-08-01T00:00:00.000Z' }),
    ]
    expect(sortPlants(plants, 'recentlyAdded').map((p) => p.id)).toEqual(['new', 'old'])
  })

  it('recentlyUpdated：updatedAt 倒序', () => {
    const plants = [
      makePlant({ id: 'stale', updatedAt: '2026-01-01T00:00:00.000Z' }),
      makePlant({ id: 'fresh', updatedAt: '2026-08-01T00:00:00.000Z' }),
    ]
    expect(sortPlants(plants, 'recentlyUpdated').map((p) => p.id)).toEqual(['fresh', 'stale'])
  })
})

describe('seed 空间层级（真实数据）', () => {
  it('seed 后 getPath 链正确', async () => {
    await db.delete()
    await db.open()
    await seedDemoData(true)
    const spaces = await db.spaces.toArray()
    const byId = new Map(spaces.map((s) => [s.id, s]))
    const area = spaces.find((s) => s.name === '植物区')
    expect(area).toBeDefined()
    expect(spacePathNames(area!.id, byId)).toEqual(['家', '客厅', '植物区'])
  })
})
