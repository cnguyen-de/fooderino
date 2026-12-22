<script setup lang="ts">
import { Check } from 'lucide-vue-next';
import type { Tag, TagKind } from '~~/types/pantry';
import TagCombobox from '~/components/pantry/TagCombobox.vue';
import { normName } from '~~/utils/pantry';
const props = defineProps<{ kind: TagKind; options: readonly string[]; placeholder: string }>();
const tags = defineModel<Tag[]>({ required: true });
/** Text typed but not added yet; the sheet adds it on save. */
const typed = defineModel<string>('typed', { required: true });
const CHIP_LIMIT = 8;
const is = (name: string) => (t: Tag) => t.kind === props.kind && normName(t.name) === normName(name);
const chips = computed(() => {
  const common = props.options.slice(0, CHIP_LIMIT);
  const own = tags.value.filter((t) => t.kind === props.kind).map((t) => t.name);
  return [...common, ...own.filter((name) => !common.some((c) => normName(c) === normName(name)))];
});
const has = (name: string) => tags.value.some(is(name));
function add(name: string) {
  if (name.trim() && !has(name)) tags.value = [...tags.value, { kind: props.kind, name: name.trim() }];
  typed.value = '';
}
function toggle(name: string) {
  if (has(name)) tags.value = tags.value.filter((t) => !is(name)(t));
  else add(name);
}
</script>
<template>
  <div class="space-y-2">
    <div v-if="chips.length" class="flex flex-wrap gap-1.5">
      <button
        v-for="name in chips"
        :key="name"
        type="button"
        :aria-pressed="has(name)"
        class="inline-flex h-8 max-w-full items-center gap-1 rounded-full px-3 text-sm transition-colors"
        :class="has(name) ? 'bg-primary/10 font-medium text-primary' : 'bg-muted text-foreground hover:bg-muted/70'"
        @click="toggle(name)">
        <Check v-if="has(name)" class="size-3.5 shrink-0" aria-hidden="true" /><span class="truncate">{{ name }}</span>
      </button>
    </div>
    <TagCombobox v-model="typed" :options="options" :placeholder="placeholder" @select="add" />
  </div>
</template>
