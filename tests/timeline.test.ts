import { describe, expect, it } from 'vitest'
import type {
  CareLog,
  Observation,
  Photo,
  Plant,
} from '../src/domain/types'
import {
  buildTimeline,
  carePhotoIds,
  itemPhotoIds,
  timelineSort,
  type TimelineFilter,
} from '../src/domain/timeline'

const PLANT_ID = 'plant-1'

function plant(overrides: Partial<Plant> = {}): Plant {
  return {
    id: PLANT_ID,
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
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function careLog(partial: Partial<CareLog> & { id: string; date: string }): CareLog {
  return {
    plantId: PLANT_ID,
    type: 'watering',
    notes: null,
    photoIds: [],
    watering: null,
    fertilizing: null,
    repotting: null,
    relocation: null,
    otherDetails: null,
    createdAt: partial.date,
    updatedAt: partial.date,
    ...partial,
  }
}

function observation(
  partial: Partial<Observation> & { id: string; date: string },
): Observation {
  return {
    plantId: PLANT_ID,
    type: 'new_leaf',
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

function photo(partial: Partial<Photo> & { id: string; date: string }): Photo {
  return {
    plantId: PLANT_ID,
    type: 'growth',
    note: null,
    originalFileName: 'a.png',
    mimeType: 'image/png',
    sizeBytes: 1,
    sha256: 'x',
    storageKey: 'k',
    createdAt: partial.date,
    updatedAt: partial.date,
    ...partial,
  }
}

describe('timelineSort（§13 stable secondary sort）', () => {
  it('同 timestamp 的 Issue 初始 / Follow-up / Recovery：createdAt 新者在前，完全 deterministic', () => {
    // 初始观察创建最早，follow-up 次之，recovery 最后创建，date 全部相同
    const a = {
      id: 'observation-init',
      kind: 'observation' as const,
      date: '2026-08-10T09:00:00.000Z',
      createdAt: '2026-08-10T08:00:00.000Z',
      acquired: null,
      careLog: null,
      observation: null,
      photo: null,
    }
    const b = {
      id: 'observation-fu',
      kind: 'observation' as const,
      date: '2026-08-10T09:00:00.000Z',
      createdAt: '2026-08-10T08:05:00.000Z',
      acquired: null,
      careLog: null,
      observation: null,
      photo: null,
    }
    const c = {
      id: 'observation-recovery',
      kind: 'observation' as const,
      date: '2026-08-10T09:00:00.000Z',
      createdAt: '2026-08-10T08:10:00.000Z',
      acquired: null,
      careLog: null,
      observation: null,
      photo: null,
    }
    // 乱序输入 → 稳定输出：recovery → follow-up → 初始（Newest → Oldest）
    expect([a, c, b].sort(timelineSort).map((i) => i.id)).toEqual([
      'observation-recovery',
      'observation-fu',
      'observation-init',
    ])
    // 再打乱一次，结果一致（deterministic）
    expect([c, a, b].sort(timelineSort).map((i) => i.id)).toEqual([
      'observation-recovery',
      'observation-fu',
      'observation-init',
    ])
  })

  it('date + createdAt 都相同 → 按 kind 优先级 + id 兜底，稳定', () => {
    const items = [
      {
        id: 'care-x',
        kind: 'care' as const,
        date: '2026-08-10T09:00:00.000Z',
        createdAt: '2026-08-10T09:00:00.000Z',
        acquired: null,
        careLog: null,
        observation: null,
        photo: null,
      },
      {
        id: 'obs-y',
        kind: 'observation' as const,
        date: '2026-08-10T09:00:00.000Z',
        createdAt: '2026-08-10T09:00:00.000Z',
        acquired: null,
        careLog: null,
        observation: null,
        photo: null,
      },
      {
        id: 'photo-z',
        kind: 'photo' as const,
        date: '2026-08-10T09:00:00.000Z',
        createdAt: '2026-08-10T09:00:00.000Z',
        acquired: null,
        careLog: null,
        observation: null,
        photo: null,
      },
    ]
    const sorted = [...items].reverse().sort(timelineSort)
    expect(sorted.map((i) => i.id)).toEqual(['care-x', 'obs-y', 'photo-z'])
  })

  it('默认 Newest → Oldest（完整 datetime 主键）', () => {
    const items = [
      {
        id: 'old',
        kind: 'care' as const,
        date: '2026-01-01T00:00:00.000Z',
        createdAt: '2026-01-01T00:00:00.000Z',
        acquired: null,
        careLog: null,
        observation: null,
        photo: null,
      },
      {
        id: 'new',
        kind: 'care' as const,
        date: '2026-08-10T00:00:00.000Z',
        createdAt: '2026-08-10T00:00:00.000Z',
        acquired: null,
        careLog: null,
        observation: null,
        photo: null,
      },
    ]
    expect(items.sort(timelineSort).map((i) => i.id)).toEqual(['new', 'old'])
  })
})

describe('buildTimeline（§9 selector 聚合）', () => {
  it('acquiredDate 非空 → 生成 acquired virtual event（不写库，取 plant.createdAt 作 secondary key）', () => {
    const p = plant({ acquiredDate: '2026-03-12', source: '花卉市场' })
    const items = buildTimeline(p, [], [], [])
    expect(items).toHaveLength(1)
    expect(items[0].kind).toBe('acquired')
    expect(items[0].date).toBe('2026-03-12T00:00:00.000Z')
    expect(items[0].createdAt).toBe(p.createdAt)
    expect(items[0].acquired).toEqual({ date: '2026-03-12', source: '花卉市场' })
  })

  it('acquiredDate 为空 → 不生成 acquired event', () => {
    expect(buildTimeline(plant(), [], [], [])).toEqual([])
  })

  it('CareLog / Observation / standalone Photo 聚合为各自事件', () => {
    const care = careLog({ id: 'c1', date: '2026-08-01T08:00:00.000Z', type: 'watering' })
    const obs = observation({ id: 'o1', date: '2026-08-02T08:00:00.000Z', type: 'new_leaf' })
    const ph = photo({ id: 'p1', date: '2026-08-03T08:00:00.000Z' })
    const items = buildTimeline(plant(), [care], [obs], [ph])
    expect(items.map((i) => i.id)).toEqual(['photo-p1', 'observation-o1', 'care-c1'])
    expect(items.find((i) => i.careLog)?.careLog?.id).toBe('c1')
    expect(items.find((i) => i.observation)?.observation?.id).toBe('o1')
    expect(items.find((i) => i.photo)?.photo?.id).toBe('p1')
  })

  it('§11 防重复：被 Observation 引用的照片不生成 standalone Photo event', () => {
    const ph = photo({ id: 'p1', date: '2026-08-03T08:00:00.000Z' })
    const obs = observation({
      id: 'o1',
      date: '2026-08-03T08:00:00.000Z',
      photoIds: ['p1'],
    })
    const items = buildTimeline(plant(), [], [obs], [ph])
    expect(items).toHaveLength(1)
    expect(items[0].id).toBe('observation-o1')
    expect(itemPhotoIds(items[0])).toEqual(['p1'])
  })

  it('§11 防重复：被 CareLog 引用的照片（含 rootPhotoIds）不生成 standalone event', () => {
    const ph = photo({ id: 'p1', date: '2026-08-04T08:00:00.000Z' })
    const care = careLog({
      id: 'c1',
      date: '2026-08-04T08:00:00.000Z',
      type: 'repotting',
      photoIds: ['p1'],
      repotting: {
        fromPotSize: null,
        toPotSize: null,
        soilMix: null,
        rootCondition: null,
        rootPhotoIds: ['p1'],
      },
    })
    const items = buildTimeline(plant(), [care], [], [ph])
    expect(items).toHaveLength(1)
    expect(items[0].id).toBe('care-c1')
    expect(carePhotoIds(care)).toEqual(['p1'])
    expect(itemPhotoIds(items[0])).toEqual(['p1'])
  })

  it('未引用的照片 → standalone Photo event；care 同时引用多张去重', () => {
    const p1 = photo({ id: 'p1', date: '2026-08-05T08:00:00.000Z' })
    const p2 = photo({ id: 'p2', date: '2026-08-05T09:00:00.000Z' })
    const care = careLog({
      id: 'c1',
      date: '2026-08-05T10:00:00.000Z',
      photoIds: ['p1', 'p1', 'p2'],
    })
    const items = buildTimeline(plant(), [care], [], [p1, p2])
    // p1/p2 都被 care 引用 → 无 standalone
    expect(items.map((i) => i.kind)).toEqual(['care'])
    expect(itemPhotoIds(items[0])).toEqual(['p1', 'p2'])
  })

  it('follow-up / recovery 都是 Observation，天然并入 timeline，不额外出现 Issue 事件', () => {
    const init = observation({
      id: 'o1',
      date: '2026-08-01T08:00:00.000Z',
      type: 'brown_tip',
      issueId: 'i1',
      status: 'open',
    })
    const fu = observation({
      id: 'o2',
      date: '2026-08-05T08:00:00.000Z',
      type: 'brown_tip',
      issueId: 'i1',
      followUpToObservationId: 'o1',
    })
    const rec = observation({
      id: 'o3',
      date: '2026-08-10T08:00:00.000Z',
      type: 'recovery',
      issueId: 'i1',
      status: 'resolved',
      progress: 'recovered',
    })
    const items = buildTimeline(plant(), [], [init, fu, rec], [])
    expect(items.map((i) => i.id)).toEqual([
      'observation-o3',
      'observation-o2',
      'observation-o1',
    ])
    expect(items.every((i) => i.kind === 'observation')).toBe(true)
  })
})

describe('buildTimeline filters（§12）', () => {
  const p = plant({ acquiredDate: '2026-01-01', source: null })
  const careWithPhoto = careLog({
    id: 'c1',
    date: '2026-08-02T08:00:00.000Z',
    photoIds: ['p1'],
  })
  const carePlain = careLog({ id: 'c2', date: '2026-08-01T08:00:00.000Z' })
  const obsWithPhoto = observation({
    id: 'o1',
    date: '2026-08-03T08:00:00.000Z',
    photoIds: ['p2'],
  })
  const obsPlain = observation({ id: 'o2', date: '2026-07-01T08:00:00.000Z' })
  const ph1 = photo({ id: 'p1', date: '2026-08-02T08:00:00.000Z' })
  const ph2 = photo({ id: 'p2', date: '2026-08-03T08:00:00.000Z' })
  const ph3 = photo({ id: 'p3', date: '2026-08-04T08:00:00.000Z' })

  function build(filter: TimelineFilter) {
    return buildTimeline(
      p,
      [careWithPhoto, carePlain],
      [obsWithPhoto, obsPlain],
      [ph1, ph2, ph3],
      filter,
    )
  }

  it('all：acquired + care×2 + observation×2 + standalone photo p3（p1/p2 被引用不重复）', () => {
    const items = build('all')
    expect(items.map((i) => i.id)).toEqual([
      'photo-p3',
      'observation-o1',
      'care-c1',
      'care-c2',
      'observation-o2',
      'acquired-plant-1',
    ])
  })

  it('care：只保留 care events', () => {
    expect(build('care').map((i) => i.id)).toEqual(['care-c1', 'care-c2'])
  })

  it('observation：只保留 observation events', () => {
    expect(build('observation').map((i) => i.id)).toEqual(['observation-o1', 'observation-o2'])
  })

  it('photos：有图的 care/observation + standalone，绝不重复（p1/p2 只在宿主事件出现一次）', () => {
    const items = build('photos')
    expect(items.map((i) => i.id)).toEqual(['photo-p3', 'observation-o1', 'care-c1'])
    // 每个照片 id 至多出现一次
    const flat = items.flatMap((i) => itemPhotoIds(i))
    expect(flat).toEqual(['p3', 'p2', 'p1'])
  })

  it('空筛选结果 → []', () => {
    expect(buildTimeline(plant(), [], [], [], 'care')).toEqual([])
  })
})

describe('§15 Photo.date 与业务时间独立（selector 层面不互相改写）', () => {
  it('三天前 Observation + 当天上传的照片：各自保持自己的 date，timeline 分别归位', () => {
    const p = plant()
    const obs = observation({
      id: 'o1',
      date: '2026-08-01T08:00:00.000Z',
      photoIds: ['p1'],
    })
    const ph = photo({ id: 'p1', date: '2026-08-04T09:30:00.000Z' }) // 上传时间 = 今天
    const items = buildTimeline(p, [], [obs], [ph])
    // observation 在 08-01，照片被 observation 引用 → 只出现在 observation event
    expect(items).toHaveLength(1)
    expect(items[0].date).toBe('2026-08-01T08:00:00.000Z')
    expect(ph.date).toBe('2026-08-04T09:30:00.000Z')
    expect(obs.date).toBe('2026-08-01T08:00:00.000Z')
  })
})
