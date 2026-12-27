import {
  MAX_QUERY_TAGS,
  MAX_TAG_LENGTH,
  parseQueryTags,
  QUERY_PAGE_SIZE,
  RANDOM_PICTURE_COUNT,
  validateDateRange,
} from "../shared/query"
import { ALLOWED_EXTENSIONS } from "./image-meta"
import type {
  PictureDateRange,
  PictureInsert,
  PictureListRecord,
  PictureRecord,
} from "./types"

const PICTURES_TABLE = "pictures"
const SEARCHABLE_PICTURE_NAME = `replace(
  replace(name, '(', '（'),
  ')',
  '）'
)`

const PICTURE_COLUMNS = `
  id, name, url, size, width, height, ratio,
  landscape, near_square,
  big_size, small_size, mid_size,
  big_res, small_res, mid_res,
  bjn
`

interface CountResult {
  count: number | string
}

type QueryResult =
  | {
      results: PictureRecord[]
      total: number
      done: boolean
      error?: never
      status?: never
    }
  | { error: string; status: number; results?: never }

export async function getPictureDateRange(env: Env): Promise<PictureDateRange> {
  const raw = await env.yaju_pic_db
    .prepare(
      `SELECT
        MIN(substr(name, 1, 10)) AS startDate,
        MAX(substr(name, 1, 10)) AS endDate,
        COUNT(*) AS total
      FROM ${PICTURES_TABLE}`,
    )
    .first<PictureDateRange>()

  return (
    raw ?? {
      startDate: null,
      endDate: null,
      total: 0,
    }
  )
}

export async function getPictureIdsByPlatform(
  env: Env,
): Promise<Map<string, number[]>> {
  const { results } = await env.yaju_pic_db
    .prepare(`SELECT id, name FROM ${PICTURES_TABLE}`)
    .all<Pick<PictureRecord, "id" | "name">>()
  const idsByPlatform = new Map<string, number[]>()
  for (const { id, name } of results) {
    const dot = name.lastIndexOf(".")
    if (!ALLOWED_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())) continue
    // Uploads with a conflicting R2 key get a -YYYYMMDD-xxxxxx suffix.
    const stem = name.slice(0, dot).replace(/-\d{8}-[0-9a-f]{6}$/iu, "")
    const platform = /^\d{4}-\d{2}-\d{2}_.+_([^_]+)$/u.exec(stem)?.[1]?.trim()
    if (!platform) continue
    idsByPlatform.getOrInsertComputed(platform, () => []).push(id)
  }
  return idsByPlatform
}

export async function queryPictures(
  env: Env,
  {
    startDate,
    endDate,
    rawTag,
    platform,
    rawOrientation,
    offset,
    random,
  }: {
    startDate: string
    endDate: string
    rawTag: string
    platform: string
    rawOrientation: string
    offset: number
    random: boolean
  },
): Promise<QueryResult> {
  const dateError = validateDateRange(startDate, endDate)
  if (dateError) return { error: dateError, status: 400 }

  const conditions: string[] = []
  const params: Array<string | number> = []

  if (startDate) {
    conditions.push("substr(name, 1, 10) >= ?")
    params.push(startDate)
  }

  if (endDate) {
    conditions.push("substr(name, 1, 10) <= ?")
    params.push(endDate)
  }

  if (rawTag) {
    const tags = parseQueryTags(rawTag)

    if (tags.length > MAX_QUERY_TAGS) {
      return { error: `最多同时查询 ${MAX_QUERY_TAGS} 个关键词`, status: 400 }
    }

    if (tags.some((tag) => [...tag].length > MAX_TAG_LENGTH)) {
      return {
        error: `单个关键词不能超过 ${MAX_TAG_LENGTH} 个字符`,
        status: 400,
      }
    }

    for (const tag of tags) {
      const escapedTag = escapeLikeValue(normalizeTagForSearch(tag))
      const patterns = [`%（${escapedTag}）%`]
      if (/.·./u.test(tag)) {
        // 「角色名·后缀」按完整标签匹配，后面可以跟作品备注。
        for (const role of [`%\\_${escapedTag}`, `%&${escapedTag}`]) {
          patterns.push(`${role}\\_%`, `${role}&%`, `${role}（%`)
        }
      } else {
        // 保留原有关键词匹配，补充额外情况
        patterns.push(
          `%\\_${escapedTag}%`,
          `%&${escapedTag}&%`,
          `%${escapedTag}\\_%`,
          `%&${escapedTag}·%`,
          `%&${escapedTag}（%`,
        )
      }
      const matches = patterns.map(
        () => `${SEARCHABLE_PICTURE_NAME} LIKE ? ESCAPE '\\'`,
      )
      conditions.push(`(${matches.join(" OR ")})`)
      params.push(...patterns)
    }
  }

  const orientations = parseOrientation(rawOrientation)
  if (orientations.length === 1) {
    conditions.push("landscape = ?")
    params.push(orientations[0] === "landscape" ? 1 : 0)
  }

  if (platform) {
    const ids = (await getPictureIdsByPlatform(env)).get(platform)
    if (!ids) return { results: [], total: 0, done: true }
    // Bind the matching IDs as one parameter, including for large platforms.
    conditions.push("id IN (SELECT value FROM json_each(?))")
    params.push(JSON.stringify(ids))
  }

  const where = conditions.join(" AND ")
  if (random) {
    const { results } = await env.yaju_pic_db
      .prepare(
        `SELECT ${PICTURE_COLUMNS} FROM ${PICTURES_TABLE}
         ${where ? `WHERE ${where}` : ""}
         ORDER BY RANDOM() LIMIT ?`,
      )
      .bind(...params, RANDOM_PICTURE_COUNT)
      .all<PictureRecord>()
    return { results, total: results.length, done: true }
  }

  if (!where) {
    return { error: "请指定查询内容", status: 400 }
  }

  const count = await env.yaju_pic_db
    .prepare(`SELECT COUNT(*) AS count FROM ${PICTURES_TABLE} WHERE ${where}`)
    .bind(...params)
    .first<CountResult>()
  const total = Number(count?.count ?? 0)

  const query = `SELECT ${PICTURE_COLUMNS}
    FROM ${PICTURES_TABLE}
    WHERE ${where}
    ORDER BY substr(name, 1, 10) DESC, id DESC
    LIMIT ? OFFSET ?`
  const raw = await env.yaju_pic_db
    .prepare(query)
    .bind(...params, QUERY_PAGE_SIZE, offset)
    .all<PictureRecord>()

  const page = raw.results ?? []
  return {
    results: page,
    total,
    done: offset + page.length >= total,
  }
}

export async function insertPicture(
  env: Env,
  picture: PictureInsert,
): Promise<D1Result> {
  const result = await env.yaju_pic_db
    .prepare(
      `INSERT INTO ${PICTURES_TABLE} (
        name, url, size, width, height, ratio,
        landscape, near_square,
        big_size, small_size, mid_size,
        big_res, small_res, mid_res,
        bjn
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      picture.name,
      picture.url,
      picture.size,
      picture.width,
      picture.height,
      picture.ratio,
      picture.landscape,
      picture.near_square,
      picture.big_size,
      picture.small_size,
      picture.mid_size,
      picture.big_res,
      picture.small_res,
      picture.mid_res,
      picture.bjn,
    )
    .run()

  if (!result.success) {
    throw new Error(result.error || "D1 写入失败")
  }
  return result
}

export async function countPictureRecords(env: Env): Promise<number> {
  const raw = await env.yaju_pic_db
    .prepare(`SELECT COUNT(*) AS count FROM ${PICTURES_TABLE}`)
    .first<CountResult>()

  return Number(raw?.count ?? 0)
}

export async function listPictureRecords(
  env: Env,
  selection?: { limit: number; offset: number } | { ids: number[] },
): Promise<PictureListRecord[]> {
  const select = `SELECT id, name, url FROM ${PICTURES_TABLE}`
  let statement: D1PreparedStatement
  if (selection && "ids" in selection) {
    statement = env.yaju_pic_db
      .prepare(
        `${select} WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id ASC`,
      )
      .bind(JSON.stringify(selection.ids))
  } else if (selection) {
    statement = env.yaju_pic_db
      .prepare(`${select} ORDER BY id ASC LIMIT ? OFFSET ?`)
      .bind(selection.limit, selection.offset)
  } else {
    statement = env.yaju_pic_db.prepare(`${select} ORDER BY id ASC`)
  }
  const raw = await statement.all<PictureListRecord>()
  return raw.results ?? []
}

function parseOrientation(rawOrientation: string): string[] {
  return safeDecodeURIComponent(rawOrientation)
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value === "landscape" || value === "portrait")
    .filter((value, index, list) => list.indexOf(value) === index)
}

function escapeLikeValue(value: string): string {
  return value.replace(/[\\%_]/gu, (match) => `\\${match}`)
}

function normalizeTagForSearch(value: string): string {
  return value.replaceAll("(", "（").replaceAll(")", "）")
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
