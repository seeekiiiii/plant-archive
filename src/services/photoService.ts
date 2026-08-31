import { db } from '../db/db'
import { DomainError } from '../domain/errors'
import { newId, nowIso } from '../domain/ids'
import type { Photo, PhotoMimeType, PhotoType } from '../domain/types'

/**
 * PhotoService — 图片是核心数据，不是装饰（§32–37）。
 *
 * 事务规则：
 * - createPhoto：校验格式 → 写 Photo 元数据 + PhotoBlob 原图（同一 transaction）
 * - deletePhotoPermanently：删除前展示引用摘要；确认后同一 transaction
 *   清理 Plant.coverPhotoId / CareLog.photoIds / Observation.photoIds /
 *   Repotting.rootPhotoIds / Photo / Blob，任一失败整体 rollback
 * - Remove relation ≠ Delete photo：解除引用属于编辑操作，不在本文件（Phase 4）
 */

const SUPPORTED_MIME: readonly PhotoMimeType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

const UNSUPPORTED_HEIC: readonly string[] = ['image/heic', 'image/heif'];

const EXT_BY_MIME: Record<PhotoMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface CreatePhotoInput {
  plantId: string;
  blob: Blob;
  originalFileName: string;
  type: PhotoType;
  note?: string | null;
  /** 省略则取当前时间 */
  date?: string;
}

export interface PhotoReferenceSummary {
  /** 该照片被哪些 Plant 作为 Cover */
  coverOfPlantIds: string[];
  careLogIds: string[];
  observationIds: string[];
  /** Repotting 的 rootPhotoIds 引用（含于 careLogIds 的细化视图） */
  rootPhotoOfCareLogIds: string[];
  totalReferences: number;
}

export const photoService = {
  /** 上传原图：校验格式（HEIC 明确报错）→ 计算 sha256 → 元数据 + Blob 原子写入 */
  async createPhoto(input: CreatePhotoInput): Promise<string> {
    const { blob, plantId } = input;

    if (UNSUPPORTED_HEIC.includes(blob.type)) {
      throw new DomainError('HEIC_NOT_SUPPORTED');
    }
    if (!SUPPORTED_MIME.includes(blob.type as PhotoMimeType)) {
      throw new DomainError('UNSUPPORTED_IMAGE_FORMAT');
    }

    const plant = await db.plants.get(plantId);
    if (!plant) throw new DomainError('PLANT_NOT_FOUND');

    const sha256 = await sha256Hex(blob);
    const now = nowIso();
    const id = newId();
    const mimeType = blob.type as PhotoMimeType;
    const photo: Photo = {
      id,
      plantId,
      date: input.date ?? now,
      type: input.type,
      note: input.note ?? null,
      originalFileName: input.originalFileName,
      mimeType,
      sizeBytes: blob.size,
      sha256,
      storageKey: `plants/${plantId}/photos/${id}.${EXT_BY_MIME[mimeType]}`,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction('rw', db.photos, db.photoBlobs, async () => {
      await db.photos.add(photo);
      await db.photoBlobs.add({ photoId: id, blob });
    });
    return id;
  },

  /** 读取照片元数据（不含 Blob） */
  async getPhoto(photoId: string): Promise<Photo | undefined> {
    return db.photos.get(photoId)
  },

  /** 删除前的引用摘要（§37：是否是 Cover / CareLog 引用数 / Observation 引用数 / root photo） */
  async getPhotoReferenceSummary(
    photoId: string,
  ): Promise<PhotoReferenceSummary | null> {
    const photo = await db.photos.get(photoId);
    if (!photo) return null;

    const coverOfPlantIds = (
      await db.plants.where('coverPhotoId').equals(photoId).toArray()
    ).map((p) => p.id);

    const careLogs = await db.careLogs
      .where('plantId')
      .equals(photo.plantId)
      .filter(
        (l) =>
          l.photoIds.includes(photoId) ||
          (l.repotting?.rootPhotoIds.includes(photoId) ?? false),
      )
      .toArray();

    const observations = await db.observations
      .where('plantId')
      .equals(photo.plantId)
      .filter((o) => o.photoIds.includes(photoId))
      .toArray();

    const rootPhotoOfCareLogIds = careLogs
      .filter(
        (l) => l.repotting?.rootPhotoIds.includes(photoId) ?? false,
      )
      .map((l) => l.id);

    return {
      coverOfPlantIds,
      careLogIds: careLogs.map((l) => l.id),
      observationIds: observations.map((o) => o.id),
      rootPhotoOfCareLogIds,
      totalReferences:
        coverOfPlantIds.length + careLogs.length + observations.length,
    };
  },

  /**
   * 永久删除 Photo（§37）：同一 transaction 清理全部引用 + 元数据 + Blob。
   * 调用方必须先展示 getPhotoReferenceSummary 的摘要并获得确认。
   */
  async deletePhotoPermanently(photoId: string): Promise<{
    plantsUpdated: number;
    careLogsUpdated: number;
    observationsUpdated: number;
  }> {
    return db.transaction(
      'rw',
      db.plants,
      db.careLogs,
      db.observations,
      db.photos,
      db.photoBlobs,
      async () => {
        const photo = await db.photos.get(photoId);
        if (!photo) throw new DomainError('PHOTO_NOT_FOUND');

        // 1. Cover 引用
        const plantsUpdated = await db.plants
          .where('coverPhotoId')
          .equals(photoId)
          .modify({ coverPhotoId: null });

        // 2. CareLog 引用（photoIds + repotting.rootPhotoIds）
        const careLogs = await db.careLogs
          .where('plantId')
          .equals(photo.plantId)
          .filter(
            (l) =>
              l.photoIds.includes(photoId) ||
              (l.repotting?.rootPhotoIds.includes(photoId) ?? false),
          )
          .toArray();
        for (const log of careLogs) {
          const photoIds = log.photoIds.filter((id) => id !== photoId);
          const rootPhotoIds = log.repotting?.rootPhotoIds
            ? log.repotting.rootPhotoIds.filter((id) => id !== photoId)
            : [];
          await db.careLogs.put({
            ...log,
            photoIds,
            repotting: log.repotting
              ? { ...log.repotting, rootPhotoIds }
              : null,
            updatedAt: nowIso(),
          });
        }

        // 3. Observation 引用
        const observations = await db.observations
          .where('plantId')
          .equals(photo.plantId)
          .filter((o) => o.photoIds.includes(photoId))
          .toArray();
        for (const observation of observations) {
          await db.observations.put({
            ...observation,
            photoIds: observation.photoIds.filter((id) => id !== photoId),
            updatedAt: nowIso(),
          });
        }

        // 4. 元数据 + Blob
        await db.photos.delete(photoId);
        await db.photoBlobs.delete(photoId);

        return {
          plantsUpdated,
          careLogsUpdated: careLogs.length,
          observationsUpdated: observations.length,
        };
      },
    );
  },
};
