<script setup lang="ts">
import { ChevronDown, ShoppingCart } from 'lucide-vue-next';
import ItemSheet from '~/components/pantry/ItemSheet.vue';
import type { ItemId, PantryItem } from '~~/types/pantry';
import {
  formatSeason,
  importText,
  monthOf,
  seasonalItems,
  type SeasonalItem,
  type SeasonGroup
} from '~~/utils/seasons';
import { SEASON_CALENDAR } from '~~/utils/seasons/calendar';
const { view, ops, today } = usePantry();
const act = usePantryAction();
const month = computed(() => monthOf(today.value));
const GROUPS: { group: SeasonGroup; label: string; open: boolean }[] = [
  { group: 'now', label: 'In season', open: true },
  { group: 'import', label: 'Also good now', open: true },
  { group: 'soon', label: 'Coming up', open: true },
  { group: 'off', label: 'Other months', open: false }
];
const groups = computed(() => {
  const rows = seasonalItems(view.value.items, month.value, SEASON_CALENDAR);
  return GROUPS.map((g) => ({ ...g, rows: rows.filter((r) => r.group === g.group) })).filter((g) => g.rows.length);
});
const selected = ref<ItemId | null>(null);
/** "From Spain, Italy · Mar–Apr" while imports are what is good, else the season. */
const when = ({ season, imported }: SeasonalItem) =>
  imported ? `${importText(imported)} · ${formatSeason(imported)}` : formatSeason(season);
const status = ({ amount, to_buy }: PantryItem) =>
  [amount > 0 && 'in stock', to_buy > 0 && 'on list'].filter(Boolean).join(' · ');
</script>
<template>
  <NuxtLayout name="app">
    <div class="space-y-4 p-3">
      <h1 class="text-xl font-semibold tracking-tight">Seasons<span class="text-primary">.</span></h1>
      <p v-if="!groups.length" class="text-sm text-muted-foreground">
        Your items show here once they have a season, set in the item editor.
      </p>
      <Collapsible
        v-for="{ group, label, open, rows } in groups"
        :key="group"
        :default-open="open"
        class="group/season space-y-1"
        ><CollapsibleTrigger
          class="flex h-8 w-full items-center gap-2 rounded-md text-left text-[11px] font-semibold uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
          ><span class="flex-1">{{ label }}</span
          ><span
            class="min-w-6 rounded-md bg-muted px-1.5 py-0.5 text-center text-[10px] tabular-nums tracking-normal"
            >{{ rows.length }}</span
          ><ChevronDown
            class="size-3.5 transition-transform group-data-[state=open]/season:rotate-180"
            aria-hidden="true" /></CollapsibleTrigger
        ><CollapsibleContent>
          <ul class="space-y-1">
            <li
              v-for="row in rows"
              :key="row.item.id"
              class="flex min-h-11 items-center gap-2 rounded-lg bg-muted/40 py-1 pl-2.5 pr-0.5 text-sm transition-colors focus-within:bg-muted/80 hover:bg-muted/80">
              <button type="button" class="min-w-0 flex-1 text-left" @click="selected = row.item.id">
                <span class="block truncate font-medium" :title="row.item.name">{{ row.item.name }}</span>
                <span class="flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
                  <span>{{ when(row) }}</span>
                  <span v-if="row.endsThisMonth" class="font-medium text-amber-600 dark:text-amber-400"
                    >· Ends this month</span
                  >
                  <span v-if="status(row.item)">· {{ status(row.item) }}</span>
                </span>
              </button>
              <Button
                variant="ghost"
                size="icon"
                class="relative size-9 shrink-0 hover:bg-primary/10 hover:text-primary disabled:opacity-100"
                :class="row.item.amount <= 0 || row.item.to_buy > 0 ? 'text-primary' : 'text-muted-foreground'"
                :disabled="row.item.staple && row.item.to_buy > 0"
                :aria-label="`Add ${row.item.name} to the shopping list${row.item.to_buy > 0 ? ', already listed' : ''}`"
                @click="act(() => ops.addToShopping(row.item.id), `Listed ${row.item.name}`)"
                ><ShoppingCart class="size-4" aria-hidden="true" /><span
                  v-if="row.item.to_buy > 0"
                  class="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary ring-2 ring-background"
                  aria-hidden="true"
              /></Button>
            </li></ul></CollapsibleContent
      ></Collapsible>
    </div>
    <ItemSheet :id="selected" @close="selected = null" />
  </NuxtLayout>
</template>
