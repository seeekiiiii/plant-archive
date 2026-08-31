import { db } from '../db/db'
import type { Observation } from '../domain/types'

export const observationRepository = {
  async getAll(): Promise<Observation[]> {
    return db.observations.orderBy('date').toArray()
  },

  async getById(id: string): Promise<Observation | undefined> {
    return db.observations.get(id)
  },

  async getByPlant(plantId: string): Promise<Observation[]> {
    return db.observations
      .where('plantId')
      .equals(plantId)
      .toArray()
      .then((list) => list.sort((a, b) => b.date.localeCompare(a.date)))
  },

  /** Issue 聚合视图的数据来源：相同 issueId 的 Observation 按时间升序 */
  async getByIssueId(
    plantId: string,
    issueId: string,
  ): Promise<Observation[]> {
    return db.observations
      .where('[plantId+issueId]')
      .equals([plantId, issueId])
      .toArray()
      .then((list) => list.sort((a, b) => a.date.localeCompare(b.date)))
  },

  async count(): Promise<number> {
    return db.observations.count()
  },

  async create(observation: Observation): Promise<void> {
    await db.observations.add(observation)
  },

  async put(observation: Observation): Promise<void> {
    await db.observations.put(observation)
  },

  async remove(id: string): Promise<void> {
    await db.observations.delete(id)
  },
}
