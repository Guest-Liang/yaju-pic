export interface Picture {
  id: number
  name: string
  url: string
  size: number
  width: number
  height: number
  ratio: number
  landscape: number
  near_square: number
  big_size: number
  small_size: number
  mid_size: number
  big_res: number
  small_res: number
  mid_res: number
  bjn: number
}

export interface PictureDateRange {
  startDate: string | null
  endDate: string | null
  total: number
}

export interface UploadLimits {
  maxFiles: number
  maxFileSize: number
  maxTotalSize: number
  allowedTypes: string[]
}

export interface SiteConfig {
  range: PictureDateRange
  platforms: string[]
  tags: string[]
  upload: UploadLimits
}

export interface PictureQuery {
  random?: boolean
  startDate?: string
  endDate?: string
  tag?: string
  platform?: string
  orientation?: "landscape" | "portrait"
}

export interface PicturePage {
  items: Picture[]
  total: number
  offset: number
  limit: number
  done: boolean
  nextOffset: number | null
}

export interface UploadItemResult {
  fileName: string
  name: string | undefined
  r2Key: string | undefined
  url: string | undefined
  r2Uploaded: boolean | undefined
  d1Inserted: boolean | undefined
  matched: boolean | undefined
  message: string | undefined
}

export interface UploadResponse {
  ok: boolean
  partial: boolean
  results: UploadItemResult[]
  errors: UploadItemResult[]
}

export interface ObjectCheckResult {
  id: number
  name: string
  url: string
  r2Key: string | undefined
  matched: boolean | null
  message: string
}

export interface UploadCheckBatch {
  total: number
  checked: number
  offset: number
  limit: number
  done: boolean
  matched: number
  missing: number
  failed: number
  missingItems: ObjectCheckResult[]
  errors: ObjectCheckResult[]
}

export type StatusTone = "idle" | "progress" | "success" | "error"
