<script setup lang="ts">
import { X } from 'lucide-vue-next';
import type { LocalDate } from '~~/types/pantry';
import { addDays, daysBetween, isLocalDate } from '~~/utils/pantry';
const props = defineProps<{ today: LocalDate; label: string }>();
/** A `YYYY-MM-DD` day, or '' for none. */
const date = defineModel<string>({ required: true });
const PRESETS = [
  { label: '3 days', days: 3 },
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 }
];
const daysLeft = computed(() => (isLocalDate(date.value) ? daysBetween(props.today, date.value) : null));
</script>
<template>
  <div class="space-y-2">
    <div class="flex flex-wrap gap-1.5">
      <button
        v-for="preset in PRESETS"
        :key="preset.days"
        type="button"
        :aria-pressed="daysLeft === preset.days"
        class="h-8 rounded-full px-3 text-sm transition-colors"
        :class="daysLeft === preset.days ? 'bg-primary/10 font-medium text-primary' : 'bg-muted hover:bg-muted/70'"
        @click="date = addDays(today, preset.days)">
        {{ preset.label }}
      </button>
    </div>
    <div class="flex gap-2">
      <Input
        v-model="date"
        :aria-label="label"
        type="date"
        class="h-10 min-w-0 flex-1 rounded-lg bg-background text-base" />
      <button
        v-if="date"
        type="button"
        :aria-label="`Clear ${label.toLowerCase()}`"
        class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
        @click="date = ''">
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
