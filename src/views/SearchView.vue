<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue"
import {
  MAX_QUERY_TAGS,
  MAX_TAG_LENGTH,
  parseQueryTags,
  QUERY_PAGE_SIZE,
  RANDOM_PICTURE_COUNT,
  recentDateRange,
  validateDateRange,
} from "../../shared/query"
import DatePicker from "../components/DatePicker.vue"
import PictureGrid from "../components/PictureGrid.vue"
import PictureJump from "../components/PictureJump.vue"
import PictureViewer from "../components/PictureViewer.vue"
import SiteHeader from "../components/SiteHeader.vue"
import TagPicker from "../components/TagPicker.vue"
import { fetchSiteConfig, queryPictures } from "../lib/api"
import type {
  PicturePage,
  PictureQuery,
  SiteConfig,
  StatusTone,
} from "../types"

const config = ref<SiteConfig | null>(null)
const configStatus = ref("正在读取归档信息…")
const startDate = ref("")
const endDate = ref("")
const platform = ref("")
const selectedTags = ref<string[]>([])
const tagDraft = ref("")
const queryTags = computed(() => [
  ...new Set([...selectedTags.value, ...parseQueryTags(tagDraft.value)]),
])
const tagError = computed(() => {
  if (queryTags.value.length > MAX_QUERY_TAGS)
    return `最多同时查询 ${MAX_QUERY_TAGS} 个关键词`
  if (queryTags.value.some((tag) => [...tag].length > MAX_TAG_LENGTH))
    return `单个关键词最多 ${MAX_TAG_LENGTH} 字`
  return ""
})
const landscape = ref(false)
const portrait = ref(false)
const page = ref<PicturePage | null>(null)
const previousGroup = ref<PicturePage | null>(null)
const results = computed(() => page.value?.items ?? [])
const submittedQuery = ref<PictureQuery | null>(null)
const randomMode = computed(() => submittedQuery.value?.random === true)
const previewPosition = ref<number | null>(null)
const filterPanel = ref<HTMLFormElement | null>(null)
const resultsPanel = ref<HTMLElement | null>(null)
const failedOffset = ref<number | null>(null)
const hasSearched = ref(false)
const querying = ref(false)
const queryStatus = ref("")
const queryTone = ref<StatusTone>("idle")
let configRequest: Promise<void> | null = null
let queryController: AbortController | null = null
let querySequence = 0
const dateError = computed(() =>
  validateDateRange(startDate.value, endDate.value),
)
const pageNumber = computed(
  () => Math.floor((page.value?.offset ?? 0) / QUERY_PAGE_SIZE) + 1,
)
const totalPages = computed(() =>
  page.value ? Math.ceil(page.value.total / page.value.limit) : 0,
)
const recentRanges = [
  { label: "最近 7 天", days: 7 },
  { label: "最近 15 天", days: 15 },
  { label: "最近一个月", days: 30 },
] as const
const selectedRecent = computed(
  () =>
    recentRanges.find(({ days }) => {
      const range = recentDateRange(days)
      return (
        range.startDate === startDate.value && range.endDate === endDate.value
      )
    })?.days,
)
const queryChanged = computed(
  () =>
    submittedQuery.value &&
    JSON.stringify(buildQuery(randomMode.value)) !==
      JSON.stringify(submittedQuery.value),
)
const shuffleLabel = computed(() => {
  if (!randomMode.value || queryChanged.value)
    return `随机 ${RANDOM_PICTURE_COUNT} 张`
  return failedOffset.value === null ? "换一组" : "重试"
})

const rangeText = computed(() => {
  const range = config.value?.range
  if (!range?.startDate || !range.endDate) {
    return configStatus.value
  }
  return `${range.startDate} — ${range.endDate} · ${range.total} 张`
})

const orientation = computed<PictureQuery["orientation"]>(() => {
  if (landscape.value === portrait.value) {
    return undefined
  }
  return landscape.value ? "landscape" : "portrait"
})

async function loadConfig(): Promise<void> {
  if (!configRequest) {
    configRequest = (async () => {
      try {
        config.value = await fetchSiteConfig()
        configStatus.value = "暂无图片"
      } catch (error) {
        configStatus.value =
          error instanceof Error ? error.message : "归档信息读取失败"
      }
    })().finally(() => {
      configRequest = null
    })
  }
  await configRequest
}

function buildQuery(random: boolean): PictureQuery {
  const query: PictureQuery = random ? { random } : {}
  if (startDate.value) {
    query.startDate = startDate.value
  }
  if (endDate.value) {
    query.endDate = endDate.value
  }
  if (platform.value) {
    query.platform = platform.value
  }
  if (queryTags.value.length) {
    query.tag = queryTags.value.join(",")
  }
  if (orientation.value) {
    query.orientation = orientation.value
  }
  return query
}

function chooseRecent(days: 7 | 15 | 30): void {
  const range = recentDateRange(days)
  startDate.value = range.startDate
  endDate.value = range.endDate
}

function confirmTags(): void {
  if (tagError.value) return
  selectedTags.value = queryTags.value
  tagDraft.value = ""
}

async function submitQuery(random = false): Promise<void> {
  if (dateError.value || tagError.value) {
    filterPanel.value
      ?.querySelector(".status-error")
      ?.scrollIntoView({ block: "center" })
    return
  }

  confirmTags()
  const query = buildQuery(random)
  if (!Object.keys(query).length) {
    queryStatus.value = "请至少选择一项查询条件"
    queryTone.value = "error"
    return
  }

  if (!random || !randomMode.value || queryChanged.value) {
    previousGroup.value = null
    page.value = null
  }
  submittedQuery.value = query
  hasSearched.value = true
  await loadPage(0, !random || window.matchMedia("(max-width: 800px)").matches)
}

function showPage(
  payload: PicturePage,
  previous: PicturePage | null = null,
): void {
  previousGroup.value = previous
  page.value = payload
  failedOffset.value = null
  if (payload.items.length) {
    queryStatus.value = randomMode.value
      ? `本组 ${payload.items.length} 张 · 点击放大`
      : `第 ${pageNumber.value} / ${totalPages.value} 页 · 显示第 ${payload.offset + 1}–${payload.offset + payload.items.length} 张`
    queryTone.value = "success"
  } else {
    queryStatus.value = payload.offset
      ? "这一页没有更多图片"
      : "没有符合条件的图片"
    queryTone.value = "idle"
  }
}

async function loadPage(offset: number, scroll = false): Promise<void> {
  if (!submittedQuery.value) return
  queryController?.abort()
  const sequence = ++querySequence
  const controller = new AbortController()
  queryController = controller
  querying.value = true
  failedOffset.value = null
  queryStatus.value = randomMode.value
    ? "正在随机抽取…"
    : `正在读取第 ${Math.floor(offset / QUERY_PAGE_SIZE) + 1} 页…`
  queryTone.value = "progress"
  try {
    const payload = await queryPictures(
      submittedQuery.value,
      offset,
      controller.signal,
    )
    if (sequence !== querySequence) return
    showPage(payload, randomMode.value ? page.value : null)
  } catch (error) {
    if (sequence !== querySequence || controller.signal.aborted) return
    failedOffset.value = offset
    queryStatus.value = error instanceof Error ? error.message : "查询失败"
    queryTone.value = "error"
  } finally {
    if (sequence === querySequence) {
      querying.value = false
      queryController = null
      if (scroll) {
        await nextTick()
        resultsPanel.value?.focus({ preventScroll: true })
        resultsPanel.value?.scrollIntoView({
          block: "start",
          behavior: "smooth",
        })
      }
    }
  }
}

function clearQuery(): void {
  queryController?.abort()
  queryController = null
  querySequence += 1
  querying.value = false
  submittedQuery.value = null
  page.value = null
  previousGroup.value = null
  failedOffset.value = null
  startDate.value = ""
  endDate.value = ""
  platform.value = ""
  selectedTags.value = []
  tagDraft.value = ""
  landscape.value = false
  portrait.value = false
  hasSearched.value = false
  queryStatus.value = ""
  queryTone.value = "idle"
}

function closePreview(character?: string): void {
  previewPosition.value = null
  if (character) {
    clearQuery()
    selectedTags.value = [character]
    void submitQuery()
  }
}

onMounted(() => {
  void loadConfig()
})

onBeforeUnmount(() => {
  queryController?.abort()
  querySequence += 1
})
</script>

<template>
  <div class="site-shell">
    <SiteHeader>
      <a class="header-action" href="/upload">
        上传图片
        <span aria-hidden="true">↗</span>
      </a>
    </SiteHeader>

    <main>
      <section class="archive-intro search-intro">
        <div>
          <p class="kicker">PUBLIC IMAGE INDEX / 公开图片索引</p>
          <h1>鸦居老师<wbr />图片查询</h1>
          <p class="intro-copy">
            按日期、平台、关键词和画面方向组合筛选。关键词可从建议中选择，也可直接输入。
          </p>
          <div class="mobile-actions">
            <button
              type="button"
              class="button"
              :disabled="querying"
              @click="submitQuery(true)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <use href="#shuffle-icon" />
              </svg>
              {{
                querying && randomMode
                  ? "抽取中…"
                  : `随机 ${RANDOM_PICTURE_COUNT} 张`
              }}
            </button>
            <button
              type="button"
              class="button button-secondary"
              @click="
                filterPanel?.scrollIntoView({
                  block: 'start',
                  behavior: 'smooth',
                })
              "
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 7h3m4 0h11M3 17h11m4 0h3" />
                <circle cx="8" cy="7" r="2.5" />
                <circle cx="16" cy="17" r="2.5" />
              </svg>
              筛选查图
            </button>
          </div>
          <p class="field-help">
            本站使用 Cloudflare，部分地区访问时可能较慢。
          </p>
        </div>
        <div class="archive-range">
          <span>当前收录范围</span>
          <strong>{{ rangeText }}</strong>
        </div>
      </section>

      <section class="workspace" aria-label="图片查询工具">
        <form
          ref="filterPanel"
          class="filter-panel"
          @submit.prevent="submitQuery()"
        >
          <div class="panel-heading">
            <span class="panel-index">01</span>
            <div>
              <h2>筛选条件</h2>
              <p>多项条件同时生效</p>
            </div>
          </div>

          <fieldset class="filter-section">
            <legend>发布日期</legend>
            <div class="date-grid">
              <label class="field">
                <span class="field-label">开始</span>
                <DatePicker v-model="startDate" label="开始日期" />
              </label>
              <label class="field">
                <span class="field-label">结束</span>
                <DatePicker v-model="endDate" label="结束日期" />
              </label>
            </div>
            <div class="date-shortcuts" role="group" aria-label="快捷日期范围">
              <button
                v-for="range in recentRanges"
                :key="range.days"
                type="button"
                :aria-pressed="selectedRecent === range.days"
                @click="chooseRecent(range.days)"
              >
                {{ range.label }}
              </button>
            </div>
            <p class="field-help">
              日期按北京时间计算。快捷范围包含今天，最近一个月按 30
              天计算。也可只选开始或结束日期。
            </p>
            <p v-if="dateError" class="field-help status-error" role="alert">
              {{ dateError }}
            </p>
          </fieldset>

          <fieldset class="filter-section">
            <legend id="platform-label">发布平台</legend>
            <select
              v-model="platform"
              class="control"
              aria-labelledby="platform-label"
            >
              <option value="">全部平台</option>
              <option
                v-for="name in config?.platforms"
                :key="name"
                :value="name"
              >
                {{ name }}
              </option>
            </select>
          </fieldset>

          <fieldset class="filter-section">
            <legend>关键词</legend>
            <TagPicker
              v-model="selectedTags"
              v-model:draft="tagDraft"
              :suggestions="config?.tags ?? []"
              @confirm="confirmTags"
            />
            <p v-if="tagError" class="field-help status-error" role="alert">
              {{ tagError }}
            </p>
          </fieldset>

          <fieldset class="filter-section">
            <legend>画面方向</legend>
            <div class="orientation-grid">
              <label class="choice-row">
                <input v-model="landscape" type="checkbox" />
                <span>
                  <strong>横屏</strong>
                  <small>宽度大于高度</small>
                </span>
              </label>
              <label class="choice-row">
                <input v-model="portrait" type="checkbox" />
                <span>
                  <strong>竖屏</strong>
                  <small>高度不小于宽度</small>
                </span>
              </label>
            </div>
            <p class="field-help">同时勾选或都不选时，不限制方向。</p>
          </fieldset>

          <div class="filter-actions">
            <button class="button" type="submit" :disabled="querying">
              {{ querying ? "查询中…" : "开始查询" }}
            </button>
            <button
              class="button button-secondary"
              type="button"
              @click="clearQuery"
            >
              重置
            </button>
          </div>
        </form>

        <section
          ref="resultsPanel"
          tabindex="-1"
          class="results-panel"
          :class="{ 'random-results': randomMode }"
          aria-labelledby="results-title"
          :aria-busy="querying"
        >
          <div class="results-heading">
            <div class="panel-heading">
              <span class="panel-index">02</span>
              <div>
                <h2 id="results-title">
                  {{ randomMode ? "随机看图" : "查询结果" }}
                </h2>
                <p
                  v-if="randomMode"
                  :class="{ 'status-error': queryTone === 'error' }"
                  role="status"
                >
                  {{ queryStatus }}
                </p>
                <p v-else>
                  <span v-if="page"
                    >共 {{ page.total }} 张 · 共 {{ totalPages }} 页 · </span
                  >每页 {{ QUERY_PAGE_SIZE }} 张
                </p>
              </div>
            </div>
            <div class="random-actions">
              <button
                v-if="randomMode && !queryChanged"
                type="button"
                class="button button-secondary shuffle-button"
                :disabled="querying || !previousGroup?.items.length"
                @click="previousGroup && showPage(previousGroup)"
              >
                上一组
              </button>
              <button
                type="button"
                class="button shuffle-button"
                :disabled="querying"
                @click="submitQuery(true)"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path
                    id="shuffle-icon"
                    d="M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2c2 0 3.5-1.4 5-3.4M14 9.4C15.5 7.4 17 6 19 6h2m-3-3 3 3-3 3"
                  />
                </svg>
                {{ shuffleLabel }}
              </button>
            </div>
          </div>
          <div v-if="!randomMode && queryStatus" class="query-summary">
            <p
              class="query-status"
              :class="`status-${queryTone}`"
              role="status"
            >
              {{ queryStatus }}
            </p>
            <PictureJump
              v-if="page && results.length && page.total > 1"
              :total="page.total"
              :disabled="querying"
              @jump="previewPosition = $event"
            />
          </div>
          <p v-if="queryChanged" class="field-help">
            筛选条件已更改，重新查询或随机抽取后生效。
          </p>
          <button
            v-if="!randomMode && failedOffset !== null && !querying"
            class="button button-secondary query-retry"
            type="button"
            @click="loadPage(failedOffset)"
          >
            重试
          </button>

          <div
            v-if="!hasSearched"
            class="result-placeholder result-placeholder-plain"
          >
            <p>选择条件开始查询，或直接随机看图</p>
            <small>有筛选条件时，只从匹配的图片中抽取</small>
          </div>
          <div
            v-else-if="!querying && !results.length"
            class="result-placeholder"
          >
            <p>{{ queryStatus || "没有查询结果" }}</p>
          </div>

          <div
            v-else-if="querying && !results.length"
            class="result-placeholder"
          >
            <p>正在读取图片…</p>
          </div>
          <PictureGrid
            v-if="results.length"
            :pictures="results"
            :offset="page?.offset ?? 0"
            :random="randomMode"
            @preview="previewPosition = $event"
          />
          <PictureViewer
            v-if="previewPosition !== null && page && submittedQuery"
            :initial-page="page"
            :start-position="previewPosition"
            :query="submittedQuery"
            @close="closePreview"
          />
          <nav
            v-if="!randomMode && page && (results.length || page.offset > 0)"
            class="pagination"
            aria-label="查询结果分页"
          >
            <button
              type="button"
              class="button button-secondary"
              :disabled="querying || page.offset === 0"
              @click="
                loadPage(Math.max(0, page.offset - QUERY_PAGE_SIZE), true)
              "
            >
              上一页
            </button>
            <span
              >第 {{ pageNumber }} / {{ totalPages }} 页<span v-if="page.done">
                · 已到末页</span
              ></span
            >
            <button
              type="button"
              class="button"
              :disabled="querying || page.nextOffset === null"
              @click="
                page.nextOffset !== null && loadPage(page.nextOffset, true)
              "
            >
              下一页
            </button>
          </nav>
        </section>
      </section>
    </main>

    <footer class="site-footer">
      <p>图片版权所属：鸦居</p>
      <p>YAJU ARCHIVE · GuestLiang</p>
    </footer>
  </div>
</template>
