<script setup lang="ts">
import PantryRow from '~/components/pantry/PantryRow.vue';
import SearchDock from '~/components/pantry/SearchDock.vue';
import ItemSheet from '~/components/pantry/ItemSheet.vue';
import UnpackSheet from '~/components/pantry/UnpackSheet.vue';
import type { UndoHandle } from '~/composables/usePantry';
import type { ItemId, PantryItem } from '~~/types/pantry';
import { ChevronDown, House, Leaf, X } from 'lucide-vue-next';
import { toast } from 'vue-sonner';
import { inSeasonOn } from '~~/utils/seasons';
import { formatAmount } from '~~/utils/pantry';
const { view, search, ops, historyComplete, today } = usePantry();
const act = usePantryAction();
const query = ref('');
const listPane = ref<HTMLElement | null>(null);
watch(query, () => listPane.value?.scrollTo({ top: 0 }), { flush: 'post' });
const selected = ref<ItemId | null>(null);
const unpack = ref(false);
const creating = ref(false);
const hits = computed(() => search(query.value));
const exact = computed(() => hits.value.some((h) => h.match === 'exact' && h.via !== 'tag'));
async function perform(work: () => Promise<UndoHandle | null>, message?: string) {
  const handle = await act(work, message);
  if (handle) query.value = '';
  return handle;
}
function list(item: PantryItem) {
  return perform(() => ops.addToShopping(item.id), `Listed ${item.name}`);
}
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
  <NuxtLayout name="app"
    ><div ref="listPane" class="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
      <div
        class="sticky -top-3 z-10 -mx-3 -mb-2 -mt-3 flex items-baseline justify-between gap-2 bg-background/90 px-3 pb-2 pt-3 backdrop-blur-xl">
        <h1 class="text-xl font-semibold tracking-tight">Shopping<span class="text-primary">.</span></h1>
        <span class="text-xs tabular-nums text-muted-foreground"
          >{{ view.shopping.byStore.reduce((n, group) => n + group.items.length, 0) }} to buy</span
        >
      </div>
      <section v-if="query.trim()" class="space-y-1">
        <h2 class="text-sm text-muted-foreground">Add to your list</h2>
        <PantryRow
          v-for="hit in hits"
          :key="hit.item.id"
          :item="hit.item"
          :matched="hit.text"
          adding
          @edit="selected = hit.item.id"
          @action="list(hit.item)" /><Button v-if="!exact" :disabled="creating" class="h-9 w-full" @click="create"
          >Create ‘{{ query.trim() }}’</Button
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
              class="size-8 shrink-0 text-muted-foreground"
              :aria-label="`Remove ${item.name} from shopping list`"
              @click="act(() => ops.editItem(item.id, { to_buy: 0 }), `Removed ${item.name} from shopping list`)">
              <X class="size-4" aria-hidden="true" />
            </Button>
          </template>
        </PantryRow>
      </section>
      <p v-if="!view.shopping.byStore.length" class="text-muted-foreground">Your list is clear. Add something below.</p>
      <NuxtLink
        to="/seasons"
        class="flex items-center justify-end gap-1 text-xs font-medium text-primary hover:underline"
        ><Leaf class="size-3" aria-hidden="true" />In season now →</NuxtLink
      >
      <Collapsible v-if="view.shopping.probablyNeed.length" class="group/need space-y-1">
        <div class="flex items-center justify-between gap-2">
          <h2 class="flex-1">
            <CollapsibleTrigger
              class="flex min-h-8 w-full items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
              >Probably need ({{ view.shopping.probablyNeed.length }})<ChevronDown
                class="size-3.5 transition-transform group-data-[state=open]/need:rotate-180"
                aria-hidden="true"
            /></CollapsibleTrigger>
          </h2>
          <span class="text-[10px] text-muted-foreground">From purchase history</span>
        </div>
        <CollapsibleContent class="space-y-1"
          ><div
            v-for="entry in view.shopping.probablyNeed"
            :key="entry.item.id"
            class="flex h-9 items-center gap-1 rounded-lg bg-muted/40 pl-2.5 pr-0.5 text-sm transition-colors focus-within:bg-muted/80 hover:bg-muted/80">
            <button
              type="button"
              class="flex h-8 min-w-0 flex-1 items-center gap-2 text-left"
              @click="selected = entry.item.id">
              <span class="min-w-0 flex-1 truncate font-medium" :title="entry.item.name">{{ entry.item.name }}</span>
              <span
                v-if="inSeasonOn(entry.item, today)"
                class="flex shrink-0 items-center gap-0.5 text-[11px] text-primary"
                ><Leaf class="size-3" aria-hidden="true" />In season</span
              >
              <span
                class="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-muted-foreground"
                :title="`${formatAmount(entry.item.amount, entry.item.unit)} at home`"
                ><House class="size-3" aria-hidden="true" /><span class="sr-only">At home: </span
                >{{ formatAmount(entry.item.amount, entry.item.unit) }}</span
              >
              <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground"
                ><span class="sr-only">Suggested: </span>×{{ formatAmount(entry.qty, entry.item.unit) }}</span
              >
            </button>
            <Button
              variant="ghost"
              size="xs"
              class="shrink-0 text-xs text-primary hover:bg-primary/10 hover:text-primary"
              :aria-label="`Add ${formatAmount(entry.qty, entry.item.unit)} ${entry.item.name} to shopping list`"
              @click="perform(() => ops.addToShopping(entry.item.id, entry.qty), `Listed ${entry.item.name}`)"
              >Add</Button
            ><Button
              variant="ghost"
              size="xs"
              class="shrink-0 text-xs text-muted-foreground"
              :aria-label="`Skip ${entry.item.name}`"
              @click="perform(() => ops.dismiss(entry.item.id))"
              >Skip</Button
            >
          </div></CollapsibleContent
        ></Collapsible
      >
      <p v-if="!historyComplete" class="text-xs text-muted-foreground">
        Suggestions will appear after your history syncs.
      </p>
      <Collapsible v-if="view.shopping.ranOut.length" class="rounded-lg bg-muted/30 px-2.5"
        ><CollapsibleTrigger class="min-h-8 w-full text-left text-xs font-semibold"
          >Ran out ({{ view.shopping.ranOut.length }}) ⌄</CollapsibleTrigger
        ><CollapsibleContent
          ><div
            v-for="item in view.shopping.ranOut"
            :key="item.id"
            class="flex min-h-9 items-center gap-2 border-t text-sm">
            <button class="flex min-w-0 flex-1 items-center gap-2 text-left" @click="selected = item.id">
              <span class="min-w-0 truncate">{{ item.name }}</span
              ><span v-if="inSeasonOn(item, today)" class="flex shrink-0 items-center gap-0.5 text-[11px] text-primary"
                ><Leaf class="size-3" aria-hidden="true" />In season</span
              ></button
            ><Button
              variant="ghost"
              size="xs"
              class="text-primary"
              @click="perform(() => ops.addToShopping(item.id), `Listed ${item.name}`)"
              >Add</Button
            ><Button variant="ghost" size="xs" @click="perform(() => ops.dismiss(item.id))">Skip</Button>
          </div></CollapsibleContent
        ></Collapsible
      >
      <section
        v-if="view.shopping.bag.length"
        class="space-y-1 rounded-xl bg-primary/5 p-2.5 ring-1 ring-inset ring-primary/10">
        <h2 class="pb-1 text-xs font-semibold text-primary">In the bag ({{ view.shopping.bag.length }})</h2>
        <div v-for="line in view.shopping.bag" :key="line.id" class="flex min-h-8 items-center gap-2 text-sm">
          <button class="min-w-0 flex-1 truncate text-left" @click="selected = line.item.id">
            {{ line.item.name }} · {{ formatAmount(line.qty, line.item.unit) }}</button
          ><Button
            variant="ghost"
            size="xs"
            class="text-muted-foreground"
            :aria-label="`Remove ${line.item.name} from bag`"
            @click="perform(() => ops.cancelBag(line.id), `Removed ${line.item.name} from bag`)"
            >Remove</Button
          >
        </div>
        <Button class="h-9 w-full" @click="unpack = true">Unpack at home</Button>
      </section>
    </div>
    <SearchDock v-model="query" label="Add while shopping" placeholder="Add something to your list…" adding />
    <ItemSheet :id="selected" @changed="query = ''" @close="selected = null" /><UnpackSheet v-model:open="unpack"
  /></NuxtLayout>
</template>
