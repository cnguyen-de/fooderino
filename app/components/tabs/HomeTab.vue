<script setup lang="ts">
import PantryRow from '~/components/pantry/PantryRow.vue';
import SearchDock from '~/components/pantry/SearchDock.vue';
import ItemSheet from '~/components/pantry/ItemSheet.vue';
import {
  Archive,
  Bath,
  Box,
  ChevronDown,
  DoorOpen,
  Plus,
  Refrigerator,
  Snowflake,
  WashingMachine
} from 'lucide-vue-next';
import { daysLeftText, normName } from '~~/utils/pantry';
import type { ItemId, PantryItem } from '~~/types/pantry';
/** Whether this is the tab the household is on. The other tabs stay loaded beside it. */
const props = defineProps<{ active: boolean }>();
const { view, search, ops, ready, historyComplete } = usePantry();
const act = usePantryAction();
const query = ref('');
const listPane = ref<HTMLElement | null>(null);
watch(query, () => listPane.value?.scrollTo({ top: 0 }), { flush: 'post' });
const creating = ref(false);
const selected = ref<ItemId | null>(null);
/** Items at home rank first, so results keep their places until the query changes: adding stock must not move a row. */
const resultOrder = shallowRef<ItemId[]>([]);
watch(query, (text) => (resultOrder.value = search(text).map((hit) => hit.item.id)));
const results = computed(() => {
  const place = new Map(resultOrder.value.map((id, i) => [id, i]));
  const placeOf = (id: ItemId) => place.get(id) ?? place.size;
  return search(query.value).sort((a, b) => placeOf(a.item.id) - placeOf(b.item.id));
});
function storageIcon(name: string | null) {
  const value = normName(name ?? '');
  if (/freezer|gefrier|tiefkuhl|tu dong/.test(value)) return Snowflake;
  if (/fridge|refrigerator|kuhlschrank|tu lanh/.test(value)) return Refrigerator;
  if (/laundry|wasch|phong giat/.test(value)) return WashingMachine;
  if (/bath|bathroom|badezimmer|nha tam/.test(value)) return Bath;
  if (/cupboard|cabinet|pantry|schrank|platsa|\btu\b/.test(value)) return Archive;
  if (/room|zimmer|phong/.test(value)) return DoorOpen;
  return Box;
}
const PICK_LIMIT = 10;
const topPicks = computed(() => {
  const home = view.value.home;
  const excluded = new Set(home.useSoon.map(({ item }) => item.id));
  const picks = home.mostUsed.filter((item) => item.amount > 0 && !excluded.has(item.id)).slice(0, PICK_LIMIT);
  for (const item of picks) excluded.add(item.id);
  const candidates = home.byPlace
    .flatMap((group) => group.items)
    .filter((item) => item.amount > 0 && !excluded.has(item.id))
    .map((item) => ({
      item,
      purchasedAt: view.value.history(item.id).find((event) => event.kind === 'purchase')?.occurred_at
    }))
    .sort(
      (a, b) =>
        (b.purchasedAt ? Date.parse(b.purchasedAt) : 0) - (a.purchasedAt ? Date.parse(a.purchasedAt) : 0) ||
        a.item.name.localeCompare(b.item.name)
    );
  return [...picks, ...candidates.slice(0, PICK_LIMIT - picks.length).map(({ item }) => item)];
});
/**
 * Quick picks keep their rows while the tab is open. Using the last of an item leaves its row, ready to be
 * listed, instead of sliding another item under the next tap.
 */
const pinned = shallowRef<ItemId[]>([]);
watch(
  topPicks,
  (picks) => {
    const soon = new Set(view.value.home.useSoon.map(({ item }) => item.id));
    const kept = historyComplete.value
      ? pinned.value.filter((id) => view.value.byId(id)?.id === id && !soon.has(id))
      : [];
    const added = picks.map((item) => item.id).filter((id) => !kept.includes(id));
    pinned.value = [...kept, ...added].slice(0, PICK_LIMIT);
  },
  { immediate: true }
);
// Coming back to the tab starts afresh, with no search and the current picks.
watch(
  () => props.active,
  (active) => {
    if (active) return;
    query.value = '';
    pinned.value = topPicks.value.map((item) => item.id);
  }
);
const quickPicks = computed(() => pinned.value.flatMap((id) => view.value.byId(id) ?? []));
function use(item: PantryItem) {
  if (item.staple) {
    const coming = item.to_buy > 0 || view.value.shopping.bag.some((line) => line.item.id === item.id);
    return act(() => ops.useUp(item.id), `${item.name} is used up${coming ? '' : ', added to your list'}`);
  }
  return act(() => ops.useUp(item.id), `Used ${item.name}`);
}
function restock(item: PantryItem) {
  return act(() => ops.addStock(item.id, 1), item.staple ? `${item.name} is at home` : `Added one ${item.name}`);
}
function list(item: PantryItem) {
  return act(() => ops.addToShopping(item.id), `Listed ${item.name}`);
}
/** Enter starts adding what was typed when nothing at home goes by that name. */
function submit() {
  if (query.value.trim() && !results.value.length) creating.value = true;
}
/** A search ends once its result is used or listed. */
async function clearing(done: Promise<unknown>) {
  if (await done) query.value = '';
}
function matchText(hit: ReturnType<typeof search>[number]) {
  if (hit.via === 'name') return undefined;
  return hit.via === 'tag' && hit.item.tags.some((t) => t.kind === 'store' && t.name === hit.text)
    ? undefined
    : hit.text;
}
</script>
<template>
  <div ref="listPane" class="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
    <div class="sticky -top-3 z-10 -mx-3 -mb-2 -mt-3 flex items-baseline justify-between gap-2 bg-background/90 px-3 pb-2 pt-3 backdrop-blur-xl">
      <h1 class="text-xl font-semibold tracking-tight">At home<span class="text-primary">.</span></h1>
      <div class="flex items-center gap-2">
        <span v-if="ready" class="text-xs tabular-nums text-muted-foreground"
          >{{ view.home.byPlace.reduce((n, group) => n + group.items.length, 0) }} items</span
        >
        <Button size="sm" class="h-8 gap-1" @click="creating = true"><Plus class="size-4" />Add item</Button>
      </div>
    </div>
    <p v-if="!ready" role="status" class="text-sm text-muted-foreground">Loading your items…</p>
    <section v-else-if="query.trim()" class="space-y-1">
      <h2 class="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Search results</h2>
      <PantryRow
        v-for="hit in results"
        :key="hit.item.id"
        :item="hit.item"
        :matched="matchText(hit)"
        @edit="selected = hit.item.id"
        @action="clearing(use(hit.item))"
        @add="restock(hit.item)"
        @list="clearing(list(hit.item))" />
      <template v-if="!results.length">
        <p class="py-2 text-sm text-muted-foreground">Nothing by that name yet.</p>
        <Button class="h-10 w-full gap-1.5" @click="creating = true"
          ><Plus class="size-4 shrink-0" aria-hidden="true" /><span class="truncate"
            >Add ‘{{ query.trim() }}’</span
          ></Button
        >
      </template>
    </section>
    <template v-else>
      <section v-if="view.home.useSoon.length" class="space-y-1">
        <h2 class="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Use soon</h2>
        <PantryRow
          v-for="entry in view.home.useSoon"
          :key="entry.item.id"
          :item="entry.item"
          :note="daysLeftText(entry.days_left)"
          @edit="selected = entry.item.id"
          @action="use(entry.item)"
          @add="restock(entry.item)"
          @list="list(entry.item)" />
      </section>
      <section v-if="quickPicks.length" class="space-y-1">
        <h2 class="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Quick picks</h2>
        <PantryRow
          v-for="item in quickPicks"
          :key="item.id"
          :item="item"
          @edit="selected = item.id"
          @action="use(item)"
          @add="restock(item)"
          @list="list(item)" />
      </section>
      <section v-if="view.home.byPlace.length" class="space-y-1">
        <h2 class="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Storage</h2>
        <div class="rounded-xl border bg-card px-2">
          <Collapsible
            v-for="group in view.home.byPlace"
            :key="group.name ?? 'unsorted'"
            :default-open="view.home.byPlace.length === 1"
            class="group/place border-b last:border-b-0"
            ><CollapsibleTrigger
              class="flex h-10 w-full items-center justify-between gap-2 rounded-md px-1 text-left text-sm font-semibold transition-colors hover:text-primary"
              ><span class="flex min-w-0 items-center gap-2"
                ><component
                  :is="storageIcon(group.name)"
                  class="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true" /><span class="truncate">{{ group.name ?? 'Unsorted' }}</span></span
              >
              <span class="flex shrink-0 items-center gap-2"
                ><span
                  class="min-w-6 rounded-md bg-muted px-1.5 py-0.5 text-center text-[10px] tabular-nums text-muted-foreground"
                  >{{ group.items.length }}</span
                ><ChevronDown
                  class="size-3.5 text-muted-foreground transition-transform group-data-[state=open]/place:rotate-180"
                  aria-hidden="true" /></span></CollapsibleTrigger
            ><CollapsibleContent class="space-y-1 pb-1"
              ><PantryRow
                v-for="item in group.items"
                :key="item.id"
                :item="item"
                @edit="selected = item.id"
                @action="use(item)"
                @add="restock(item)"
                @list="list(item)" /></CollapsibleContent
          ></Collapsible>
        </div>
      </section>
      <div v-else class="space-y-3 rounded-xl border border-dashed p-5 text-center">
        <p class="text-sm text-muted-foreground">Your home is empty. Add your first item to track it here.</p>
        <Button class="gap-1" @click="creating = true"><Plus class="size-4" aria-hidden="true" />Add your first item</Button>
      </div>
    </template>
  </div>
  <SearchDock v-model="query" label="Find something at home" placeholder="Find by name or tag…" @submit="submit" />
  <ItemSheet
    :id="selected"
    :creating="creating"
    :initial-name="query"
    @changed="query = ''"
    @close="
      selected = null;
      creating = false;
    "
  />
</template>
