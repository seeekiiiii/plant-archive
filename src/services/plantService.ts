import { db } from '../db/db'
import { DomainError } from '../domain/errors'
import { newId, nowIso } from '../domain/ids'
import type { Plant } from '../domain/types'

/**
 * PlantService — Plant 生命周期的业务边界。
 *
 * 事务规则：
 * - deletePlant：单一 transaction 内删除 plant 及其全部从属数据
 *   （careLogs / observations / photos 元数据 / photoBlobs 原图），
 *   任一步失败整体 rollback，原数据保留。
 * - create / update：未查证字段一律 null / unknown，绝不默认补全。
 */

export interface PlantFormInput {
  nickname: string | null
  commonName: string
  scientificName: string | null
  cultivar: string | null

  acquiredDate: string | null
  source: string | null
  purchasePrice: number | null
  purchaseCurrency: string | null
  conditionAtAcquisition: string | null

  estimatedAge: string | null
  lifeStage: Plant['lifeStage']
  family: string | null
  genus: string | null
  originRegion: string | null

  description: string | null
  appearanceNotes: string | null
  growthForm: string | null
  matureSize: string | null

  petSafety: Plant['petSafety']

  currentSpaceId: string | null

  personalNotes: string | null
  whyIBoughtIt: string | null
  favoriteFeatures: string | null
}

/** CareProfile / 生物学维度在 V0.1 表单中未开放编辑时保持 null（待查证） */
function emptyCareProfile(): Plant['careProfile'] {
  return {
    light: null,
    temperature: null,
    humidity: null,
    ventilation: null,
    watering: null,
    soil: null,
    fertilizer: null,
    pruning: null,
    repotting: null,
    support: null,
    dormancy: null,
  }
}

function trimToNull(v: string | null | undefined): string | null {
  const s = v?.trim()
  return s ? s : null
}

function normalizeInput(input: PlantFormInput): PlantFormInput {
  return {
    ...input,
    nickname: trimToNull(input.nickname),
    commonName: input.commonName.trim(),
    scientificName: trimToNull(input.scientificName),
    cultivar: trimToNull(input.cultivar),
    source: trimToNull(input.source),
    purchaseCurrency: trimToNull(input.purchaseCurrency),
    conditionAtAcquisition: trimToNull(input.conditionAtAcquisition),
    estimatedAge: trimToNull(input.estimatedAge),
    family: trimToNull(input.family),
    genus: trimToNull(input.genus),
    originRegion: trimToNull(input.originRegion),
    description: trimToNull(input.description),
    appearanceNotes: trimToNull(input.appearanceNotes),
    growthForm: trimToNull(input.growthForm),
    matureSize: trimToNull(input.matureSize),
    personalNotes: trimToNull(input.personalNotes),
    whyIBoughtIt: trimToNull(input.whyIBoughtIt),
    favoriteFeatures: trimToNull(input.favoriteFeatures),
  }
}

export const plantService = {
  /** 新建档案。校验 Space 存在（若指定），未知信息保持 null。 */
  async createPlant(input: PlantFormInput): Promise<string> {
    const data = normalizeInput(input)
    if (!data.commonName) throw new DomainError('COMMON_NAME_REQUIRED')

    if (data.currentSpaceId) {
      const space = await db.spaces.get(data.currentSpaceId)
      if (!space) throw new DomainError('SPACE_NOT_FOUND')
    }

    const now = nowIso()
    const plant: Plant = {
      id: newId(),
      nickname: data.nickname,
      commonName: data.commonName,
      scientificName: data.scientificName,
      cultivar: data.cultivar,
      coverPhotoId: null,
      acquiredDate: data.acquiredDate,
      source: data.source,
      purchasePrice: data.purchasePrice,
      purchaseCurrency: data.purchaseCurrency,
      estimatedAge: data.estimatedAge,
      lifeStage: data.lifeStage,
      conditionAtAcquisition: data.conditionAtAcquisition,
      family: data.family,
      genus: data.genus,
      originRegion: data.originRegion,
      description: data.description,
      appearanceNotes: data.appearanceNotes,
      growthForm: data.growthForm,
      matureSize: data.matureSize,
      careProfile: emptyCareProfile(),
      petSafety: data.petSafety,
      currentSpaceId: data.currentSpaceId,
      personalNotes: data.personalNotes,
      whyIBoughtIt: data.whyIBoughtIt,
      favoriteFeatures: data.favoriteFeatures,
      createdAt: now,
      updatedAt: now,
    }

    await db.transaction('rw', db.plants, async () => {
      await db.plants.add(plant)
    })
    return plant.id
  },

  /** 编辑档案：保留 id / createdAt，仅更新 updatedAt。 */
  async updatePlant(id: string, input: PlantFormInput): Promise<void> {
    const data = normalizeInput(input)
    if (!data.commonName) throw new DomainError('COMMON_NAME_REQUIRED')

    const existing = await db.plants.get(id)
    if (!existing) throw new DomainError('PLANT_NOT_FOUND')

    if (data.currentSpaceId) {
      const space = await db.spaces.get(data.currentSpaceId)
      if (!space) throw new DomainError('SPACE_NOT_FOUND')
    }

    await db.transaction('rw', db.plants, async () => {
      await db.plants.put({
        ...existing,
        nickname: data.nickname,
        commonName: data.commonName,
        scientificName: data.scientificName,
        cultivar: data.cultivar,
        acquiredDate: data.acquiredDate,
        source: data.source,
        purchasePrice: data.purchasePrice,
        purchaseCurrency: data.purchaseCurrency,
        estimatedAge: data.estimatedAge,
        lifeStage: data.lifeStage,
        conditionAtAcquisition: data.conditionAtAcquisition,
        family: data.family,
        genus: data.genus,
        originRegion: data.originRegion,
        description: data.description,
        appearanceNotes: data.appearanceNotes,
        growthForm: data.growthForm,
        matureSize: data.matureSize,
        petSafety: data.petSafety,
        currentSpaceId: data.currentSpaceId,
        personalNotes: data.personalNotes,
        whyIBoughtIt: data.whyIBoughtIt,
        favoriteFeatures: data.favoriteFeatures,
        // 保留：id / coverPhotoId / careProfile / createdAt
        updatedAt: nowIso(),
      })
    })
  },

  /**
   * 设置 / 更换 Cover（Phase 4 §4）：校验照片存在且属于该植物，仅写 relation。
   * 照片必须是本植物的（不允许跨植物封面）。
   */
  async setCoverPhoto(plantId: string, photoId: string): Promise<void> {
    await db.transaction('rw', db.plants, db.photos, async () => {
      const plant = await db.plants.get(plantId)
      if (!plant) throw new DomainError('PLANT_NOT_FOUND')
      const photo = await db.photos.get(photoId)
      if (!photo) throw new DomainError('PHOTO_NOT_FOUND')
      if (photo.plantId !== plantId) throw new DomainError('PHOTO_NOT_OF_PLANT')
      await db.plants.put({ ...plant, coverPhotoId: photoId, updatedAt: nowIso() })
    })
  },

  /** 移除 Cover：只解除 relation，不删除 Photo / Blob（Phase 4 §4 / §7）。 */
  async removeCoverPhoto(plantId: string): Promise<void> {
    await db.transaction('rw', db.plants, async () => {
      const plant = await db.plants.get(plantId)
      if (!plant) throw new DomainError('PLANT_NOT_FOUND')
      if (plant.coverPhotoId === null) return
      await db.plants.put({ ...plant, coverPhotoId: null, updatedAt: nowIso() })
    })
  },

  /** 删除植物及其全部从属数据，单一 transaction，失败整体 rollback。 */
  async deletePlant(plantId: string): Promise<void> {
    await db.transaction(
      'rw',
      db.plants,
      db.careLogs,
      db.observations,
      db.photos,
      db.photoBlobs,
      async () => {
        const plant = await db.plants.get(plantId)
        if (!plant) throw new DomainError('PLANT_NOT_FOUND')

        const photoIds = (await db.photos.where('plantId').equals(plantId).toArray()).map(
          (p) => p.id,
        )

        await db.careLogs.where('plantId').equals(plantId).delete()
        await db.observations.where('plantId').equals(plantId).delete()
        await db.photos.bulkDelete(photoIds)
        await db.photoBlobs.bulkDelete(photoIds)
        await db.plants.delete(plantId)
      },
    )
  },

  async getPlant(id: string): Promise<Plant | undefined> {
    return db.plants.get(id)
  },
}
