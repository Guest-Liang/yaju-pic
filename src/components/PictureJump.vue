<script setup lang="ts">
import { ref } from "vue"

const props = defineProps<{
  total: number
  current?: number
  disabled: boolean
}>()
const emit = defineEmits<{ jump: [position: number] }>()
const input = ref<HTMLInputElement>()

function jump() {
  const field = input.value!
  const position = field.valueAsNumber - 1
  if (!props.current) field.value = ""
  field.blur()
  emit("jump", position)
}

function onFocusOut({ relatedTarget }: FocusEvent) {
  if (!props.current) return
  const field = input.value!
  if (relatedTarget instanceof Node && field.form?.contains(relatedTarget))
    return
  field.value = String(props.current)
}
</script>

<template>
  <form class="picture-jump" @submit.prevent="jump" @focusout="onFocusOut">
    <span v-if="current" class="visually-hidden" aria-live="polite">
      第 {{ current }} 张，共 {{ total }} 张
    </span>
    <span v-if="!current">第</span>
    <input
      ref="input"
      type="number"
      inputmode="numeric"
      enterkeyhint="go"
      aria-label="图片序号"
      placeholder="序号"
      min="1"
      :max="total"
      required
      :disabled="disabled"
      :value="current"
      @focus="input?.select()"
    />
    <span>{{ current ? `/ ${total}` : "张" }}</span>
    <button
      type="submit"
      :class="{ 'button button-secondary': !current }"
      :disabled="disabled"
      @mousedown.prevent
    >
      直达
    </button>
  </form>
</template>
