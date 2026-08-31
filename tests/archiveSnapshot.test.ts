import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import JSZip from 'jszip'
import { db } from '../src/db/db'
import { seedDemoData, SEED_PLANT_IDS } from '../src/db/seed'
import { photoService } from '../src/services/photoService'
import {
  buildArchive,
  exportArchive,
  loadArchiveSnapshot,
  validateArchiveSnapshot,
} from '../src/services/exportService'
import { ExportBlockedError } from '../src/domain/exportTypes'
import { nowIso } from '../src/domain/ids'
import { careLogRepository } from '../src/repositories/careLogRepository'
import { observationRepository } from '../src/repositories/observationRepository'
import { photoRepository } from '../src/repositories/photoRepository'
import { plantRepository } from '../src/repositories/plantRepository'
import { spaceRepository } from '../src/repositories/spaceRepository'

const PLANT = SEED_PLANT_IDS[0]

async function freshEmptyDb() {
  await db.delete()
  await db.open()
}
async function freshSeededDb() {
  await db.delete()
  await db.open()
  await seedDemoData(true)
}

async function loadZip(blob: Blob): Promise<JSZip> {
  return JSZip.loadAsync(await blob.arrayBuffer())
}
async function fileBytes(zip: JSZip, path: string): Promise<Uint8Array | null> {
  const f = zip.file(path)
  return f ? new Uint8Array(await f.async('uint8array')) : null
}

describe('archiveSnapshot — 单次读取（每类 repository 一次导出只读取一次）', () => {
  beforeEach(freshEmptyDb)

  it('exportArchive 全程只从每个 repository 读取一次（validate 与 build 共用同一快照）', async () => {
    const spies = [
      vi.spyOn(plantRepository, 'getAll'),
      vi.spyOn(spaceRepository, 'getAll'),
      vi.spyOn(careLogRepository, 'getAll'),
      vi.spyOn(observationRepository, 'getAll'),
      vi.spyOn(photoRepository, 'getAll'),
      vi.spyOn(photoRepository, 'getAllBlobs'),
    ]
    await exportArchive()
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(1)
      spy.mockRestore()
    }
  })
})

describe('archiveSnapshot — 校验与导出使用同一份快照（第二次读取会抛错，证明不发生）', () => {
  beforeEach(freshEmptyDb)

  it('若某个 repository 被第二次读取则抛错；exportArchive 必须仍成功（说明只读了一次）', async () => {
    const guard = (spy: ReturnType<typeof vi.spyOn>) => {
      spy.mockImplementation(async () => {
        if (spy.mock.calls.length > 1) {
          throw new Error(`SECOND_READ_SHOULD_NOT_HAPPEN:${spy.getMockName()}`)
        }
        return []
      })
      return spy
    }

    const spies = [
      guard(vi.spyOn(plantRepository, 'getAll').mockName('plant.getAll')),
      guard(vi.spyOn(spaceRepository, 'getAll').mockName('space.getAll')),
      guard(vi.spyOn(careLogRepository, 'getAll').mockName('careLog.getAll')),
      guard(vi.spyOn(observationRepository, 'getAll').mockName('observation.getAll')),
      guard(vi.spyOn(photoRepository, 'getAll').mockName('photo.getAll')),
      guard(vi.spyOn(photoRepository, 'getAllBlobs').mockName('photo.getAllBlobs')),
    ]

    await expect(exportArchive()).resolves.toBeDefined()
    for (const spy of spies) spy.mockRestore()
  })
})

describe('archiveSnapshot — Missing Blob 永远不静默跳过', () => {
  beforeEach(freshSeededDb)

  it('快照有 Photo 但无对应 PhotoBlob → validateArchiveSnapshot 报告、buildArchive 抛 ExportBlockedError（不生成 ZIP）', async () => {
    await db.photos.add({
      id: 'orphan-photo',
      plantId: PLANT,
      date: nowIso(),
      type: 'growth',
      note: null,
      originalFileName: 'x.png',
      mimeType: 'image/png',
      sizeBytes: 10,
      sha256: 'abc',
      storageKey: 'plants/x',
      createdAt: nowIso(),
      updatedAt: nowIso(),
    })

    const snapshot = await loadArchiveSnapshot()
    // 校验必须发现缺失 Blob
    expect(
      validateArchiveSnapshot(snapshot).some((i) => i.includes('orphan-photo')),
    ).toBe(true)
    // 构建阶段绝不静默跳过 —— 直接硬失败，绝不生成「少照片却 Backup ready」的 ZIP
    await expect(buildArchive(snapshot)).rejects.toBeInstanceOf(ExportBlockedError)
  })

  it('合法快照（所有 Photo 均有 Blob）→ buildArchive 正常写入照片字节', async () => {
    const bytes = new Uint8Array([4, 5, 6])
    await photoService.createPhoto({
      plantId: PLANT,
      blob: new Blob([bytes], { type: 'image/png' }),
      originalFileName: 'keep.png',
      type: 'growth',
    })
    const snapshot = await loadArchiveSnapshot()
    const result = await buildArchive(snapshot)
    const zip = await loadZip(result.blob)
    const exported = JSON.parse(
      await zip.file('data/photos.json')!.async('string'),
    ) as Array<{ id: string; filePath: string }>
    const target = exported.find((p) => p.filePath.endsWith('keep.png'))!
    expect(Array.from((await fileBytes(zip, target.filePath))!)).toEqual(
      Array.from(bytes),
    )
  })
})

describe('archiveSnapshot — 导出只读（不修改数据库，不二次读取）', () => {
  beforeEach(freshSeededDb)

  it('exportArchive 前后实体 updatedAt / 计数不变', async () => {
    const before = await db.plants.get(PLANT)
    const photoBefore = await db.photos.count()
    const careBefore = await db.careLogs.count()

    await exportArchive()

    const after = await db.plants.get(PLANT)
    expect(after!.updatedAt).toBe(before!.updatedAt)
    expect(await db.photos.count()).toBe(photoBefore)
    expect(await db.careLogs.count()).toBe(careBefore)
  })
})

describe('Settings 架构边界', () => {
  it('SettingsPage 不直接 import 实体 Repository（Page → Hook / Service → Repository → Dexie）', () => {
    const src = readFileSync(
      resolve(__dirname, '../src/pages/SettingsPage.tsx'),
      'utf8',
    )
    expect(src).not.toContain('plantRepository')
    expect(src).not.toContain('careLogRepository')
    expect(src).not.toContain('observationRepository')
    expect(src).not.toContain('photoRepository')
    // 边界经由 hook / service 抵达
    expect(src).toContain('useArchiveStats')
  })
})
