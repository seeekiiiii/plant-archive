import { test, expect } from '@playwright/test'

/**
 * Phase 3 核心路径（§1–12）：
 * 1. 观察 → 焦尖 → 勾选「跟踪此问题」→ 保存 → Active Issues → 记录跟进 → Issue Detail 显示两条记录
 * 2. Issue → 解决问题 → 结果 + 我学到了什么 → 保存 → Active Issues 消失 → Observation History 保留
 * 3. 边界：问题型观察默认不跟踪（issueId=null），用户主动在反馈条点击「跟踪此问题」后才成为 Issue
 */

const PLANT_URL = '/plants/seed-plant-dorayaki-anthurium'

test('观察→焦尖→跟踪此问题→保存→问题列表→记录跟进→Issue Detail 两条记录', async ({ page }) => {
  await page.goto(PLANT_URL)
  await expect(page.getByRole('heading', { name: '铜锣烧花烛' })).toBeVisible()

  // Quick Observation：直接打开抽屉，类型分组呈现（生长 / 变化与问题）
  await page.getByTestId('quick-observe').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  // 分组标题是 <p>；「生长」同时是类型胶囊按钮名，取第一个
  await expect(dialog.getByText('生长').first()).toBeVisible()
  await expect(dialog.getByText('变化与问题').first()).toBeVisible()
  // 分组不平铺：恢复/其他默认收起（更多类型）
  await expect(dialog.getByRole('button', { name: '恢复' })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: '其他' })).toHaveCount(0)

  // 选择问题类型「焦尖」→ 出现「跟踪此问题」勾选（问题类才提供）
  await dialog.getByRole('button', { name: '焦尖' }).click()
  await dialog.getByRole('checkbox').check()
  await expect(dialog.getByText('将生成一条问题跟踪，之后可添加跟进记录。')).toBeVisible()

  // 严重程度 / 变化 / 描述
  await dialog.getByLabel('严重程度').selectOption('high')
  await dialog.getByLabel('变化').selectOption('worse')
  await dialog.getByLabel('描述').fill('叶尖发黑，边缘干枯')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  // 轻量反馈：已记录观察 + 添加详情；因创建时已跟踪，反馈条不再出现「跟踪此问题」
  await expect(page.getByTestId('observation-feedback')).toBeVisible()
  await expect(page.getByText('已记录观察')).toBeVisible()
  await expect(page.getByTestId('observation-track')).toHaveCount(0)

  // Active Issues：出现焦尖问题（status=open）
  await page.getByRole('button', { name: '问题', exact: true }).click()
  await expect(page.getByTestId('active-issues')).toBeVisible()
  await expect(page.getByTestId('active-issue-type')).toHaveText('焦尖')
  await expect(page.getByTestId('issue-status-badge')).toHaveText('进行中')

  // 进入 Issue Detail
  await page.getByTestId('active-issue-type').click()
  await expect(page.getByTestId('issue-title')).toHaveText('焦尖')
  await expect(page.getByTestId('issue-detail-status')).toHaveText('进行中')
  await expect(page.getByTestId('issue-history').locator('article')).toHaveCount(1)

  // 记录跟进：自动继承类型（焦尖），补 progress / 描述等
  await page.getByTestId('issue-follow-up').click()
  const followDialog = page.getByRole('dialog')
  await expect(followDialog).toBeVisible()
  await expect(followDialog.getByText('焦尖')).toBeVisible()
  await followDialog.getByLabel('变化').selectOption('improving')
  await followDialog.getByLabel('描述').fill('新叶长出，焦尖停止扩散')
  await followDialog.getByLabel('我的猜测').fill('可能是湿度不足')
  await followDialog.getByLabel('采取的行动').fill('移到湿度更高的位置')
  await followDialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(followDialog).toHaveCount(0)

  // Issue Detail：Follow-up History 正序两条记录，首条（最初观察）在前
  await expect(page.getByTestId('issue-history').locator('article')).toHaveCount(2)
  await expect(page.getByTestId('issue-history').locator('article').first()).toContainText('叶尖发黑，边缘干枯')
  await expect(page.getByTestId('issue-history').locator('article').first()).toContainText('恶化')
  await expect(page.getByTestId('issue-history').locator('article').nth(1)).toContainText('新叶长出，焦尖停止扩散')
  await expect(page.getByTestId('issue-history').locator('article').nth(1)).toContainText('好转中')

  // Reload：两条记录持久化
  await page.reload()
  await expect(page.getByTestId('issue-title')).toHaveText('焦尖')
  await expect(page.getByTestId('issue-history').locator('article')).toHaveCount(2)
})

test('Issue→解决问题→结果+我学到了什么→保存→问题列表清空→观察记录保留', async ({ page }) => {
  await page.goto(PLANT_URL)

  // 先制造一个问题：焦尖 + 跟踪此问题
  await page.getByTestId('quick-observe').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '焦尖' }).click()
  await dialog.getByRole('checkbox').check()
  await dialog.getByLabel('描述').fill('叶尖干枯卷曲')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  // 进入 Issue Detail
  await page.getByRole('button', { name: '问题', exact: true }).click()
  await page.getByTestId('active-issue-type').click()
  await expect(page.getByTestId('issue-detail-status')).toHaveText('进行中')

  // 解决问题：类型锁定为恢复，严重程度/变化禁用（recovered 由系统写入）
  await page.getByTestId('issue-resolve').click()
  const resolveDialog = page.getByRole('dialog')
  await expect(resolveDialog).toBeVisible()
  await expect(resolveDialog.getByText('解决问题：系统将新增一条「恢复」记录')).toBeVisible()
  await expect(resolveDialog.getByLabel('严重程度')).toBeDisabled()
  await expect(resolveDialog.getByLabel('变化')).toBeDisabled()
  await expect(resolveDialog.getByLabel('变化')).toHaveValue('recovered')

  // 结果 + 我学到了什么（结论 + 确信度）
  await resolveDialog.getByLabel('结果').fill('剪掉焦尖，移到加湿器旁两周后新叶正常')
  await resolveDialog.getByLabel('结论').fill('焦尖多半是空气太干')
  await resolveDialog.getByLabel('确信度').selectOption('high')
  await resolveDialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(resolveDialog).toHaveCount(0)

  // 状态变为已解决；跟进/解决按钮禁用
  await expect(page.getByTestId('issue-detail-status')).toHaveText('已解决')
  await expect(page.getByTestId('issue-follow-up')).toBeDisabled()
  await expect(page.getByTestId('issue-resolve')).toBeDisabled()
  // 历史保留：原观察 + 恢复记录
  await expect(page.getByTestId('issue-history').locator('article')).toHaveCount(2)
  await expect(page.getByTestId('issue-history').locator('article').nth(1)).toContainText('恢复')
  await expect(page.getByTestId('issue-history').locator('article').nth(1)).toContainText('剪掉焦尖，移到加湿器旁两周后新叶正常')
  await expect(page.getByTestId('issue-history').locator('article').nth(1)).toContainText('我学到了什么: 焦尖多半是空气太干 · 高')

  // 返回植物 → Active Issues 消失（不再有进行中的问题）
  await page.getByRole('link', { name: '铜锣烧花烛' }).click()
  await page.getByRole('button', { name: '问题', exact: true }).click()
  await expect(page.getByTestId('active-issues-empty')).toBeVisible()
  await expect(page.getByText('没有进行中的问题。')).toBeVisible()

  // Observation History：倒序保留两条（恢复在前）；Issue 徽标都显示「当前聚合状态：已解决」
  await page.getByRole('button', { name: '观察记录', exact: true }).click()
  await expect(page.getByTestId('observation-history').locator('article')).toHaveCount(2)
  await expect(page.getByTestId('observation-entry-type').first()).toHaveText('恢复')
  await expect(page.getByTestId('observation-entry-type').nth(1)).toHaveText('焦尖')
  await expect(page.getByTestId('obs-issue-badge').first()).toContainText('已解决')
  await expect(page.getByTestId('obs-issue-badge').nth(1)).toContainText('已解决')
  // 焦尖记录写入时 status=open，与当前已解决不同 → 明确标注「当时状态：进行中」，不与当前混淆
  await expect(page.getByTestId('obs-issue-badges').nth(1)).toContainText('当时状态：进行中')
  // 恢复记录写入时即 resolved，与当前一致 → 无「当时状态」标注
  await expect(page.getByTestId('obs-issue-badges').first()).not.toContainText('当时状态')

  // Reload：已解决状态与历史持久化
  await page.reload()
  await page.getByRole('button', { name: '观察记录', exact: true }).click()
  await expect(page.getByTestId('observation-history').locator('article')).toHaveCount(2)
  await expect(page.getByTestId('obs-issue-badge').first()).toContainText('已解决')
  await expect(page.getByTestId('obs-issue-badge').nth(1)).toContainText('已解决')
})

test('边界：问题型观察默认不跟踪，反馈条主动「跟踪此问题」后才成为 Issue', async ({ page }) => {
  await page.goto(PLANT_URL)

  // 记录焦尖但不勾选跟踪
  await page.getByTestId('quick-observe').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '焦尖' }).click()
  await dialog.getByLabel('描述').fill('只是记录一下')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  // 反馈条提供「跟踪此问题」（此时 issueId=null，可主动选择）
  await expect(page.getByTestId('observation-feedback')).toBeVisible()
  await expect(page.getByTestId('observation-track')).toBeVisible()

  // 尚未跟踪：Active Issues 为空
  await page.getByRole('button', { name: '问题', exact: true }).click()
  await expect(page.getByTestId('active-issues-empty')).toBeVisible()

  // 回到概览，反馈条上主动跟踪 → 问题出现
  await page.getByRole('button', { name: '概览', exact: true }).click()
  await page.getByTestId('observation-track').click()
  await expect(page.getByTestId('observation-track')).toHaveCount(0)
  await page.getByRole('button', { name: '问题', exact: true }).click()
  await expect(page.getByTestId('active-issue-type')).toHaveText('焦尖')
  await expect(page.getByTestId('issue-status-badge')).toHaveText('进行中')

  // Observation History：该记录带 Issue 徽标
  await page.getByRole('button', { name: '观察记录', exact: true }).click()
  await expect(page.getByTestId('obs-issue-badge')).toContainText('进行中')
})
