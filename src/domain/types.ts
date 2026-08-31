/**
 * Plant Archive 领域模型（V0.1）
 *
 * 约定：
 * - 所有 id 为 crypto.randomUUID() 字符串
 * - 时间一律存 ISO 8601 字符串（ISODate = YYYY-MM-DD；ISODateTime = 完整带时区）
 * - 所有「未知 / 待查证」的生物学、毒性、养护信息一律为 null / unknown，
 *   绝不默认补全；渲染层对 unknown 永不显示为 safe。
 */

// ---------- 基础 ----------

export type ID = string;
/** YYYY-MM-DD */
export type ISODate = string;
/** 完整 ISO 8601 datetime（含时区） */
export type ISODateTime = string;

export type SafetyStatus = 'safe' | 'unsafe' | 'unknown';
export type ToxicityLevel = 'none' | 'mild' | 'moderate' | 'severe' | 'unknown';
export type Severity = 'none' | 'low' | 'medium' | 'high' | 'unknown';
export type Progress = 'worse' | 'unchanged' | 'improving' | 'recovered' | 'unknown';
export type IssueStatus = 'open' | 'monitoring' | 'resolved';
export type Confidence = 'low' | 'medium' | 'high';

// ---------- Plant ----------

export interface PetSafety {
  dogSafe: SafetyStatus;
  catSafe: SafetyStatus;
  toxicityLevel: ToxicityLevel;
  /** 已知有毒部位，空数组 = 尚未记录 */
  toxicParts: string[];
  notes: string | null;
}

/**
 * CareProfile 各维度：V0.1 为可空自由文本（value）+ 备注（note）。
 * 维度为 null = 待查证。
 */
export interface CareDimension {
  value: string | null;
  note: string | null;
}

export interface CareProfile {
  light: CareDimension | null;
  temperature: CareDimension | null;
  humidity: CareDimension | null;
  ventilation: CareDimension | null;
  watering: CareDimension | null;
  soil: CareDimension | null;
  fertilizer: CareDimension | null;
  pruning: CareDimension | null;
  repotting: CareDimension | null;
  support: CareDimension | null;
  dormancy: CareDimension | null;
}

export type LifeStage =
  | 'seedling'
  | 'juvenile'
  | 'mature'
  | 'flowering'
  | 'dormant'
  | 'unknown';

export interface Plant {
  id: ID;
  /** 可选；为空时显示 commonName */
  nickname: string | null;
  /** 唯一必填 */
  commonName: string;
  scientificName: string | null;
  cultivar: string | null;

  coverPhotoId: ID | null;

  acquiredDate: ISODate | null;
  source: string | null;
  purchasePrice: number | null;
  purchaseCurrency: string | null;

  estimatedAge: string | null;
  lifeStage: LifeStage | null;
  conditionAtAcquisition: string | null;

  family: string | null;
  genus: string | null;
  originRegion: string | null;

  description: string | null;
  appearanceNotes: string | null;
  growthForm: string | null;
  matureSize: string | null;

  careProfile: CareProfile;
  petSafety: PetSafety;

  currentSpaceId: ID | null;

  personalNotes: string | null;
  whyIBoughtIt: string | null;
  favoriteFeatures: string | null;

  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

// ---------- Space ----------

export type Season = 'spring' | 'summer' | 'autumn' | 'winter' | 'all';

export interface SeasonNote {
  season: Season;
  note: string;
  /** 修改某个季节的认知时新增/更新该季节条目，不覆盖其他季节 */
  updatedAt: ISODateTime;
}

export interface Space {
  id: ID;
  name: string;
  /** null = 顶层空间（如「家」） */
  parentSpaceId: ID | null;
  description: string | null;

  light: string | null;
  temperature: string | null;
  humidity: string | null;
  ventilation: string | null;

  /** 按季节记录环境认知，避免永久值互相覆盖 */
  seasonNotes: SeasonNote[];

  petAccessible: boolean;

  notes: string | null;

  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

// ---------- CareLog ----------

export type CareLogType =
  | 'watering'
  | 'fertilizing'
  | 'pruning'
  | 'repotting'
  | 'soil_change'
  | 'leaf_cleaning'
  | 'pest_treatment'
  | 'support_added'
  | 'relocation'
  | 'propagation'
  | 'other';

export interface WateringDetails {
  /** 明确为非核心字段：记录矩阵状态/盆重/是否浇透优先于精确毫升数 */
  amountMl: number | null;
  method: string | null;
  soilConditionBefore: string | null;
  potWeightFeeling: string | null;
  wateredThrough: boolean | null;
  drainageObserved: string | null;
}

export interface FertilizingDetails {
  productName: string | null;
  dilution: string | null;
  method: string | null;
}

export interface RepottingDetails {
  fromPotSize: string | null;
  toPotSize: string | null;
  soilMix: string | null;
  rootCondition: string | null;
  rootPhotoIds: ID[];
}

export interface RelocationDetails {
  fromSpaceId: ID | null;
  toSpaceId: ID;
  reason: string | null;
}

export interface CareLog {
  id: ID;
  plantId: ID;
  type: CareLogType;
  /** 完整 datetime */
  date: ISODateTime;
  notes: string | null;
  photoIds: ID[];
  watering: WateringDetails | null;
  fertilizing: FertilizingDetails | null;
  repotting: RepottingDetails | null;
  relocation: RelocationDetails | null;
  otherDetails: string | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

// ---------- Observation ----------

export type ObservationType =
  | 'new_shoot'
  | 'new_leaf'
  | 'leaf_unfurling'
  | 'flowering'
  | 'yellow_leaf'
  | 'brown_tip'
  | 'leaf_drop'
  | 'wilting'
  | 'pest'
  | 'disease'
  | 'stretching'
  | 'growth'
  | 'damage'
  | 'recovery'
  | 'other';

export interface Learning {
  conclusion: string;
  confidence: Confidence;
}

export interface Observation {
  id: ID;
  plantId: ID;
  type: ObservationType;
  date: ISODateTime;

  /** 当前严重程度（与 progress 独立） */
  severity: Severity | null;
  /** 相较上次的变化 */
  progress: Progress | null;

  description: string | null;
  photoIds: ID[];

  hypothesis: string | null;
  actionTaken: string | null;
  result: string | null;

  /** 默认 null：只有用户主动 Track as Issue 才赋值 */
  issueId: ID | null;
  followUpToObservationId: ID | null;
  followUpDate: ISODate | null;
  /** 默认 null：仅 Track as Issue 链路使用 */
  status: IssueStatus | null;

  learning: Learning | null;

  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

// ---------- Photo ----------

export type PhotoType =
  | 'cover'
  | 'growth'
  | 'observation'
  | 'care'
  | 'root'
  | 'other';

export type PhotoMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * Photo = 元数据实体；原始 Blob 独立存于 photoBlobs 表，
 * 保证列表/时间线查询永远不会误载原图字节。
 */
export interface Photo {
  id: ID;
  plantId: ID;
  date: ISODateTime;
  type: PhotoType;
  note: string | null;

  originalFileName: string;
  mimeType: PhotoMimeType;
  sizeBytes: number;
  sha256: string;

  /** 导出包内相对路径：plants/<plantId>/photos/<id>.<ext> */
  storageKey: string;

  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface PhotoBlob {
  photoId: ID;
  blob: Blob;
}

// ---------- AppMeta ----------

export interface AppMeta {
  key: string;
  value: unknown;
}
