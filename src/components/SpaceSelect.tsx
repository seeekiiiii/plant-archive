import { useTranslation } from 'react-i18next'
import type { Space } from '../domain/types'
import { spaceChainOf } from '../domain/plantQueries'

/**
 * Space 树形选择（§12 / §15）：
 * 位置必须来自现有 Space tree，不允许自由文本。
 * 选项显示完整路径（家 / 客厅 / 植物区），值 = space id。
 */
export function SpaceSelect({
  spaces,
  spacesById,
  value,
  onChange,
  id,
}: {
  spaces: Space[]
  spacesById: ReadonlyMap<string, Space>
  value: string | null
  onChange: (spaceId: string | null) => void
  id?: string
}) {
  const { t } = useTranslation()

  // 深度优先铺平树，保持层级顺序
  const childrenOf = new Map<string | null, Space[]>()
  for (const s of spaces) {
    const key = s.parentSpaceId ?? null
    const list = childrenOf.get(key) ?? []
    list.push(s)
    childrenOf.set(key, list)
  }
  const ordered: Space[] = []
  const walk = (parent: string | null) => {
    for (const s of childrenOf.get(parent) ?? []) {
      ordered.push(s)
      walk(s.id)
    }
  }
  walk(null)

  return (
    <select
      id={id}
      className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-stone-500 focus:outline-none"
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
    >
      <option value="">{t('plant.spaceUnassigned')}</option>
      {ordered.map((s) => {
        const depth = spaceChainOf(s.id, spacesById).length - 1
        const label = `${'　'.repeat(Math.max(0, depth))}${s.name}`
        return (
          <option key={s.id} value={s.id}>
            {label}
          </option>
        )
      })}
    </select>
  )
}
