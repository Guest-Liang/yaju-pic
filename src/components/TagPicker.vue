<script setup lang="ts">
import { computed, nextTick, ref } from "vue"
import { MAX_QUERY_TAGS, MAX_TAG_LENGTH } from "../../shared/query"

const props = defineProps<{
  suggestions: string[]
}>()

const tags = defineModel<string[]>({ required: true })
const input = defineModel<string>("draft", { required: true })
const emit = defineEmits<{ confirm: [] }>()
const inputNode = ref<HTMLInputElement | null>(null)
const isOpen = ref(false)
const activeIndex = ref(-1)
const isComposing = ref(false)
const limitReached = computed(() => tags.value.length >= MAX_QUERY_TAGS)

const options = computed(() => {
  if (limitReached.value) return []
  const query = input.value.trim()
  const normalizedQuery = normalize(query)
  const selected = new Set(tags.value)
  const matching = props.suggestions.filter(
    (tag) =>
      !selected.has(tag) &&
      (!normalizedQuery || normalize(tag).includes(normalizedQuery)),
  )

  if (
    query &&
    !selected.has(query) &&
    !matching.some((tag) => normalize(tag) === normalizedQuery)
  ) {
    matching.push(query)
  }
  return matching
})

const activeDescendant = computed(() =>
  isOpen.value && activeIndex.value >= 0
    ? `tag-option-${activeIndex.value}`
    : undefined,
)

function normalize(value: string): string {
  return value.toLocaleLowerCase("zh-CN")
}

function open(): void {
  if (limitReached.value) {
    close()
    return
  }
  isOpen.value = true
}

function close(): void {
  isOpen.value = false
  activeIndex.value = -1
}

function add(tag: string): void {
  input.value = tag
  emit("confirm")
  inputNode.value?.focus()
  close()
}

function moveActive(step: number): void {
  const count = options.value.length
  if (!count) {
    return
  }
  open()
  activeIndex.value =
    activeIndex.value < 0 && step < 0
      ? count - 1
      : (activeIndex.value + step + count) % count
  void nextTick(() => {
    document
      .getElementById(`tag-option-${activeIndex.value}`)
      ?.scrollIntoView({ block: "nearest" })
  })
}

function onInput(event: Event): void {
  activeIndex.value = -1
  if (event.type === "compositionend") isComposing.value = false
  if (isComposing.value) return
  const value = (event.target as HTMLInputElement).value
  if (/[,，]$/u.test(value)) add(value)
  else open()
}

function onKeydown(event: KeyboardEvent): void {
  if (isComposing.value || event.isComposing) {
    return
  }

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault()
    moveActive(event.key === "ArrowDown" ? 1 : -1)
    return
  }
  if (event.key === "Enter") {
    const selectedOption = options.value[activeIndex.value]
    if (isOpen.value && selectedOption) {
      event.preventDefault()
      add(selectedOption)
    } else {
      close()
    }
    return
  }
  if (event.key === "Escape") {
    close()
    return
  }
  if (event.key === "Backspace" && !input.value && tags.value.length) {
    tags.value = tags.value.slice(0, -1)
    activeIndex.value = -1
  }
}
</script>

<template>
  <div class="tag-picker">
    <div v-if="tags.length" class="selected-tags" aria-live="polite">
      <button
        v-for="tag in tags"
        :key="tag"
        type="button"
        class="tag-token"
        :aria-label="`移除关键词 ${tag}`"
        @click="tags = tags.filter((item) => item !== tag)"
      >
        <span>{{ tag }}</span>
        <span aria-hidden="true">×</span>
      </button>
      <button type="button" class="text-button" @click="tags = []">
        清空已选
      </button>
    </div>

    <div class="tag-input-row">
      <div class="combobox-wrap">
        <input
          ref="inputNode"
          v-model="input"
          class="control tag-control"
          type="text"
          enterkeyhint="search"
          :readonly="limitReached"
          role="combobox"
          aria-label="关键词"
          aria-describedby="tag-help"
          autocomplete="off"
          aria-autocomplete="list"
          :aria-expanded="isOpen"
          aria-controls="tag-options"
          :aria-activedescendant="activeDescendant"
          :placeholder="
            limitReached ? '已选满，移除后可继续添加' : '输入关键词，回车查询'
          "
          @focus="open"
          @click="open"
          @input="onInput"
          @blur="close"
          @keydown="onKeydown"
          @compositionstart="isComposing = true"
          @compositionend="onInput"
        />
        <div v-if="isOpen" class="tag-menu">
          <div class="tag-menu-meta">
            {{ options.length ? `${options.length} 个可选项` : "没有匹配项" }}
          </div>
          <ul id="tag-options" class="tag-options" role="listbox">
            <li v-if="!options.length" class="tag-no-result">
              可直接输入自定义关键词
            </li>
            <li v-for="(tag, index) in options" :key="`${tag}-${index}`">
              <button
                :id="`tag-option-${index}`"
                type="button"
                role="option"
                tabindex="-1"
                class="tag-option"
                :class="{ active: index === activeIndex }"
                :aria-selected="index === activeIndex"
                @mousedown.prevent
                @click="add(tag)"
              >
                <span>{{ tag }}</span>
                <small
                  v-if="input.trim() === tag && !suggestions.includes(tag)"
                >
                  自定义
                </small>
              </button>
            </li>
          </ul>
        </div>
      </div>

      <button
        type="button"
        class="text-button"
        :disabled="!input.trim()"
        @mousedown.prevent
        @click="add(input)"
      >
        添加
      </button>
    </div>

    <p id="tag-help" class="field-help">
      回车查询，点「添加」或输入逗号可继续加词。也可用 ↑↓ 选中建议后按回车确认。
      已选 {{ tags.length }} / {{ MAX_QUERY_TAGS }} 个，每个最多
      {{ MAX_TAG_LENGTH }} 字，多个词需同时匹配。
    </p>
  </div>
</template>
