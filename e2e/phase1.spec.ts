import { test, expect } from '@playwright/test'

/**
 * Phase 1 核心路径（§63）：
 * Plants → New Plant → Save → Plant Detail → Edit → Save → Reload → 修改仍存在
 * 附：Grid/List 切换、Space 筛选、Pet Safety 筛选、Delete Plant。
 */

test('create → detail → edit → reload 流程', async ({ page }) => {
  // 1. Plants 列表
  await page.goto('/plants')
  await expect(page.getByRole('heading', { name: '我的植物' })).toBeVisible()

  // 2. New Plant
  await page.getByRole('link', { name: '新增植物' }).click()
  await expect(page.getByRole('heading', { name: '新增植物' })).toBeVisible()

  // 唯一必填：commonName；顺手填 nickname 与 Space
  await page.getByLabel('常用名 *').fill('白龟背竹')
  await page.getByLabel('昵称').fill('小白')
  await page.locator('#currentSpaceId').selectOption('seed-space-plant-area')

  // 3. Save → Detail
  await page.getByRole('button', { name: '建立档案' }).click()
  await expect(page).toHaveURL(/\/plants\/[0-9a-f-]+$/)
  await expect(page.getByRole('heading', { name: '小白' })).toBeVisible()
  await expect(page.getByText('白龟背竹')).toBeVisible()
  await expect(page.getByText('家 / 客厅 / 植物区').first()).toBeVisible()
  await expect(page.getByText('安全性待查证').first()).toBeVisible()

  // 4. Edit → Save
  await page.getByRole('link', { name: '编辑' }).click()
  await expect(page.getByRole('heading', { name: '白龟背竹' })).toBeVisible()
  await page.getByLabel('昵称').fill('小白白')
  await page.getByRole('button', { name: '保存修改' }).click()

  // 回到 Detail，显示新昵称
  await expect(page.getByRole('heading', { name: '小白白' })).toBeVisible()

  // 5. Reload → 修改仍存在
  await page.reload()
  await expect(page.getByRole('heading', { name: '小白白' })).toBeVisible()
  await expect(page.getByText('家 / 客厅 / 植物区').first()).toBeVisible()
})

test('列表：Grid/List 切换与筛选', async ({ page }) => {
  await page.goto('/plants')

  // 三盆 seed 植物可见（grid 卡片）
  await expect(page.getByText('铜锣烧花烛').first()).toBeVisible()

  // 切到 List
  await page.getByRole('button', { name: '列表' }).click()
  await expect(page.getByText('马蒂尔德内锦球兰').first()).toBeVisible()

  // Space 筛选：植物区 → 三盆都在
  await page.getByRole('combobox', { name: '按位置筛选' }).selectOption('seed-space-plant-area')
  await expect(page.getByText('厄瓜多尔紫茄').first()).toBeVisible()

  // Pet Safety 筛选：unsafe → 筛掉全部（三盆均 unknown），显示无结果
  await page.getByRole('combobox', { name: '按安全性筛选' }).selectOption('unsafe')
  await expect(page.getByText('没有符合当前筛选的植物')).toBeVisible()

  // unknown → 三盆回来
  await page.getByRole('combobox', { name: '按安全性筛选' }).selectOption('unknown')
  await expect(page.getByText('铜锣烧花烛').first()).toBeVisible()
})

test('删除植物：二次确认后从列表消失', async ({ page }) => {
  // 建一株待删除的
  await page.goto('/plants/new')
  await page.getByLabel('常用名 *').fill('临时植物')
  await page.getByRole('button', { name: '建立档案' }).click()
  await expect(page.getByRole('heading', { name: '临时植物' })).toBeVisible()

  // Profile tab → 删除
  await page.getByRole('button', { name: '档案' }).click()
  await page.getByRole('button', { name: '删除植物' }).click()

  // 二次确认
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByRole('button', { name: '删除', exact: true }).click()

  // 回到列表，临时植物消失，seed 植物仍在
  await expect(page).toHaveURL(/\/plants$/)
  await expect(page.getByText('临时植物')).toHaveCount(0)
  await expect(page.getByText('铜锣烧花烛').first()).toBeVisible()
})
