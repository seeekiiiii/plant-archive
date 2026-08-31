import Dexie, { type Table } from 'dexie'
import type {
  AppMeta,
  CareLog,
  Observation,
  Photo,
  PhotoBlob,
  Plant,
  Space,
} from '../domain/types'

/**
 * PlantArchiveDB — 唯一数据源（IndexedDB via Dexie）。
 * 页面禁止直接接触本模块；一律经由 Repository / Service。
 */
export class PlantArchiveDB extends Dexie {
  plants!: Table<Plant, string>
  spaces!: Table<Space, string>
  careLogs!: Table<CareLog, string>
  observations!: Table<Observation, string>
  photos!: Table<Photo, string>
  photoBlobs!: Table<PhotoBlob, string>
  appMeta!: Table<AppMeta, string>

  constructor() {
    super('plant-archive')
    this.version(1).stores({
      plants: 'id, commonName, currentSpaceId, coverPhotoId, createdAt, updatedAt',
      spaces: 'id, parentSpaceId, name',
      careLogs: 'id, plantId, type, date, [plantId+type]',
      observations: 'id, plantId, type, issueId, date, [plantId+issueId]',
      photos: 'id, plantId, type, date',
      photoBlobs: 'photoId',
      appMeta: 'key',
    })
  }
}

export const db = new PlantArchiveDB()
