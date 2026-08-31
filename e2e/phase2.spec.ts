import { test, expect } from '@playwright/test'

/**
 * Phase 2 核心路径（§63）：
 * 1. Plant Detail → Quick Water → Care History → Reload → 记录仍存在
 * 2. Plant → Relocate → Save → 当前 Space 更新 → Care History 显示 relocation
 * 3. Water Details（Quick Water → 添加详情）与普通编辑
 */

const PLANT_URL = '/plants/seed-plant-dorayaki-anthurium'

test('Quick Water → Care History → Reload → 记录仍存在', async ({ page }) => {
  await page.goto(PLANT_URL)
  await expect(page.getByRole('heading', { name: '铜锣烧花烛' })).toBeVisible()

  // Quick Water：一次点击直接保存（不先打开表单）
  await page.getByTestId('quick-water').click()

  // 轻量反馈：已记录浇水 + 添加详情
  await expect(page.getByTestId('water-feedback')).toBeVisible()
  await expect(page.getByText('已记录浇水')).toBeVisible()

  // Care History tab：出现一条浇水记录
  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByTestId('care-history')).toBeVisible()
  await expect(page.getByTestId('care-entry-type').first()).toHaveText('浇水')

  // Reload → 记录仍存在（IndexedDB 真实持久化）
  await page.reload()
  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByTestId('care-entry-type').first()).toHaveText('浇水')
})

test('Quick Water → 添加详情 → 保存 WateringDetails', async ({ page }) => {
  await page.goto(PLANT_URL)

  await page.getByTestId('quick-water').click()
  await expect(page.getByTestId('water-feedback')).toBeVisible()

  // 添加详情 → 打开表单（编辑模式，type 锁定）
  await page.getByRole('button', { name: '添加详情' }).click()
  const editDialog = page.getByRole('dialog')
  await expect(editDialog).toBeVisible()
  await expect(page.getByText('类型创建后不可修改')).toBeVisible()

  // 基质 / 盆重 / 是否浇透（§18 优先字段）
  await page.getByLabel('浇水前基质').selectOption('dry')
  await page.getByLabel('盆重感觉').selectOption('light')
  await page.getByLabel('是否浇透').selectOption('yes')
  await page.getByLabel('备注').fill('基质全干，浇透')

  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(editDialog).toHaveCount(0)

  // Care History 摘要包含详情
  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByText('浇水前基质 干').first()).toBeVisible()
  await expect(page.getByText(/浇透/).first()).toBeVisible()

  // Reload → 详情持久化
  await page.reload()
  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByText('基质全干，浇透')).toBeVisible()
})

test('Relocate → Save → 当前 Space 更新 → Care History 显示 relocation', async ({ page }) => {
  await page.goto(PLANT_URL)
  await expect(page.getByTestId('plant-space-path')).toHaveText('家 / 客厅 / 植物区')

  // 记录养护 → 选择搬移位置（类型按钮限定在抽屉内，避免与页头动作同名）
  await page.getByTestId('log-care').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '搬移位置' }).click()

  // 原位置只读展示，新位置从 Space tree 选择
  await page.getByLabel('新位置').selectOption('seed-space-living-room')
  await page.getByLabel('原因').fill('想让它离窗近一点')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  // Header 当前 Space 更新（同一 transaction 的结果）
  await expect(page.getByTestId('plant-space-path')).toHaveText('家 / 客厅')

  // Care History 显示 relocation 记录
  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByTestId('care-entry-type').first()).toHaveText('搬移位置')
  await expect(page.getByText('家 / 客厅 / 植物区 → 家 / 客厅')).toBeVisible()
  await expect(page.getByText('想让它离窗近一点')).toBeVisible()

  // Reload → relocation 与当前位置均持久化
  await page.reload()
  await expect(page.getByTestId('plant-space-path')).toHaveText('家 / 客厅')
  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByTestId('care-entry-type').first()).toHaveText('搬移位置')
})

test('Log Care：常用/更多分组与普通类型记录', async ({ page }) => {
  await page.goto(PLANT_URL)

  await page.getByTestId('log-care').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  // 常用分组：浇水 / 施肥 / 修剪 / 换盆 / 搬移位置
  await expect(dialog.getByRole('button', { name: '浇水' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '施肥' })).toBeVisible()

  // 更多类型默认收起
  await expect(dialog.getByRole('button', { name: '换土' })).toHaveCount(0)
  await dialog.getByRole('button', { name: '更多类型' }).click()
  await expect(dialog.getByRole('button', { name: '换土' })).toBeVisible()

  // 记一条施肥（专属 details）
  await dialog.getByRole('button', { name: '施肥' }).click()
  await page.getByLabel('肥料').fill('花多多1号')
  await page.getByLabel('稀释比例').fill('1:1000')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByTestId('care-entry-type').first()).toHaveText('施肥')
  await expect(page.getByText('花多多1号 · 1:1000').first()).toBeVisible()
})

test('Care History：编辑与删除', async ({ page }) => {
  await page.goto(PLANT_URL)
  await page.getByTestId('quick-water').click()
  await expect(page.getByTestId('water-feedback')).toBeVisible()

  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByTestId('care-entry-type').first()).toHaveText('浇水')

  // 编辑：补充备注
  await page.getByRole('button', { name: '编辑' }).click()
  await page.getByLabel('备注').fill('早晨浇水')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('早晨浇水')).toBeVisible()

  // 删除：轻量确认
  await page.getByRole('button', { name: '删除' }).click()
  const confirmDialog = page.getByRole('alertdialog')
  await expect(confirmDialog).toBeVisible()
  await confirmDialog.getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.getByText('还没有养护记录。')).toBeVisible()

  // Reload 后仍为空（删除已持久化）
  await page.reload()
  await page.getByRole('button', { name: '养护记录' }).click()
  await expect(page.getByText('还没有养护记录。')).toBeVisible()
})
