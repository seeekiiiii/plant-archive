import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/db'
import { seedDemoData } from '../src/db/seed'
import { newId, nowIso } from '../src/domain/ids'
import type { CareLog, Observation } from '../src/domain/types'
import { photoService } from '../src/services/photoService'

const PLANT_ID = 'seed-plant-dorayaki-anthurium'

async function freshDb() {
  await db.delete()
  await db.open()
  await seedDemoData(true)
}

function jpegBlob(seed: string): Blob {
  return new Blob([seed], { type: 'image/jpeg' })
}

async function createCareLog(photoId: string, opts: { root?: boolean } = {}): Promise<CareLog> {
  const now = nowIso()
  const log: CareLog = {
    id: newId(),
    plantId: PLANT_ID,
    type: 'watering',
    date: now,
    notes: null,
    photoIds: [photoId],
    watering: null,
    fertilizing: null,
    repotting: opts.root
      ? {
          fromPotSize: null,
          toPotSize: null,
          soilMix: null,
          rootCondition: null,
          rootPhotoIds: [photoId],
        }
      : null,
    relocation: null,
    otherDetails: null,
    createdAt: now,
    updatedAt: now,
  }
  await db.careLogs.add(log)
  return log
}

async function createObservation(photoId: string): Promise<Observation> {
  const now = nowIso()
  const observation: Observation = {
    id: newId(),
    plantId: PLANT_ID,
    type: 'new_leaf',
    date: now,
    severity: null,
    progress: null,
    description: null,
    photoIds: [photoId],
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
  await db.observations.add(observation)
  return observation
}

beforeEach(async () => {
  await freshDb()
})

describe('photoService.createPhoto', () => {
  it('写入元数据 + 原图 Blob（同一事务），计算 sha256 与 storageKey', async () => {
    const id = await photoService.createPhoto({
      plantId: PLANT_ID,
      blob: jpegBlob('hello'),
      originalFileName: 'IMG_001.jpg',
      type: 'growth',
    })

    const photo = await db.photos.get(id)
    expect(photo?.mimeType).toBe('image/jpeg')
    expect(photo?.sizeBytes).toBe(5)
    expect(photo?.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(photo?.storageKey).toBe(`plants/${PLANT_ID}/photos/${id}.jpg`)
    expect(photo?.type).toBe('growth')

    const blob = await db.photoBlobs.get(id)
    expect(blob?.blob).toBeDefined()
    expect(await blob?.blob.text()).toBe('hello')
  })

  it('HEIC 明确报错，不静默失败（§34）', async () => {
    await expect(
      photoService.createPhoto({
        plantId: PLANT_ID,
        blob: new Blob(['x'], { type: 'image/heic' }),
        originalFileName: 'IMG_001.heic',
        type: 'growth',
      }),
    ).rejects.toMatchObject({ code: 'HEIC_NOT_SUPPORTED' })
  })

  it('不支持的格式拒绝写入', async () => {
    await expect(
      photoService.createPhoto({
        plantId: PLANT_ID,
        blob: new Blob(['x'], { type: 'image/gif' }),
        originalFileName: 'a.gif',
        type: 'growth',
      }),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE_FORMAT' })
  })

  it('植物不存在 → PLANT_NOT_FOUND', async () => {
    await expect(
      photoService.createPhoto({
        plantId: 'nope',
        blob: jpegBlob('x'),
        originalFileName: 'a.jpg',
        type: 'growth',
      }),
    ).rejects.toMatchObject({ code: 'PLANT_NOT_FOUND' })
  })
})

describe('photoService.getPhotoReferenceSummary（§37 删除前引用摘要）', () => {
  it('统计 Cover / CareLog / Observation / root photo 引用', async () => {
    const photoId = await photoService.createPhoto({
      plantId: PLANT_ID,
      blob: jpegBlob('cover'),
      originalFileName: 'c.jpg',
      type: 'cover',
    })
    await createCareLog(photoId, { root: true })
    await createObservation(photoId)
    await db.plants.update(PLANT_ID, { coverPhotoId: photoId })

    const summary = await photoService.getPhotoReferenceSummary(photoId)
    expect(summary).not.toBeNull()
    expect(summary?.coverOfPlantIds).toEqual([PLANT_ID])
    expect(summary?.careLogIds).toHaveLength(1)
    expect(summary?.rootPhotoOfCareLogIds).toHaveLength(1)
    expect(summary?.observationIds).toHaveLength(1)
    expect(summary?.totalReferences).toBe(3)
  })

  it('无引用的照片返回零计数', async () => {
    const photoId = await photoService.createPhoto({
      plantId: PLANT_ID,
      blob: jpegBlob('x'),
      originalFileName: 'x.jpg',
      type: 'growth',
    })
    const summary = await photoService.getPhotoReferenceSummary(photoId)
    expect(summary?.totalReferences).toBe(0)
  })

  it('不存在的照片返回 null', async () => {
    expect(await photoService.getPhotoReferenceSummary('nope')).toBeNull()
  })
})

describe('photoService.deletePhotoPermanently（§37）', () => {
  it('清理全部引用 + 元数据 + Blob', async () => {
    const photoId = await photoService.createPhoto({
      plantId: PLANT_ID,
      blob: jpegBlob('x'),
      originalFileName: 'x.jpg',
      type: 'cover',
    })
    const careLog = await createCareLog(photoId, { root: true })
    const observation = await createObservation(photoId)
    await db.plants.update(PLANT_ID, { coverPhotoId: photoId })

    const result = await photoService.deletePhotoPermanently(photoId)
    expect(result).toEqual({
      plantsUpdated: 1,
      careLogsUpdated: 1,
      observationsUpdated: 1,
    })

    // 所有引用被清理
    expect((await db.plants.get(PLANT_ID))?.coverPhotoId).toBeNull()
    expect((await db.careLogs.get(careLog.id))?.photoIds).toEqual([])
    expect((await db.careLogs.get(careLog.id))?.repotting?.rootPhotoIds).toEqual([])
    expect((await db.observations.get(observation.id))?.photoIds).toEqual([])
    // 元数据与 Blob 删除
    expect(await db.photos.get(photoId)).toBeUndefined()
    expect(await db.photoBlobs.get(photoId)).toBeUndefined()
  })

  it('删除不存在的照片 → PHOTO_NOT_FOUND', async () => {
    await expect(photoService.deletePhotoPermanently('nope')).rejects.toMatchObject({
      code: 'PHOTO_NOT_FOUND',
    })
  })

  it('事务回滚：引用清理中途失败时，全部数据保持原样', async () => {
    const photoId = await photoService.createPhoto({
      plantId: PLANT_ID,
      blob: jpegBlob('x'),
      originalFileName: 'x.jpg',
      type: 'cover',
    })
    const careLog = await createCareLog(photoId)
    await db.plants.update(PLANT_ID, { coverPhotoId: photoId })

    // 让 careLogs 的写入在事务中抛错，验证整体 rollback
    const spy = vi.spyOn(db.careLogs, 'put')
    spy.mockRejectedValueOnce(new Error('boom'))

    await expect(photoService.deletePhotoPermanently(photoId)).rejects.toThrow(
      'boom',
    )
    spy.mockRestore()

    // Cover 引用仍在、careLog 引用仍在、元数据与 Blob 都还在
    expect((await db.plants.get(PLANT_ID))?.coverPhotoId).toBe(photoId)
    expect((await db.careLogs.get(careLog.id))?.photoIds).toEqual([photoId])
    expect(await db.photos.get(photoId)).toBeDefined()
    expect(await db.photoBlobs.get(photoId)).toBeDefined()
  })
})
