<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue"
import { MAX_TAG_LENGTH } from "../../shared/query"
import { queryPictures } from "../lib/api"
import { formatBytes } from "../lib/format"
import type { PicturePage, PictureQuery } from "../types"
import PictureJump from "./PictureJump.vue"

const props = defineProps<{
  initialPage: PicturePage
  startPosition: number
  query: PictureQuery
}>()
const emit = defineEmits<{ close: [character?: string] }>()

const dialog = ref<HTMLDialogElement>()
const image = ref<HTMLImageElement>()
const page = shallowRef(props.initialPage)
const position = ref(props.startPosition)
const picture = computed(
  () => page.value.items[position.value - page.value.offset],
)
const characters = computed(() => {
  if (!picture.value) return []
  // 例如 2026-07-22_星&铃_米游社.png，括号内是作品备注。
  const names = /^\d{4}-\d{2}-\d{2}_(.+)_[^_]+\.[^.]+$/u.exec(
    picture.value.name,
  )?.[1]
  if (!names) return []
  const tags = names
    .split(/[&_]/u)
    .map((name) => name.replace(/[（(][^）)]*[）)]/gu, "").trim())
    .filter(
      (name) =>
        name &&
        name !== "bjn" &&
        name !== "unknown" &&
        [...name].length <= MAX_TAG_LENGTH,
    )
  return [...new Set(tags)]
})
const controller = new AbortController()
const changingPage = ref(false)
const message = ref("")
const imageState = ref<"loading" | "ready" | "error">("loading")
const zoom = ref(1)
const x = ref(0)
const y = ref(0)

onMounted(() => {
  history.pushState({ picturePreview: true }, "")
  dialog.value?.showModal()
  window.addEventListener("popstate", () => dialog.value?.close(), {
    signal: controller.signal,
  })
  window.addEventListener(
    "keydown",
    (event) => {
      if (
        event.altKey ||
        event.metaKey ||
        event.target instanceof HTMLInputElement
      )
        return
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault()
        void goTo(position.value + (event.key === "ArrowLeft" ? -1 : 1))
      }
    },
    { signal: controller.signal },
  )
  if (!picture.value) void goTo(position.value)
})
onBeforeUnmount(() => controller.abort())

function onClose() {
  if (history.state?.picturePreview) history.back()
  emit("close", dialog.value?.returnValue)
}

async function goTo(target: number) {
  if (changingPage.value || target < 0 || target >= page.value.total) return
  message.value = ""
  if (target === position.value && picture.value) return
  const offset = Math.floor(target / page.value.limit) * page.value.limit
  if (offset !== page.value.offset) {
    // Keep the grid on its original page so it won't load images behind the viewer.
    changingPage.value = true
    try {
      const next =
        offset === props.initialPage.offset
          ? props.initialPage
          : await queryPictures(props.query, offset, controller.signal)
      if (!next.items[target - offset]) {
        message.value = "图片列表已更新，请重新查询"
        return
      }
      page.value = next
    } catch (error) {
      message.value =
        error instanceof Error ? error.message : "切换失败，请重试"
      return
    } finally {
      changingPage.value = false
    }
  }
  position.value = target
  imageState.value = "loading"
  transform(1)
}

function transform(scale: number, dx = 0, dy = 0) {
  const img = image.value
  const stage = img?.parentElement
  zoom.value = Math.max(1, Math.min(scale, 8))
  if (zoom.value === 1 || !img || !stage) {
    x.value = y.value = 0
    return
  }
  const maxX = Math.max(
    0,
    (img.clientWidth * zoom.value - stage.clientWidth) / 2,
  )
  const maxY = Math.max(
    0,
    (img.clientHeight * zoom.value - stage.clientHeight) / 2,
  )
  x.value = Math.max(-maxX, Math.min(maxX, x.value + dx))
  y.value = Math.max(-maxY, Math.min(maxY, y.value + dy))
}

const pointers = new Map<number, PointerEvent>()
let swipe: PointerEvent | undefined

function startGesture(event: PointerEvent) {
  if (event.button !== 0) return
  const target = event.target as HTMLElement
  target.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, event)
  swipe = pointers.size === 1 && zoom.value === 1 ? event : undefined
}

function updateGesture(event: PointerEvent) {
  const last = pointers.get(event.pointerId)
  if (!last) return
  pointers.set(event.pointerId, event)
  if (pointers.size === 1) {
    if (zoom.value > 1)
      transform(
        zoom.value,
        event.clientX - last.clientX,
        event.clientY - last.clientY,
      )
  } else if (pointers.size === 2) {
    const other = [...pointers.values()].find(
      (p) => p.pointerId !== event.pointerId,
    )!
    const distance = (p: PointerEvent) =>
      Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY)
    transform((zoom.value * distance(event)) / Math.max(1, distance(last)))
  }
}

function endGesture(event: PointerEvent) {
  pointers.delete(event.pointerId)
  if (swipe && event.type === "pointerup") {
    const dx = event.clientX - swipe.clientX
    const dy = event.clientY - swipe.clientY
    if (Math.abs(dx) > Math.max(48, Math.abs(dy)))
      void goTo(position.value + (dx < 0 ? 1 : -1))
    else if (Math.hypot(dx, dy) < 5 && event.target === event.currentTarget)
      dialog.value?.close()
  }
  swipe = undefined
}

async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(new URL(url, location.href).href)
    message.value = "已复制图片链接"
  } catch {
    message.value = "复制失败，长按或右键「原图」可复制链接"
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    class="picture-viewer"
    aria-label="大图预览"
    @close="onClose"
  >
    <div class="viewer-header">
      <PictureJump
        v-if="!query.random && page.total > 1"
        class="viewer-count"
        :current="position + 1"
        :total="page.total"
        :disabled="changingPage"
        @jump="goTo"
      />
      <span v-else class="viewer-count" aria-live="polite"
        >{{ position + 1 }} / {{ page.total }}</span
      >
      <div class="viewer-info">
        <template v-if="picture">
          <strong :title="picture.name">{{ picture.name }}</strong>
          <span
            >{{ picture.width }} × {{ picture.height }} ·
            {{ formatBytes(picture.size) }}</span
          >
        </template>
      </div>
      <button
        type="button"
        aria-label="关闭预览"
        autofocus
        @click="dialog?.close()"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
      <div
        v-if="characters.length"
        class="viewer-characters"
        role="group"
        aria-label="同角色图片"
      >
        <span>看同角色</span>
        <button
          v-for="character in characters"
          :key="character"
          type="button"
          :aria-label="`查看同角色图片：${character}`"
          @click="dialog?.close(character)"
        >
          {{ character }}
        </button>
      </div>
    </div>
    <div v-if="!picture" class="viewer-stage" role="status">
      <div v-if="message" class="viewer-error">
        <p>{{ message }}</p>
        <button type="button" @click="goTo(position)">重试</button>
      </div>
      <span v-else>正在读取第 {{ position + 1 }} 张…</span>
    </div>
    <div
      v-else
      class="viewer-stage"
      @pointerdown="startGesture"
      @pointermove="updateGesture"
      @pointerup="endGesture"
      @pointercancel="endGesture"
      @wheel.prevent="transform(zoom * ($event.deltaY < 0 ? 1.2 : 1 / 1.2))"
    >
      <div v-if="imageState === 'error'" class="viewer-error">
        <p>图片加载失败</p>
        <button type="button" @click="imageState = 'loading'">重试</button>
      </div>
      <img
        v-else
        ref="image"
        :key="picture.id"
        :src="picture.url"
        :alt="picture.name"
        draggable="false"
        :style="{ transform: `translate(${x}px, ${y}px) scale(${zoom})` }"
        :class="{ zoomed: zoom > 1 }"
        @load="imageState = 'ready'"
        @error="imageState = 'error'"
        @dblclick="
          transform(
            zoom > 1
              ? 1
              : Math.max(
                  2,
                  picture.width / (image?.clientWidth || picture.width),
                ),
          )
        "
      />
    </div>
    <div v-if="picture" class="viewer-controls">
      <button
        type="button"
        aria-label="上一张"
        :disabled="position === 0 || changingPage"
        @click="goTo(position - 1)"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m15 5-7 7 7 7" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="缩小"
        :disabled="zoom === 1"
        @click="transform(zoom / 1.5)"
      >
        −
      </button>
      <button type="button" aria-label="适应屏幕" @click="transform(1)">
        {{ zoom === 1 ? "适应" : Math.round(zoom * 100) + "%" }}
      </button>
      <button
        type="button"
        aria-label="放大"
        :disabled="zoom >= 8"
        @click="transform(zoom * 1.5)"
      >
        +
      </button>
      <button type="button" @click="copyLink(picture.url)">复制链接</button>
      <a :href="picture.url" target="_blank" rel="noreferrer">原图 ↗</a>
      <button
        type="button"
        aria-label="下一张"
        :disabled="position + 1 >= page.total || changingPage"
        @click="goTo(position + 1)"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m9 5 7 7-7 7" />
        </svg>
      </button>
    </div>
    <p
      v-if="picture && (message || changingPage || imageState === 'loading')"
      class="viewer-status"
      role="status"
    >
      {{ message || (changingPage ? "正在切换…" : "图片加载中…") }}
    </p>
  </dialog>
</template>
