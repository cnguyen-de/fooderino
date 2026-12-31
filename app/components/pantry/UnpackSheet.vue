<script setup lang="ts">
import { CalendarClock, MapPin, X } from 'lucide-vue-next';
import type { BagId, LocalDate, PantryItem } from '~~/types/pantry';
import BestBeforePicker from '~/components/pantry/BestBeforePicker.vue';
import { bestBeforeText, isUseSoon } from '~/utils/best-before';
import { addDays, formatAmount, isLocalDate } from '~~/utils/pantry';
const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ 'update:open': [boolean] }>();
const { view, ops, tagOptions, today } = usePantry();
const act = usePantryAction();
const places = ref<Record<string, string>>({});
/** By item, which holds one date however many lines bring it home. */
const dates = ref<Record<string, string>>({});
const ids = ref<BagId[]>([]);
const busy = ref(false);
/** The line whose date is being changed. */
const dating = ref<BagId | null>(null);
const PLACE_LIMIT = 6;
const lines = computed(() => view.value.shopping.bag.filter((line) => ids.value.includes(line.id)));
const choices = computed(() => tagOptions.value.filter((t) => t.kind === 'place').map((t) => t.name));
/** One tap each; any other place is typed. */
const common = computed(() => choices.value.slice(0, PLACE_LIMIT));
const placeOf = (item: PantryItem) => item.tags.find((t) => t.kind === 'place')?.name;
/** Fresh stock is good for the item's shelf life. Without one, what is left at home keeps its date. */
function startDate(item: PantryItem): string {
  if (item.shelf_life_days !== null) return addDays(today.value, item.shelf_life_days);
  return item.amount > 0 ? (item.best_before ?? '') : '';
}
watch(
  () => props.open,
  (open) => {
    if (!open) return;
    const bag = view.value.shopping.bag;
    ids.value = bag.map((l) => l.id);
    places.value = Object.fromEntries(bag.map((l) => [l.id, placeOf(l.item) ?? '']));
    dates.value = Object.fromEntries(bag.map((l) => [l.item.id, startDate(l.item)]));
    dating.value = null;
  }
);
async function unpack() {
  if (busy.value) return;
  busy.value = true;
  const handle = await act(
    () =>
      ops.unpack(
        lines.value.map((line) => {
          const date = dates.value[line.item.id] ?? '';
          const place = places.value[line.id]?.trim();
          return {
            bag_id: line.id,
            best_before: isLocalDate(date) ? (date as LocalDate) : null,
            ...(place ? { place } : {})
          };
        })
      ),
    'Everything put away'
  );
  busy.value = false;
  if (handle) emit('update:open', false);
}
</script>
<template>
  <Drawer :open="open" @update:open="emit('update:open', $event)">
    <DrawerContent class="mx-auto max-h-[90dvh] max-w-xl rounded-t-2xl">
      <DrawerHeader class="flex items-start justify-between gap-3 px-4 pb-3 pt-3 text-left">
        <div class="min-w-0">
          <DrawerTitle class="text-lg">Unpack at home</DrawerTitle>
          <DrawerDescription class="mt-1 text-xs">Tap a date to change it.</DrawerDescription>
        </div>
        <button
          type="button"
          aria-label="Close"
          class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
          @click="emit('update:open', false)">
          <X class="size-4" aria-hidden="true" />
        </button>
      </DrawerHeader>
      <form class="flex min-h-0 flex-1 flex-col" @submit.prevent="unpack">
        <ul class="mx-4 mb-4 min-h-0 divide-y overflow-y-auto rounded-xl border">
          <li v-for="line in lines" :key="line.id" class="space-y-2 px-3 py-1.5 text-sm">
            <div class="flex min-h-9 items-center gap-2">
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium" :title="line.item.name"
                  >{{ line.item.name
                  }}<span v-if="!line.item.staple" class="font-normal tabular-nums text-muted-foreground">
                    ×{{ formatAmount(line.qty, line.item.unit) }}</span
                  ></span
                >
                <span v-if="placeOf(line.item)" class="flex items-center gap-1 text-xs text-muted-foreground"
                  ><MapPin class="size-3 shrink-0" aria-hidden="true" /><span class="truncate">{{
                    placeOf(line.item)
                  }}</span></span
                >
              </span>
              <button
                type="button"
                class="flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs"
                :class="
                  isUseSoon(dates[line.item.id] ?? '', today)
                    ? 'bg-orange-500/10 font-medium text-orange-700 dark:text-orange-300'
                    : dates[line.item.id]
                      ? 'bg-muted'
                      : 'bg-muted text-muted-foreground'
                "
                :aria-expanded="dating === line.id"
                :aria-label="`Best before of ${line.item.name}: ${bestBeforeText(dates[line.item.id] ?? '', today) || 'not set'}`"
                @click="dating = dating === line.id ? null : line.id">
                <CalendarClock class="size-3.5" aria-hidden="true" />{{
                  bestBeforeText(dates[line.item.id] ?? '', today) || 'Add date'
                }}
              </button>
            </div>
            <BestBeforePicker
              v-if="dating === line.id"
              v-model="dates[line.item.id]!"
              :today="today"
              :label="`Best before of ${line.item.name}`"
              class="pb-1.5" />
            <div v-if="!placeOf(line.item)" class="flex flex-wrap items-center gap-1.5 pb-1.5">
              <button
                v-for="place in common"
                :key="place"
                type="button"
                :aria-pressed="places[line.id] === place"
                class="h-8 max-w-full truncate rounded-full px-3 text-xs transition-colors"
                :class="places[line.id] === place ? 'bg-primary/10 font-medium text-primary' : 'bg-muted'"
                @click="places[line.id] = places[line.id] === place ? '' : place">
                {{ place }}
              </button>
              <Input
                :model-value="common.includes(places[line.id] ?? '') ? '' : places[line.id]"
                :aria-label="`Place for ${line.item.name}`"
                list="unpack-places"
                placeholder="Other place"
                class="h-8 w-36 rounded-full px-3 text-base"
                @update:model-value="places[line.id] = $event" />
            </div>
          </li>
        </ul>
        <datalist id="unpack-places"><option v-for="place in choices" :key="place" :value="place" /></datalist>
        <footer class="shrink-0 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button type="submit" class="h-11 w-full rounded-xl text-base" :disabled="busy || !lines.length">{{
            busy ? 'Putting away…' : 'Put everything away'
          }}</Button>
        </footer>
      </form>
    </DrawerContent>
  </Drawer>
</template>
