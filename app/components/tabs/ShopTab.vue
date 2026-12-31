<script setup lang="ts">
import PantryRow from '~/components/pantry/PantryRow.vue';
import SearchDock from '~/components/pantry/SearchDock.vue';
import ItemSheet from '~/components/pantry/ItemSheet.vue';
import UnpackSheet from '~/components/pantry/UnpackSheet.vue';
import type { UndoHandle } from '~/composables/usePantry';
import type { ItemId, PantryItem } from '~~/types/pantry';
import { ChevronDown, House, Leaf, PackageOpen, Plus, Repeat, X } from 'lucide-vue-next';
import { toast } from 'vue-sonner';
import { inSeasonOn } from '~~/utils/seasons';
import { atHomeText, daysLeftText, formatAmount } from '~~/utils/pantry';
/** Whether this is the tab the household is on. The other tabs stay loaded beside it. */
const props = defineProps<{ active: boolean }>();
const { view, search, ops, historyComplete, today } = usePantry();
const act = usePantryAction();
const query = ref('');
const listPane = ref<HTMLElement | null>(null);
watch(query, () => listPane.value?.scrollTo({ top: 0 }), { flush: 'post' });
// Coming back to the tab starts with no search.
watch(
  () => props.active,
  (active) => {
    if (!active) query.value = '';
  }
);
const selected = ref<ItemId | null>(null);
const unpack = ref(false);
const creating = ref(false);
const hits = computed(() => search(query.value, 'out'));
const exact = computed(() => hits.value.some((h) => h.match === 'exact' && h.via !== 'tag'));
async function perform(work: () => Promise<UndoHandle | null>, message?: string) {
  const handle = await act(work, message);
  if (handle) query.value = '';
  return handle;
}
function list(item: PantryItem) {
  return perform(() => ops.addToShopping(item.id), `Listed ${item.name}`);
}
/** Enter adds what was typed when there is no doubt which item it is. */
function submit() {
  if (!query.value.trim() || creating.value) return;
  const match = hits.value.find((h) => h.match === 'exact' && h.via !== 'tag');
  if (match) void list(match.item);
  else if (!hits.value.length) void create();
}
const suggestions = computed(() =>
  [
    {
      title: 'Probably need',
      hint: view.value.shopping.probablyNeed.some((row) => row.days_left !== undefined)
        ? 'Due soon and purchase history'
        : 'From purchase history',
      rows: view.value.shopping.probablyNeed
    },
    {
      title: 'Ran out',
      hint: 'Used up at home',
      rows: view.value.shopping.ranOut.map((item) => ({ item, qty: undefined, days_left: undefined }))
    }
  ].filter((group) => group.rows.length)
);
async function create() {
  creating.value = true;
  try {
    const id = await ops.createItem({ name: query.value.trim(), to_buy: 1 });
    if (id) {
      query.value = '';
      toast('Added to shopping list');
    }
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Could not create item.');
  } finally {
    creating.value = false;
  }
}
</script>
<template>
  <div ref="listPane" class="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
    <div
      class="sticky -top-3 z-10 -mx-3 -mb-2 -mt-3 flex items-baseline justify-between gap-2 bg-background/90 px-3 pb-2 pt-3 backdrop-blur-xl">
      <h1 class="text-xl font-semibold tracking-tight">Shopping<span class="text-primary">.</span></h1>
      <span class="text-xs tabular-nums text-muted-foreground"
        >{{ view.shopping.byStore.reduce((n, group) => n + group.items.length, 0) }} to buy</span
      >
    </div>
    <section v-if="query.trim()" class="space-y-1">
      <div class="flex min-h-8 items-center justify-between gap-3">
        <h2 class="shrink-0 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
          Add to your list
        </h2>
        <Button
          v-if="hits.length && !exact"
          variant="ghost"
          size="xs"
          class="h-8 min-w-0 gap-1 text-xs text-primary hover:bg-primary/10 hover:text-primary"
          :disabled="creating"
          @click="create"
          ><Plus class="size-3.5 shrink-0" aria-hidden="true" /><span class="truncate"
            >Create ‘{{ query.trim() }}’</span
          ></Button
        >
      </div>
      <PantryRow
        v-for="hit in hits"
        :key="hit.item.id"
        :item="hit.item"
        :matched="hit.via === 'name' ? undefined : hit.text"
        adding
        @edit="selected = hit.item.id"
        @action="list(hit.item)" /><Button
        v-if="!hits.length"
        :disabled="creating"
        class="h-10 w-full gap-1.5"
        @click="create"
        ><Plus class="size-4 shrink-0" aria-hidden="true" /><span class="truncate"
          >Create ‘{{ query.trim() }}’</span
        ></Button
      >
    </section>
    <section v-for="group in view.shopping.byStore" :key="group.name ?? 'anywhere'" class="space-y-1">
      <h2 class="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        {{ group.name ?? 'Anywhere' }}
      </h2>
      <PantryRow
        v-for="item in group.items"
        :key="item.id"
        :item="item"
        shop
        @edit="selected = item.id"
        @action="perform(() => ops.tick(item.id), `Bought ${item.name}`)">
        <template #leading>
          <Button
            variant="ghost"
            size="icon"
            class="size-9 shrink-0 text-muted-foreground"
            :aria-label="`Remove ${item.name} from shopping list`"
            @click="act(() => ops.editItem(item.id, { to_buy: 0 }), `Removed ${item.name} from shopping list`)">
            <X class="size-4" aria-hidden="true" />
          </Button>
        </template>
      </PantryRow>
    </section>
    <p v-if="!view.shopping.byStore.length && !query.trim()" class="py-2 text-sm text-muted-foreground">
      Your list is clear. Add something below.
    </p>
    <section
      v-if="view.shopping.bag.length"
      class="space-y-1 rounded-xl bg-primary/5 p-2.5 ring-1 ring-inset ring-primary/10">
      <h2 class="pb-1 text-xs font-semibold text-primary">In the bag ({{ view.shopping.bag.length }})</h2>
      <div v-for="line in view.shopping.bag" :key="line.id" class="flex h-9 items-center text-sm">
        <Button
          variant="ghost"
          size="icon"
          class="-ml-1.5 size-9 shrink-0 text-muted-foreground"
          :aria-label="`Remove ${line.item.name} from bag`"
          @click="act(() => ops.cancelBag(line.id))"
          ><X class="size-4" aria-hidden="true" /></Button
        ><button
          type="button"
          class="flex h-9 min-w-0 flex-1 items-center gap-2 text-left"
          @click="selected = line.item.id">
          <span class="min-w-0 flex-1 truncate">{{ line.item.name }}</span
          ><span v-if="!line.item.staple" class="shrink-0 pr-1.5 tabular-nums">{{
            formatAmount(line.qty, line.item.unit)
          }}</span>
        </button>
      </div>
      <Button class="h-11 w-full gap-2 rounded-xl text-base" @click="unpack = true"
        ><PackageOpen class="size-4" aria-hidden="true" />Unpack at home</Button
      >
    </section>
    <NuxtLink
      to="/seasons"
      class="-my-2 ml-auto flex w-fit items-center gap-1 py-2.5 text-xs font-medium text-primary hover:underline"
      ><Leaf class="size-3" aria-hidden="true" />Good right now →</NuxtLink
    >
    <Collapsible v-for="group in suggestions" :key="group.title" class="group/need space-y-1">
      <div class="flex items-center justify-between gap-2">
        <h2 class="flex-1">
          <CollapsibleTrigger
            class="flex min-h-9 w-full items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
            >{{ group.title }} ({{ group.rows.length }})<ChevronDown
              class="size-3.5 transition-transform group-data-[state=open]/need:rotate-180"
              aria-hidden="true"
          /></CollapsibleTrigger>
        </h2>
        <span class="text-[10px] text-muted-foreground">{{ group.hint }}</span>
      </div>
      <CollapsibleContent class="space-y-1"
        ><div
          v-for="{ item, qty, days_left } in group.rows"
          :key="item.id"
          class="flex h-9 items-center rounded-lg bg-muted/40 text-sm transition-colors focus-within:bg-muted/80 hover:bg-muted/80">
          <Button
            variant="ghost"
            size="icon"
            class="size-9 shrink-0 text-muted-foreground"
            :aria-label="`Skip ${item.name}`"
            @click="perform(() => ops.dismiss(item.id))"
            ><X class="size-4" aria-hidden="true"
          /></Button>
          <button
            type="button"
            class="flex h-9 min-w-0 flex-1 items-center gap-2 text-left"
            @click="selected = item.id">
            <span class="min-w-0 flex-1 truncate font-medium" :title="item.name">{{ item.name }}</span>
            <span
              v-if="days_left !== undefined"
              class="flex shrink-0 items-center gap-1 text-[11px] font-medium text-orange-700 dark:text-orange-300"
              ><Repeat class="size-3" aria-hidden="true" /><span class="sr-only">Recurring: </span
              >{{ daysLeftText(days_left) }}</span
            >
            <span v-if="inSeasonOn(item, today)" class="flex shrink-0 items-center text-primary" title="In season"
              ><Leaf class="size-3" aria-hidden="true" /><span class="sr-only">In season</span></span
            >
            <span
              v-if="item.amount > 0"
              class="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-muted-foreground"
              :title="atHomeText(item)"
              ><House class="size-3" aria-hidden="true" /><span class="sr-only">At home</span
              ><template v-if="!item.staple">{{ formatAmount(item.amount, item.unit) }}</template></span
            >
            <span v-if="qty && !item.staple" class="shrink-0 text-[11px] tabular-nums text-muted-foreground"
              ><span class="sr-only">Suggested: </span>×{{ formatAmount(qty, item.unit) }}</span
            >
          </button>
          <Button
            variant="ghost"
            size="icon"
            class="size-9 shrink-0 text-primary hover:bg-primary/10 hover:text-primary"
            :aria-label="`Add ${qty && !item.staple ? `${formatAmount(qty, item.unit)} ` : ''}${item.name} to shopping list`"
            @click="perform(() => ops.addToShopping(item.id, qty), `Listed ${item.name}`)"
            ><Plus class="size-4" aria-hidden="true"
          /></Button></div></CollapsibleContent
    ></Collapsible>
    <p v-if="!historyComplete" class="text-xs text-muted-foreground">
      Suggestions will appear after your history syncs.
    </p>
  </div>
  <SearchDock
    v-model="query"
    label="Add while shopping"
    placeholder="Add something to your list…"
    adding
    @submit="submit" />
  <ItemSheet :id="selected" @changed="query = ''" @close="selected = null" />
  <UnpackSheet v-model:open="unpack" />
</template>
