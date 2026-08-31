import { test, expect } from '@playwright/test'

/**
 * 冒烟：应用加载、seed 完成、植物列表可用。
 */
test('app loads and shows seeded plants', async ({ page }) => {
  await page.goto('/')
  // 重定向到 /plants
  await expect(page).toHaveURL(/\/plants$/)
  await expect(page.getByRole('heading', { name: '我的植物' })).toBeVisible()
  await expect(page.getByText('铜锣烧花烛')).toBeVisible()
  await expect(page.getByText('马蒂尔德内锦球兰')).toBeVisible()
  await expect(page.getByText('厄瓜多尔紫茄')).toBeVisible()
  // badge 是 span（排除筛选 select 里的同名 option）
  await expect(page.locator('span', { hasText: '安全性待查证' }).first()).toBeVisible()
})

test('invalid plant id shows not found', async ({ page }) => {
  await page.goto('/plants/no-such-plant')
  await expect(page.getByText('未找到该植物')).toBeVisible()
})
