import { test, expect, type Page } from '@playwright/test'
import { Buffer } from 'node:buffer'

/**
 * Phase 4 核心路径（§1–18）：
 * 1. Quick Photo：上传真实 PNG → IndexedDB Photo + PhotoBlob 原子写入
 *    （size / MIME / sha256 与浏览器端重算一致）→ Timeline 照片事件
 *    → reload 后重新读 Blob 生成 object URL，img 真实解码
 * 2. Observation Photo：表单附图 → observation.photoIds 持久化
 *    → Timeline 中照片随观察事件展示，不生成 standalone 事件（防重复）
 *    → Timeline filter（观察 / 照片）正确过滤
 * 3. HEIC / 非支持格式：明确报错，不写入任何数据
 * 4. Cover：上传设为封面 → Plant List 批量加载封面 → 永久删除
 *    （引用摘要 → 确认 → 引用 + 元数据 + Blob 全部清除）
 * 5. Acquired virtual event：acquiredDate 非空 → Timeline 自动生成「获得」事件
 *    （不写库），排序在最前（最旧）
 */

const PLANT_ID = 'seed-plant-dorayaki-anthurium'
const PLANT_URL = `/plants/${PLANT_ID}`
/** 相对项目根目录（Playwright 工作目录） */
const FIXTURE = 'e2e/fixtures/pixel.png'
const PNG_SHA256 = 'c414cd0e204de974f73753c7e28d7638e7b3691bb8b1a2bab6b25bb7fed7ce77'
const PNG_SIZE = 70

/** 直接读取浏览器 IndexedDB（plant-archive），验证真实持久化数据 */
async function readArchive(page: Page, plantId: string) {
  return page.evaluate(async (pid: string) => {
    const openDb = () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('plant-archive')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const getAll = (db: unknown, store: string) =>
      new Promise((resolve, reject) => {
        const tx = (db as IDBDatabase).transaction(store, 'readonly')
        const req = tx.objectStore(store).getAll()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const db = (await openDb()) as IDBDatabase
    const [photos, blobs, observations, plants] = (await Promise.all([
      getAll(db, 'photos'),
      getAll(db, 'photoBlobs'),
      getAll(db, 'observations'),
      getAll(db, 'plants'),
    ])) as Array<Record<string, unknown>[]>

    // 浏览器端重算 Blob sha256，与元数据核对（原图不压缩/不转码）
    const blobInfo = await Promise.all(
      (blobs as Array<{ photoId: string; blob: Blob }>).map(async (b) => {
        const buf = await b.blob.arrayBuffer()
        const digest = await crypto.subtle.digest('SHA-256', buf)
        const sha256 = Array.from(new Uint8Array(digest))
          .map((x) => x.toString(16).padStart(2, '0'))
          .join('')
        return { photoId: b.photoId, size: b.blob.size, type: b.blob.type, sha256 }
      }),
    )

    return {
      photos: photos.filter((p) => p.plantId === pid),
      photoBlobCount: blobs.length,
      blobs: blobInfo,
      observations: observations.filter((o) => o.plantId === pid),
      plant: plants.find((p) => p.id === pid) ?? null,
    }
  }, plantId)
}

/** 断言 <img> 是 blob: URL 且真实解码成功 */
async function expectImgLoaded(page: Page, testId: string) {
  const img = page.getByTestId(testId).first()
  await expect(img).toHaveAttribute('src', /^blob:/)
  const loaded = await img.evaluate(
    (el: HTMLImageElement) => el.complete && el.naturalWidth > 0,
  )
  expect(loaded).toBe(true)
}

test('Quick Photo：真实 Blob 原子写入 IndexedDB → Timeline 照片事件 → reload 后重新生成 object URL', async ({ page }) => {
  await page.goto(PLANT_URL)
  await expect(page.getByRole('heading', { name: '铜锣烧花烛' })).toBeVisible()

  // Quick Photo（§3）：一次点击上传（plantId=current, type=growth, date=now）
  await page.setInputFiles('input[data-testid="quick-photo-input"]', FIXTURE)
  await expect(page.getByTestId('photo-feedback')).toBeVisible()
  await expect(page.getByText('照片已加入档案')).toBeVisible()

  // IndexedDB：Photo 元数据 + PhotoBlob 原图（同一事务写入，无孤儿）
  const after = await readArchive(page, PLANT_ID)
  expect(after.photos).toHaveLength(1)
  expect(after.photoBlobCount).toBe(1)
  const photo = after.photos[0] as Record<string, unknown>
  expect(photo.type).toBe('growth')
  expect(photo.plantId).toBe(PLANT_ID)
  expect(photo.mimeType).toBe('image/png')
  expect(photo.sizeBytes).toBe(PNG_SIZE)
  expect(photo.originalFileName).toBe('pixel.png')
  // sha256：元数据与浏览器端重算一致（§1：不压缩 / 不转码，字节级保真）
  expect(photo.sha256).toBe(PNG_SHA256)
  expect(after.blobs).toHaveLength(1)
  expect(after.blobs[0].size).toBe(PNG_SIZE)
  expect(after.blobs[0].type).toBe('image/png')
  expect(after.blobs[0].sha256).toBe(PNG_SHA256)

  // Timeline：standalone Photo 事件（§9）
  await page.getByRole('button', { name: '时间线', exact: true }).click()
  await expect(page.getByTestId('timeline-view')).toBeVisible()
  await expect(page.getByTestId('timeline-item-photo')).toHaveCount(1)
  await expect(page.getByTestId('timeline-item-photo')).toContainText('照片')
  // blob: URL 按需生成，<img> 真实解码（§2 / §17）
  await expectImgLoaded(page, 'timeline-photo-img')

  // Reload：object URL 是易失的，必须从 IndexedDB 重新读 Blob 生成新 URL（§2）
  await page.reload()
  await page.getByRole('button', { name: '时间线', exact: true }).click()
  await expect(page.getByTestId('timeline-item-photo')).toHaveCount(1)
  await expectImgLoaded(page, 'timeline-photo-img')
  // 数据仍在库里（没有把 blob: URL 写进 IndexedDB 的错误回退）
  const reloaded = await readArchive(page, PLANT_ID)
  expect(reloaded.photos).toHaveLength(1)
  expect(reloaded.photoBlobCount).toBe(1)
})

test('Observation Photo：附图持久化 → Timeline 随事件展示（防重复）→ filter 正确', async ({ page }) => {
  await page.goto(PLANT_URL)
  await expect(page.getByRole('heading', { name: '铜锣烧花烛' })).toBeVisible()

  // Quick Observation：选择「生长」类型 + 表单内 PhotoPicker 上传
  await page.getByTestId('quick-observe').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '生长' }).click()
  await dialog.getByLabel('描述').fill('新叶完全展开，颜色健康')
  await dialog
    .getByTestId('obs-photo-picker')
    .getByTestId('photo-picker-input')
    .setInputFiles(FIXTURE)
  // 选择器内缩略图加载成功（按需读 Blob）
  await expect(dialog.getByTestId('photo-thumb-img')).toBeVisible()
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  // IndexedDB：observation.photoIds 持久化，Photo + Blob 各一条
  const after = await readArchive(page, PLANT_ID)
  expect(after.observations).toHaveLength(1)
  const observation = after.observations[0] as Record<string, unknown>
  expect(after.photos).toHaveLength(1)
  const photoId = after.photos[0].id
  expect(observation.photoIds).toEqual([photoId])
  expect(after.photoBlobCount).toBe(1)

  // Timeline：照片随观察事件展示，不生成 standalone Photo 事件（§11 防重复）
  await page.getByRole('button', { name: '时间线', exact: true }).click()
  await expect(page.getByTestId('timeline-view')).toBeVisible()
  await expect(page.getByTestId('timeline-item-observation')).toHaveCount(1)
  const obsItem = page.getByTestId('timeline-item-observation')
  await expect(obsItem.getByTestId('timeline-photo-img')).toHaveCount(1)
  await expectImgLoaded(page, 'timeline-photo-img')
  await expect(page.getByTestId('timeline-item-photo')).toHaveCount(0)

  // Filter：观察（只剩观察事件）/ 照片（含附图事件）/ 全部
  await page.getByTestId('timeline-filter-observation').click()
  await expect(page.getByTestId('timeline-item-observation')).toHaveCount(1)
  await expect(page.getByTestId('timeline-item-photo')).toHaveCount(0)

  await page.getByTestId('timeline-filter-photos').click()
  await expect(page.getByTestId('timeline-item-observation')).toHaveCount(1)

  await page.getByTestId('timeline-filter-all').click()
  await expect(page.getByTestId('timeline-item-observation')).toHaveCount(1)
})

test('HEIC / 非支持格式：明确报错，不写入任何数据', async ({ page }) => {
  await page.goto(PLANT_URL)
  await expect(page.getByRole('heading', { name: '铜锣烧花烛' })).toBeVisible()

  // HEIC：明确拒绝（§1）
  await page.setInputFiles('input[data-testid="quick-photo-input"]', {
    name: 'IMG_0001.heic',
    mimeType: 'image/heic',
    buffer: Buffer.from('fake-heic-payload'),
  })
  await expect(page.getByTestId('quick-photo-error')).toBeVisible()
  await expect(page.getByTestId('quick-photo-error')).toContainText(
    '暂不支持 HEIC/HEIF 格式',
  )

  // 任何数据都没写入
  let after = await readArchive(page, PLANT_ID)
  expect(after.photos).toHaveLength(0)
  expect(after.photoBlobCount).toBe(0)

  // 非支持格式（GIF）：同样拒绝并提示支持范围
  await page.setInputFiles('input[data-testid="quick-photo-input"]', {
    name: 'anim.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('GIF89a-fake'),
  })
  await expect(page.getByTestId('quick-photo-error')).toContainText(
    '仅支持 JPEG / PNG / WebP',
  )
  after = await readArchive(page, PLANT_ID)
  expect(after.photos).toHaveLength(0)
  expect(after.photoBlobCount).toBe(0)
})

test('Cover：上传设为封面 → Plant List 显示封面 → 永久删除（引用摘要 + 全量清除）', async ({ page }) => {
  await page.goto(PLANT_URL)
  await expect(page.getByRole('heading', { name: '铜锣烧花烛' })).toBeVisible()

  // 档案 tab：Cover Section 上传 → 立即设为封面
  await page.getByRole('button', { name: '档案', exact: true }).click()
  const coverSection = page.getByTestId('cover-section')
  await expect(coverSection).toBeVisible()
  await coverSection.locator('input[data-testid="cover-input"]').setInputFiles(FIXTURE)
  await expect(coverSection.getByTestId('photo-thumb-img')).toBeVisible()
  await expectImgLoaded(page, 'photo-thumb-img')

  // 照片库：显示「封面」徽标
  await expect(page.getByTestId('photo-library')).toBeVisible()
  await expect(page.getByTestId('photo-cover-badge')).toHaveCount(1)
  await expect(page.getByTestId('photo-remove-cover')).toHaveCount(1)

  // IndexedDB：plant.coverPhotoId 已写入
  let after = await readArchive(page, PLANT_ID)
  expect(after.photos).toHaveLength(1)
  const coverPhotoId = after.photos[0].id
  expect((after.plant as Record<string, unknown>).coverPhotoId).toBe(coverPhotoId)

  // Plant List：批量加载封面（§4），真实解码
  await page.goto('/plants')
  const listImg = page.getByTestId('plant-card-cover-img')
  await expect(listImg).toHaveCount(1)
  await expectImgLoaded(page, 'plant-card-cover-img')

  // 回到详情：永久删除前展示引用摘要（作为封面: 1）
  await page.goto(PLANT_URL)
  await page.getByRole('button', { name: '档案', exact: true }).click()
  await expect(page.getByTestId('photo-library')).toBeVisible()
  await page.getByTestId('photo-delete').first().click()
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toBeVisible()
  await expect(confirm).toContainText('永久删除这张照片？')
  await expect(confirm).toContainText('作为封面: 1')
  await expect(confirm).toContainText('养护记录引用: 0')
  await expect(confirm).toContainText('观察记录引用: 0')
  await confirm.getByRole('button', { name: '永久删除' }).click()
  await expect(confirm).toHaveCount(0)

  // 照片库清空；Cover 回到占位
  await expect(page.getByText('还没有照片。')).toBeVisible()
  await expect(coverSection.getByTestId('photo-thumb-img')).toHaveCount(0)
  await expect(page.getByTestId('cover-remove')).toHaveCount(0)

  // IndexedDB：Photo / PhotoBlob / coverPhotoId 引用全部清除（§7 同一事务）
  after = await readArchive(page, PLANT_ID)
  expect(after.photos).toHaveLength(0)
  expect(after.photoBlobCount).toBe(0)
  expect((after.plant as Record<string, unknown>).coverPhotoId).toBe(null)
})

test('Acquired virtual event：acquiredDate 非空 → Timeline 自动生成「获得」事件（不写库，排序最旧）', async ({ page }) => {
  await page.goto(`${PLANT_URL}/edit`)
  await expect(page.getByRole('button', { name: '保存修改' })).toBeVisible()

  // 填写获得日期 + 来源
  await page.getByLabel('获得日期').fill('2024-05-01')
  await page.getByLabel('来源').fill('花卉市场')
  await page.getByRole('button', { name: '保存修改' }).click()

  // 回到详情（编辑保存后跳转）
  await expect(page.getByRole('heading', { name: '铜锣烧花烛' })).toBeVisible()

  // Timeline：acquired virtual event（§10：派生视图，不新增表）
  await page.getByRole('button', { name: '时间线', exact: true }).click()
  await expect(page.getByTestId('timeline-view')).toBeVisible()
  await expect(page.getByTestId('timeline-item-acquired')).toHaveCount(1)
  const acquired = page.getByTestId('timeline-item-acquired')
  await expect(acquired).toContainText('这盆植物来到我的生活')
  await expect(acquired).toContainText('来源：花卉市场')

  // 排序（§13）：acquired（2024-05-01，最旧）在时间线末位
  const items = page.locator('[data-testid^="timeline-item-"]')
  await expect(items.last()).toHaveAttribute('data-testid', 'timeline-item-acquired')

  // 不写库：plants.acquiredDate 更新，但没有新增任何 Photo / CareLog / Observation 行
  const after = await readArchive(page, PLANT_ID)
  expect((after.plant as Record<string, unknown>).acquiredDate).toContain('2024-05-01')
  expect(after.photos).toHaveLength(0)
  expect(after.photoBlobCount).toBe(0)
  expect(after.observations).toHaveLength(0)
})
