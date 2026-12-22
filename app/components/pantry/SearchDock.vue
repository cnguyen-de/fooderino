<script setup lang="ts">
import { Plus, Search, X } from 'lucide-vue-next';
defineProps<{ modelValue: string; label: string; placeholder: string; adding?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: string]; submit: [] }>();
/** Enter also ends a composed Vietnamese letter, which is not a submit. */
function enter(event: KeyboardEvent) {
  if (!event.isComposing) emit('submit');
}
</script>
<template>
  <div
    class="z-10 shrink-0 border-t bg-background/95 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl">
    <div class="relative rounded-xl bg-muted/70 transition-shadow focus-within:ring-2 focus-within:ring-primary/30">
      <component
        :is="adding ? Plus : Search"
        class="pointer-events-none absolute left-3 top-3.5 size-4 text-primary"
        aria-hidden="true" />
      <Input
        :model-value="modelValue"
        type="search"
        :enterkeyhint="adding ? 'done' : 'search'"
        :aria-label="label"
        :placeholder="placeholder"
        class="h-11 rounded-xl border-0 bg-transparent pl-9 pr-11 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
        @keydown.enter="enter"
        @update:model-value="$emit('update:modelValue', $event)" />
      <button
        v-if="modelValue"
        type="button"
        aria-label="Clear search"
        class="absolute right-0 top-0 flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:text-foreground"
        @click="$emit('update:modelValue', '')">
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
