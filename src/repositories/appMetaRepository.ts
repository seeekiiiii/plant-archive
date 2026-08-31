import { db } from '../db/db'

export const appMetaRepository = {
  async getValue<T>(key: string): Promise<T | undefined> {
    const row = await db.appMeta.get(key)
    return row?.value as T | undefined
  },

  async setValue(key: string, value: unknown): Promise<void> {
    await db.appMeta.put({ key, value })
  },
}
