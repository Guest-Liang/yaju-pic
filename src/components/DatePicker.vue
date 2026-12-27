<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { beijingDate } from "../../shared/query"

const props = defineProps<{ label: string }>()
const model = defineModel<string>({ default: "" })
const root = ref<HTMLElement | null>(null)
const open = ref(false)
const today = ref(beijingDate())
const view = ref(new Date(model.value || today.value))
const viewYear = computed(() => view.value.getUTCFullYear())
const viewMonth = computed(() => view.value.getUTCMonth())
const weekDays = ["日", "一", "二", "三", "四", "五", "六"]

const displayValue = computed(() => {
  if (!model.value) return "选择日期"
  const [year, month, day] = model.value.split("-").map(Number)
  return `${year} 年 ${month} 月 ${day} 日`
})

const calendarDays = computed(() => {
  // 按日历日期做运算，不随浏览器时区或夏令时偏移。
  const year = viewYear.value
  const month = viewMonth.value
  const leading = new Date(Date.UTC(year, month, 1)).getUTCDay()
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const prefix = view.value.toISOString().slice(0, 7)
  return Array.from({ length: leading + count }, (_, index) => {
    const day = index - leading + 1
    return day < 1
      ? null
      : { day, date: `${prefix}-${String(day).padStart(2, "0")}` }
  })
})

function toggle(): void {
  open.value = !open.value
  if (open.value) {
    today.value = beijingDate()
    view.value = new Date(model.value || today.value)
  }
}

function moveMonth(step: number): void {
  view.value = new Date(Date.UTC(viewYear.value, viewMonth.value + step, 1))
}

function selectDate(date: string): void {
  model.value = date
  open.value = false
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (
    open.value &&
    event.target instanceof Node &&
    !root.value?.contains(event.target)
  ) {
    open.value = false
  }
}

onMounted(() => {
  document.addEventListener("pointerdown", onDocumentPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown)
})
</script>

<template>
  <div ref="root" class="date-picker" @keydown.esc.stop="open = false">
    <button
      type="button"
      class="date-trigger"
      :class="{ selected: model }"
      :aria-label="`${props.label}：${displayValue}`"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click="toggle"
    >
      <span>{{ displayValue }}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"
        />
      </svg>
    </button>

    <Transition name="calendar-popover">
      <div
        v-if="open"
        class="date-popover"
        role="dialog"
        :aria-label="`${props.label}月历`"
      >
        <div class="calendar-heading">
          <button
            type="button"
            class="calendar-arrow"
            aria-label="上个月"
            @click="moveMonth(-1)"
          >
            ‹
          </button>
          <strong>{{ viewYear }} 年 {{ viewMonth + 1 }} 月</strong>
          <button
            type="button"
            class="calendar-arrow"
            aria-label="下个月"
            @click="moveMonth(1)"
          >
            ›
          </button>
        </div>

        <div class="calendar-weekdays" aria-hidden="true">
          <span v-for="weekDay in weekDays" :key="weekDay">
            {{ weekDay }}
          </span>
        </div>

        <div class="calendar-grid">
          <template
            v-for="(cell, index) in calendarDays"
            :key="cell?.date ?? index"
          >
            <span v-if="cell === null" class="calendar-blank"></span>
            <button
              v-else
              type="button"
              :class="{
                selected: model === cell.date,
                today: today === cell.date,
              }"
              :aria-label="`${viewYear}年${viewMonth + 1}月${cell.day}日`"
              :aria-pressed="model === cell.date"
              :aria-current="today === cell.date ? 'date' : undefined"
              @click="selectDate(cell.date)"
            >
              {{ cell.day }}
            </button>
          </template>
        </div>

        <div class="calendar-actions">
          <button type="button" @click="selectDate(beijingDate())">今天</button>
          <button type="button" :disabled="!model" @click="selectDate('')">
            清空
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>
