import { test, expect } from '@playwright/test'
import path from 'node:path'
import fs from 'node:fs/promises'
import JSZip from 'jszip'

/**
 * Phase 5 E2E：完整导出路径（最重要的一条）。
 * Create/use Plant → Quick Water → Observation → Upload Photo →
 * Settings → Export → 捕获浏览器 download → Node 侧解压 ZIP → 校验。
 */

const PLANT_ID = 'seed-plant-dorayaki-anthurium'
const PLANT_URL = `/plants/${PLANT_ID}`
const FIXTURE = 'e2e/fixtures/pixel.png'
const DOWNLOAD_DIR = 'e2e/downloads'

test('完整路径：Quick Water → Observation → Upload Photo → Settings → Export → 解压校验', async ({ page }) => {
  // 应用加载并 seed（首次进入会写入 demo 数据）
  await page.goto(PLANT_URL)
  await expect(page.getByRole('heading', { name: '铜锣烧花烛' })).toBeVisible()

  // Quick Water（CareLog）
  await page.getByTestId('quick-water').click()
  await expect(page.getByTestId('water-feedback')).toBeVisible()

  // Quick Observation（描述，不附图，保持路径简单）
  await page.getByTestId('quick-observe').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '生长' }).click()
  await dialog.getByLabel('描述').fill('新叶完全展开，颜色健康')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  // Quick Photo（原图上传，不压缩不转码）
  await page.setInputFiles('input[data-testid="quick-photo-input"]', FIXTURE)
  await expect(page.getByTestId('photo-feedback')).toBeVisible()

  // Settings → Export → 捕获下载
  await page.goto('/settings')
  await expect(page.getByRole('heading', { name: '设置' })).toBeVisible()
  const downloadPromise = page.waitForEvent('download')
  await page.getByTestId('export-button').click()
  await expect(page.getByTestId('export-status-ready')).toBeVisible()
  const download = await downloadPromise

  // 文件名 plants-export-YYYY-MM-DD.zip
  expect(download.suggestedFilename()).toMatch(/^plants-export-\d{4}-\d{2}-\d{2}\.zip$/)

  await fs.mkdir(DOWNLOAD_DIR, { recursive: true })
  const zipPath = path.resolve(DOWNLOAD_DIR, download.suggestedFilename())
  await download.saveAs(zipPath)
  const buf = await fs.readFile(zipPath)
  const zip = await JSZip.loadAsync(buf)

  // manifest
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'))
  expect(manifest.format).toBe('plant-archive')
  expect(manifest.schemaVersion).toBe(1)
  expect(typeof manifest.appVersion).toBe('string')
  expect(manifest.entityCounts.plants).toBeGreaterThanOrEqual(3)
  expect(manifest.entityCounts.careLogs).toBeGreaterThanOrEqual(1)
  expect(manifest.entityCounts.observations).toBeGreaterThanOrEqual(1)
  expect(manifest.entityCounts.photos).toBeGreaterThanOrEqual(1)

  // JSON 是权威源；Photo 不含 Blob / base64 / objectURL
  const photosJson = JSON.parse(await zip.file('data/photos.json')!.async('string'))
  expect(photosJson.length).toBeGreaterThanOrEqual(1)
  for (const p of photosJson) {
    expect(Object.keys(p)).not.toContain('blob')
    expect(JSON.stringify(p)).not.toMatch(/base64|objectURL/)
    expect(typeof p.filePath).toBe('string')
  }

  // 原始照片文件存在且字节与 fixture 完全一致（字节保真）
  const expected = await fs.readFile(FIXTURE)
  let matched = false
  for (const p of photosJson) {
    const f = zip.file(p.filePath)
    if (!f) continue
    const bytes = new Uint8Array(await f.async('uint8array'))
    if (bytes.length === expected.length && bytes.every((b, i) => b === expected[i])) {
      matched = true
      break
    }
  }
  expect(matched).toBe(true)

  // 其他权威 JSON 与 CSV 均存在
  expect(zip.file('data/plants.json')).toBeTruthy()
  expect(zip.file('data/spaces.json')).toBeTruthy()
  expect(zip.file('data/care_logs.json')).toBeTruthy()
  expect(zip.file('data/observations.json')).toBeTruthy()
  expect(zip.file('csv/plants.csv')).toBeTruthy()
  expect(zip.file('csv/care_logs.csv')).toBeTruthy()
  expect(zip.file('csv/observations.csv')).toBeTruthy()

  // 每株植物有 per-plant 目录
  const plantsJson = JSON.parse(await zip.file('data/plants.json')!.async('string'))
  for (const plant of plantsJson) {
    expect(zip.file(`plants/${plant.id}/profile.json`)).toBeTruthy()
  }
})
