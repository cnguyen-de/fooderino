<script setup lang="ts">
import { X } from 'lucide-vue-next';
import type { LocalDate, Recurrence, RecurrenceUnit } from '~~/types/pantry';
import { nextDate } from '~/utils/best-before';
import { addDays, isRecurrence, nextOccurrence } from '~~/utils/pantry';
const props = defineProps<{ today: LocalDate }>();
const recurrence = defineModel<Recurrence | null>({ required: true });
const PRESETS: readonly { label: string; every: number; unit: RecurrenceUnit }[] = [
  { label: '1 week', every: 1, unit: 'week' },
  { label: '2 weeks', every: 2, unit: 'week' },
  { label: '1 month', every: 1, unit: 'month' },
  { label: '3 months', every: 3, unit: 'month' },
  { label: '6 months', every: 6, unit: 'month' }
];
const UNITS: readonly RecurrenceUnit[] = ['day', 'week', 'month'];
const next = computed(() => recurrence.value && nextDate(recurrence.value, props.today));
/** The date filled in here. It follows the interval, "every month" from a month ahead, until another is picked. */
let suggested: LocalDate | null = null;

function change(change: Partial<Recurrence>) {
  const { every, unit } = { every: 1, unit: 'month' as const, ...recurrence.value, ...change };
  const interval = { start: props.today, every, unit };
  if (!isRecurrence(interval)) return;
  let start = change.start ?? (recurrence.value?.start === suggested ? null : next.value);
  start ??= suggested = nextOccurrence(interval, props.today);
  recurrence.value = { ...interval, start };
}
function pickDate(value: string) {
  if (value <= props.today || !isRecurrence({ start: value, every: 1, unit: 'day' })) return;
  suggested = null;
  change({ start: value as LocalDate });
}
function clear() {
  recurrence.value = null;
}
/** A field left with something unusable shows the kept value again. */
function restore(event: Event, value: string | number) {
  (event.target as HTMLInputElement).value = String(value);
}
</script>
<template>
  <div class="space-y-2">
    <div class="flex flex-wrap gap-1.5">
      <button
        v-for="preset in PRESETS"
        :key="preset.label"
        type="button"
        :aria-label="`Every ${preset.label}`"
        :aria-pressed="recurrence?.every === preset.every && recurrence.unit === preset.unit"
        class="h-8 rounded-full px-3 text-sm transition-colors"
        :class="
          recurrence?.every === preset.every && recurrence.unit === preset.unit
            ? 'bg-primary/10 font-medium text-primary'
            : 'bg-muted hover:bg-muted/70'
        "
        @click="change({ every: preset.every, unit: preset.unit })">
        {{ preset.label }}
      </button>
    </div>
    <div v-if="recurrence && next" class="grid grid-cols-[auto_1fr_auto] items-center gap-2 text-sm">
      <span>Every</span>
      <div class="col-span-2 flex gap-2">
        <input
          type="text"
          inputmode="numeric"
          autocomplete="off"
          aria-label="Repeat every"
          class="h-10 w-16 shrink-0 rounded-lg border bg-background px-3 text-base"
          :value="recurrence.every"
          @input="change({ every: Number(($event.target as HTMLInputElement).value) })"
          @change="restore($event, recurrence.every)" />
        <select
          aria-label="Repeat unit"
          class="h-10 min-w-0 flex-1 rounded-lg border bg-background px-2 text-base"
          :value="recurrence.unit"
          @change="change({ unit: ($event.target as HTMLSelectElement).value as RecurrenceUnit })">
          <option v-for="unit in UNITS" :key="unit" :value="unit">
            {{ recurrence.every === 1 ? unit : `${unit}s` }}
          </option>
        </select>
      </div>
      <span>Next on</span>
      <input
        type="date"
        aria-label="Next date"
        class="h-10 w-full min-w-0 rounded-lg border bg-background px-3 text-base"
        :min="addDays(today, 1)"
        :value="next"
        @input="pickDate(($event.target as HTMLInputElement).value)"
        @change="restore($event, next)" />
      <button
        type="button"
        aria-label="Stop recurring"
        class="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground"
        @click="clear">
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>
    <p class="text-xs text-muted-foreground">
      On this date what is at home is removed and the item goes on your shopping list.
    </p>
  </div>
</template>
