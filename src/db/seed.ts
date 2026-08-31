import { db } from './db'
import { nowIso } from '../domain/ids'
import type {
  CareProfile,
  PetSafety,
  Plant,
  Space,
} from '../domain/types'

/**
 * Demo 种子数据（Master Brief §69）。
 *
 * 规则：
 * - 三盆植物 + 空间层级「家 → 客厅 → 植物区」
 * - 未查证的植物学信息一律 null；petSafety 全部 unknown，绝不补全
 * - 固定 seed id，bulkPut 幂等覆盖，不 clear 任何表（用户数据不受影响）
 * - 仅当 appMeta 无 seedVersion 时执行（首次初始化）；force 仅供测试
 */
export const SEED_VERSION = 1;

export const SEED_SPACE_IDS = {
  home: 'seed-space-home',
  livingRoom: 'seed-space-living-room',
  plantArea: 'seed-space-plant-area',
} as const;

export const SEED_PLANT_NAMES = [
  '铜锣烧花烛',
  '马蒂尔德内锦球兰',
  '厄瓜多尔紫茄',
] as const;

export const SEED_PLANT_IDS = [
  'seed-plant-dorayaki-anthurium',
  'seed-plant-mathilde-hoya',
  'seed-plant-ecuador-eggplant',
] as const;

function emptyCareProfile(): CareProfile {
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
  };
}

function unknownPetSafety(): PetSafety {
  return {
    dogSafe: 'unknown',
    catSafe: 'unknown',
    toxicityLevel: 'unknown',
    toxicParts: [],
    notes: null,
  };
}

function makeSpace(
  id: string,
  name: string,
  parentSpaceId: string | null,
): Space {
  const now = nowIso();
  return {
    id,
    name,
    parentSpaceId,
    description: null,
    light: null,
    temperature: null,
    humidity: null,
    ventilation: null,
    seasonNotes: [],
    petAccessible: true,
    notes: null,
    createdAt: now,
    updatedAt: now,
  };
}

function makePlant(id: string, commonName: string): Plant {
  const now = nowIso();
  return {
    id,
    nickname: null,
    commonName,
    scientificName: null,
    cultivar: null,
    coverPhotoId: null,
    acquiredDate: null,
    source: '花卉市场',
    purchasePrice: null,
    purchaseCurrency: null,
    estimatedAge: null,
    lifeStage: null,
    conditionAtAcquisition: null,
    family: null,
    genus: null,
    originRegion: null,
    description: null,
    appearanceNotes: null,
    growthForm: null,
    matureSize: null,
    careProfile: emptyCareProfile(),
    petSafety: unknownPetSafety(),
    currentSpaceId: SEED_SPACE_IDS.plantArea,
    personalNotes: null,
    whyIBoughtIt: null,
    favoriteFeatures: null,
    createdAt: now,
    updatedAt: now,
  };
}

function buildSeedSpaces(): Space[] {
  return [
    makeSpace(SEED_SPACE_IDS.home, '家', null),
    makeSpace(SEED_SPACE_IDS.livingRoom, '客厅', SEED_SPACE_IDS.home),
    makeSpace(SEED_SPACE_IDS.plantArea, '植物区', SEED_SPACE_IDS.livingRoom),
  ];
}

function buildSeedPlants(): Plant[] {
  return SEED_PLANT_NAMES.map((name, i) => makePlant(SEED_PLANT_IDS[i], name));
}

export async function seedDemoData(force = false): Promise<{ seeded: boolean }> {
  const existing = await db.appMeta.get('seedVersion');
  if (!force && existing?.value === SEED_VERSION) {
    return { seeded: false };
  }
  await db.transaction('rw', db.plants, db.spaces, db.appMeta, async () => {
    await db.spaces.bulkPut(buildSeedSpaces());
    await db.plants.bulkPut(buildSeedPlants());
    await db.appMeta.put({ key: 'seedVersion', value: SEED_VERSION });
  });
  return { seeded: true };
}

export async function ensureSeeded(): Promise<void> {
  await seedDemoData(false);
}
