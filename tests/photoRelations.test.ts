import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/db/db'
import { seedDemoData } from '../src/db/seed'
import { nowIso } from '../src/domain/ids'
import { plantService } from '../src/services/plantService'
import { photoService } from '../src/services/photoService'
import { careLogService } from '../src/services/careLogService'
import { observationService } from '../src/services/observationService'

/**
 * Phase 4 §4–8 服务层关系测试：
 * - Cover：set / change / remove（remove 不删 Photo/Blob）＋ 跨植物拒绝
 * - CareLog / Observation photoIds：写入、rootPhotoIds、跨植物拒绝 + 事务回滚
 * - deletePlant 级联：连同 PhotoBlob 一起删除，不留 orphan blob
 */

const PLANT_A = 'seed-plant-dorayaki-anthurium'
const PLANT_B = 'seed-plant-mathilde-hoya'

async function freshDb() {
  await db.delete()
  await db.open()
  await seedDemoData(true)
}

function jpegBlob(seed: string): Blob {
  return new Blob([seed], { type: 'image/jpeg' })
}

/** 为指定植物创建一张照片，返回 photoId */
async function createPhotoFor(plantId: string, seed = 'img'): Promise<string> {
  return photoService.createPhoto({
    plantId,
    blob: jpegBlob(seed),
    originalFileName: `${seed}.jpg`,
    type: 'growth',
  })
}

beforeEach(async () => {
  await freshDb()
})

// ---------- Cover（§4 / §7） ----------

describe('plantService.setCoverPhoto（§4 Add / Change Cover）', () => {
  it('设置封面：只写 relation，照片与 Blob 不受影响', async () => {
    const photoId = await createPhotoFor(PLANT_A)
    await plantService.setCoverPhoto(PLANT_A, photoId)

    expect((await db.plants.get(PLANT_A))?.coverPhotoId).toBe(photoId)
    expect(await db.photos.get(photoId)).toBeTruthy()
    expect(await db.photoBlobs.get(photoId)).toBeTruthy()
  })

  it('更换封面：coverPhotoId 指向新照片', async () => {
    const first = await createPhotoFor(PLANT_A, 'one')
    const second = await createPhotoFor(PLANT_A, 'two')
    await plantService.setCoverPhoto(PLANT_A, first)
    await plantService.setCoverPhoto(PLANT_A, second)

    expect((await db.plants.get(PLANT_A))?.coverPhotoId).toBe(second)
  })

  it('跨植物照片 → PHOTO_NOT_OF_PLANT，不写任何改动', async () => {
    const otherPlantPhoto = await createPhotoFor(PLANT_B)
    await expect(plantService.setCoverPhoto(PLANT_A, otherPlantPhoto)).rejects.toThrow(
      'PHOTO_NOT_OF_PLANT',
    )
    expect((await db.plants.get(PLANT_A))?.coverPhotoId).toBeNull()
  })

  it('不存在的照片 → PHOTO_NOT_FOUND', async () => {
    await expect(plantService.setCoverPhoto(PLANT_A, 'missing-photo')).rejects.toThrow(
      'PHOTO_NOT_FOUND',
    )
  })

  it('不存在的植物 → PLANT_NOT_FOUND', async () => {
    const photoId = await createPhotoFor(PLANT_A)
    await expect(plantService.setCoverPhoto('missing-plant', photoId)).rejects.toThrow(
      'PLANT_NOT_FOUND',
    )
  })
})

describe('plantService.removeCoverPhoto（§4 Remove Cover ≠ 删除照片）', () => {
  it('移除封面只解除 relation，Photo 与 Blob 保留', async () => {
    const photoId = await createPhotoFor(PLANT_A)
    await plantService.setCoverPhoto(PLANT_A, photoId)
    await plantService.removeCoverPhoto(PLANT_A)

    expect((await db.plants.get(PLANT_A))?.coverPhotoId).toBeNull()
    expect(await db.photos.get(photoId)).toBeTruthy()
    expect(await db.photoBlobs.get(photoId)).toBeTruthy()
  })

  it('无封面时 no-op，不报错', async () => {
    await expect(plantService.removeCoverPhoto(PLANT_A)).resolves.toBeUndefined()
  })
})

// ---------- CareLog photoIds（§6） ----------

describe('careLogService.createCareLog photoIds（§6 Care Photo）', () => {
  it('写入 photoIds，保留原顺序与去重', async () => {
    const p1 = await createPhotoFor(PLANT_A, 'a')
    const p2 = await createPhotoFor(PLANT_A, 'b')
    const id = await careLogService.createCareLog(PLANT_A, {
      type: 'watering',
      date: nowIso(),
      notes: null,
      photoIds: [p1, p2, p1],
    })
    const log = await db.careLogs.get(id)
    expect(log?.photoIds).toEqual([p1, p2])
  })

  it('Repotting 写入 rootPhotoIds（§6 rootPhotoIds 正式启用）', async () => {
    const root = await createPhotoFor(PLANT_A, 'root')
    const id = await careLogService.createCareLog(PLANT_A, {
      type: 'repotting',
      date: nowIso(),
      notes: null,
      repotting: {
        fromPotSize: '10cm',
        toPotSize: '14cm',
        soilMix: null,
        rootCondition: null,
        rootPhotoIds: [root],
      },
    })
    const log = await db.careLogs.get(id)
    expect(log?.type).toBe('repotting')
    expect(log?.repotting?.rootPhotoIds).toEqual([root])
  })

  it('跨植物照片 → PHOTO_NOT_OF_PLANT，事务回滚不写入 CareLog', async () => {
    const otherPlantPhoto = await createPhotoFor(PLANT_B)
    await expect(
      careLogService.createCareLog(PLANT_A, {
        type: 'watering',
        date: nowIso(),
        notes: null,
        photoIds: [otherPlantPhoto],
      }),
    ).rejects.toThrow('PHOTO_NOT_OF_PLANT')

    const logs = await db.careLogs.where('plantId').equals(PLANT_A).toArray()
    expect(logs).toHaveLength(0)
  })

  it('不存在的照片 id → PHOTO_NOT_FOUND', async () => {
    await expect(
      careLogService.createCareLog(PLANT_A, {
        type: 'watering',
        date: nowIso(),
        notes: null,
        photoIds: ['dangling-photo'],
      }),
    ).rejects.toThrow('PHOTO_NOT_FOUND')
  })
})

describe('careLogService.updateCareLog photoIds（§6 编辑增删附图）', () => {
  it('更新 photoIds：替换为新的附图列表', async () => {
    const p1 = await createPhotoFor(PLANT_A, 'a')
    const p2 = await createPhotoFor(PLANT_A, 'b')
    const id = await careLogService.createCareLog(PLANT_A, {
      type: 'watering',
      date: nowIso(),
      notes: null,
      photoIds: [p1],
    })
    await careLogService.updateCareLog(id, { photoIds: [p2] })
    expect((await db.careLogs.get(id))?.photoIds).toEqual([p2])
  })

  it('更新为跨植物照片 → PHOTO_NOT_OF_PLANT，原列表保留', async () => {
    const p1 = await createPhotoFor(PLANT_A, 'a')
    const id = await careLogService.createCareLog(PLANT_A, {
      type: 'watering',
      date: nowIso(),
      notes: null,
      photoIds: [p1],
    })
    const otherPlantPhoto = await createPhotoFor(PLANT_B)
    await expect(
      careLogService.updateCareLog(id, { photoIds: [otherPlantPhoto] }),
    ).rejects.toThrow('PHOTO_NOT_OF_PLANT')
    expect((await db.careLogs.get(id))?.photoIds).toEqual([p1])
  })
})

// ---------- Observation photoIds（§5） ----------

describe('observationService photoIds（§5 Observation Photo）', () => {
  it('createObservation 写入附图（去重）', async () => {
    const p1 = await createPhotoFor(PLANT_A, 'a')
    const p2 = await createPhotoFor(PLANT_A, 'b')
    const id = await observationService.createObservation(PLANT_A, {
      type: 'new_leaf',
      photoIds: [p1, p2, p1],
    })
    expect((await db.observations.get(id))?.photoIds).toEqual([p1, p2])
  })

  it('Follow-up 可附图', async () => {
    const p1 = await createPhotoFor(PLANT_A, 'fu')
    const initId = await observationService.createObservation(PLANT_A, {
      type: 'yellow_leaf',
      description: '叶尖发黄',
    }, { trackAsIssue: true })
    const init = await db.observations.get(initId)
    const fuId = await observationService.createFollowUp({
      plantId: PLANT_A,
      issueId: init!.issueId!,
      followUpToObservationId: initId,
      description: '扩散中',
      photoIds: [p1],
    })
    expect((await db.observations.get(fuId))?.photoIds).toEqual([p1])
  })

  it('Recovery（Resolve）可附图', async () => {
    const p1 = await createPhotoFor(PLANT_A, 'rec')
    const initId = await observationService.createObservation(PLANT_A, {
      type: 'yellow_leaf',
      description: '叶尖发黄',
    }, { trackAsIssue: true })
    const init = await db.observations.get(initId)
    const recId = await observationService.resolveIssue(PLANT_A, init!.issueId!, {
      result: '已恢复',
      photoIds: [p1],
    })
    const rec = await db.observations.get(recId)
    expect(rec?.type).toBe('recovery')
    expect(rec?.photoIds).toEqual([p1])
  })

  it('updateObservation 增删附图', async () => {
    const p1 = await createPhotoFor(PLANT_A, 'a')
    const id = await observationService.createObservation(PLANT_A, {
      type: 'new_leaf',
      photoIds: [p1],
    })
    await observationService.updateObservation(id, { photoIds: [] })
    expect((await db.observations.get(id))?.photoIds).toEqual([])
  })

  it('跨植物照片 → PHOTO_NOT_OF_PLANT，事务回滚不写入 Observation', async () => {
    const otherPlantPhoto = await createPhotoFor(PLANT_B)
    await expect(
      observationService.createObservation(PLANT_A, {
        type: 'new_leaf',
        photoIds: [otherPlantPhoto],
      }),
    ).rejects.toThrow('PHOTO_NOT_OF_PLANT')

    const observations = await db.observations
      .where('plantId')
      .equals(PLANT_A)
      .toArray()
    expect(observations).toHaveLength(0)
  })
})

// ---------- deletePlant 级联（§8） ----------

describe('plantService.deletePlant 级联（§8 不留 orphan Blob）', () => {
  it('删除植物同时清除 Photos + PhotoBlobs（含被引用的封面）', async () => {
    const photoId = await createPhotoFor(PLANT_A, 'cover')
    await plantService.setCoverPhoto(PLANT_A, photoId)
    await careLogService.createCareLog(PLANT_A, {
      type: 'watering',
      date: nowIso(),
      notes: null,
      photoIds: [photoId],
    })
    await observationService.createObservation(PLANT_A, {
      type: 'new_leaf',
      photoIds: [photoId],
    })

    await plantService.deletePlant(PLANT_A)

    expect(await db.plants.get(PLANT_A)).toBeUndefined()
    expect(await db.photos.get(photoId)).toBeUndefined()
    expect(await db.photoBlobs.get(photoId)).toBeUndefined()
    // 其他植物的照片不受影响
    expect(await db.photos.where('plantId').equals(PLANT_B).count()).toBe(0)
  })
})

// ---------- Photo.date 独立性（§15） ----------

describe('Photo.date / Observation.date / CareLog.date 相互独立（§15）', () => {
  it('同一时间点上传照片与写观察/养护：各自 date 字段独立保存，互不覆盖', async () => {
    const photoDate = '2026-05-01T10:00:00.000Z'
    const obsDate = '2026-05-02T11:00:00.000Z'
    const careDate = '2026-05-03T12:00:00.000Z'

    const photoId = await photoService.createPhoto({
      plantId: PLANT_A,
      blob: jpegBlob('ind'),
      originalFileName: 'ind.jpg',
      type: 'growth',
      date: photoDate,
    })
    const obsId = await observationService.createObservation(PLANT_A, {
      type: 'new_leaf',
      date: obsDate,
      photoIds: [photoId],
    })
    const careId = await careLogService.createCareLog(PLANT_A, {
      type: 'watering',
      date: careDate,
      notes: null,
      photoIds: [photoId],
    })

    expect((await db.photos.get(photoId))?.date).toBe(photoDate)
    expect((await db.observations.get(obsId))?.date).toBe(obsDate)
    expect((await db.careLogs.get(careId))?.date).toBe(careDate)
  })
})
