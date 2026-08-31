import { beforeEach, describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { db } from '../src/db/db'
import { seedDemoData, SEED_PLANT_IDS } from '../src/db/seed'
import { photoService } from '../src/services/photoService'
import { exportArchive, validateExport } from '../src/services/exportService'
import { ExportBlockedError } from '../src/domain/exportTypes'
import { nowIso } from '../src/domain/ids'
import type { CareLog } from '../src/domain/types'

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
async function fileText(zip: JSZip, path: string): Promise<string | null> {
  const f = zip.file(path)
  return f ? f.async('string') : null
}
async function fileBytes(zip: JSZip, path: string): Promise<Uint8Array | null> {
  const f = zip.file(path)
  return f ? new Uint8Array(await f.async('uint8array')) : null
}
function parseCsv(text: string): Record<string, string>[] {
  const lines = text.trim().split('\n')
  const header = lines[0].split(',').map((h) => h.replace(/^"|"$/g, ''))
  return lines.slice(1).map((line) => {
    const cells = line.split(',').map((c) => c.replace(/^"|"$/g, ''))
    const obj: Record<string, string> = {}
    header.forEach((h, i) => (obj[h] = cells[i] ?? ''))
    return obj
  })
}

describe('exportService — 空库导出', () => {
  beforeEach(freshEmptyDb)

  it('manifest 全 0、data 为空数组、csv 仅有表头、无 per-plant 目录', async () => {
    const { blob, manifest } = await exportArchive()
    expect(manifest.entityCounts).toEqual({
      plants: 0,
      spaces: 0,
      careLogs: 0,
      observations: 0,
      photos: 0,
    })
    const zip = await loadZip(blob)
    expect(zip.file('manifest.json')).toBeTruthy()
    expect(JSON.parse((await fileText(zip, 'data/plants.json'))!)).toEqual([])
    const plantsCsv = await fileText(zip, 'csv/plants.csv')
    expect(plantsCsv!.split('\n')[0]).toContain('petSafety.dogSafe')
    expect(plantsCsv!.split('\n')[0]).toContain('careProfile.light.value')
    expect(zip.file(`plants/${PLANT}/profile.json`)).toBeNull()
  })
})

describe('exportService — Demo 数据导出', () => {
  beforeEach(freshSeededDb)

  it('manifest 正确（format/schemaVersion/appVersion/entityCounts）', async () => {
    const { manifest } = await exportArchive()
    expect(manifest.format).toBe('plant-archive')
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.appVersion).toBe('0.1.0')
    expect(manifest.entityCounts).toMatchObject({ plants: 3, spaces: 3 })
    expect(typeof manifest.exportedAt).toBe('string')
  })

  it('data/plants.json 含全部植物；每株植物生成 per-plant 目录 profile.json', async () => {
    const { blob } = await exportArchive()
    const zip = await loadZip(blob)
    const plants = JSON.parse((await fileText(zip, 'data/plants.json'))!) as Array<{ id: string }>
    expect(plants).toHaveLength(3)
    for (const id of SEED_PLANT_IDS) {
      const prof = JSON.parse((await fileText(zip, `plants/${id}/profile.json`))!) as { id: string }
      expect(prof.id).toBe(id)
      expect(zip.file(`plants/${id}/care_log.csv`)).toBeTruthy()
      expect(zip.file(`plants/${id}/observations.csv`)).toBeTruthy()
    }
  })

  it('CSV flatten：petSafety / careProfile 点路径展开，不为 [object Object]', async () => {
    const { blob } = await exportArchive()
    const zip = await loadZip(blob)
    const rows = parseCsv((await fileText(zip, 'csv/plants.csv'))!)
    expect(rows).toHaveLength(3)
    expect(rows[0]['petSafety.dogSafe']).toBe('unknown')
    expect(rows[0]['careProfile.light.value']).toBe('')
    expect(Object.values(rows[0]).some((v) => v.includes('[object Object]'))).toBe(false)
  })
})

describe('exportService — Photo 原图写入与字节保真', () => {
  beforeEach(freshSeededDb)

  it('原始 Blob 写入 ZIP、路径含 photoId+清洗原名、MIME→扩展名、同名不覆盖、bytes 不变、JSON 不含 Blob', async () => {
    const bytes1 = new Uint8Array([1, 2, 3, 4, 5])
    const id1 = await photoService.createPhoto({
      plantId: PLANT,
      blob: new Blob([bytes1], { type: 'image/png' }),
      originalFileName: 'my shot.png',
      type: 'growth',
    })
    const bytes2 = new Uint8Array([9, 9, 9])
    const id2 = await photoService.createPhoto({
      plantId: PLANT,
      blob: new Blob([bytes2], { type: 'image/png' }),
      originalFileName: 'my shot.png', // 同名，靠 photoId 区分
      type: 'growth',
    })
    const id3 = await photoService.createPhoto({
      plantId: PLANT,
      blob: new Blob([new Uint8Array([7, 7])], { type: 'image/jpeg' }),
      originalFileName: 'a/b:c?d.png', // 非法字符需清洗
      type: 'cover',
    })

    const { blob, manifest } = await exportArchive()
    expect(manifest.entityCounts.photos).toBe(3)
    const zip = await loadZip(blob)
    const photos = JSON.parse((await fileText(zip, 'data/photos.json'))!) as Array<{
      id: string
      filePath: string
      mimeType: string
    }>

    // JSON 不含 Blob / base64 / objectURL
    for (const p of photos) {
      expect(Object.keys(p)).not.toContain('blob')
      expect(JSON.stringify(p)).not.toMatch(/base64|objectURL/)
    }

    const p1 = photos.find((p) => p.id === id1)!
    expect(p1.filePath).toBe(`plants/${PLANT}/photos/${id1}-my_shot.png`)
    expect(Array.from((await fileBytes(zip, p1.filePath))!)).toEqual(Array.from(bytes1))

    const p2 = photos.find((p) => p.id === id2)!
    expect(p2.filePath).not.toBe(p1.filePath) // 同名不覆盖
    expect(Array.from((await fileBytes(zip, p2.filePath))!)).toEqual(Array.from(bytes2))

    const p3 = photos.find((p) => p.id === id3)!
    expect(p3.filePath).toBe(`plants/${PLANT}/photos/${id3}-a_b_c_d.jpg`) // jpeg→jpg, 非法字符→_
    // 文件名段（不含目录分隔符 /）不含非法字符
    expect(p3.filePath.split('/').pop()!).not.toMatch(/[:?*"<>\s|]/)
  })
})

describe('exportService — 导出完整性预检（dangling 阻止导出）', () => {
  beforeEach(freshSeededDb)

  it('Plant.currentSpaceId 指向不存在 Space → 阻止', async () => {
    await db.plants.update(PLANT, { currentSpaceId: 'ghost-space' })
    const issues = await validateExport()
    expect(issues.some((i) => i.includes('ghost-space'))).toBe(true)
    await expect(exportArchive()).rejects.toBeInstanceOf(ExportBlockedError)
  })

  it('Plant.coverPhotoId 指向不存在 Photo → 阻止', async () => {
    await db.plants.update(PLANT, { coverPhotoId: 'ghost-photo' })
    const issues = await validateExport()
    expect(issues.some((i) => i.includes('ghost-photo'))).toBe(true)
    await expect(exportArchive()).rejects.toBeInstanceOf(ExportBlockedError)
  })

  it('CareLog.plantId 不存在 → 阻止', async () => {
    const log: CareLog = {
      id: 'bad-log',
      plantId: 'ghost-plant',
      type: 'watering',
      date: nowIso(),
      notes: null,
      photoIds: [],
      watering: null,
      fertilizing: null,
      repotting: null,
      relocation: null,
      otherDetails: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    await db.careLogs.add(log)
    const issues = await validateExport()
    expect(issues.some((i) => i.includes('ghost-plant'))).toBe(true)
    await expect(exportArchive()).rejects.toBeInstanceOf(ExportBlockedError)
  })

  it('CareLog.photoIds 引用不存在 Photo → 阻止', async () => {
    const log: CareLog = {
      id: 'bad-log-2',
      plantId: PLANT,
      type: 'watering',
      date: nowIso(),
      notes: null,
      photoIds: ['ghost-photo'],
      watering: null,
      fertilizing: null,
      repotting: null,
      relocation: null,
      otherDetails: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    await db.careLogs.add(log)
    const issues = await validateExport()
    expect(issues.some((i) => i.includes('ghost-photo'))).toBe(true)
    await expect(exportArchive()).rejects.toBeInstanceOf(ExportBlockedError)
  })

  it('Photo 缺少对应 PhotoBlob → 阻止', async () => {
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
    const issues = await validateExport()
    expect(issues.some((i) => i.includes('orphan-photo'))).toBe(true)
    await expect(exportArchive()).rejects.toBeInstanceOf(ExportBlockedError)
  })
})

describe('exportService — 导出只读（不修改数据库）', () => {
  beforeEach(freshSeededDb)

  it('导出前后实体 updatedAt / 计数不变', async () => {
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

describe('exportService — CSV 数组字段可读', () => {
  beforeEach(freshSeededDb)

  it('care_logs.csv 的 photoIds 用 ; 连接', async () => {
    const idA = await photoService.createPhoto({
      plantId: PLANT,
      blob: new Blob([new Uint8Array([1])], { type: 'image/png' }),
      originalFileName: 'a.png',
      type: 'care',
    })
    const idB = await photoService.createPhoto({
      plantId: PLANT,
      blob: new Blob([new Uint8Array([2])], { type: 'image/png' }),
      originalFileName: 'b.png',
      type: 'care',
    })
    const log: CareLog = {
      id: 'log-with-photos',
      plantId: PLANT,
      type: 'watering',
      date: nowIso(),
      notes: null,
      photoIds: [idA, idB],
      watering: null,
      fertilizing: null,
      repotting: null,
      relocation: null,
      otherDetails: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    await db.careLogs.add(log)

    const { blob } = await exportArchive()
    const zip = await loadZip(blob)
    const rows = parseCsv((await fileText(zip, 'csv/care_logs.csv'))!)
    const row = rows.find((r) => r['id'] === 'log-with-photos')!
    expect(row['photoIds']).toBe(`${idA}; ${idB}`)
  })
})
